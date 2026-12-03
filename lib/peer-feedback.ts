export const shares = ["Less than an equal share", "About an equal share", "More than an equal share", "Unable to assess"] as const;
export const criteria = ["Fit with the clinical workflow", "Evidence from testing against the baseline", "Safety and human oversight"] as const;
export type FeedbackKind = "contribution" | "presentation";
export type ReviewTarget = { id: string; name: string };
export type Answer = { id: string; ratings: string[]; example: string };
export type Receipt = { savedAt: string; answers: Answer[] };

export function readAnswers(kind: FeedbackKind, targets: ReviewTarget[], form: FormData): Answer[] {
  if (!targets.length) throw new Error("No eligible review targets.");
  return targets.map(({ id }) => {
    const options: readonly string[] = kind === "contribution" ? shares : ["1", "2", "3", "4", "5"];
    const ratings = Array.from({ length: kind === "contribution" ? 1 : criteria.length }, (_, i) =>
      String(form.get(`${id}-rating-${i}`) ?? ""));
    const example = String(form.get(`${id}-example`) ?? "").trim();
    if (ratings.some(rating => !options.includes(rating)) || !example || example.length > 400) {
      throw new Error("Choose each rating and add one short observation per review.");
    }
    return { id, ratings, example };
  });
}

export function rankTeams(teams: ReviewTarget[], ballots: Receipt[]) {
  const results = teams.map(team => {
    const ratings = ballots.flatMap(ballot => ballot.answers.filter(answer => answer.id === team.id));
    const points = ratings.reduce((sum, answer) => sum + answer.ratings.reduce((n, value) => n + Number(value), 0), 0);
    return { ...team, count: ratings.length, mean: ratings.length ? points / (ratings.length * criteria.length) : null };
  }).sort((a, b) => (b.mean ?? -1) - (a.mean ?? -1));
  return results.map(row => ({ ...row, rank: row.mean == null ? null : results.findIndex(other => other.mean === row.mean) + 1 }));
}
