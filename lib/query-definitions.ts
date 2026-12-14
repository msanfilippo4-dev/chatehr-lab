import { resultValue } from "./patient";
import type { EHRState, Patient, PatientResult } from "./types";

interface QueryDefinition {
  name: string;
  definition: string;
  sql: string;
  /** Returns true if the patient is in the numerator; null when the required data element is missing. */
  test: (patient: Patient, state: EHRState) => boolean | null;
  evidence: (patient: Patient, state: EHRState) => string;
}

const latestVital = (p: Patient) => [...p.vitals].sort((a,b) => b.date.localeCompare(a.date))[0];

// The same observation drives both the count and the evidence shown next to the patient.
function labRule(name: string, qualifies: (r: PatientResult) => boolean) {
  function check(p: Patient) {
    const labs = p.results.filter(r => r.name === name).sort((a,b) => b.date.localeCompare(a.date));
    const final = labs.filter(r => {
      if (r.status !== "Final") return false;
      const number = name === "Hemoglobin A1c" ? r.value?.trim().replace(/%$/, "").trim() : r.value?.trim();
      if (!number || !/^\d+(?:\.\d+)?$/.test(number)) return false;
      return name !== "Hemoglobin A1c" || r.unit?.trim() === "%" || (!r.unit && r.value.trim().endsWith("%"));
    });
    const match = final.find(qualifies);
    const evidence = match ?? final[0];
    return {
      result: final.length ? Boolean(match) : null,
      evidence: evidence ? [resultValue(evidence),evidence.flag,"Final",evidence.date].filter(Boolean).join(" · ")
        : !labs.length ? `No ${name} in this chart`
        : labs.some(r => r.status === "Final") ? "Check the final value and units"
        : `${labs[0].status} · no final result`,
    };
  }
  return {test: (p: Patient) => check(p).result, evidence: (p: Patient) => check(p).evidence};
}

export const queryDefinitions: QueryDefinition[] = [
  {
    name: "A1c ≥ 8%",
    definition: "At least one final hemoglobin A1c of 8% or higher anywhere in the chart. A person counts once, even with several high results.",
    sql: "SELECT DISTINCT patient_id\nFROM results\nWHERE test_name = 'Hemoglobin A1c'\n  AND status = 'Final'\n  AND unit = '%'\n  AND numeric_value >= 8.0;",
    ...labRule("Hemoglobin A1c", r => Number(r.value.replace("%","").trim()) >= 8),
  },
  {
    name: "Systolic BP ≥ 140",
    definition: "The top number in the most recent blood pressure is at least 140 mmHg.",
    sql: "SELECT patient_id\nFROM latest_vitals\nWHERE systolic_bp >= 140;",
    test: p => {
      const reading = latestVital(p)?.bp?.match(/^\s*(\d+)\s*\/\s*\d+\s*(?:mmHg)?\s*$/i);
      return reading ? Number(reading[1]) >= 140 : null;
    },
    evidence: p => {
      const v = latestVital(p);
      return v?.bp ? `${v.bp} · ${v.date}` : "No blood pressure on the latest entry";
    },
  },
  {
    name: "Abnormal potassium",
    definition: "At least one final potassium result flagged High, even if a later result was normal. Low results do not meet this rule.",
    sql: "SELECT DISTINCT patient_id\nFROM results\nWHERE test_name = 'Potassium'\n  AND status = 'Final'\n  AND numeric_value IS NOT NULL\n  AND flag = 'High';",
    ...labRule("Potassium", r => r.flag === "High"),
  },
  {
    name: "Open portal messages",
    definition: "At least one portal message marked New in this workspace.",
    sql: "SELECT DISTINCT patient_id\nFROM portal_messages\nWHERE status = 'New';",
    test: (p, state) => state.messages.some((m) => m.patientId === p.id && m.status === "New"),
    evidence: (p, state) => state.messages.find((m) => m.patientId === p.id && m.status === "New")?.subject ?? "no open messages",
  },
];
