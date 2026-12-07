"use server";

import { markKind, markMeta, recordMark, type MarkMeta } from "@/lib/server/final-class";

export async function setFinalClassMark(
  id: string,
  kind: "asked" | "answered" | "a4-email",
  checked: boolean,
  meta?: MarkMeta,
) {
  const parsed = markKind.safeParse(kind);
  const parsedMeta = meta ? markMeta.safeParse(meta) : { success: true as const, data: undefined };
  if (!parsed.success || !parsedMeta.success || typeof checked !== "boolean" || typeof id !== "string") {
    throw new Error("Invalid entry.");
  }
  await recordMark(id, parsed.data, checked, parsedMeta.data);
}
