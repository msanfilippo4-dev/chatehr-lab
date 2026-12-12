"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { apiFetch, ClientApiError, postJson } from "@/lib/api";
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
  onProgress: (rows: ProgressRow[], workspace: EHRState, savedAt: string) => void;
  onConflict: () => Promise<unknown>;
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
  const localRevision = useRef("");
  const [saving, setSaving] = useState(false);
  const replacing = useRef<EHRState | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const localQueue = useRef<Promise<unknown>>(Promise.resolve());
  const write = useCallback((account: string, copy: BrowserCopy, ack = false) => {
    const job = localQueue.current.then(async () => {
      await writeBrowserCopy(account, copy, ack);
      if (!ack) localRevision.current = copy.revision;
    });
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
    currentCopy.current = null;
    replacing.current = null;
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
    if (!ready || loadedKey !== key || !enabled || readOnly || conflict || saving) return;
    const cloud = options.cloudWorkspace;
    const cloudSavedAt = options.cloudSavedAt;
    if (!cloud || !cloudSavedAt) return;
    const incomingMs = Date.parse(cloudSavedAt);
    const localMs = savedAt.current ? Date.parse(savedAt.current) : 0;
    if (Number.isNaN(incomingMs) || Number.isNaN(localMs) || incomingMs <= localMs) return;
    let normalized: EHRState;
    try {
      normalized = normalizeState(cloud, owner);
    } catch {
      return;
    }
    // A remote refresh and an edit can land in the same render. Never autosave
    // the outgoing render while switching to the incoming server state.
    replacing.current = normalized;
    if (!hasUnsavedRef.current && state === clean.current) {
      savedAt.current = cloudSavedAt;
      clean.current = normalized;
      currentCopy.current = null;
      rawDispatch({ type: "replace", state: normalized, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
      setStorage({ message: `Synced newer changes from another tab at ${new Date(cloudSavedAt).toLocaleTimeString()}.`, tone: "ok" });
      return;
    }
    const unsavedCopy = currentCopy.current?.workspace === state ? currentCopy.current
      : { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    if (unsavedCopy !== currentCopy.current) void write(owner, unsavedCopy).catch(() => undefined);
    clearTimers();
    savedAt.current = cloudSavedAt;
    clean.current = normalized;
    currentCopy.current = null;
    rawDispatch({ type: "replace", state: normalized, meta: { at: new Date().toISOString(), actor: owner, role: roleRef.current, makeId } });
    setConflict(unsavedCopy);
    setStorage({ message: "Newer work was saved in another tab or browser. Choose which copy to keep.", tone: "error" });
  }, [clearTimers, conflict, enabled, key, loadedKey, options.cloudSavedAt, options.cloudWorkspace, owner, readOnly, ready, saving, state, write]);

  const sync = useCallback((copy: BrowserCopy, leaving = false) => {
    const job = queue.current.then(async () => {
      if (currentCopy.current !== copy || readOnlyRef.current) throw new Error("The workspace changed. Try again with the latest copy.");
      if (!hasUnsavedRef.current && savedAt.current) return { savedAt: savedAt.current };
      const body = JSON.stringify({ workspace: copy.workspace, baseSavedAt: savedAt.current });
      setSaving(true);
      try {
        const payload = await apiFetch<{ savedAt: string; progress: ProgressRow[] }>("/api/course/sync", {
          method: "POST", body, keepalive: leaving && new Blob([body]).size < 60_000,
        });
        if (!payload.savedAt || !Array.isArray(payload.progress)) throw new Error("The course server did not confirm the save.");
        // Advance the baseline even if the learner typed during this request.
        // Acknowledging an older revision must never mark a newer edit clean.
        const latest = currentCopy.current;
        if (!latest || readOnlyRef.current || source.current.owner !== owner) return payload;
        savedAt.current = payload.savedAt;
        clean.current = copy.workspace;
        latest.baseSavedAt = payload.savedAt;
        const pending = latest !== copy;
        void write(owner, { ...latest, pending }, true).catch(() => undefined);
        if (!pending) {
          hasUnsavedRef.current = false;
          setHasUnsavedChanges(false);
          setSyncError(null);
          retryAttempt.current = 0;
          if (retryTimer.current) clearTimeout(retryTimer.current);
          retryTimer.current = null;
          onProgress(payload.progress, copy.workspace, payload.savedAt);
          setStorage({ message: `Saved to your Fordham course account at ${new Date(payload.savedAt).toLocaleTimeString()}.`, tone: "ok" });
        }
        return payload;
      } catch (error) {
        if (error instanceof ClientApiError && error.code === "WORKSPACE_CONFLICT") {
          await source.current.onConflict().catch(() => undefined);
        }
        throw error;
      } finally {
        setSaving(false);
      }
    });
    queue.current = job.catch(() => undefined);
    return job;
  }, [onProgress, owner, write]);

  const runSyncWithRecovery = useCallback((copy: BrowserCopy, leaving = false) => {
    void sync(copy, leaving).catch((caught) => {
      if (currentCopy.current !== copy) return;
      const reason = caught instanceof Error ? caught.message : "Unable to reach the course server.";
      setSyncError(reason);
      setStorage({
        message: localRevision.current === copy.revision
          ? "Cloud save failed. A recovery copy is saved in this browser."
          : "Cloud save failed. Export your workspace before leaving this page.",
        tone: "error",
      });
      if (retryAttempt.current < 3 && !(caught instanceof ClientApiError && caught.status === 409)) {
        const delayMs = [5000, 15000, 30000][retryAttempt.current] ?? 30000;
        retryAttempt.current += 1;
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          if (currentCopy.current === copy && !readOnlyRef.current) {
            setStorage({ message: "Retrying cloud save…", tone: "busy" });
            runSyncWithRecovery(copy);
          }
        }, delayMs);
      }
    });
  }, [sync]);

  useEffect(() => {
    if (replacing.current && state !== replacing.current) return;
    replacing.current = null;
    if (!ready || loadedKey !== key || !enabled || readOnly || conflict || state === clean.current) return;
    const copy: BrowserCopy = { workspace: state, revision: crypto.randomUUID(), baseSavedAt: savedAt.current, pending: true };
    currentCopy.current = copy;
    hasUnsavedRef.current = true;
    setHasUnsavedChanges(true);
    void write(owner, copy).catch(() => undefined);
    setStorage({ message: "Saving to your Fordham course account…", tone: "busy" });
    clearTimers();
    retryAttempt.current = 0;
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null;
      runSyncWithRecovery(copy);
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
      runSyncWithRecovery(pending);
    };
    const flushKeepalive = () => {
      const pending = currentCopy.current;
      if (!pending || !hasUnsavedRef.current || conflict || readOnlyRef.current) return;
      if (syncTimer.current) {
        clearTimers();
        runSyncWithRecovery(pending, true);
      }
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
  }, [clearTimers, conflict, enabled, key, loadedKey, readOnly, ready, runSyncWithRecovery]);

  function resolveConflict(useBrowser: boolean) {
    if (!conflict || readOnly) return;
    clearTimers();
    const chosen = useBrowser ? conflict.workspace : state;
    setSyncError(null);
    if (!useBrowser) {
      clean.current = chosen;
      hasUnsavedRef.current = false;
      setHasUnsavedChanges(false);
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
    if (!hasUnsavedRef.current && clean.current === state && savedAt.current) return { savedAt: savedAt.current };
    const copy = currentCopy.current;
    if (!copy || copy.workspace !== state) throw new Error("Your workspace has changed. Check your latest work and retry.");
    setStorage({ message: "Saving to your Fordham course account…", tone: "busy" });
    try {
      const result = await sync(copy);
      if (currentCopy.current !== copy) throw new Error("Your workspace has changed. Check your latest work and retry.");
      return result;
    } catch (caught) {
      if (currentCopy.current !== copy) throw caught;
      const reason = caught instanceof Error ? caught.message : "Unable to reach the course server.";
      setSyncError(reason);
      setStorage({ message: localRevision.current === copy.revision
        ? "Cloud save failed. A recovery copy is saved in this browser."
        : "Cloud save failed. Export your workspace before leaving this page.", tone: "error" });
      throw caught;
    }
  }, [clearTimers, conflict, key, loadedKey, readOnly, ready, state, sync]);

  const retrySync = useCallback(async () => {
    if (conflict || readOnly || !ready || loadedKey !== key) return;
    retryAttempt.current = 0;
    await flushSync().catch(() => undefined);
  }, [conflict, flushSync, key, loadedKey, readOnly, ready]);

  const saveReplacement = useCallback(async (next: EHRState, scope: "assignment" | "import" | "all", message: string, assignmentId?: string) => {
    const { savedAt: baseSavedAt } = await flushSync();
    const result = await postJson<{ resetAt: string; progress: ProgressRow[] }>("/api/course/reset", {
      scope, assignmentId, workspace: next, baseSavedAt,
    });
    if (!result.resetAt || !Array.isArray(result.progress)) throw new Error("The course server did not confirm the change.");
    if (source.current.owner !== owner || readOnlyRef.current || hasUnsavedRef.current || clean.current !== state) {
      await source.current.onConflict();
      throw new Error("Your workspace changed during this request. Review your latest work before continuing.");
    }
    commitServerState(next, result.resetAt, message);
    onProgress(result.progress, next, result.resetAt);
  }, [commitServerState, flushSync, onProgress, owner, state]);

  return {
    state,
    dispatch,
    saveReplacement,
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
