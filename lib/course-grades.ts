export const COURSE_GRADE_WEIGHTS = {
  quizzes: 10,
  participation: 10,
  ehrGo: 12,
  aiBrief: 5,
  aiFinal: 25,
  crescentPaper: 15,
  crescentPresentation: 5,
} as const;

export interface GradeComponent {
  label: string;
  weight: number;
  score: number | null;
  status: string;
}

const SCALE = [[93, "A"], [90, "A−"], [87, "B+"], [83, "B"], [80, "B−"], [77, "C+"], [73, "C"], [70, "C−"], [67, "D"], [0, "F"]] as const;

export function gradeToDate(components: GradeComponent[]) {
  let scoredWeight = 0;
  let earned = 0;
  for (const component of components) {
    if (component.score == null || !Number.isFinite(component.score) || component.score < 0 || component.score > 100) continue;
    scoredWeight += component.weight;
    earned += component.weight * component.score / 100;
  }
  const percent = scoredWeight > 0 ? 100 * earned / scoredWeight : null;
  return {
    scoredWeight,
    percent,
    letter: percent == null ? null : SCALE.find(([floor]) => percent + 1e-10 >= floor)?.[1] ?? null,
    rounded: percent == null ? null : Math.round(percent),
  };
}

export function percentage(value: number | null) {
  return value == null ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)}%`;
}
