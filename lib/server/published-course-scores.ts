import "server-only";
import { z } from "zod";
import { defaultAssignments } from "../assignments";
import type { AdminClient } from "./course-db";

const SCORE_BUCKET = "fordms-published-grades";
const SCORE_PATH = "fall-2026/course-grades.json";
const PREVIOUS_PATH = "fall-2026/category-curves.json";
const score = z.number().min(0).max(100);
const feedback = z.string().trim().min(1);
const assignmentId = z.enum(["FORDMS-A1", "FORDMS-A2", "FORDMS-A3", "FORDMS-A4"]);

// Instructor decisions for work without a FordMS receipt. A missing item has
// no rubric, and only a complete, valid rubric can supply an alternate grade.
const labDecision = z.discriminatedUnion("source", [
  z.object({ assignmentId, source: z.literal("missing") }).strict(),
  z.object({
    assignmentId, source: z.enum(["email", "recovered"]),
    points: z.array(score), feedback,
  }).strict(),
]).refine((item) => {
  if (item.source === "missing") return true;
  const rubric = defaultAssignments.find((assignment) => assignment.id === item.assignmentId)?.rubric;
  return !!rubric && item.points.length === rubric.length && item.points.every((value, i) => value <= rubric[i].points);
});

const studentScores = z.object({
  email: z.string().trim().toLowerCase().email().endsWith("@fordham.edu"),
  quizzes: score,
  participation: score,
  pollResponses: z.number().int().nonnegative().optional(),
  breakoutWeeks: z.array(z.number().int().positive()).optional(),
  conceptBrief: score.optional(),
  ehrGo: z.array(z.object({ submissionId: z.string().uuid(), score, feedback: z.string() }).strict()).optional(),
  missingEhrGo3: z.literal(true).optional(),
  aiFinal: z.object({ score, feedback }).strict().optional(),
  crescentPaper: z.object({ points: z.number().min(0).max(75), feedback }).strict().optional(),
  labDecisions: z.array(labDecision).refine((items) => new Set(items.map((item) => item.assignmentId)).size === items.length).optional(),
}).strict();
const scores = z.object({
  course: z.literal("HINF6105-Fall2026"),
  asOf: z.string().datetime(),
  students: z.array(studentScores),
}).strict().refine(({ students }) => new Set(students.map(({ email }) => email)).size === students.length);

export type PublishedCourseScores = Omit<z.infer<typeof studentScores>, "email"> & { asOf: string };

/** The caller has already verified the course session. Student requests return only their own scores. */
export async function loadPublishedCourseScores(admin: AdminClient, email?: string): Promise<Map<string, PublishedCourseScores>> {
  const bucket = admin.storage.from(SCORE_BUCKET);
  for (const path of [SCORE_PATH, PREVIOUS_PATH]) {
    const { data, error } = await bucket.download(path, { cacheNonce: String(Date.now()) });
    if (error && "statusCode" in error && [400, 404].includes(Number(error.statusCode))) continue;
    if (error || !data) throw new Error("Published course scores could not be read.");

    const parsed = await data.text().then((text) => scores.safeParse(JSON.parse(text))).catch(() => null);
    if (!parsed?.success) throw new Error("Published course scores are invalid.");
    const { students, asOf } = parsed.data;
    const visible = email === undefined ? students : students.filter((student) => student.email === email.trim().toLowerCase());
    return new Map(visible.map(({ email, ...values }) => [email, { ...values, asOf }]));
  }
  return new Map();
}
