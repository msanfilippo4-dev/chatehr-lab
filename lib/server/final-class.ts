import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { createCourseAdminClient } from "./course-db";
import { loadTeams } from "./peer-feedback";
import { requireInstructor } from "./session";

const eventFolder = "fall-2026/project-feedback/2026-12-07";
export const markKind = z.enum(["asked", "answered", "a4-email"]);
export type MarkKind = z.infer<typeof markKind>;
const mark = z.object({ checked: z.boolean(), recordedAt: z.string(), recordedBy: z.string() });
const storage = () => createCourseAdminClient().storage.from("fordms-project-feedback");

function pathFor(email: string, kind: MarkKind) {
  const owner = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `${eventFolder}/${owner}/${kind}.json`;
}

async function readMark(email: string, kind: MarkKind): Promise<boolean> {
  const { data, error } = await storage().download(pathFor(email, kind), { cacheNonce: randomUUID() });
  if (error) {
    if (/object not found/i.test(error.message) || ("statusCode" in error && Number(error.statusCode) === 404)) return false;
    throw error;
  }
  return mark.parse(JSON.parse(await data.text())).checked;
}

export async function instructorRows(kinds: MarkKind[]) {
  await requireInstructor();
  const teams = await loadTeams();
  return Promise.all(teams.flatMap(team => team.members.map(async member => {
    const values = await Promise.all(kinds.map(async kind => [kind, await readMark(member.email, kind)] as const));
    return { id: member.id, name: member.name, team: team.name, values: Object.fromEntries(values) };
  })));
}

export async function recordMark(id: string, kind: MarkKind, checked: boolean) {
  const actor = await requireInstructor();
  const teams = await loadTeams();
  const member = teams.flatMap(team => team.members).find(person => person.id === id);
  if (!member) throw new Error("Unknown project team member.");
  const receipt = mark.parse({ checked, recordedAt: new Date().toISOString(), recordedBy: actor.email });
  const { error } = await storage().upload(pathFor(member.email, kind), JSON.stringify(receipt), {
    upsert: true, contentType: "application/json", cacheControl: "0",
  });
  if (error) throw error;
}

export async function hasA4Receipt(email: string) {
  const { data, error } = await createCourseAdminClient().from("ehr_assignment_submissions")
    .select("id").eq("email", email).eq("assignment_id", "FORDMS-A4").not("submitted_at", "is", null).maybeSingle();
  if (error) throw error;
  return Boolean(data) || await readMark(email, "a4-email");
}
