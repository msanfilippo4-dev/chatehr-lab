import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { createCourseAdminClient } from "./course-db";
import { loadTeams } from "./peer-feedback";
import { requireInstructor } from "./session";

const eventFolder = "fall-2026/project-feedback/2026-12-07";
export const markKind = z.enum(["asked", "answered", "a4-email"]);
export type MarkKind = z.infer<typeof markKind>;
export const markChannel = z.enum(["room", "zoom", "chat"]);
export type MarkChannel = z.infer<typeof markChannel>;
export const markMeta = z.object({
  channel: markChannel.optional(),
  note: z.string().trim().max(160).optional(),
});
export type MarkMeta = z.infer<typeof markMeta>;
export type MarkDetail = {
  checked: boolean;
  channel?: MarkChannel;
  note?: string;
  recordedAt?: string;
};
const mark = z.object({
  checked: z.boolean(),
  recordedAt: z.string(),
  recordedBy: z.string(),
  channel: markChannel.optional(),
  note: z.string().max(160).optional(),
});
const storage = () => createCourseAdminClient().storage.from("fordms-project-feedback");

function pathFor(email: string, kind: MarkKind) {
  const owner = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `${eventFolder}/${owner}/${kind}.json`;
}

async function readMarkDetail(email: string, kind: MarkKind): Promise<MarkDetail> {
  const { data, error } = await storage().download(pathFor(email, kind), { cacheNonce: randomUUID() });
  if (error) {
    if (/object not found/i.test(error.message) || ("statusCode" in error && Number(error.statusCode) === 404)) return { checked: false };
    throw error;
  }
  const parsed = mark.parse(JSON.parse(await data.text()));
  return {
    checked: parsed.checked,
    ...(parsed.channel ? { channel: parsed.channel } : {}),
    ...(parsed.note ? { note: parsed.note } : {}),
    recordedAt: parsed.recordedAt,
  };
}

export async function instructorRows(kinds: MarkKind[]) {
  await requireInstructor();
  const teams = await loadTeams();
  return Promise.all(teams.flatMap(team => team.members.map(async member => {
    const entries = await Promise.all(kinds.map(async kind => [kind, await readMarkDetail(member.email, kind)] as const));
    const values = Object.fromEntries(entries.map(([kind, detail]) => [kind, detail.checked]));
    const details = Object.fromEntries(entries);
    return { id: member.id, name: member.name, team: team.name, values, details };
  })));
}

export async function recordMark(id: string, kind: MarkKind, checked: boolean, meta?: MarkMeta) {
  const actor = await requireInstructor();
  const teams = await loadTeams();
  const member = teams.flatMap(team => team.members).find(person => person.id === id);
  if (!member) throw new Error("Unknown project team member.");
  const cleanedMeta = meta ? markMeta.parse(meta) : {};
  const receipt = mark.parse({
    checked,
    recordedAt: new Date().toISOString(),
    recordedBy: actor.email,
    ...(cleanedMeta.channel ? { channel: cleanedMeta.channel } : {}),
    ...(cleanedMeta.note ? { note: cleanedMeta.note } : {}),
  });
  const { error } = await storage().upload(pathFor(member.email, kind), JSON.stringify(receipt), {
    upsert: true, contentType: "application/json", cacheControl: "0",
  });
  if (error) throw error;
}

export async function hasA4Receipt(email: string) {
  const { data, error } = await createCourseAdminClient().from("ehr_assignment_submissions")
    .select("id").eq("email", email).eq("assignment_id", "FORDMS-A4").not("submitted_at", "is", null).maybeSingle();
  if (error) throw error;
  return Boolean(data) || (await readMarkDetail(email, "a4-email")).checked;
}
