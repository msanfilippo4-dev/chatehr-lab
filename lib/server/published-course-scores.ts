import "server-only";
import { z } from "zod";
import type { AdminClient } from "./course-db";

const SCORE_BUCKET = "fordms-published-grades";
const SCORE_PATH = "fall-2026/category-curves.json";
const score = z.number().min(0).max(100);
const scores = z.object({
  course: z.literal("HINF6105-Fall2026"),
  asOf: z.string().datetime(),
  students: z.array(z.object({
    email: z.string().trim().toLowerCase().email().endsWith("@fordham.edu"),
    quizzes: score,
    participation: score,
    breakoutWeeks: z.array(z.number().int().positive()).optional(),
    conceptBrief: score.optional(),
    ehrGo: z.array(z.object({ submissionId: z.string().uuid(), score, feedback: z.string() }).strict()).optional(),
  }).strict()),
}).strict().refine(({ students }) => new Set(students.map(({ email }) => email)).size === students.length);

export type PublishedCourseScores = Pick<z.infer<typeof scores>["students"][number], "quizzes" | "participation" | "ehrGo" | "breakoutWeeks" | "conceptBrief"> & { asOf: string };

/** The caller has already verified the course session. Student requests return only their own scores. */
export async function loadPublishedCourseScores(admin: AdminClient, email?: string): Promise<Map<string, PublishedCourseScores>> {
  const { data, error } = await admin.storage.from(SCORE_BUCKET).download(SCORE_PATH, { cacheNonce: String(Date.now()) });
  if (error && "statusCode" in error && [400, 404].includes(Number(error.statusCode))) return new Map();
  if (error || !data) throw new Error("Published course scores could not be read.");

  const parsed = await data.text().then((text) => scores.safeParse(JSON.parse(text))).catch(() => null);
  if (!parsed?.success) throw new Error("Published course scores are invalid.");
  const { students, asOf } = parsed.data;
  const visible = email ? students.filter((student) => student.email === email) : students;
  return new Map(visible.map(({ email, ...values }) => [email, { ...values, asOf }]));
}
