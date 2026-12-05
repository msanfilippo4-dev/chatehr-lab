"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { postJson } from "@/lib/api";
import { loadBrowserCopy, normalizeState, recoveryChoice, writeBrowserCopy, type BrowserCopy } from "@/lib/db";
import { buildInitialState } from "@/lib/seed";
import { ehrReducer, type ActionMeta, type WorkspaceAction } from "@/lib/store/reducer";
import type { EHRState, ProgressRow, Role } from "@/lib/types";

export type StorageTone = "ok" | "busy" | "error";

interface Options {
  owner: string;
  role: Role;
  enabled: boolean;
  readOnly: boolean;
  cloudWorkspace: EHRState | null | undefined;
  /** Changing this key re-hydrates from `cloudWorkspace` (e.g. entering or leaving preview). */
  hydrateKey: string;
  cloudSavedAt: string | null;
  resetAt: string | null;
  onProgress: (rows: ProgressRow[]) => void;
}

export function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function reducerWithMeta(state: EHRState, action: WorkspaceAction & { meta: ActionMeta }) {
  return ehrReducer(state, action, action.meta);
}

export function useWorkspace(options: Options) {
  const { owner, role, enabled, readOnly, hydrateKey, onProgress } = options;
  const [state, rawDispatch] = useReducer(reducerWithMeta, undefined, () => buildInitialState(undefined, owner));
  const [ready, setReady] = useState(false);
  const [storage, setStorage] = useState<{ message: string; tone: StorageTone }>({ message: "Loading your Fordham course workspace…", tone: "busy" });
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roleRef = useRef(role);
  roleRef.current = role;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

  const dispatch = useCallback((action: WorkspaceAction) => {
    if (readOnlyRef.current && action.type !== "replace") {
      setStorage({ message: "Preview mode: changes are not saved.", tone: "error" });
      return;
    }
    rawDispatch({ ...action, meta: { at: new Date().toISOString(), actor: owner || "learner", role: roleRef.current, makeId } });
  }, [owner]);

  const [conflict, setConflict] = useState<BrowserCopy | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const key = owner + "/" + hydrateKey;
  const savedAt = useRef<string | null>(null);
  const source = useRef(options);
  source.current = options;
  const clean = useRef<EHRState | null>(null);
  const currentCopy = useRef<BrowserCopy | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const localQueue = useRef<Promise<unknown>>(Promise.resolve());
  const write = useCallback((account: string, copy: BrowserCopy, ack = false) => {
    const job = localQueue.current.then(() => writeBrowserCopy(account, copy, ack));
    localQueue.current = job.catch(() => undefined);
    return job;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const { cloudWorkspace: cloud, cloudSavedAt, resetAt, readOnly: preview } = source.current;
    setReady(false);
    setConflict(null);
    (async () => {
      await localQueue.current;
      const copy = preview ? null : await loadBrowserCopy(owner).catch(() => null);
      if (cancelled) return;
      const choice = recoveryChoice(copy, cloud, cloudSavedAt, resetAt);
      const next = choice === "browser" && copy ? copy.workspace : cloud ? normalizeState(cloud, owner) : buildInitialState(undefined, owner);
      savedAt.current = cloudSavedAt;
      clean.current = cloud && choice !== "browser" ? next : null;
      currentCopy.current = null;
      if (choice === "choose") setConflict(copy);
      rawDispatch({ type: "replace", state: next, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
      setStorage({ message: choice === "browser" ? "Recovered your browser workspace. Saving it to your course account…" :
        cloud ? "Saved to your Fordham course account. Your workspace was restored." : "A new course workspace was created.", tone: "ok" });
      setLoadedKey(key);
      setReady(true);
    })().catch(() => { if (!cancelled) setStorage({ message: "Could not read your workspace. Contact the instructor before starting over.", tone: "error" }); });
    return () => { cancelled = true; };
  }, [enabled, key, owner]);

  const sync = useCallback((copy: BrowserCopy) => {
    const job = queue.current.then(async () => {
      const payload = await postJson<{ savedAt: string; progress: ProgressRow[] }>("/api/course/sync", { workspace: copy.workspace });
      await write(owner, { ...copy, pending: false, baseSavedAt: payload.savedAt }, true).catch(() => undefined);
      if (currentCopy.current === copy) {
        savedAt.current = payload.savedAt;
        onProgress(payload.progress);
        setStorage({ message: `Saved to your Fordham course account at ${new Date(payload.savedAt).toLocaleTimeString()}.`, tone: "ok" });
      }
      return payload;
    });
    queue.current = job.catch(() => undefined);
    return job;
  }, [onProgress, owner, write]);

  useEffect(() => {
    if (!ready || loadedKey !== key || !enabled || readOnly || conflict || state === clean.current) return;
    const copy = { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    currentCopy.current = copy;
    let localSaved = false;
    void write(owner, copy).then(() => { localSaved = true; }).catch(() => undefined);
    setStorage({ message: "Saving to your Fordham course account…", tone: "busy" });
    syncTimer.current = setTimeout(() => {
      void sync(copy).catch(() => {
        if (currentCopy.current === copy) setStorage({ message: localSaved ? "Cloud save failed. A recovery copy is saved in this browser." :
          "Cloud save failed. Export your workspace before leaving this page.", tone: "error" });
      });
    }, 900);
    return () => { if (syncTimer.current) clearTimeout(syncTimer.current); };
  }, [state, ready, loadedKey, key, enabled, readOnly, conflict, owner, sync, write]);

  function resolveConflict(useBrowser: boolean) {
    if (!conflict || readOnly) return;
    const chosen = useBrowser ? conflict.workspace : state;
    if (!useBrowser) {
      void write(owner, { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: false }).catch(() => undefined);
    }
    rawDispatch({ type: "replace", state: chosen, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    setConflict(null);
  }

  const replace = useCallback((next: EHRState, message?: string) => {
    rawDispatch({ type: "replace", state: next, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    if (message) setStorage({ message, tone: "ok" });
  }, [owner]);

  const flushSync = useCallback(async () => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    if (conflict || readOnly || !ready || loadedKey !== key) throw new Error("Choose your workspace before submitting.");
    const copy = currentCopy.current?.workspace === state ? currentCopy.current :
      { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    currentCopy.current = copy;
    return sync(copy);
  }, [state, conflict, readOnly, ready, loadedKey, key, sync]);

  return { state, dispatch, replace, ready: ready && loadedKey === key, conflict, resolveConflict, storage, setStorage, flushSync };
}
