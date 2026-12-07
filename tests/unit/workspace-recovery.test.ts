import { expect, it } from "vitest";
import { defaultAssignments } from "@/lib/assignments";
import { buildInitialState } from "@/lib/seed";
import { normalizeState, recoveryChoice, summarizeWorkspaceDiff, type BrowserCopy } from "@/lib/db";
import { SyncBodySchema } from "@/lib/schemas/api";
import { withSyllabusWeights } from "@/lib/server/config";
import { toEventRows } from "@/lib/server/progress";
import { ehrReducer } from "@/lib/store/reducer";
import { scopedReset } from "@/lib/store/reset";

const owner = "learner@fordham.edu";
const cloud = buildInitialState(undefined, owner);
const at = "2026-12-05T00:00:00.000Z";
const detail = "Implementation safeguards and evidence. ".repeat(60);
const event = { id: "go-live", timestamp: at, actor: "learner", action: "Record recommendation", detail };
const workspace = { ...cloud, audit: [event, ...cloud.audit], assignmentDrafts: { "FORDMS-A4": "Recovered analysis" } };
const copy: BrowserCopy = { workspace, revision: "local", baseSavedAt: at, pending: true };
const meta = { at, actor: owner, role: "Analyst" as const, makeId: (prefix: string) => `${prefix}-test` };

it("retains the full A4 rationale in the cloud workspace and mirrored evidence", () => {
  const data = SyncBodySchema.parse({ workspace });
  expect(data.workspace.audit[0].detail).toBe(detail);
  expect(toEventRows(owner, workspace.audit, at)[0].detail).toBe(detail);
});

it("safely clamps long audit context/actor fields so sync never fails validation", () => {
  const longName = "Population query ".repeat(25);
  const next = ehrReducer(cloud, { type: "validateQuery", name: longName, rowCount: 3, note: "Verified denominator." }, meta);
  expect(next.audit[0].context?.length).toBeLessThanOrEqual(200);
  const parsed = SyncBodySchema.parse({ workspace: { ...next, audit: [{ ...next.audit[0], context: longName, actor: "A".repeat(120) }] } });
  expect(parsed.workspace.audit[0].context?.length).toBe(200);
  expect(parsed.workspace.audit[0].actor.length).toBe(80);
});

it("persists A4 and A2 in-progress drafts across normalizeState and clears them on completion or scoped reset", () => {
  let state = buildInitialState(undefined, owner);
  state = ehrReducer(state, {
    type: "draftAIReview",
    draft: { classifications: { "S1": { sentenceId: "S1", label: "Supported", citation: "S1" } }, disposition: "Reject and redraft from the source", note: "Amoxicillin conflict" },
  }, meta);
  state = ehrReducer(state, {
    type: "draftGoLive",
    draft: { recommendation: "Conditional go", fields: { owner: "CNIO", condition: "Retest", outcome: "", balancing: "", monitoring: "", rollback: "" } },
  }, meta);
  state = ehrReducer(state, {
    type: "draftEncounterNote",
    patientId: "PT-001",
    draft: { subjective: "Right shoulder pain", objective: "Tenderness", assessment: "Strain", plan: "Rest" },
  }, meta);
  state = ehrReducer(state, {
    type: "draftInBasket",
    itemId: "IB-005",
    draft: { outcome: "Discard and route to clinician", reply: "", issues: ["Unsafe or incorrect clinical advice"] },
  }, meta);

  const restored = normalizeState(JSON.parse(JSON.stringify(state)), owner);
  expect(restored.aiReviewDraft?.classifications["S1"]?.label).toBe("Supported");
  expect(restored.goLiveDraft?.fields.owner).toBe("CNIO");
  expect(restored.noteDrafts?.["PT-001"]?.subjective).toBe("Right shoulder pain");
  expect(restored.inBasketDrafts?.["IB-005"]?.outcome).toBe("Discard and route to clinician");

  const afterGoLive = ehrReducer(restored, { type: "recordGoLive", recommendation: "Conditional go", note: "Full note" }, meta);
  expect(afterGoLive.goLiveDraft).toBeUndefined();

  const a4 = defaultAssignments.find((item) => item.id === "FORDMS-A4")!;
  const resetA4 = scopedReset(restored, a4, owner, at);
  expect(resetA4.aiReviewDraft).toBeUndefined();
  expect(resetA4.goLiveDraft).toBeUndefined();
  expect(resetA4.noteDrafts?.["PT-001"]?.subjective).toBe("Right shoulder pain");
});

it("summarizes workspace conflicts across all assignments", () => {
  const browser = { ...workspace, assignmentDrafts: { "FORDMS-A3": "A3 draft text", "FORDMS-A4": "A4 draft" } };
  const diff = summarizeWorkspaceDiff(browser, cloud);
  expect(diff.browserActions).toBe(cloud.audit.length + 1);
  expect(diff.drafts).toEqual([
    { assignmentId: "FORDMS-A3", browserChars: 13, cloudChars: 0 },
    { assignmentId: "FORDMS-A4", browserChars: 8, cloudChars: 0 },
  ]);
});

it("normalizes syllabus assignment weights across older published configs", () => {
  const skewed = defaultAssignments.map((item, idx) => ({ ...item, weightPercent: idx === 0 ? 10 : 2 }));
  expect(withSyllabusWeights(skewed).map((item) => item.weightPercent)).toEqual(defaultAssignments.map((item) => item.weightPercent));
});

it("restores a pending copy against its cloud baseline, including edits to a draft only", () => {
  expect(recoveryChoice(copy, cloud, at, null)).toBe("browser");
  expect(recoveryChoice({ ...copy, workspace: { ...workspace, audit: cloud.audit } }, cloud, at, null)).toBe("browser");
  expect(recoveryChoice({ ...copy, pending: false }, cloud, at, null)).toBe("cloud");
  expect(recoveryChoice(copy, cloud, "2026-12-06T00:00:00Z", null)).toBe("choose");
});

it("recovers legacy unsynced events extending cloud history and respects later resets", () => {
  const base = { ...event, id: "earlier", timestamp: "2026-12-04T00:00:00Z" };
  const old = { ...copy, revision: "legacy", workspace: { ...workspace, audit: [event, base] } };
  const oldCloud = { ...cloud, audit: [base] };
  expect(recoveryChoice(old, oldCloud, at, null)).toBe("browser");
  expect(recoveryChoice(old, oldCloud, at, "2026-12-06T00:00:00Z")).toBe("choose");
});
