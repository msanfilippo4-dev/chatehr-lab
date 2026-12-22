import { expect, it, vi } from "vitest";
import type { AdminClient } from "@/lib/server/course-db";
import { loadPublishedCourseScores } from "@/lib/server/published-course-scores";

const snapshot = {
  course: "HINF6105-Fall2026",
  asOf: "2026-11-30T03:56:58.648Z",
  students: [
    { email: "first@fordham.edu", quizzes: 100, participation: 80 },
    { email: "second@fordham.edu", quizzes: 80, participation: 100 },
  ],
};

function storage(value: unknown) {
  const download = vi.fn<() => Promise<{ data: Blob | null; error: { statusCode: number } | null }>>().mockResolvedValue({ data: new Blob([JSON.stringify(value)]), error: null });
  const from = vi.fn(() => ({ download }));
  return { admin: { storage: { from } } as unknown as AdminClient, download, from };
}

it("retrieves the private snapshot and returns only the authenticated student's scores", async () => {
  const { admin, download, from } = storage(snapshot);
  const own = await loadPublishedCourseScores(admin, "first@fordham.edu");
  expect([...own]).toEqual([["first@fordham.edu", { quizzes: 100, participation: 80, asOf: snapshot.asOf }]]);
  expect((await loadPublishedCourseScores(admin, "outside@fordham.edu")).size).toBe(0);
  expect((await loadPublishedCourseScores(admin)).size).toBe(2);
  expect(from).toHaveBeenCalledWith("fordms-published-grades");
  expect(download).toHaveBeenCalledWith("fall-2026/course-grades.json", { cacheNonce: expect.any(String) });
});

it("rejects ambiguous duplicate scores instead of publishing one arbitrarily", async () => {
  const { admin } = storage({ ...snapshot, students: [snapshot.students[0], snapshot.students[0]] });
  await expect(loadPublishedCourseScores(admin)).rejects.toThrow("Published course scores are invalid.");
});

it("can read the previous snapshot before the new one is published", async () => {
  const { admin, download } = storage(snapshot);
  download.mockResolvedValueOnce({ data: null, error: { statusCode: 404 } });
  expect((await loadPublishedCourseScores(admin)).size).toBe(2);
  expect(download).toHaveBeenLastCalledWith("fall-2026/category-curves.json", expect.anything());
});

it("keeps alternate submissions and project grades scoped to the student", async () => {
  const extra = {
    ...snapshot.students[0],
    aiFinal: { score: 95, feedback: "Scored" },
    crescentPaper: { points: 70, feedback: "Scored" },
    labDecisions: [{ assignmentId: "FORDMS-A2", source: "recovered", points: [25, 20, 20, 15, 15], feedback: "Recovered" }],
  };
  const { admin } = storage({ ...snapshot, students: [extra, snapshot.students[1]] });
  const own = await loadPublishedCourseScores(admin, " FIRST@fordham.edu ");
  expect(own.size).toBe(1);
  expect(own.get(snapshot.students[0].email)?.labDecisions).toEqual(extra.labDecisions);
  expect((await loadPublishedCourseScores(admin, "")).size).toBe(0);
  expect((await loadPublishedCourseScores(admin, snapshot.students[1].email)).get(snapshot.students[1].email)?.aiFinal).toBeUndefined();
});

it("rejects duplicate lab decisions, incomplete rubrics and out-of-range points", async () => {
  const missing = { assignmentId: "FORDMS-A4", source: "missing" };
  const alternate = { assignmentId: "FORDMS-A4", source: "email", feedback: "Email" };
  for (const fields of [
    { labDecisions: [missing, missing] },
    { labDecisions: [{ ...alternate, points: [30, 20] }] },
    { labDecisions: [{ ...alternate, points: [30, 20, 20, 20, 11] }] },
    { crescentPaper: { points: 76, feedback: "Invalid" } },
  ]) {
    const { admin } = storage({ ...snapshot, students: [{ ...snapshot.students[0], ...fields }] });
    await expect(loadPublishedCourseScores(admin)).rejects.toThrow("invalid");
  }
});
