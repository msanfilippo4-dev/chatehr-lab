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
  const [syncError, setSyncError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const key = owner + "/" + hydrateKey;
  const savedAt = useRef<string | null>(null);
  const source = useRef(options);
  source.current = options;
  const clean = useRef<EHRState | null>(null);
  const currentCopy = useRef<BrowserCopy | null>(null);
  const hasUnsavedRef = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const localQueue = useRef<Promise<unknown>>(Promise.resolve());
  const write = useCallback((account: string, copy: BrowserCopy, ack = false) => {
    const job = localQueue.current.then(() => writeBrowserCopy(account, copy, ack));
    localQueue.current = job.catch(() => undefined);
    return job;
  }, []);

  const clearTimers = useCallback(() => {
    if (syncTimer.current) {
      clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const { cloudWorkspace: cloud, cloudSavedAt, resetAt, readOnly: preview } = source.current;
    clearTimers();
    setReady(false);
    setConflict(null);
    setSyncError(null);
    retryAttempt.current = 0;
    (async () => {
      await localQueue.current;
      const copy = preview ? null : await loadBrowserCopy(owner).catch(() => null);
      if (cancelled) return;
      const choice = recoveryChoice(copy, cloud, cloudSavedAt, resetAt);
      const next = choice === "browser" && copy ? copy.workspace : cloud ? normalizeState(cloud, owner) : buildInitialState(undefined, owner);
      savedAt.current = cloudSavedAt;
      clean.current = cloud && choice !== "browser" ? next : null;
      currentCopy.current = null;
      const dirtyOnLoad = choice === "browser" || (!cloud && !preview);
      hasUnsavedRef.current = dirtyOnLoad;
      setHasUnsavedChanges(dirtyOnLoad);
      if (choice === "choose") setConflict(copy);
      rawDispatch({ type: "replace", state: next, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
      setStorage({ message: choice === "browser" ? "Recovered your browser workspace. Saving it to your course account…" :
        cloud ? "Saved to your Fordham course account. Your workspace was restored." : "A new course workspace was created.", tone: "ok" });
      setLoadedKey(key);
      setReady(true);
    })().catch(() => { if (!cancelled) setStorage({ message: "Could not read your workspace. Contact the instructor before starting over.", tone: "error" }); });
    return () => { cancelled = true; };
  }, [clearTimers, enabled, key, owner]);

  // Keep clean tabs synchronized when another tab saves newer cloud state, and warn rather than clobbering if both tabs edited.
  useEffect(() => {
    if (!ready || loadedKey !== key || !enabled || readOnly || conflict) return;
    const cloud = options.cloudWorkspace;
    const cloudSavedAt = options.cloudSavedAt;
    if (!cloud || !cloudSavedAt || !savedAt.current) return;
    const incomingMs = Date.parse(cloudSavedAt);
    const localMs = Date.parse(savedAt.current);
    if (Number.isNaN(incomingMs) || Number.isNaN(localMs) || incomingMs <= localMs) return;
    let normalized: EHRState;
    try {
      normalized = normalizeState(cloud, owner);
    } catch {
      return;
    }
    if (!hasUnsavedRef.current) {
      savedAt.current = cloudSavedAt;
      clean.current = normalized;
      currentCopy.current = null;
      rawDispatch({ type: "replace", state: normalized, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
      setStorage({ message: `Synced newer changes from another tab at ${new Date(cloudSavedAt).toLocaleTimeString()}.`, tone: "ok" });
      return;
    }
    const unsavedCopy = currentCopy.current ?? { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    clearTimers();
    savedAt.current = cloudSavedAt;
    clean.current = normalized;
    currentCopy.current = null;
    rawDispatch({ type: "replace", state: normalized, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    setConflict(unsavedCopy);
    setStorage({ message: "Newer work was saved in another tab or browser. Choose which copy to keep.", tone: "error" });
  }, [clearTimers, conflict, enabled, key, loadedKey, options.cloudSavedAt, options.cloudWorkspace, owner, readOnly, ready, state]);

  const sync = useCallback((copy: BrowserCopy) => {
    const job = queue.current.then(async () => {
      const payload = await postJson<{ savedAt: string; progress: ProgressRow[] }>("/api/course/sync", { workspace: copy.workspace });
      await write(owner, { ...copy, pending: false, baseSavedAt: payload.savedAt }, true).catch(() => undefined);
      if (currentCopy.current === copy) {
        savedAt.current = payload.savedAt;
        clean.current = copy.workspace;
        hasUnsavedRef.current = false;
        setHasUnsavedChanges(false);
        setSyncError(null);
        retryAttempt.current = 0;
        if (retryTimer.current) {
          clearTimeout(retryTimer.current);
          retryTimer.current = null;
        }
        onProgress(payload.progress);
        setStorage({ message: `Saved to your Fordham course account at ${new Date(payload.savedAt).toLocaleTimeString()}.`, tone: "ok" });
      }
      return payload;
    });
    queue.current = job.catch(() => undefined);
    return job;
  }, [onProgress, owner, write]);

  const runSyncWithRecovery = useCallback((copy: BrowserCopy, localSavedRef: { current: boolean }) => {
    void sync(copy).catch((caught) => {
      if (currentCopy.current !== copy) return;
      const reason = caught instanceof Error ? caught.message : "Unable to reach the course server.";
      setSyncError(reason);
      setStorage({
        message: localSavedRef.current
          ? "Cloud save failed. A recovery copy is saved in this browser."
          : "Cloud save failed. Export your workspace before leaving this page.",
        tone: "error",
      });
      if (retryAttempt.current < 3) {
        const delayMs = [5000, 15000, 30000][retryAttempt.current] ?? 30000;
        retryAttempt.current += 1;
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          if (currentCopy.current === copy && !readOnlyRef.current) {
            setStorage({ message: "Retrying cloud save…", tone: "busy" });
            runSyncWithRecovery(copy, localSavedRef);
          }
        }, delayMs);
      }
    });
  }, [sync]);

  useEffect(() => {
    if (!ready || loadedKey !== key || !enabled || readOnly || conflict || state === clean.current) return;
    const copy: BrowserCopy = { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    currentCopy.current = copy;
    hasUnsavedRef.current = true;
    setHasUnsavedChanges(true);
    const localSavedRef = { current: false };
    void write(owner, copy).then(() => { localSavedRef.current = true; }).catch(() => undefined);
    setStorage({ message: "Saving to your Fordham course account…", tone: "busy" });
    clearTimers();
    retryAttempt.current = 0;
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null;
      runSyncWithRecovery(copy, localSavedRef);
    }, 900);
    return () => { clearTimers(); };
  }, [clearTimers, conflict, enabled, key, loadedKey, owner, readOnly, ready, runSyncWithRecovery, state, write]);

  // Retry automatically when the browser regains connectivity, and fire a best-effort keepalive flush when hiding/leaving.
  useEffect(() => {
    if (!ready || loadedKey !== key || !enabled || readOnly) return;
    const onOnline = () => {
      const pending = currentCopy.current;
      if (!pending || !hasUnsavedRef.current || conflict) return;
      retryAttempt.current = 0;
      setStorage({ message: "Connection restored. Saving to your Fordham course account…", tone: "busy" });
      runSyncWithRecovery(pending, { current: true });
    };
    const flushKeepalive = () => {
      const pending = currentCopy.current;
      if (!pending || !hasUnsavedRef.current || conflict || readOnlyRef.current) return;
      try {
        const body = JSON.stringify({ workspace: pending.workspace });
        if (body.length < 60_000) {
          void fetch("/api/course/sync", {
            method: "POST",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body,
          }).catch(() => undefined);
        }
      } catch { /* Browser copy in IndexedDB/localStorage remains the recovery fallback. */ }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushKeepalive();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", flushKeepalive);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", flushKeepalive);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [conflict, enabled, key, loadedKey, readOnly, ready, runSyncWithRecovery]);

  function resolveConflict(useBrowser: boolean) {
    if (!conflict || readOnly) return;
    clearTimers();
    const chosen = useBrowser ? conflict.workspace : state;
    if (!useBrowser) {
      clean.current = chosen;
      hasUnsavedRef.current = false;
      setHasUnsavedChanges(false);
      setSyncError(null);
      void write(owner, { workspace: chosen, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: false }).catch(() => undefined);
      setStorage({ message: "Using your course account workspace.", tone: "ok" });
    } else {
      clean.current = null;
      hasUnsavedRef.current = true;
      setHasUnsavedChanges(true);
    }
    rawDispatch({ type: "replace", state: chosen, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    setConflict(null);
  }

  const replace = useCallback((next: EHRState, message?: string) => {
    rawDispatch({ type: "replace", state: next, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    if (message) setStorage({ message, tone: "ok" });
  }, [owner]);

  /** Atomically commit a server-persisted workspace (reset/import) without triggering a redundant auto-sync race. */
  const commitServerState = useCallback((next: EHRState, serverSavedAt: string | null, message?: string) => {
    clearTimers();
    const copy: BrowserCopy = { workspace: next, revision: crypto.randomUUID(), baseSavedAt: serverSavedAt ?? savedAt.current, pending: false };
    savedAt.current = copy.baseSavedAt;
    clean.current = next;
    currentCopy.current = copy;
    hasUnsavedRef.current = false;
    setHasUnsavedChanges(false);
    setSyncError(null);
    retryAttempt.current = 0;
    void write(owner, copy).catch(() => undefined);
    rawDispatch({ type: "replace", state: next, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    if (message) setStorage({ message, tone: "ok" });
  }, [clearTimers, owner, write]);

  const flushSync = useCallback(async () => {
    clearTimers();
    if (conflict || readOnly || !ready || loadedKey !== key) throw new Error("Choose your workspace before submitting.");
    await localQueue.current;
    const copy = currentCopy.current?.workspace === state ? currentCopy.current :
      { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    currentCopy.current = copy;
    setStorage({ message: "Saving to your Fordham course account…", tone: "busy" });
    try {
      return await sync(copy);
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : "Unable to reach the course server.";
      setSyncError(reason);
      setStorage({ message: "Cloud save failed. A recovery copy is saved in this browser.", tone: "error" });
      throw caught;
    }
  }, [clearTimers, conflict, key, loadedKey, readOnly, ready, state, sync]);

  const retrySync = useCallback(async () => {
    if (conflict || readOnly || !ready || loadedKey !== key) return;
    retryAttempt.current = 0;
    await flushSync().catch(() => undefined);
  }, [conflict, flushSync, key, loadedKey, readOnly, ready]);

  return {
    state,
    dispatch,
    replace,
    commitServerState,
    ready: ready && loadedKey === key,
    conflict,
    resolveConflict,
    storage,
    setStorage,
    syncError,
    hasUnsavedChanges,
    flushSync,
    retrySync,
  };
}
