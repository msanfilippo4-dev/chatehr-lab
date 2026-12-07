import Link from "next/link";
import { notFound } from "next/navigation";
import { instructorRows } from "@/lib/server/final-class";
import { Checklist, PrintChecklist } from "@/components/finale/Checklist";
import "../../ehrgo/materials.css";
import "../../lab-solutions/finale.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Presentation participation | FordMS" };

export default async function ParticipationPage() {
  const rows = await instructorRows(["asked", "answered"]).catch((error: unknown) => {
    if (error instanceof Error && ["FORBIDDEN", "DROPPED", "UNAUTHORIZED"].includes(error.message)) notFound();
    throw error;
  });
  return <main className="final-main"><nav className="final-no-print"><Link href="/peer-feedback">Project feedback results</Link></nav>
    <p className="materials-kicker">HINF 6105 · December 7 · Instructor</p><h1>Presentation participation</h1>
    <p>Give each student one check for asking the other team a question and one for answering about their own project. Count contributions from the room, Zoom or chat.</p>
    <Checklist rows={rows} kinds={["asked", "answered"]} />
    <p className="final-no-print">Each check saves separately. Select it again to correct an entry.</p><PrintChecklist /></main>;
}
