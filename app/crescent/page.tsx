import { CourseHeader } from "@/components/shell/CourseHeader";
import type { Metadata } from "next";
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
      <CourseHeader current="/crescent" />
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
