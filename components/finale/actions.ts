"use server";

import { markKind, recordMark } from "@/lib/server/final-class";

export async function setFinalClassMark(id: string, kind: "asked" | "answered" | "a4-email", checked: boolean) {
  const parsed = markKind.safeParse(kind);
  if (!parsed.success || typeof checked !== "boolean" || typeof id !== "string") throw new Error("Invalid entry.");
  await recordMark(id, parsed.data, checked);
}
