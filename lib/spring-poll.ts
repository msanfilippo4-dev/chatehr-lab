export const fridays = [
  "2027-01-22", "2027-01-29", "2027-02-05", "2027-02-12", "2027-02-19", "2027-02-26",
  "2027-03-05", "2027-03-12", "2027-04-02", "2027-04-09", "2027-04-16",
];

export function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(date));
}

export type Ballot = { available: string[]; preferred: string[]; none: boolean };

export function readBallot(form: FormData): Ballot {
  const available = [...new Set(form.getAll("available").map(String))];
  const preferred = [...new Set(form.getAll("preferred").map(String))];
  const none = form.get("none") === "on";
  if (none === Boolean(available.length) || available.some(date => !fridays.includes(date)) ||
      preferred.some(date => !available.includes(date))) {
    throw new Error("Choose every Friday you can attend or select the option for no available dates.");
  }
  return { available, preferred, none };
}

export function results(ballots: Ballot[]) {
  return fridays.map(date => ({
    date, available: ballots.filter(vote => vote.available.includes(date)).length,
    preferred: ballots.filter(vote => vote.preferred.includes(date)).length,
  }));
}
