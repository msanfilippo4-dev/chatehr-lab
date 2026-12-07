import "server-only";
import { defaultAssignments } from "../assignments";
import type { CourseAssignment } from "../config/types";
import { COURSE_GRADE_WEIGHTS as weight, gradeToDate, type GradeComponent } from "../course-grades";
import type { EhrgoSubmission } from "../ehrgo-materials";
import { loadEffectiveAssignments } from "./config";
import { createCourseAdminClient, type AdminClient } from "./course-db";
import { EHRGO_ACTIVITIES } from "./ehrgo";
import { listEhrgoSubmissions } from "./ehrgo-submissions";
import { loadPublishedCourseScores, type PublishedCourseScores } from "./published-course-scores";
import { classResults, loadClassContext, loadStudentContext, studentList } from "./quiz-store";
import type { CategoryScore } from "./quizzes";
import { loadRoster } from "./roster";
import type { CourseUserContext } from "./session";

interface AssignmentResult {
  assignment_id: string;
  status: string;
  score: number | null;
  submitted_at: string | null;
}

interface Participation {
  responses: number | null;
}

function unavailable(source: string) {
  return (error: unknown) => {
    console.error(`[fordms] course grade overview ${source} unavailable`, error);
    return null;
  };
}

async function participationFor(admin: AdminClient, email?: string) {
  const normalizedTarget = email?.trim().toLowerCase();
  const totals = new Map<string, number>();
  try {
    for (let from = 0; ; from += 500) {
      let query = admin.from("ehr_live_poll_responses").select("session_id,poll_id,email");
      if (normalizedTarget) query = query.eq("email", normalizedTarget);
      const { data, error } = await query.order("session_id").order("poll_id").order("email").range(from, from + 499);
      if (error) throw error;
      for (const row of data) {
        const key = String(row.email ?? "").trim().toLowerCase();
        if (key) totals.set(key, (totals.get(key) ?? 0) + 1);
      }
      if (data.length < 500) break;
    }
    return (student: string): Participation => ({ responses: totals.get(student.trim().toLowerCase()) ?? 0 });
  } catch (error) {
    unavailable("live responses")(error);
    return (_student: string): Participation => ({ responses: null });
  }
}

function makeRecord(input: {
  email: string;
  name: string | null;
  assignments: CourseAssignment[];
  submissions: AssignmentResult[];
  quiz: CategoryScore | null;
  ehrGo: EhrgoSubmission[] | null;
  participation: Participation;
  published: PublishedCourseScores | undefined;
}) {
  const { email, name, assignments, submissions, quiz, ehrGo, participation, published } = input;
  const fordms: GradeComponent[] = assignments.map((assignment) => {
    const entry = submissions.find((item) => item.assignment_id === assignment.id);
    const score = entry?.status === "graded" && entry.score != null ? Number(entry.score) : null;
    const status = score != null ? "Graded" : entry?.status === "revision_requested" || entry?.status === "returned"
      ? "Revision requested" : entry?.submitted_at ? "Submitted · awaiting score" : assignment.releaseState === "hidden" ? "Not released" : "No FordMS submission";
    const adjusted = score != null && score < 80;
    return { label: `${assignment.id.replace(/^FORDMS-/, "")} · ${assignment.shortTitle}`, weight: assignment.weightPercent, score: adjusted ? 80 : score, status: adjusted ? `Graded · 80% floor (rubric ${score}%)` : status };
  });
  const activities = EHRGO_ACTIVITIES.filter((activity) => activity.category === "assigned");
  // The syllabus counts three EHR Go activities equally within the 12% share. Activity 2 has no FordMS receipt type yet.
  const perActivity = weight.ehrGo / 3;
  const applied: GradeComponent[] = activities.map((activity) => {
    const matching = ehrGo?.filter((receipt) => receipt.activityId === activity.id) ?? [];
    const latest = matching[0];
    // Match against all submitted receipts (newest first) so uploading a later revision does not hide an already-published score.
    const gradedReceipt = matching.find((receipt) => published?.ehrGo?.some((item) => item.submissionId === receipt.id));
    const grade = gradedReceipt ? published?.ehrGo?.find((item) => item.submissionId === gradedReceipt.id) : undefined;
    const newerRevision = Boolean(latest && gradedReceipt && latest.id !== gradedReceipt.id);
    const status = grade
      ? `Answer sheet received · Graded${newerRevision ? " (newer revision received)" : ""} · ${grade.feedback}`
      : ehrGo == null ? "Receipts unavailable" : latest ? "Answer sheet received · awaiting score" : "No FordMS answer sheet";
    return {
      label: `EHR Go ${activity.id === "74" ? "Activity 1" : "Activity 3"} · ${activity.title}`,
      weight: perActivity,
      score: grade?.score ?? null,
      status,
    };
  });
  applied.splice(1, 0, { label: "EHR Go Activity 2 · Data querying and analytics", weight: perActivity, score: null, status: "Score not recorded in FordMS" });
  const finalizedQuizCount = quiz?.weeks.filter(({ best }) => best != null).length ?? 0;
  const quizStatus = quiz == null ? "Quiz records unavailable" : finalizedQuizCount
    ? `${finalizedQuizCount}/${quiz.weeks.length} submitted${quiz.droppedWeek == null ? "" : ` · Week ${quiz.droppedWeek} dropped`}`
    : "No finalized quiz attempt";
  const quizComponent = {
    label: "Graded quizzes", weight: weight.quizzes,
    score: published?.quizzes ?? (finalizedQuizCount ? quiz?.score ?? null : null),
    status: published ? (quiz != null ? `Curved · ${quizStatus}` : "Curved") : quizStatus,
  };
  const participationComponent = {
    label: "Participation and breakouts", weight: weight.participation,
    score: published?.participation ?? null,
    status: published ? "Curved · 75% polls / 25% breakouts" : "Instructor score pending",
  };
  const outside: GradeComponent[] = [
    { label: "AI project concept brief", weight: weight.aiBrief, score: published?.conceptBrief ?? null, status: published?.conceptBrief != null ? "Graded · team submission" : "Score not recorded in FordMS" },
    { label: "AI project final package and demonstration", weight: weight.aiFinal, score: null, status: "Score not recorded in FordMS" },
    { label: "Crescent Health paper", weight: weight.crescentPaper, score: null, status: "Score not recorded in FordMS" },
    { label: "Crescent Health presentation", weight: weight.crescentPresentation, score: null, status: "Score not recorded in FordMS" },
  ];
  const components = [...fordms, ...applied, quizComponent, participationComponent, ...outside];
  return {
    email, name, components, fordms, applied, quiz: quizComponent, participation, breakoutWeeks: published?.breakoutWeeks ?? null, publishedAsOf: published?.asOf ?? null,
    quizWeeks: quiz?.weeks.map((item) => ({ ...item, dropped: item.week === quiz.droppedWeek })) ?? [],
    total: gradeToDate(components),
  };
}

