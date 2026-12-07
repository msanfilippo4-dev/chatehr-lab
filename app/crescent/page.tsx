import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { CRESCENT_DOCUMENTS } from "@/lib/crescent";
import { requireCourseUser } from "@/lib/server/session";
import "../ehrgo/materials.css";

export const metadata: Metadata = { title: "Crescent Health case study | FordMS" };
export const dynamic = "force-dynamic";

export default async function CrescentCasePage() {
  await requireCourseUser().catch((error: unknown) => {
    if (error instanceof Error && ["UNAUTHORIZED", "DROPPED"].includes(error.message)) redirect("/login?callbackUrl=%2Fcrescent");
    throw error;
  });

  return (
    <div className="materials-shell">
      <a href="#main" className="skip-link">Skip to case materials</a>
      <header className="topbar">
        <Link href="/" className="brand materials-brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span><strong>FordMS</strong><small>HINF 6105 · Fall 2026</small></span>
        </Link>
        <nav className="materials-nav" aria-label="Course navigation">
          <Link href="/">Practice EHR</Link>
          <Link href="/quizzes">Quizzes</Link>
          <Link href="/ehrgo">EHR Go materials</Link>
          <Link href="/grades">Grades</Link>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="materials-main">
        <div className="materials-heading">
          <p className="materials-kicker">Course case study</p>
          <h1>Crescent Health EHR Implementation Case</h1>
          <p><strong>Paper due Saturday, December 12.</strong></p>
          <p>The paper is the only Crescent deliverable for this class. Use the case background as evidence for your paper. The instructions include the decision matrix and rubric.</p>
        </div>
        <div className="materials-packages" aria-label="Case materials">
          {CRESCENT_DOCUMENTS.map(({ id, title, description }) => (
            <a key={id} className="materials-package" href={`/crescent/${id}`}>
              <Icon name="book" size={25} />
              <span><strong>{title} (PDF)</strong><small>{description}</small></span>
              <Icon name="arrow" />
            </a>
          ))}
        </div>
      </main>
      <footer><span>Fordham HINF 6105 · Crescent Health case study</span><span>Course reading and rubric</span></footer>
    </div>
  );
}
