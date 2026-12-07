import Link from "next/link";
import { notFound } from "next/navigation";
import { instructorRows } from "@/lib/server/final-class";
import { Checklist } from "@/components/finale/Checklist";
import "../../ehrgo/materials.css";
import "../../lab-solutions/finale.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Presentation participation | FordMS" };

export default async function ParticipationPage() {
  const rows = await instructorRows(["asked", "answered"]).catch((error: unknown) => {
    if (error instanceof Error && ["FORBIDDEN", "DROPPED", "UNAUTHORIZED"].includes(error.message)) notFound();
    throw error;
  });
  return <main className="final-main"><nav className="final-no-print"><Link href="/peer-feedback">Project feedback results</Link><Link href="/slides">Final class slides</Link><a href="/slides/files/checklist.pdf">Print a blank Q&amp;A checklist</a></nav>
    <p className="materials-kicker">HINF 6105 · December 7 · Instructor</p><h1>Presentation Q&amp;A tracker</h1>
    <p>Check off each student once they ask the other team a question and once they answer about their own project. Contributions in Room 404, on Zoom audio, or in Zoom chat all count equally.</p>
    <Checklist rows={rows} kinds={["asked", "answered"]} />
    <p className="final-no-print">Each check and note saves automatically. Click a channel pill to mark Room, Zoom, or Chat, or download a CSV for your gradebook.</p></main>;
}
