import { describe, expect, it } from "vitest";
import { gradeToDate } from "@/lib/course-grades";

const component = (weight: number, score: number | null) => ({ label: "Course item", weight, score, status: "" });

describe("grades to date", () => {
  it("weights scored items and leaves pending scores out of the average", () => {
    const grade = gradeToDate([component(10, 95), component(4.5, 86), component(10, null), component(15, null)]);
    expect(grade.scoredWeight).toBe(14.5);
    expect(grade.percent).toBeCloseTo(92.20689655);
    expect(grade.letter).toBe("A−");
    expect(grade.rounded).toBe(92);
  });

  it("supports posted zeroes and shows pending when nothing has a score", () => {
    expect(gradeToDate([component(4.5, 0), component(10, null)])).toEqual({ scoredWeight: 4.5, percent: 0, letter: "F", rounded: 0 });
    expect(gradeToDate([component(10, null)])).toEqual({ scoredWeight: 0, percent: null, letter: null, rounded: null });
  });

  it("keeps the whole-percent preview separate from syllabus letter cutoffs", () => {
    expect(gradeToDate([component(10, 92.7)])).toMatchObject({ letter: "A−", rounded: 93 });
    expect(gradeToDate([component(4.5, 93)])).toMatchObject({ letter: "A", rounded: 93 });
  });
});
