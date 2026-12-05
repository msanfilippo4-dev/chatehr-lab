import { expect, it } from "vitest";
import { buildInitialState } from "@/lib/seed";
import { recoveryChoice, type BrowserCopy } from "@/lib/db";
import { SyncBodySchema } from "@/lib/schemas/api";
import { toEventRows } from "@/lib/server/progress";

const owner = "learner@fordham.edu";
const cloud = buildInitialState(undefined, owner);
const at = "2026-12-05T00:00:00.000Z";
const detail = "Implementation safeguards and evidence. ".repeat(60);
const event = { id: "go-live", timestamp: at, actor: "learner", action: "Record recommendation", detail };
const workspace = { ...cloud, audit: [event, ...cloud.audit], assignmentDrafts: { "FORDMS-A4": "Recovered analysis" } };
const copy: BrowserCopy = { workspace, revision: "local", baseSavedAt: at, pending: true };

it("retains the full A4 rationale in the cloud workspace and mirrored evidence", () => {
  const data = SyncBodySchema.parse({ workspace });
  expect(data.workspace.audit[0].detail).toBe(detail);
  expect(toEventRows(owner, workspace.audit, at)[0].detail).toBe(detail);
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
