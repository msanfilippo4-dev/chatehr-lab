import Link from "next/link";
import { requireCourseUser } from "@/lib/server/session";
import { SlideReader } from "./SlideReader";
import "../ehrgo/materials.css";
import "./slides.css";

export const metadata = { title: "Final class slides | FordMS" };

export default async function SlidesPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { role } = await requireCourseUser();
  const { view } = await searchParams;
  const staff = role === "instructor" || role === "admin";
  const preview = staff && view === "student";
  return <div className="materials-shell course-slides">
    <header className="topbar"><Link href="/" className="brand materials-brand"><span className="brand-mark">F</span><span><strong>FordMS</strong><small>HINF 6105 · Fall 2026</small></span></Link>
      <nav className="materials-nav" aria-label="Course resources"><Link href="/lab-solutions">Worked labs</Link><Link href="/peer-feedback">Project feedback</Link></nav>
    </header>
    <main className="deck-main">
      <p className="materials-kicker">HINF 6105 · December 7</p>
      <h1>Final class slides</h1>
      <div className="deck-links"><a href="/slides/files/student.pdf">Open the slide PDF</a><Link href="/slides?slide=3">Jump to the lab walkthrough</Link><Link href="/slides?slide=16">Jump to project presentations</Link><Link href="/slides/careers">Informatics career guide</Link></div>
      <SlideReader />
      {staff && <section className="faculty-resources" aria-label="Instructor resources">
        {preview ? <Link href="/slides">Return to instructor view</Link> : <>
          <h2>Instructor resources</h2><div className="deck-links">
            <a href="https://slides.fordms.com/present/12">Open presenter controls</a>
            <a href="/slides/files/notes.pdf">Speaker notes</a>
            <a href="/slides/files/instructor.pptx">Download PowerPoint</a>
            <Link href="/peer-feedback/participation">Live Q&amp;A checklist</Link>
            <a href="/slides/files/checklist.pdf">Printable Q&amp;A checklist</a>
            <Link href="/slides?view=student">Preview student view</Link>
          </div></>}
      </section>}
    </main>
  </div>;
}
