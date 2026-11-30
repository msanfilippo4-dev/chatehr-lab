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
  breakoutSaves: number | null;
}

function unavailable(source: string) {
  return (error: unknown) => {
    console.error(`[fordms] course grade overview ${source} unavailable`, error);
    return null;
  };
}

async function participationFor(admin: AdminClient, email?: string) {
  let responses = admin.from("ehr_live_poll_responses").select("session_id,poll_id,email");
  let breakouts = admin.from("ehr_breakout_submissions").select("week,room,editors");
  if (email) {
    responses = responses.eq("email", email);
    breakouts = breakouts.contains("editors", [email]);
  }
  const pollResults = new Map<string, number>();
  const breakoutResults = new Map<string, number>();
  const [pollRows, breakoutRows] = await Promise.all([
    (async () => {
      for (let from = 0; ; from += 500) {
        const { data, error } = await responses.order("session_id").order("poll_id").order("email").range(from, from + 499);
        if (error) throw error;
        for (const row of data) pollResults.set(row.email, (pollResults.get(row.email) ?? 0) + 1);
        if (data.length < 500) return pollResults;
      }
    })().catch(unavailable("live responses")),
    (async () => {
      for (let from = 0; ; from += 500) {
        const { data, error } = await breakouts.order("week").order("room").range(from, from + 499);
        if (error) throw error;
        for (const row of data) for (const editor of new Set<string>(row.editors)) breakoutResults.set(editor, (breakoutResults.get(editor) ?? 0) + 1);
        if (data.length < 500) return breakoutResults;
      }
    })().catch(unavailable("breakout submissions")),
  ]);
  return (student: string): Participation => ({
    responses: pollRows ? pollRows.get(student) ?? 0 : null,
    breakoutSaves: breakoutRows ? breakoutRows.get(student) ?? 0 : null,
  });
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
  const applied: GradeComponent[] = activities.map((activity) => {
    const latest = ehrGo?.find((receipt) => receipt.activityId === activity.id);
    const grade = latest && published?.ehrGo?.find((item) => item.submissionId === latest.id);
    const status = grade ? `Answer sheet received · Graded · ${grade.feedback}`
      : ehrGo == null ? "Receipts unavailable" : latest ? "Answer sheet received · awaiting score" : "No FordMS answer sheet";
    return {
      label: `EHR Go ${activity.id === "74" ? "Activity 1" : "Activity 3"} · ${activity.title}`,
      weight: weight.ehrGo / activities.length,
      score: grade?.score ?? null,
      status,
    };
  });
  const finalizedQuizCount = quiz?.weeks.filter(({ best }) => best != null).length ?? 0;
  const quizStatus = quiz == null ? "Quiz records unavailable" : finalizedQuizCount
    ? `${finalizedQuizCount}/${quiz.weeks.length} submitted${quiz.droppedWeek == null ? "" : ` · Week ${quiz.droppedWeek} dropped`}`
    : "No finalized quiz attempt";
  const quizComponent = {
    label: "Graded quizzes", weight: weight.quizzes,
    score: published?.quizzes ?? (finalizedQuizCount ? quiz?.score ?? null : null),
    status: published ? "Published curve" : quizStatus,
  };
  const participationComponent = {
    label: "Participation and breakouts", weight: weight.participation,
    score: published?.participation ?? null,
    status: published ? "Published curve · 75% polls / 25% breakouts" : "Instructor score pending",
  };
  const outside: GradeComponent[] = [
    { label: "AI project concept brief", weight: weight.aiBrief, score: null, status: "Score not recorded in FordMS" },
    { label: "AI project final package and demonstration", weight: weight.aiFinal, score: null, status: "Score not recorded in FordMS" },
    { label: "Crescent Health paper", weight: weight.crescentPaper, score: null, status: "Score not recorded in FordMS" },
    { label: "Crescent Health presentation", weight: weight.crescentPresentation, score: null, status: "Score not recorded in FordMS" },
  ];
  const components = [...fordms, ...applied, quizComponent, participationComponent, ...outside];
  return {
    email, name, components, fordms, applied, quiz: quizComponent, participation, publishedAsOf: published?.asOf ?? null,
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
    loadPublishedCourseScores(admin, staff ? undefined : user.email),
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
