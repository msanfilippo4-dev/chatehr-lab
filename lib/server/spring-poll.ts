import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createCourseAdminClient } from "./course-db";
import type { Ballot } from "../spring-poll";

const folder = "spring-2027/friday-availability";
const files = () => createCourseAdminClient().storage.from("fordms-scheduling");
const filename = (email: string) => createHash("sha256").update(email).digest("hex") + ".json";

async function readFile(name: string): Promise<Ballot | null> {
  const { data, error } = await files().download(folder + "/" + name, { cacheNonce: randomUUID() });
  if (error) {
    if (/object not found/i.test(error.message) || ("statusCode" in error && Number(error.statusCode) === 404)) return null;
    throw error;
  }
  return JSON.parse(await data.text()) as Ballot;
}

export const loadVote = (email: string) => readFile(filename(email));

export async function saveVote(email: string, vote: Ballot) {
  const { error } = await files().upload(folder + "/" + filename(email), JSON.stringify(vote), {
    contentType: "application/json", cacheControl: "0", upsert: true,
  });
  if (error) throw error;
}

export async function loadVotes() {
  const votes: Ballot[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await files().list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    const batch = await Promise.all(data.filter(file => file.name.endsWith(".json")).map(file => readFile(file.name)));
    for (const vote of batch) if (vote) votes.push(vote);
    if (data.length < 100) return votes;
  }
}
