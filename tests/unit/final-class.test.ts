import { beforeEach, describe, expect, it, vi } from "vitest";

const { staff, teams, from, files } = vi.hoisted(() => ({
  staff: vi.fn(), teams: vi.fn(), from: vi.fn(), files: new Map<string, string>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/session", () => ({ requireInstructor: staff }));
vi.mock("@/lib/server/peer-feedback", () => ({ loadTeams: teams }));
vi.mock("@/lib/server/course-db", () => ({ createCourseAdminClient: () => ({
  from,
  storage: { from: () => ({
    download: async (key: string) => files.has(key)
      ? { data: new Blob([files.get(key)!]) } : { error: { message: "Object not found", statusCode: 404 } },
    upload: async (key: string, value: string) => { files.set(key, value); return { error: null }; },
  }) },
}) }));
import { instructorRows, hasA4Receipt, recordMark } from "@/lib/server/final-class";
import { setFinalClassMark } from "@/components/finale/actions";

const members = [{ id: "one", name: "Member One", email: "one@fordham.edu" }, { id: "two", name: "Member Two", email: "two@fordham.edu" }];
const receipts = new Set<string>();
beforeEach(() => {
  files.clear(); receipts.clear(); vi.clearAllMocks();
  staff.mockResolvedValue({ email: "faculty@fordham.edu" }); teams.mockResolvedValue([{ name: "Team", members }]);
  from.mockImplementation(() => {
    const filters = new Map<string, string>();
    const query = { select: () => query, eq: (k: string, v: string) => { filters.set(k,v); return query; },
      not: () => query, maybeSingle: async () => ({ data: receipts.has(filters.get("email") + "/" + filters.get("assignment_id")) ? { id: "receipt" } : null }) };
    return query;
  });
});

describe("Final class evidence", () => {
  it("preserves independent checks on reload and permits correcting one mark", async () => {
    await Promise.all([setFinalClassMark("one", "asked", true), setFinalClassMark("one", "answered", true)]);
    expect((await instructorRows(["asked", "answered"]))[0].values).toEqual({ asked: true, answered: true });
    await recordMark("one", "asked", false);
    const rows = await instructorRows(["asked", "answered"]);
    expect(rows.map(r => r.values)).toEqual([{ asked: false, answered: true }, { asked: false, answered: false }]);
    expect(await hasA4Receipt(members[0].email)).toBe(false);
  });
  it("requires faculty on reading the roster or changing any mark", async () => {
    staff.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(instructorRows(["asked"])).rejects.toThrow("FORBIDDEN");
    await expect(setFinalClassMark("one", "a4-email", true)).rejects.toThrow("FORBIDDEN");
    expect(teams).not.toHaveBeenCalled(); expect(files.size).toBe(0);
  });
  it("persists optional channel and note metadata for Q&A tracking", async () => {
    await setFinalClassMark("one", "asked", true, { channel: "zoom", note: "Asked about amended echo" });
    await setFinalClassMark("one", "answered", true, { channel: "room", note: "Walked through fallback queue" });
    const rows = await instructorRows(["asked", "answered"]);
    expect(rows[0].values).toEqual({ asked: true, answered: true });
    expect(rows[0].details.asked).toMatchObject({ checked: true, channel: "zoom", note: "Asked about amended echo" });
    expect(rows[0].details.answered).toMatchObject({ checked: true, channel: "room", note: "Walked through fallback queue" });
  });
  it("unlocks only the submitting student's A4, including an accepted email", async () => {
    receipts.add(members[0].email + "/FORDMS-A4"); receipts.add(members[1].email + "/FORDMS-A3");
    expect(await hasA4Receipt(members[0].email)).toBe(true);
    expect(await hasA4Receipt(members[1].email)).toBe(false);
    await recordMark("two", "a4-email", true);
    expect(await hasA4Receipt(members[1].email)).toBe(true);
    await recordMark("two", "a4-email", false);
    expect(await hasA4Receipt(members[1].email)).toBe(false);
    await expect(recordMark("absent", "asked", true)).rejects.toThrow("Unknown");
  });
});
