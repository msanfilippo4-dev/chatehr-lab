import { CourseHeader } from "@/components/shell/CourseHeader";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCourseUser } from "@/lib/server/session";
import { loadTeams, loadReceipt, targetsFor } from "@/lib/server/peer-feedback";
import { criteria, rankTeams, type FeedbackKind } from "@/lib/peer-feedback";
import { ReviewForm } from "./ReviewForm";
import "../ehrgo/materials.css";
import "./peer.css";

export const metadata: Metadata = { title: "Project peer feedback | FordMS" };
export const dynamic = "force-dynamic";
const kinds: FeedbackKind[] = ["contribution", "presentation"];

export default async function PeerFeedbackPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireCourseUser().catch((error: unknown) => {
    if (error instanceof Error && ["UNAUTHORIZED", "DROPPED"].includes(error.message)) redirect("/login?callbackUrl=%2Fpeer-feedback");
    throw error;
  });
  const staff = user.role === "instructor" || user.role === "admin";
  const teams = await loadTeams().catch(() => null);
  if (!teams) return <div className="materials-shell">
    <CourseHeader current="/peer-feedback" staff={staff} />
    <main className="materials-main">
      <h1>Project peer feedback</h1>
      <p role="alert">The project teams couldn’t be loaded. You can try again without resubmitting any reviews.</p>
      <a className="buttonlike" href="/peer-feedback">Retry loading teams</a>
    </main>
  </div>;
  const preview = staff && (await searchParams).view === "student";
  const studentEmail = preview ? teams.flatMap(team => team.members)[0]?.email ?? "" : user.email;
  const own = teams.find(team => team.members.some(member => member.email === studentEmail));
  return <div className="materials-shell peer-page">
    <a href="#main" className="skip-link">Skip to peer feedback</a>
    <CourseHeader current="/peer-feedback" staff={staff && !preview} />
    <main id="main" tabIndex={-1} className="materials-main">
      <div className="materials-heading">
        <p className="materials-kicker">HINF 6105 · Final project</p>
        <h1>Project peer feedback</h1>
      </div>
      {staff && <p><Link href={preview ? "/peer-feedback" : "/peer-feedback?view=student"}>{preview ? "Back to instructor results" : "Preview student forms"}</Link></p>}
      {preview && <p>Student preview · Example team assignment. You can try the fields here. Submitting is disabled.</p>}
      {staff && !preview ? <FacultyResults teams={teams} /> : own ? <>
        <p>Your team is {own.name}. Course instructors can see your name and responses. Your classmates cannot see them.</p>
        {await Promise.all(kinds.map(async kind => <ReviewForm key={kind} kind={kind} targets={targetsFor(teams, studentEmail, kind)} preview={preview} saved={preview ? null : await loadReceipt(user.email, kind)} />))}
      </> : <p>Contact your instructor to be added to a project team.</p>}
    </main>
    <footer><span>Fordham HINF 6105 · Project peer feedback</span><span>Confidential instructor record</span></footer>
  </div>;
}

async function FacultyResults({ teams }: { teams: Awaited<ReturnType<typeof loadTeams>> }) {
  const members = teams.flatMap(team => team.members);
  const names = new Map([...teams, ...members].map(entry => [entry.id, entry.name]));
  const responses = await Promise.all(members.map(async member => {
    const [contribution, presentation] = await Promise.all(kinds.map(kind => loadReceipt(member.email, kind)));
    return { member, contribution, presentation };
  }));
  const ranking = rankTeams(teams, responses.flatMap(r => r.presentation ? [r.presentation] : []));
  return <>
    <p><Link href="/peer-feedback/participation">Presentation participation checklist</Link></p>
    <h2 id="presentation">Presentation rankings</h2>
    <p>Ranked by the mean of all peer ratings for workflow fit, testing evidence and safety. Equal means share a rank. Results update as reviews arrive.</p>
    <table><thead><tr>{["Rank", "Project", "Mean / 5", "Reviews"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
      <tbody>{ranking.map(row => <tr key={row.id}><td>{row.rank ?? "—"}</td><th scope="row">{row.name}</th><td>{row.mean?.toFixed(2) ?? "—"}</td><td>{row.count}</td></tr>)}</tbody></table>
    <h2 id="contribution">Individual reviews</h2>
    {responses.map(({ member, contribution, presentation }) => <details key={member.id}><summary>{member.name} · {[contribution, presentation].filter(Boolean).length}/2 submitted</summary>
      {([["Teammate contributions", contribution], ["Presentation ratings", presentation]] as const).map(([title, receipt]) => <section key={title}><h3>{title}</h3>
        {receipt ? receipt.answers.map(answer => <div key={answer.id}><strong>{names.get(answer.id)}</strong>
          <p>{title === "Presentation ratings" ? answer.ratings.map((v,i) => criteria[i] + " " + v + "/5").join(" · ") : answer.ratings[0]}</p><p>{answer.example}</p></div>) : <p>Awaiting review.</p>}
      </section>)}
    </details>)}
    <details><summary>Student form questions</summary><p>For each teammate, students select less than, about, or more than an equal share, or unable to assess. They give one concrete example.</p>
      <p>For the other project, students rate {criteria.join(", ").toLowerCase()} from 1 to 5 and describe what influenced their ratings.</p></details>
  </>;
}
