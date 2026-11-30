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
  const download = vi.fn().mockResolvedValue({ data: new Blob([JSON.stringify(value)]), error: null });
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
  expect(download).toHaveBeenCalledWith("fall-2026/category-curves.json", { cacheNonce: expect.any(String) });
});

it("rejects ambiguous duplicate scores instead of publishing one arbitrarily", async () => {
  const { admin } = storage({ ...snapshot, students: [snapshot.students[0], snapshot.students[0]] });
  await expect(loadPublishedCourseScores(admin)).rejects.toThrow("Published course scores are invalid.");
});
