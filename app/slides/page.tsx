import { CourseHeader } from "@/components/shell/CourseHeader";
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
  const slideLink = (page: number) => `/slides?slide=${page}${preview ? "&view=student" : ""}`;
  return <div className="materials-shell course-slides">
    <a href="#main" className="skip-link">Skip to slides</a>
    <CourseHeader current="/slides" staff={staff && !preview} />
    <main id="main" tabIndex={-1} className="deck-main">
      <p className="materials-kicker">HINF 6105 · December 7</p>
      <h1>Final class slides</h1>
      <div className="deck-links"><a href="https://slides.fordms.com">All 12 weeks</a><a href="https://slides.fordms.com/w/12">Interactive lecture</a><a href="/slides/files/student.pdf">Open the slide PDF</a><Link href={slideLink(3)}>Jump to the lab walkthrough</Link><Link href={slideLink(16)}>Jump to project presentations</Link><Link href="/slides/careers">Informatics career guide</Link></div>
      <SlideReader />
      {staff && <section className="faculty-resources" aria-label="Instructor resources">
        {preview ? <Link href="/slides">Return to instructor view</Link> : <>
          <h2>Instructor resources</h2><div className="deck-links"><a href="https://slides.fordms.com">All 12 weeks</a><a href="https://slides.fordms.com/w/12">Interactive lecture</a>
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
