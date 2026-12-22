export const COURSE_GRADE_WEIGHTS = {
  quizzes: 10,
  participation: 10,
  ehrGo: 12,
  aiBrief: 5,
  aiFinal: 25,
  crescentPaper: 20,
} as const;

export interface GradeComponent {
  label: string;
  weight: number;
  score: number | null;
  status: string;
  dropped?: boolean;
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

// Compare the six recorded percentages, including explicit zeros. Keep each
// category's share intact. For tied lows, use the most favorable single drop.
export function dropLowestLab(fordms: GradeComponent[], applied: GradeComponent[]) {
  const labs = [...fordms, ...applied];
  if (fordms.length !== 4 || applied.length !== 2 || labs.some(({ score }) =>
    score == null || !Number.isFinite(score) || score < 0 || score > 100
  )) return { fordms, applied, droppedLab: null };

  const lowest = Math.min(...labs.map((lab) => lab.score!));
  function gain(index: number) {
    const group = index < fordms.length ? fordms : applied;
    const total = group.reduce((sum, lab) => sum + lab.score!, 0);
    const average = (total - lowest) / (group.length - 1);
    return (average - lowest) * labs[index].weight;
  }
  const tied = labs.map((_, i) => i).filter((i) => labs[i].score === lowest);
  const index = tied.reduce((best, i) => gain(i) > gain(best) ? i : best);
  const selected = index < fordms.length ? fordms : applied;
  const remainingWeight = selected.reduce((sum, lab) => sum + lab.weight, 0) / (selected.length - 1);
  const updated = labs.map((lab, i) => {
    if (i === index) return { ...lab, weight: 0, dropped: true };
    return (i < fordms.length) === (index < fordms.length) ? { ...lab, weight: remainingWeight } : lab;
  });
  return { fordms: updated.slice(0, fordms.length), applied: updated.slice(fordms.length), droppedLab: updated[index] };
}