export type CourseGradeRecord = ReturnType<typeof makeRecord>;

export async function loadCourseGrades(user: CourseUserContext) {
  const admin = createCourseAdminClient();
  const staff = user.role === "instructor" || user.role === "admin";
  const [{ assignments }, publishedScores] = await Promise.all([
    loadEffectiveAssignments(admin),
    loadPublishedCourseScores(admin, staff ? undefined : user.email).catch((error) => {
      unavailable("published course scores")(error);
      return new Map<string, PublishedCourseScores>();
    }),
  ]);
  // The published syllabus gives A1–A4 equal shares. Older configurations can still have their previous weights.
  const syllabusAssignments = defaultAssignments.map((item) => {
    const current = assignments.find((assignment) => assignment.id === item.id);
    return { ...(current ?? item), weightPercent: item.weightPercent };
  });
  const receipts = listEhrgoSubmissions(user, admin).catch(unavailable("EHR Go receipts"));
  const participation = participationFor(admin, staff ? undefined : user.email);
  if (staff) {
    const [roster, quizzes, ehrGo, evidence] = await Promise.all([
      loadRoster(admin, syllabusAssignments),
      loadClassContext(admin, { finalizeAttempts: false }).then(classResults).catch(unavailable("quiz results")),
      receipts, participation,
    ]);
    return roster.filter((student) => student.enrollment_status !== "dropped").map((student) => makeRecord({
      ...student, assignments: syllabusAssignments, submissions: student.cells,
      quiz: quizzes?.students.find((item) => item.email === student.email)?.category ?? null,
      ehrGo: ehrGo?.filter((item) => item.email === student.email) ?? null,
      participation: evidence(student.email),
      published: publishedScores.get(student.email),
    }));
  }
  const [record, quiz, ehrGo, evidence] = await Promise.all([
    admin.from("ehr_assignment_submissions").select("assignment_id,status,score,submitted_at").eq("email", user.email),
    loadStudentContext(admin, user.email, undefined, { finalizeAttempts: false }).then((context) => studentList(context).category).catch(unavailable("quiz results")),
    receipts, participation,
  ]);
  if (record.error) throw record.error;
  return [makeRecord({ email: user.email, name: user.name ?? null, assignments: syllabusAssignments, submissions: record.data, quiz, ehrGo, participation: evidence(user.email), published: publishedScores.get(user.email) })];
}
