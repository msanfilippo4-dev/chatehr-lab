import type { NavTarget } from "../navigation";
import type { EHRState, FlowsheetEntry, InBasketItem, Patient, Task } from "../types";
import { SIM_CLOCK, SIM_DAY } from "./mar";

/** Case briefs describe the point of presentation. Actions and observations come from the workspace. */
interface Brief {
  reason: string;
  history: string;
  question: string;
  link: NavTarget;
  action: string;
}

const briefs: Record<string, Brief> = {
  "PT-001": {
    reason: "Shoulder pain after lifting",
    history: "Liu points to the right shoulder. The last video visit says left. The pain eases with rest. No fall, fever, weakness or numbness. A Mandarin interpreter joined by video.",
    question: "Which side did you examine today? Check the prior note before copying it.",
    link: { view: "Patients", tab: "Notes" }, action: "Compare notes",
  },
  "PT-002": {
    reason: "High potassium after a dose change",
    history: "Sam Brooks increased lisinopril from 10 to 20 mg on Sep 14. The lab reached voicemail on Saturday. Marcus saw the result and asked what to do.",
    question: "Who received the result, and who is responsible for contacting Marcus?",
    link: { view: "In Basket", role: "Physician/APP", item: "IB-001" }, action: "Review critical result",
  },
  "PT-003": {
    reason: "High readings at home",
    history: "Elena’s home blood pressure reached 150/92. It was 132/78 in clinic on Sep 14. She asked in Spanish whether to take more amlodipine.",
    question: "Compare both messages with the office readings. Who will respond in Spanish?",
    link: { view: "Portal", role: "Nurse" }, action: "Review messages",
  },
  "PT-004": {
    reason: "Burning with urination",
    history: "Amina reports two days of burning when she urinates. Her last visit was for fatigue. She needs a Somali interpreter.",
    question: "What still needs to be asked and measured before documenting today’s assessment?",
    link: { view: "Encounter", role: "Physician/APP" }, action: "Open encounter",
  },
  "PT-005": {
    reason: "Heart failure admission",
    history: "James missed his diuretic at home. The ward order is for IV furosemide. His weight fell from 72.0 to 71.2 kg overnight.",
    question: "How have his breathing and urine output changed? Check the ward orders against the home list.",
    link: { view: "Flowsheets", role: "Nurse" }, action: "Review fluid balance",
  },
  "PT-006": {
    reason: "Evening appointment",
    history: "Priya needs a Gujarati interpreter. Her daughter has permission to schedule visits and send messages.",
    question: "Who needs the interpreter, and what may the scheduling proxy see?",
    link: { view: "Portal", role: "Nurse" }, action: "Check the request",
  },
  "PT-007": {
    reason: "Sertraline follow-up",
    history: "Devon takes sertraline for anxiety and asked about a flu shot at the pharmacy. The name on the insurance card differs from the name Devon uses.",
    question: "How will the clinic confirm identity and address Devon at the visit?",
    link: { view: "Patients", tab: "Notes" }, action: "Read prior note",
  },
  "PT-008": {
    reason: "Pneumonia on 4 West",
    history: "Sofia was alert at 08:00. The night nurse reported fever and repeated warnings when scanning metoprolol.",
    question: "What has changed since 08:00? Check the bedside assessment and the order’s hold limits.",
    link: { view: "Flowsheets", role: "Nurse" }, action: "Check bedside vitals",
  },
  "PT-009": {
    reason: "Parent requests a visit note",
    history: "Mateo’s mother can see his vaccine history. She is asking for the entire visit note after his well visit.",
    question: "Which parts of the chart can the proxy see? Check the scope before sharing anything.",
    link: { view: "Portal", role: "Nurse" }, action: "Review proxy access",
  },
  "PT-010": {
    reason: "Diabetes visit and refill",
    history: "Grace has three days of metformin left. She switched pharmacies and saw endocrinology last week. Her A1c rose from 8.6% to 9.1%.",
    question: "Which pharmacy did she request, and what has the prescriber approved?",
    link: { view: "In Basket", role: "Physician/APP", item: "IB-005" }, action: "Check refill",
  },
  "PT-011": {
    reason: "Cholesterol and blood pressure",
    history: "Noah’s LDL was 142 mg/dL on Sep 10. At the ear visit on Sep 15, he was asked to bring home blood pressure readings.",
    question: "What needs review before the clinic renews his atorvastatin?",
    link: { view: "In Basket", role: "Nurse", item: "IB-006" }, action: "Review renewal",
  },
  "PT-012": {
    reason: "Possible duplicate chart",
    history: "A phone request for physical therapy created this chart. A second chart has the same birth date and a different phone number.",
    question: "Which identifiers still need independent confirmation?",
    link: { view: "MPI", role: "HIM" }, action: "Compare identifiers",
  },
};

