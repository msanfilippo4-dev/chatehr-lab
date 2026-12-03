import { expect, it } from "vitest";
import { readAnswers, rankTeams } from "@/lib/peer-feedback";
import { targetsFor } from "@/lib/server/peer-feedback";

const teams = [
  { id: "a", name: "A", members: [{ id: "s1", email: "one@example.edu", name: "One" }, { id: "s2", email: "two@example.edu", name: "Two" }] },
  { id: "b", name: "B", members: [{ id: "s3", email: "three@example.edu", name: "Three" }] },
];
it("uses the signed-in student's team for both target lists", () => {
  expect(targetsFor(teams, "one@example.edu", "contribution").map(t => t.id)).toEqual(["s2"]);
  expect(targetsFor(teams, "one@example.edu", "presentation").map(t => t.id)).toEqual(["b"]);
  expect(targetsFor(teams, "outside@example.edu", "presentation")).toEqual([]);
});
it("requires all three ratings and an observation, and ignores extra targets", () => {
  const form = new FormData();
  form.set("b-example", "The baseline and test cases were clear.");
  form.set("a-example", "Own team");
  for (const [i, v] of ["5", "4", "6"].entries()) form.set("b-rating-" + i, v);
  expect(() => readAnswers("presentation", [teams[1]], form)).toThrow();
  form.set("b-rating-2", "3");
  expect(readAnswers("presentation", [teams[1]], form).map(a => a.id)).toEqual(["b"]);
});
it("uses means and preserves ties across unequal response counts", () => {
  const receipt = (id: string) => ({ savedAt: "", answers: [{ id, ratings: ["3", "4", "5"], example: "evidence" }] });
  expect(rankTeams(teams, [receipt("a"), receipt("a"), receipt("b")]).map(r => [r.rank, r.count, r.mean])).toEqual([[1,2,4],[1,1,4]]);
  expect(rankTeams(teams, [receipt("a")])[1].rank).toBeNull();
});
