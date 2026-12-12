import { describe, expect, it, vi } from "vitest";
import { assignmentWindow } from "@/lib/assignment-window";
import { defaultAssignments } from "@/lib/assignments";
import { hrefFor, parseLocation } from "@/lib/navigation";
import { buildInitialState } from "@/lib/seed";
import { replaceWorkspace, saveWorkspace } from "@/lib/server/snapshots";
import { FakeDb } from "./fake-supabase";

const owner = "e2e-version@fordham.edu";
const initial = buildInitialState(undefined, owner);
const edited = { ...initial, assignmentDrafts: { "FORDMS-A2": "Keep this assignment draft." } };
const previous = { email: owner, workspace: edited, updated_at: "2026-11-24T01:00:00Z", reset_markers: { "FORDMS-A1": "2026-09-30T00:00:00Z" } };

describe("versioned workspace writes", () => {
  it("preserves the winner of two first saves and two edits to the same revision", async () => {
    const db = new FakeDb();
    const admin = db.client();
    const first = await saveWorkspace(admin, owner, initial, null);
    await expect(saveWorkspace(admin, owner, edited, null)).rejects.toMatchObject({ status: 409 });
    const second = await saveWorkspace(admin, owner, edited, first);
    expect(second).not.toBe(first);
    await expect(saveWorkspace(admin, owner, initial, first)).rejects.toMatchObject({ code: "WORKSPACE_CONFLICT" });
    await expect(saveWorkspace(admin, owner, initial, undefined)).rejects.toMatchObject({ status: 409 });
    expect(db.rows("ehr_user_workspaces")).toMatchObject([{ workspace: edited, updated_at: second }]);
  });

  it("accepts an identical retry after a lost acknowledgement without changing the timestamp", async () => {
    const db = new FakeDb();
    db.rows("ehr_user_workspaces").push({ ...previous });
    const reordered = Object.fromEntries(Object.entries(edited).reverse()) as typeof edited;
    await expect(saveWorkspace(db.client(), owner, reordered, null)).resolves.toBe(previous.updated_at);
  });

  it("captures the previous draft and sets only the selected marker", async () => {
    const db = new FakeDb();
    db.rows("ehr_user_workspaces").push({ ...previous });
    await replaceWorkspace(db.client(), owner, initial, previous, "scoped_reset", owner, "FORDMS-A2");
    expect(db.rows("ehr_workspace_snapshots")).toMatchObject([{ email: owner, workspace: edited }]);
    expect(db.rows("ehr_user_workspaces")).toMatchObject([{ workspace: initial, reset_markers: { ...previous.reset_markers, "FORDMS-A2": expect.any(String) } }]);
  });

  it("keeps newer drafts and markers if a reset races a save", async () => {
    const db = new FakeDb();
    const newer = { ...previous, updated_at: "2026-11-24T02:00:00Z" };
    db.rows("ehr_user_workspaces").push({ ...newer });
    await expect(replaceWorkspace(db.client(), owner, initial, previous, "instructor_reset", owner, null)).rejects.toMatchObject({ status: 409 });
    expect(db.rows("ehr_user_workspaces")).toEqual([newer]);
  });

  it("refuses to replace anything if the snapshot is not confirmed", async () => {
    const db = new FakeDb();
    vi.spyOn(db, "missing").mockImplementation(table => table === "ehr_workspace_snapshots" ? { code: "503", message: "Offline" } : null);
    db.rows("ehr_user_workspaces").push({ ...previous });
    await expect(replaceWorkspace(db.client(), owner, initial, previous, "import", owner, null)).rejects.toMatchObject({ code: "BACKUP_FAILED" });
    expect(db.rows("ehr_user_workspaces")).toEqual([previous]);
  });
});

it("restores the linked guide and chart section in navigation history", () => {
  for (const target of [{ view: "Assignments", assignment: "FORDMS-A3" }, { view: "Patients", patient: "PT-002", tab: "notes" }]) {
    const url = new URL(hrefFor(target), "https://fordms.com");
    expect(parseLocation(url.pathname, url.search)).toMatchObject(target);
  }
});

it("treats a deadline and a closed submission window separately", () => {
  const item = { ...defaultAssignments[0], releaseState: "released" as const };
  const release = { assignment_id: item.id, state: item.releaseState, release_at: null, due_at: item.dueAt, close_at: null, accept_late: true };
  const late = Date.parse(item.dueAt) + 1;
  expect(assignmentWindow(item, release, late)).toMatchObject({ open: true, late: true });
  expect(assignmentWindow(item, { ...release, accept_late: false }, late)).toMatchObject({ closed: true, open: false });
  expect(assignmentWindow(item, { ...release, release_at: item.dueAt }, late - 2)).toMatchObject({ upcoming: true, open: false });
});
