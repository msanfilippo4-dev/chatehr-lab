import { ApiError } from "./errors";
import { sameWorkspace } from "../db";
import type { EHRState } from "../types";
import type { AdminClient } from "./course-db";

export type SnapshotReason = "scoped_reset" | "full_reset" | "instructor_reset" | "import" | "pre_submit";

export async function snapshotWorkspace(admin: AdminClient, email: string, reason: SnapshotReason, createdBy: string, assignmentId: string | null = null, workspace?: unknown) {
  let payload = workspace;
  if (payload === undefined) {
    const { data, error } = await admin.from("ehr_user_workspaces").select("workspace").eq("email", email).maybeSingle();
    if (error) throw error;
    payload = data?.workspace ?? null;
  }
  if (!payload) return null;
  const { data, error } = await admin.from("ehr_workspace_snapshots").insert({ email, reason, assignment_id: assignmentId, workspace: payload, created_by: createdBy }).select("id,created_at").maybeSingle();
  if (error) {
    console.error("[fordms] snapshot not recorded", error.message);
    return null;
  }
  return data;
}

export function workspaceConflict() {
  return new ApiError(409, "Your course workspace has changed. Download a backup before reloading to compare the two copies.", "WORKSPACE_CONFLICT");
}

/** Compare and write in one database statement. A new tab must never upsert over another tab's first save. */
export async function saveWorkspace(
  admin: AdminClient, email: string, workspace: EHRState, baseSavedAt: string | null | undefined,
  replacement?: { reset_markers: Record<string, string>; last_reset_at?: string; last_import_at?: string },
) {
  const updatedAt = new Date(Math.max(Date.now(), baseSavedAt ? Date.parse(baseSavedAt) + 1 : 0)).toISOString();
  const values = { workspace, schema_version: 4, updated_at: updatedAt, ...replacement };
  const table = admin.from("ehr_user_workspaces");
  const result = baseSavedAt
    ? await table.update(values).eq("email", email).eq("updated_at", baseSavedAt).select("updated_at")
    : await table.insert({ email, ...values }).select("updated_at");
  if (result.error && result.error.code !== "23505") throw result.error;
  if (result.data?.[0]?.updated_at) return result.data[0].updated_at as string;

  // A lost response can leave a successful write looking like a conflict. Retry
  // the evidence/progress steps without changing the version of identical work.
  if (!replacement) {
    const { data, error } = await admin.from("ehr_user_workspaces").select("workspace,updated_at").eq("email", email).maybeSingle();
    if (error) throw error;
    if (data?.workspace && sameWorkspace(workspace, data.workspace)) return data.updated_at as string;
  }
  throw workspaceConflict();
}

/** A replacement requires a durable snapshot. Markers and the workspace change together. */
export async function replaceWorkspace(
  admin: AdminClient, email: string, next: EHRState, previous: { workspace: EHRState; updated_at: string; reset_markers: Record<string, string> | null },
  reason: Exclude<SnapshotReason, "pre_submit">, actor: string, assignmentId: string | null,
) {
  const snapshot = await snapshotWorkspace(admin, email, reason, actor, assignmentId, previous.workspace);
  if (!snapshot?.id) throw new ApiError(503, "We could not back up your workspace. No replacement was made. Please try again.", "BACKUP_FAILED");
  const at = new Date().toISOString();
  const markers = previous.reset_markers ?? {};
  return saveWorkspace(admin, email, next, previous.updated_at, reason === "import"
    ? { reset_markers: markers, last_import_at: at }
    : { reset_markers: { ...markers, [assignmentId ?? "*"]: at }, last_reset_at: at });
}