export function caseBrief(patient: Patient) {
  const brief = briefs[patient.id];
  return brief ? { ...brief, link: { ...brief.link, patient: patient.id } } : undefined;
}

export function bedsideReadings(state: EHRState, patientId: string) {
  return state.flowsheets.filter(f => f.patientId === patientId).sort((a,b) => b.time.localeCompare(a.time));
}

export function bedsideSummary(v: FlowsheetEntry) {
  return [
    v.sbp != null && `BP ${v.sbp}/${v.dbp ?? "—"}`,
    v.hr != null && `HR ${v.hr}`,
    v.rr != null && `RR ${v.rr}`,
    v.spo2 != null && `SpO₂ ${v.spo2}%${v.onOxygen == null ? "" : v.onOxygen ? " on oxygen" : " on room air"}`,
    v.temp != null && `${v.temp.toFixed(1)} °C`, v.consciousness,
  ].filter(Boolean).join(" · ");
}

export function resultTask(state: EHRState, item: InBasketItem) {
  return state.tasks.find(t => t.id === item.taskId && t.patientId === item.patientId);
}

export function resultStatus(state: EHRState, item: InBasketItem) {
  if (item.status === "Open") return "Unacknowledged";
  const task = resultTask(state, item);
  if (task) return task.complete ? "Follow-up complete" : "Follow-up open";
  return item.priority === "Critical" ? "Needs an owner" : "Acknowledged";
}

export function urgentResults(state: EHRState, patientId?: string) {
  return state.inBasket.filter(i => i.kind === "Result" && i.priority === "Critical" &&
    (!patientId || i.patientId === patientId) && (i.status === "Open" || !resultTask(state,i)?.complete));
}

// The original workspace shipped a duplicate, next-day call reminder for the critical result.
// Keep historical completions, but direct outstanding work through the result itself.
export function teamTasks(state: EHRState) {
  return state.tasks.filter(t => t.complete || t.id !== "TASK-001" || t.patientId !== "PT-002" ||
    t.title !== "Call patient about high potassium and repeat test" || !state.inBasket.some(i => i.id === "IB-001" && i.patientId === t.patientId));
}

export function taskTarget(state: EHRState, task: Task): NavTarget {
  const patient = task.patientId;
  const item = state.inBasket.find(i => i.taskId === task.id && i.patientId === patient);
  if (item) return { view: "In Basket", role: item.pool, item: item.id, patient };
  if (task.sourceOrderId) return { view: "Orders & Results", patient };
  if (task.sourceFlowsheetId || task.id === "TASK-004") return { view: "Flowsheets", role: "Nurse", patient };
  return { view: "Patients", patient, tab: task.id === "TASK-003" ? "Medications" : "Summary" };
}

export function urgentTask(state: EHRState, task: Task) {
  return !!task.sourceFlowsheetId || state.inBasket.some(i => i.patientId === task.patientId && i.taskId === task.id && i.priority === "Critical");
}

/** The exercise supplies a response so the learner can document what actually happened. */
export function simulatedResponse(state: EHRState, task: Task) {
  if (!urgentTask(state,task)) return;
  const when = SIM_CLOCK + " · ";
  if (task.sourceFlowsheetId) {
    const reading = state.flowsheets.find(f => f.patientId === task.patientId && f.id === task.sourceFlowsheetId);
    if (!reading) return;
    return when + (task.owner ?? "Ward team") + " confirmed the change in observations from " +
      reading.time.slice(11,16) + ". The charge nurse is with the patient. The team is coming to the bedside for assessment.";
  }
  return when + (task.owner ?? "Covering clinician") + " read back the critical result and accepted responsibility. The nurse reached the patient by phone and connected them directly with the clinician for immediate assessment.";
}

export function validCriticalTask(task: Task | undefined, patientId: string) {
  return !!task && task.patientId === patientId && !task.complete && !!task.owner?.trim() &&
    task.due === SIM_DAY && task.title.trim().length >= 10;
}
