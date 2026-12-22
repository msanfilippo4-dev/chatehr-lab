import { CourseHeader } from "@/components/shell/CourseHeader";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { percentage } from "@/lib/course-grades";
import { loadCourseGrades, type CourseGradeRecord } from "@/lib/server/course-grades";
import { requireCourseUser } from "@/lib/server/session";
import "../ehrgo/materials.css";
import "./grades.css";

export const metadata: Metadata = { title: "Grades to date | FordMS" };
export const dynamic = "force-dynamic";

function formatBreakoutWeeks(weeks: number[] | null) {
  if (weeks == null) return "Pending";
  if (!weeks.length) return "0";
  return `${weeks.length} (${weeks.map((week) => `W${week}`).join(", ")})`;
}

export default async function GradesPage() {
  const user = await requireCourseUser().catch((error: unknown) => {
    if (error instanceof Error && ["UNAUTHORIZED", "DROPPED"].includes(error.message)) redirect("/login?callbackUrl=%2Fgrades");
    throw error;
  });
  const records = await loadCourseGrades(user);
  const staff = user.role !== "student";

  return (
    <div className="materials-shell grades-page">
      <a href="#main" className="skip-link">Skip to grades</a>
      <CourseHeader current="/grades" staff={staff} />
      <main id="main" tabIndex={-1} className="materials-main">
        <div className="materials-heading">
          <p className="materials-kicker">Course standing</p>
          <h1>{staff ? "Class grades to date" : "My grades to date"}</h1>
          <p>The average includes posted grades and explicit missing-work zeros. Pending scores are excluded. Scored course weight reaches 100% when all components are graded.</p>
          <p>FordMS labs count for 18%, EHR Go activities 1 and 3 for 12%, and the Crescent Health paper for 20%. EHR Go 2 and the Crescent presentation are excluded.</p>
          <p>Once all six lab scores are recorded, the lowest percentage across both lab categories is dropped. The remaining labs in that category share its weight equally. Ties are resolved in your favor.</p>
          <p>Blackboard remains the gradebook of record.</p>
        </div>
        {staff ? <Roster records={records} /> : records[0] && <Breakdown record={records[0]} />}
      </main>
      <footer><span>Fordham HINF 6105 · Grades to date</span><span>Blackboard remains the gradebook of record</span></footer>
    </div>
  );
}

function Roster({ records }: { records: CourseGradeRecord[] }) {
  if (!records.length) return <p>No students on the course roster.</p>;

  return <>
    <div className="grades-table-wrap" role="region" aria-label="Instructor grade overview" tabIndex={0}>
      <table className="grades-table grades-roster">
        <thead><tr>
          <th scope="col">Student</th><th scope="col">Scored average</th><th scope="col">Scored course weight</th>
          <th scope="col">Dropped lab</th><th scope="col">Quizzes</th><th scope="col">FordMS submissions</th>
          <th scope="col">EHR Go receipts</th><th scope="col">Live responses</th><th scope="col">Breakout weeks credited</th>
        </tr></thead>
        <tbody>{records.map((record, index) => {
          const uploadableEhrGo = record.applied;
          return <tr key={record.email}>
            <th scope="row"><a href={`#student-${index + 1}`}>{record.name || record.email}</a></th>
            <td><strong>{average(record.total)}</strong></td><td>{percentage(record.total.scoredWeight)}</td>
            <td>{record.droppedLab?.label.split(" · ")[0] ?? "—"}</td><td>{percentage(record.quiz.score)}</td>
            <td>{record.fordms.filter((item) => (item.score != null && !item.status.startsWith("Missing")) || ["Revision requested", "Submitted · awaiting score"].includes(item.status)).length}/{record.fordms.length} received</td>
            <td>{uploadableEhrGo.some((item) => item.status === "Receipts unavailable") ? "Unavailable" : `${uploadableEhrGo.filter((item) => item.status.startsWith("Answer sheet received")).length}/${uploadableEhrGo.length}`}</td>
            <td>{record.participation.responses ?? "Unavailable"}</td><td>{formatBreakoutWeeks(record.breakoutWeeks)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className="grades-hint">Letter grades use the unrounded average and the syllabus scale.</p>
    <section className="grades-details" aria-labelledby="student-breakdowns">
      <h2 id="student-breakdowns">Student breakdowns</h2>
      {records.map((record, index) => <details key={record.email}>
        <summary>{record.name || record.email}</summary>
        <div id={`student-${index + 1}`} tabIndex={-1} className="student-detail"><Breakdown record={record} /></div>
      </details>)}
    </section>
  </>;
}

function average(total: CourseGradeRecord["total"]) {
  return total.percent == null ? "Pending" : `${percentage(total.percent)}${total.letter ? ` · ${total.letter}` : ""}`;
}

function Breakdown({ record }: { record: CourseGradeRecord }) {
  const curveDate = record.publishedAsOf && new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", dateStyle: "medium",
  }).format(new Date(record.publishedAsOf));
  return <div className="grades-breakdown">
    <div className="grades-summary">
      <div><small>Scored average</small><strong>{average(record.total)}</strong></div>
      <div><small>Scored course weight</small><strong>{percentage(record.total.scoredWeight)}</strong></div>
    </div>
    {curveDate && <p className="grades-curve-note">Scores updated {curveDate}. The 80% floor for completed labs excludes missing work.</p>}
    <div className="grades-table-wrap" role="region" aria-label="Course component breakdown" tabIndex={0}>
      <table className="grades-table">
        <thead><tr><th scope="col">Course component</th><th scope="col">Weight</th><th scope="col">Score</th><th scope="col">Status</th></tr></thead>
        <tbody>{record.components.map((item) => <tr key={item.label}>
          <th scope="row">{item.label}</th><td>{percentage(item.weight)}</td><td>{percentage(item.score)}</td><td>{item.dropped && <strong>Dropped · </strong>}{item.status}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {record.quizWeeks.length > 0 && <details className="grades-quiz-details">
      <summary>{curveDate ? "Raw weekly quiz scores" : "Graded quiz scores"}</summary>
      <ul>{record.quizWeeks.map((quiz) => <li key={quiz.week}>Week {quiz.week} · {quiz.best != null ? percentage(quiz.best) : quiz.included ? "No finalized attempt (0%)" : "No finalized attempt"}{quiz.dropped ? " · Dropped" : ""}</li>)}</ul>
      <p className="grades-hint">The highest finalized attempt per week counts. Past quiz windows without a finalized attempt count as zero. The lowest included week is dropped.</p>
    </details>}
    <section className="grades-evidence" aria-label="Participation records">
      <h2>Participation recorded in course slides</h2>
      <dl>
        <div><dt>Live poll and text responses</dt><dd>{record.participation.responses ?? "Unavailable"}</dd></div>
        <div><dt>Breakout weeks credited</dt><dd>{formatBreakoutWeeks(record.breakoutWeeks)}</dd></div>
      </dl>
      <p className="grades-hint">Group contributions, peer feedback and activities completed outside the course slides may be reviewed separately.</p>
    </section>
  </div>;
}
