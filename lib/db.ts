import type { AuditEvent, EHRState, Patient } from "./types";
import { AUDIT_LIMIT } from "./types";
import { buildInitialState } from "./seed";

const DB_NAME = "fordham-ehr-practice-v3";
const STORE = "course-state";
const KEY = "active";
const LS_PREFIX = "fordms-browser-copy:";
export const EXPORT_FORMAT = "fordms-workspace-export";
export const EXPORT_FORMAT_VERSION = 4;

function storageUnavailable() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("storage") === "unavailable";
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export interface BrowserCopy {
  workspace: EHRState;
  revision: string;
  baseSavedAt: string | null;
  pending: boolean;
}

function sameOwner(state: EHRState | undefined, owner: string) {
  return !!owner && typeof state?.meta?.owner === "string" && state.meta.owner.toLowerCase() === owner.toLowerCase();
}

interface InspectedCopy { source: string; workspace: EHRState }

async function inspectIndexedCopies(owner: string): Promise<InspectedCopy[]> {
  if (typeof indexedDB === "undefined" || storageUnavailable()) throw new Error("IndexedDB is unavailable");
  // Some WebKit versions leave a database entry behind even if its initial
  // upgrade is aborted. Check the catalog first on browsers that support it.
  if (typeof indexedDB.databases === "function") {
    const databases = await indexedDB.databases().catch(() => null);
    if (databases && !databases.some(entry => entry.name === DB_NAME)) return [];
  }
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME);
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction!.abort(); // Opening a nonexistent database would otherwise create it.
    };
    request.onerror = () => missing ? resolve(null) : reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  if (!db) return [];
  try {
    if (!db.objectStoreNames.contains(STORE)) return [];
    return await new Promise<InspectedCopy[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const account = store.get(owner);
      const legacy = store.get(KEY);
      tx.oncomplete = () => resolve([
        { source: "Account copy", workspace: account.result?.workspace },
        { source: "Earlier browser copy", workspace: legacy.result },
      ].filter(copy => sameOwner(copy.workspace, owner)));
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Inspect all known browser copies without upgrading, hydrating or writing any of them. */
export async function inspectBrowserCopies(owner: string) {
  let issue = false;
  const copies = await inspectIndexedCopies(owner).catch(() => { issue = true; return [] as InspectedCopy[]; });
  try {
    const saved = window.localStorage.getItem("fordms-browser-copy:" + owner.toLowerCase());
    const workspace = saved && JSON.parse(saved)?.workspace;
    if (sameOwner(workspace, owner)) copies.push({ source: "Fallback browser copy", workspace });
  } catch { issue = true; }
  return { copies, issue };
}

function readLocalStorageCopy(owner: string): BrowserCopy | null {
  if (typeof window === "undefined" || storageUnavailable()) return null;
  try {
    const raw = window.localStorage.getItem(`${LS_PREFIX}${owner.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrowserCopy>;
    if (!sameOwner(parsed.workspace, owner)) return null;
    return {
      workspace: normalizeState(parsed.workspace, owner),
      revision: typeof parsed.revision === "string" ? parsed.revision : "fallback",
      baseSavedAt: typeof parsed.baseSavedAt === "string" ? parsed.baseSavedAt : null,
      pending: parsed.pending !== false,
    };
  } catch {
    return null;
  }
}

function writeLocalStorageCopy(owner: string, copy: BrowserCopy, acknowledge: boolean): boolean {
  if (typeof window === "undefined" || storageUnavailable()) return false;
  try {
    const key = `${LS_PREFIX}${owner.toLowerCase()}`;
    if (acknowledge) {
      const existing = readLocalStorageCopy(owner);
      if (existing && existing.revision !== copy.revision) return true;
    }
    window.localStorage.setItem(key, JSON.stringify(copy));
    return true;
  } catch {
    return false;
  }
}

export async function loadBrowserCopy(owner: string): Promise<BrowserCopy | null> {
  if (storageUnavailable()) throw new Error("IndexedDB is unavailable");
  if (typeof indexedDB === "undefined") return readLocalStorageCopy(owner);
  try {
    const db = await open();
    try {
      const idbCopy = await new Promise<BrowserCopy | null>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const store = tx.objectStore(STORE);
        const account = store.get(owner);
        const legacy = store.get(KEY);
        tx.oncomplete = () => {
          try {
            if (sameOwner(account.result?.workspace, owner)) {
              resolve({ ...account.result, workspace: normalizeState(account.result.workspace) });
            } else if (sameOwner(legacy.result, owner)) {
              resolve({ workspace: normalizeState(legacy.result), revision: "legacy", baseSavedAt: null, pending: true });
            } else resolve(null);
          } catch (error) { reject(error); }
        };
        tx.onabort = () => reject(tx.error);
      });
      return idbCopy ?? readLocalStorageCopy(owner);
    } finally { db.close(); }
  } catch {
    const fallback = readLocalStorageCopy(owner);
    if (fallback) return fallback;
    throw new Error("IndexedDB is unavailable");
  }
}

// Update the acknowledgement only for the exact local revision that finished syncing.
export async function writeBrowserCopy(owner: string, copy: BrowserCopy, acknowledge = false) {
  if (storageUnavailable()) throw new Error("IndexedDB is unavailable");
  if (typeof indexedDB === "undefined") {
    if (!writeLocalStorageCopy(owner, copy, acknowledge)) throw new Error("Browser storage is unavailable");
    return;
  }
  try {
    const db = await open();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        if (acknowledge) {
          const request = store.get(owner);
          request.onsuccess = () => {
            if (request.result?.revision === copy.revision) store.put(copy, owner);
          };
        } else store.put(copy, owner);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      // Mirror lightweight acknowledgement/backup best-effort; never fail if localStorage quota is full.
      writeLocalStorageCopy(owner, copy, acknowledge);
    } finally { db.close(); }
  } catch (error) {
    if (writeLocalStorageCopy(owner, copy, acknowledge)) return;
    throw error;
  }
}

// Postgres JSONB may reorder object keys between a save and a readback.
function canonicalWorkspace(state: EHRState) {
  return JSON.stringify(state, (_key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

export function sameWorkspace(a: EHRState, b: EHRState) {
  return canonicalWorkspace(a) === canonicalWorkspace(b);
}

export function recoveryChoice(copy: BrowserCopy | null, cloud: EHRState | null | undefined, savedAt: string | null, resetAt: string | null) {
  if (!copy) return "cloud";
  if (!cloud) return "browser";
  if (!copy.pending || sameWorkspace(copy.workspace, normalizeState(cloud))) return "cloud";
  if (copy.revision !== "legacy" && copy.baseSavedAt && savedAt &&
      Date.parse(copy.baseSavedAt) === Date.parse(savedAt)) return "browser";
  const newest = copy.workspace.audit[0];
  const head = cloud.audit[0];
  // Old clients stored no sync status. Recognize their unsent events when they extend the saved history.
  if (copy.revision === "legacy") {
    if (newest && head && newest.id !== head.id && copy.workspace.audit.some(event => event.id === head.id) &&
        newest.timestamp > head.timestamp && (!resetAt || Date.parse(newest.timestamp) > Date.parse(resetAt))) return "browser";
    const hasDifferentDraft = Object.entries(copy.workspace.assignmentDrafts ?? {}).some(
      ([assignment, text]) => text && text !== cloud.assignmentDrafts?.[assignment],
    );
    if (!hasDifferentDraft && newest?.id !== head?.id && newest && cloud.audit.some(event => event.id === newest.id)) return "cloud";
  }
  return "choose";
}

export interface WorkspaceDiffSummary {
  browserActions: number;
  cloudActions: number;
  browserLatestAt: string | null;
  cloudLatestAt: string | null;
  drafts: { assignmentId: string; browserChars: number; cloudChars: number }[];
}

export function summarizeWorkspaceDiff(browser: EHRState, cloud: EHRState): WorkspaceDiffSummary {
  const assignmentIds = [...new Set([
    ...Object.keys(browser.assignmentDrafts ?? {}),
    ...Object.keys(cloud.assignmentDrafts ?? {}),
  ])].sort();
  const drafts = assignmentIds
    .map((assignmentId) => ({
      assignmentId,
      browserChars: browser.assignmentDrafts?.[assignmentId]?.length ?? 0,
      cloudChars: cloud.assignmentDrafts?.[assignmentId]?.length ?? 0,
    }))
    .filter((row) => row.browserChars > 0 || row.cloudChars > 0);
  return {
    browserActions: browser.audit.length,
    cloudActions: cloud.audit.length,
    browserLatestAt: browser.audit[0]?.timestamp ?? null,
    cloudLatestAt: cloud.audit[0]?.timestamp ?? null,
    drafts,
  };
}

export async function clearLocalState(): Promise<void> {
  if (typeof window !== "undefined" && !storageUnavailable()) {
    try {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith(LS_PREFIX)) window.localStorage.removeItem(key);
      }
    } catch { /* ignore storage errors */ }
  }
  if (typeof indexedDB === "undefined" || storageUnavailable()) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

type LooseState = Partial<EHRState> & { version?: number; exercises?: unknown };

/** Placeholder addresses produced by the v1–v3 formula seed. */
const LEGACY_ADDRESS = /^\d+ Example Avenue, New York, NY 100\d\d$/;
/** Identity fields that FORDMS-A1 (duplicate detection, MPI signals) depends on. */
const A1_IDENTITY_PATIENTS = new Set(["PT-001", "PT-012"]);

/**
 * Upgrade one seeded patient from a v1–v3 workspace to the v4 hand-authored chart.
 * The learner cannot edit problems, medications, allergies, vitals, or results, so those
 * lists are still the old formula seed and are replaced. Identity (id, MRN, name, DOB,
 * phone, and the PT-001/PT-012 addresses), proxy settings, learner notes, and any
 * registration data are kept. Seeded prior notes are added ahead of learner notes.
 */
export function upgradeSeedPatient(existing: Patient, seed: Patient): Patient {
  const learnerNotes = existing.notes ?? [];
  const noteIds = new Set(learnerNotes.map((note) => note.id));
  const seededNotes = seed.notes.filter((note) => !noteIds.has(note.id));
  const keepAddress = A1_IDENTITY_PATIENTS.has(existing.id) || !LEGACY_ADDRESS.test(existing.address ?? "");
  return {
    ...seed,
    id: existing.id,
    mrn: existing.mrn,
    name: existing.name,
    dob: existing.dob,
    phone: existing.phone ?? seed.phone,
    address: keepAddress ? existing.address : seed.address,
    duplicateCandidate: existing.duplicateCandidate ?? seed.duplicateCandidate,
    proxyAccess: existing.proxyAccess ?? seed.proxyAccess,
    registeredAt: existing.registeredAt,
    notes: [...seededNotes, ...learnerNotes],
  };
}

function mergeById<T extends { id: string }>(current: T[] | undefined, seed: T[]): T[] {
  if (!Array.isArray(current)) return seed;
  const ids = new Set(current.map((item) => item.id));
  return [...current, ...seed.filter((item) => !ids.has(item.id))];
}

/**
 * Upgrade any stored workspace (schema version 1–4) to the current version 4 shape.
 *
 * The v3 → v4 step is non-destructive: every existing collection, audit event, and id is
 * kept; seeded charts gain the v4 clinical detail; new seed rows (messages, tasks,
 * appointments) are appended only when their ids are absent; and the v4 slices (eMAR,
 * flowsheets, In Basket, claims, tickets) are added from the seed when missing.
 * Unknown versions are rejected.
 */
export function normalizeState(value: unknown, owner?: string): EHRState {
  if (!value || typeof value !== "object") throw new Error("Invalid workspace");
  const raw = value as LooseState;
  if (![1, 2, 3, 4].includes(raw.version ?? 0) || !Array.isArray(raw.patients) || raw.patients.length === 0) {
    throw new Error("Unsupported workspace version");
  }
  const base = buildInitialState();
  const audit: AuditEvent[] = Array.isArray(raw.audit)
    ? raw.audit
      .filter((event): event is AuditEvent => Boolean(event && typeof event === "object" && typeof (event as AuditEvent).id === "string" && typeof (event as AuditEvent).action === "string"))
      .slice(0, AUDIT_LIMIT)
      .map((event) => ({
        ...event,
        id: String(event.id).slice(0, 64),
        actor: String(event.actor ?? "").slice(0, 80),
        action: String(event.action).slice(0, 80),
        patientId: event.patientId ? String(event.patientId).slice(0, 40) : undefined,
        detail: String(event.detail ?? ""),
        context: event.context ? String(event.context).slice(0, 200) : undefined,
      }))
    : [];
  const meta = { ...base.meta, ...(raw.meta ?? {}) };
  if (owner) meta.owner = owner;
  const upgrading = (raw.version ?? 0) < 4;
  const seedById = new Map(base.patients.map((patient) => [patient.id, patient]));
  const patients = upgrading
    ? raw.patients.map((patient) => {
        const seed = seedById.get(patient.id);
        return seed ? upgradeSeedPatient(patient, seed) : patient;
      })
    : raw.patients;
  return {
    version: 4,
    meta,
    appointments: upgrading ? mergeById(raw.appointments, base.appointments) : raw.appointments ?? base.appointments,
    patients,
    orders: raw.orders ?? [],
    tasks: upgrading ? mergeById(raw.tasks, base.tasks) : raw.tasks ?? base.tasks,
    messages: upgrading ? mergeById(raw.messages, base.messages) : raw.messages ?? base.messages,
    audit,
    exchanges: raw.exchanges ?? base.exchanges,
    identityReviews: raw.identityReviews ?? base.identityReviews,
    queryRuns: raw.queryRuns ?? [],
    savedQueries: raw.savedQueries ?? [],
    implementation: raw.implementation ?? base.implementation,
    registrations: raw.registrations ?? [],
    eligibilityChecks: raw.eligibilityChecks ?? [],
    referrals: raw.referrals ?? [],
    waitlist: raw.waitlist ?? [],
    aiReviews: raw.aiReviews ?? [],
    marOrders: raw.marOrders ?? base.marOrders,
    marAdministrations: raw.marAdministrations ?? base.marAdministrations,
    marScans: raw.marScans ?? [],
    flowsheets: raw.flowsheets ?? base.flowsheets,
    inBasket: raw.inBasket ?? base.inBasket,
    claims: raw.claims ?? base.claims,
    tickets: raw.tickets ?? base.tickets,
    assignmentDrafts: raw.assignmentDrafts ?? {},
    ...(raw.aiReviewDraft ? { aiReviewDraft: raw.aiReviewDraft } : {}),
    ...(raw.goLiveDraft ? { goLiveDraft: raw.goLiveDraft } : {}),
    ...(raw.noteDrafts ? { noteDrafts: raw.noteDrafts } : {}),
    ...(raw.inBasketDrafts ? { inBasketDrafts: raw.inBasketDrafts } : {}),
  };
}

export interface ExportEnvelope {
  format: typeof EXPORT_FORMAT;
  formatVersion: number;
  exportedAt: string;
  exportedBy: string;
  workspace: EHRState;
}

export function exportEnvelope(state: EHRState, exportedBy: string): ExportEnvelope {
  return { format: EXPORT_FORMAT, formatVersion: EXPORT_FORMAT_VERSION, exportedAt: new Date().toISOString(), exportedBy, workspace: state };
}

/**
 * Parse an exported file (or a bare workspace) and mark every audit event
 * that lacks provenance as imported. Imported evidence is shown separately
 * and never outranks evidence earned in the current workspace.
 */
export function importEnvelope(text: string, owner: string): { state: EHRState; exportedAt?: string; exportedBy?: string; eventCount: number } {
  const parsed = JSON.parse(text) as Partial<ExportEnvelope> & LooseState;
  const candidate = parsed.format === EXPORT_FORMAT && parsed.workspace ? parsed.workspace : parsed;
  const state = normalizeState(candidate, owner);
  const audit = state.audit.map((event) => ({ ...event, provenance: "imported" as const }));
  return {
    state: { ...state, audit, meta: { ...state.meta, owner, lastImportAt: new Date().toISOString() } },
    exportedAt: parsed.format === EXPORT_FORMAT ? parsed.exportedAt : undefined,
    exportedBy: parsed.format === EXPORT_FORMAT ? parsed.exportedBy : undefined,
    eventCount: audit.length,
  };
}
