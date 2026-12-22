import { expect, it } from "vitest";
import { defaultAssignments } from "@/lib/assignments";
import { dropLowestLab, gradeToDate } from "@/lib/course-grades";
import { makeRecord } from "@/lib/server/course-grades";
import type { PublishedCourseScores } from "@/lib/server/published-course-scores";
import type { EhrgoSubmission } from "@/lib/ehrgo-materials";

function drop(values: (number | null)[]) {
  const labs = values.map((score, i) => ({ label: String(i), score, weight: i < 4 ? 4.5 : 6, status: "" }));
  return dropLowestLab(labs.slice(0, 4), labs.slice(4));
}

it("drops just one lowest lab, keeps the score and redistributes only its category", () => {
  const a = drop([98, 90, 100, 95, 100, 95]);
  expect(a.fordms.map((v) => v.weight)).toEqual([6, 0, 6, 6]);
  expect(a.applied.map((v) => v.weight)).toEqual([6, 6]);
  expect(a.droppedLab?.score).toBe(90);
  const b = drop([98, 90, 100, 95, 100, 85]);
  expect(b.applied.map((v) => v.weight)).toEqual([12, 0]);
  expect(gradeToDate([...b.fordms, ...b.applied]).scoredWeight).toBe(30);
});

it("uses the better of tied drops, including two zeros, without dropping both", () => {
  const both = drop([100, 100, 100, 0, 100, 0]);
  expect(both.droppedLab?.label).toBe("5");
  expect(gradeToDate([...both.fordms, ...both.applied]).percent).toBe(85);
  expect(drop([100, 100, 100, 80, 80, 82]).droppedLab?.label).toBe("3");
  expect(drop([100, 100, 100, 100, 100, 100]).droppedLab?.label).toBe("0");
  expect(drop([100, 100, null, 100, 0, 100]).droppedLab).toBeNull();
});

const base = {
  email: "example@fordham.edu", name: null, assignments: defaultAssignments, submissions: [],
  quiz: null, ehrGo: [], participation: { responses: 15 },
};
const published: PublishedCourseScores = {
  asOf: "2026-12-20T00:00:00Z", participation: 88, quizzes: 100, missingEhrGo3: true,
  aiFinal: { score: 99, feedback: "Scored" }, crescentPaper: { points: 70, feedback: "Scored" },
  labDecisions: [
    { assignmentId: "FORDMS-A1", source: "missing" },
    { assignmentId: "FORDMS-A2", source: "recovered", points: [20, 15, 10, 15, 15], feedback: "Recovered" },
    { assignmentId: "FORDMS-A4", source: "email", points: [30, 20, 20, 20, 10], feedback: "Email" },
  ],
};

it("separates explicit zeros, recovered work, received work and pending components", () => {
  const record = makeRecord({ ...base, published });
  expect(record.fordms.map((v) => v.score)).toEqual([0, 80, null, 100]);
  expect(record.applied.map((v) => v.score)).toEqual([null, 0]);
  expect(record.components.reduce((sum, v) => sum + v.weight, 0)).toBe(100);
  expect(record.components.at(-1)?.score).toBeCloseTo(93.33333333);
  expect(record.components.at(-1)?.weight).toBe(20);
  expect(makeRecord({ ...base, published: undefined }).total.percent).toBeNull();
  expect(makeRecord({ ...base, published, ehrGo: null }).applied[1].score).toBeNull();
});

it("honors later submitted work over earlier missing decisions", () => {
  const record = makeRecord({
    ...base, published, ehrGo: [{ activityId: "11307" } as EhrgoSubmission],
    submissions: [{ assignment_id: "FORDMS-A1", status: "submitted", submitted_at: "2026-12-22", score: null }],
  });
  expect(record.fordms[0].score).toBeNull();
  expect(record.applied[1].score).toBeNull();
});
