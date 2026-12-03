import { expect, it } from "vitest";
import { fridays, readBallot, results } from "../../lib/spring-poll";

it("offers ten consecutive teaching Fridays around the two recesses", () => {
  expect(fridays).toHaveLength(10);
  expect(fridays.every(d => new Date(d).getUTCDay() === 5)).toBe(true);
  expect(fridays.at(-1)).toBe("2027-04-09");
  expect(fridays).not.toContain("2027-03-19");
  expect(fridays).not.toContain("2027-03-26");
});

it("supports all dates, multiple preferences and an explicit no-dates ballot", () => {
  const all = new FormData();
  for (const date of fridays) { all.append("available", date); all.append("preferred", date); }
  all.append("available", fridays[0]);
  const none = new FormData();
  none.set("none", "on");
  expect(results([readBallot(all), readBallot(none)]).every(row => row.available === 1 && row.preferred === 1)).toBe(true);
  all.set("none", "on");
  expect(() => readBallot(all)).toThrow();
});

it("rejects blank ballots, dates outside the poll and preferences outside availability", () => {
  const form = new FormData();
  expect(() => readBallot(form)).toThrow();
  form.set("available", "2027-03-26");
  expect(() => readBallot(form)).toThrow();
  form.set("available", fridays[0]);
  form.set("preferred", fridays[1]);
  expect(() => readBallot(form)).toThrow();
});
