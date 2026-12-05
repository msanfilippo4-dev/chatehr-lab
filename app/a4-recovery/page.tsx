import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createCourseAdminClient, normalizeEmail } from "@/lib/server/course-db";
import { EHRGO_BUCKET as COURSE_MATERIALS_BUCKET } from "@/lib/server/ehrgo";
import { requireCourseUser } from "@/lib/server/session";
import BrowserRecovery from "./BrowserRecovery";
import "../ehrgo/materials.css";

export const metadata: Metadata = { title: "A4 recovery | FordMS", robots: { index: false } };
export const dynamic = "force-dynamic";

async function evidenceLink(owner: string) {
  const hash = createHash("sha256").update(owner).digest("hex");
  const folder = "fall-2026/workspace-recovery/FORDMS-A4/" + hash;
  const name = "submission-attempt.pdf";
  const bucket = createCourseAdminClient().storage.from(COURSE_MATERIALS_BUCKET);
  const listing = await bucket.list(folder, { search: name, limit: 10 });
  if (listing.error) throw listing.error;
  if (!listing.data.some(file => file.name === name)) return null;
  const signed = await bucket.createSignedUrl(folder + "/" + name, 600);
  if (signed.error) throw signed.error;
  return signed.data.signedUrl;
}

export default async function RecoveryPage({ searchParams }: { searchParams: Promise<{ learner?: string }> }) {
  const user = await requireCourseUser().catch((error: unknown) => {
    if (error instanceof Error && ["UNAUTHORIZED", "DROPPED"].includes(error.message)) redirect("/login?callbackUrl=%2Fa4-recovery");
    throw error;
  });
  const { learner } = await searchParams;
  if (learner !== undefined && (typeof learner !== "string" || !/^[^\s@/]+@fordham\.edu$/i.test(learner))) notFound();
  const owner = learner ? normalizeEmail(learner) : user.email;
  if (owner !== user.email && user.role === "student") notFound();
  const evidence = await evidenceLink(owner).catch(() => undefined);
  return <main className="materials-main">
    <header className="materials-heading">
      <p className="materials-kicker">FordMS · HINF 6105</p>
      <h1>A4 recovery</h1>
      <p>{owner}</p>
    </header>
    {evidence && <section className="materials-section"><h2>Course copy</h2>
      <p><a href={evidence} referrerPolicy="no-referrer" rel="noreferrer">Open the submission-attempt PDF</a></p>
    </section>}
    {evidence === undefined && <p>The course file service is temporarily unavailable.</p>}
    {owner === user.email ? <BrowserRecovery owner={owner} /> : evidence === null && <p>No submission-attempt PDF is on file for this student.</p>}
  </main>;
}
