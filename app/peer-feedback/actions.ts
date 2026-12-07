"use server";

import { requireCourseUser } from "@/lib/server/session";
import { loadTeams, saveReceipt, targetsFor } from "@/lib/server/peer-feedback";
import { readAnswers, type FeedbackKind } from "@/lib/peer-feedback";

export async function submitReview(kind: FeedbackKind, _prior: string, form: FormData): Promise<string> {
  let user;
  try { user = await requireCourseUser(); }
  catch { return "Your session expired. Open FordMS in a new tab to sign in again, then click Submit review here so your entries are not lost."; }
  if (user.role !== "student" || !["contribution", "presentation"].includes(kind)) return "Student sign-in is required to submit this review.";
  const targets = targetsFor(await loadTeams(), user.email, kind);
  if (!targets.length) return "You are not assigned to a project team.";
  let answers;
  try { answers = readAnswers(kind, targets, form); }
  catch { return "Choose all ratings and enter one short observation per review."; }
  try { await saveReceipt(user.email, kind, { savedAt: new Date().toISOString(), answers }); }
  catch { return "Your review could not be saved. Please try again."; }
  return "Saved. You can update this review.";
}
