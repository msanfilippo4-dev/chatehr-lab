import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCourseUser } from "@/lib/server/session";
import { loadVote, loadVotes } from "@/lib/server/spring-poll";
import { results, dateLabel } from "@/lib/spring-poll";
import { BallotForm } from "./BallotForm";
import "../ehrgo/materials.css";
import "./poll.css";

export const metadata = { title: "Spring in-person class poll | FordMS" };
export const dynamic = "force-dynamic";

export default async function SpringPoll({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireCourseUser().catch((error: unknown) => {
    if (error instanceof Error && ["UNAUTHORIZED", "DROPPED"].includes(error.message)) redirect("/login?callbackUrl=%2Fspring-poll");
    throw error;
  });
  const staff = user.role !== "student";
  const preview = staff && (await searchParams).view === "student";
  return <div className="materials-shell spring-poll">
    <a href="#main" className="skip-link">Skip to poll</a>
    <header className="topbar"><Link href="/" className="brand materials-brand"><span className="brand-mark" aria-hidden="true">F</span><span><strong>FordMS</strong><small>HINF 6105 · Fall 2026</small></span></Link>
      <nav className="materials-nav" aria-label="Course navigation"><Link href="/">Practice EHR</Link><Link href="/grades">Grades</Link><Link href="/spring-poll" aria-current="page">Spring poll</Link></nav>
    </header>
    <main id="main" tabIndex={-1} className="materials-main"><div className="materials-heading"><p className="materials-kicker">AI in Healthcare · Spring 2027</p>
      <h1>In-person class poll</h1><p>Help choose when we meet at Lincoln Center during the January 19–April 12 section. These Friday evenings are proposed dates. The instructor will confirm the in-person schedule after reviewing responses.</p></div>
      {staff && <p><Link href={preview ? "/spring-poll" : "/spring-poll?view=student"}>{preview ? "Back to instructor results" : "Preview student poll"}</Link></p>}
      {preview && <p>Student preview · You can try the dates here. Saving is disabled.</p>}
      {(!staff || preview) ? <BallotForm preview={preview} saved={preview ? null : await loadVote(user.email)} /> : <InstructorResults />}
      <p className="calendar-note">March 19 and March 26 fall during Fordham’s spring and Easter recesses. <a href="https://www.fordham.edu/school-of-professional-and-continuing-studies/student-resources/pcs-academic-calendar/">Fordham calendar</a></p>
    </main>
    <footer><span>Fordham · AI in Healthcare · Spring 2027</span><span>Schedule availability poll</span></footer>
  </div>;
}

async function InstructorResults() {
  const ballots = await loadVotes();
  return <section><h2>Poll results</h2><p>{ballots.length} {ballots.length === 1 ? "response" : "responses"} · {ballots.filter(vote => vote.none).length} unable to attend any date</p>
    <table><thead><tr><th scope="col">Friday</th><th scope="col">Can attend</th><th scope="col">Prefer</th></tr></thead>
      <tbody>{results(ballots).map(row => <tr key={row.date}><th scope="row">{dateLabel(row.date)}</th><td>{row.available}</td><td>{row.preferred}</td></tr>)}</tbody></table>
    <p>“Can attend” includes students who prefer that date.</p></section>;
}
