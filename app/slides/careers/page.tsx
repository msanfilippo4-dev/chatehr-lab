import Link from "next/link";
import { requireCourseUser } from "@/lib/server/session";
import { jobs } from "./jobs";
import systems from "./systems.json";
import "../../ehrgo/materials.css";
import "../slides.css";
import "./careers.css";

export const metadata = { title: "Informatics careers | FordMS" };

export default async function CareersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; state?: string | string[] }> }) {
  await requireCourseUser();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const state = typeof params.state === "string" ? params.state : "";
  const search = q.trim().toLowerCase();
  const states = [...new Set(systems.map(s => s.state))].sort();
  const filtered = systems.filter(s => (!state || s.state === state) && (s.name + " " + s.city).toLowerCase().includes(search));
  return <div className="materials-shell course-slides"><main className="deck-main career-guide">
    <nav className="deck-links" aria-label="Course resources"><Link href="/slides">Final class slides</Link><a href="#jobs">Job requirements</a><a href="#systems">Health system directory</a></nav>
    <p className="materials-kicker">HINF 6105 · December 7, 2026</p><h1>Where can you take informatics?</h1>
    <section id="jobs"><h2>What eight job postings asked for</h2>
      <p>These eight examples span public health, EHR build, nursing leadership and data science. Some postings have closed. A dash means the employer did not list that credential as a qualification.</p>
      <div className="career-scroll"><table><caption>Requirements by job</caption><thead><tr><th scope="col">Job</th><th scope="col">RN license</th><th scope="col">Epic certification</th><th scope="col">Relevant master’s</th><th scope="col">What to look for</th></tr></thead>
        <tbody>{jobs.map(job => <tr key={job.url}><th scope="row"><a href={job.url}>{job.title}</a><small>{job.employer}</small></th><td>{job.rn}</td><td>{job.epic}</td><td>{job.masters}</td><td>{job.detail}</td></tr>)}</tbody></table></div>
      <p>A master’s or higher was required in {jobs.filter(j => j.masters === "Required").length} of {jobs.length} postings and preferred in {jobs.filter(j => j.masters === "Preferred").length}. An RN was specifically required in {jobs.filter(j => j.rn === "Required").length}. Epic certification was required at hire in {jobs.filter(j => j.epic === "At hire").length}, with one additional job giving the new hire six months. The same job can count toward several credentials.</p>
      <p>Interested in public health training? CDC also offers a paid, two-year fellowship. Check its degree and experience criteria. <a href="https://www.cdc.gov/phifp/php/participants/eligibility.html">CDC fellowship eligibility</a></p>
    </section>
    <section id="systems"><h2>Health systems with a hospital reporting Epic</h2>
      <p>In 2024, 1,893 Medicare hospital IDs reported EpicCare Inpatient Base. We matched 1,751 of them to {systems.length} systems in AHRQ’s 2023 directory. The other 142 had no named match. A system appears if at least one hospital reported the product. Affiliations and EHRs can change.</p>
      <p>Eight matched systems had a reporting hospital in the five boroughs of New York City. The state filter below uses system headquarters. <a href="/slides/careers/systems.csv">Download all 319 systems (CSV)</a></p>
      <form className="career-search" action="/slides/careers#systems"><label>System name or headquarters city<input type="search" name="q" defaultValue={q} /></label><label>Headquarters state<select name="state" defaultValue={state}><option value="">All states</option>{states.map(st => <option key={st}>{st}</option>)}</select></label><button type="submit">Find systems</button>{(q || state) && <Link href="/slides/careers#systems">Clear filters</Link>}</form>
      <div className="career-scroll"><table><caption>{filtered.length} of {systems.length} health systems</caption><thead><tr><th scope="col">Health system (AHRQ name)</th><th scope="col">Headquarters</th><th scope="col">Reporting hospital IDs</th><th scope="col">Of those, in NYC</th></tr></thead>
        <tbody>{filtered.map(s => <tr key={s.id}><th scope="row">{s.name}</th><td>{s.city}, {s.state}</td><td>{s.hospitals}</td><td>{s.nyc || "—"}</td></tr>)}</tbody></table></div>
      {filtered.length === 0 && <p>No systems match this search. Try another name or clear the filters.</p>}
    </section>
    <section><h2>How the directory was built</h2><p>We counted each distinct Medicare Certification Number once, then linked it to the named AHRQ system by that same number. Counts refer to hospital IDs, which can cover multiple campuses. NYC counts use the hospital’s county. <a href="https://healthit.gov/data/datasets/certified-health-information-technology-reported-by-hospitals-for-promoting-interoperability-performance/">Federal hospital EHR reporting data</a> · <a href="https://www.ahrq.gov/chsp/data-resources/compendium-2023.html">AHRQ hospital-to-system linkage</a></p></section>
  </main></div>;
}
