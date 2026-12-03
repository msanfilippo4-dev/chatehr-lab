import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createCourseAdminClient } from "./course-db";
import type { FeedbackKind, Receipt, ReviewTarget } from "../peer-feedback";

const folder = "fall-2026/project-feedback";
const files = () => createCourseAdminClient().storage.from("fordms-project-feedback");
const teamSchema = z.array(z.object({
  id: z.string(), name: z.string(),
  members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string().email() })),
}));
type Team = z.infer<typeof teamSchema>[number];
export async function loadTeams() {
  const { data, error } = await files().download(folder + "/teams.json", { cacheNonce: crypto.randomUUID() });
  if (error) throw error;
  return teamSchema.parse(JSON.parse(await data.text()));
}

export function targetsFor(teams: Team[], email: string, kind: FeedbackKind): ReviewTarget[] {
  const own = teams.find(team => team.members.some(member => member.email === email));
  if (!own) return [];
  const entries = kind === "presentation" ? teams.filter(team => team.id !== own.id) : own.members.filter(member => member.email !== email);
  return entries.map(({ id, name }) => ({ id, name }));
}

function receiptPath(email: string, kind: FeedbackKind) {
  const owner = createHash("sha256").update(email).digest("hex");
  return `${folder}/${kind}/${owner}.json`;
}
export async function loadReceipt(email: string, kind: FeedbackKind): Promise<Receipt | null> {
  const { data, error } = await files().download(receiptPath(email, kind), { cacheNonce: crypto.randomUUID() });
  if (error) {
    if (/object not found/i.test(error.message) || ("statusCode" in error && Number(error.statusCode) === 404)) return null;
    throw error;
  }
  return JSON.parse(await data.text()) as Receipt;
}
export async function saveReceipt(email: string, kind: FeedbackKind, receipt: Receipt) {
  const { error } = await files().upload(receiptPath(email, kind), JSON.stringify(receipt), {
    upsert: true, contentType: "application/json", cacheControl: "0",
  });
  if (error) throw error;
}
