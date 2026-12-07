"use server";

import { requireCourseUser } from "@/lib/server/session";
import { saveVote } from "@/lib/server/spring-poll";
import { readBallot } from "@/lib/spring-poll";

export async function submitVote(_previous: string, form: FormData) {
  let user;
  try { user = await requireCourseUser(); }
  catch { return "Your session expired. Open FordMS in a new tab to sign in again, then click Save my vote here."; }
  if (user.role !== "student") return "Student sign-in is required to vote.";
  let vote;
  try { vote = readBallot(form); }
  catch { return "Choose dates you can attend or select “None of these Fridays work for me.”"; }
  try { await saveVote(user.email, vote); }
  catch { return "Your vote could not be saved. Please try again."; }
  return "Vote saved. You can return to update your dates.";
}
