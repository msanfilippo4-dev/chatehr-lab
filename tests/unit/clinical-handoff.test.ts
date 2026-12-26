import { chartVisits, visitActions } from "@/lib/clinical/visits";
import { defaultCourseConfig } from "@/lib/config/defaults";
import { describe, expect, it } from "vitest";
import { bedsideReadings, bedsideSummary, caseBrief, resultStatus, teamTasks, urgentResults, taskTarget } from "@/lib/clinical/handoff";
import { medicationHold, SIM_DAY } from "@/lib/clinical/mar";
import { computeEws } from "@/lib/clinical/ews";
import { hrefFor, parseLocation } from "@/lib/navigation";
import { normalizeState } from "@/lib/db";
import { buildInitialState } from "@/lib/seed";
import { bedsideMonitor } from "@/lib/seeds/inpatient";
import { ehrReducer, type ActionMeta } from "@/lib/store/reducer";
import type { Task } from "@/lib/types";

const meta: ActionMeta = { at:"2026-09-21T10:15:00-04:00", actor:"Learner", role:"Nurse", makeId: p => p + Math.random() };
const task: Task = {id:"TASK-K",patientId:"PT-002",title:"Confirm contact and urgent review",owner:"Dr. Lin Chen",due:SIM_DAY,complete:false};
const initial = buildInitialState();
const acknowledge = {type:"completeInBasket",itemId:"IB-001",outcome:"Acknowledge and create follow-up task",task} as const;

describe("Clinic handoffs", () => {
  it("opens the intended patient and inbox item in each case", () => {
    for (const patient of initial.patients) {
      const brief = caseBrief(patient)!;
      expect(brief.link.patient).toBe(patient.id);
      if (brief.link.item) expect(initial.inBasket.find(i => i.id === brief.link.item)?.patientId).toBe(patient.id);
    }
    expect(caseBrief({...initial.patients[0],id:"PT-new"})).toBeUndefined();
  });

  it("keeps a ticket selected when the learner returns from the chart", () => {
    const url = new URL(hrefFor({view:"Tickets",item:"TKT-1042"}),"http://localhost");
    expect(parseLocation(url.pathname,url.search)).toMatchObject({view:"Tickets",item:"TKT-1042"});
  });

  it("does not close a critical result without an assigned, same-day task for that patient", () => {
    for (const invalid of [undefined,{...task,owner:""},{...task,due:"2026-09-22"},{...task,patientId:"PT-001"}]) {
      expect(ehrReducer(initial,{...acknowledge,task:invalid},meta)).toBe(initial);
    }
  });

  it("can repair a previously acknowledged critical result without a task or a second call reminder", () => {
    const old = buildInitialState();
    old.inBasket[0].status = "Done";
    old.tasks.push({...task,id:"TASK-001",title:"Call patient about high potassium and repeat test",due:"2026-09-22"});
    expect(resultStatus(old,urgentResults(old)[0])).toBe("Needs an owner");
    const assigned = ehrReducer(old,acknowledge,meta);
    expect(teamTasks(assigned).filter(t => t.patientId === task.patientId)).toEqual([task]);
    expect(ehrReducer(assigned,acknowledge,meta)).toBe(assigned);
  });

  it("keeps a critical result visible across save, handoff, outcome, and reopening", () => {
    let state = ehrReducer(initial,acknowledge,meta);
    expect(resultStatus(state,urgentResults(state)[0])).toBe("Follow-up open");
    expect(taskTarget(state,task).item).toBe("IB-001");
    const toggle = {type:"toggleTask",id:task.id} as const;
    expect(ehrReducer(state,toggle,meta)).toBe(state);
    state = ehrReducer(state,{type:"callTeam",id:task.id},meta);
    expect(state.tasks.at(-1)?.handoff).toContain("Dr. Lin Chen");
    expect(ehrReducer(state,toggle,meta)).toBe(state);
    state = ehrReducer(state,{type:"draftTaskOutcome",id:task.id,text:"Dr. Chen confirmed receipt and spoke to Marcus."},meta);
    state = normalizeState(JSON.parse(JSON.stringify(state)));
    state = ehrReducer(state,toggle,meta);
    expect(urgentResults(state)).toEqual([]);
    expect(state.tasks.at(-1)?.outcome).toContain("Marcus");
    expect(state.audit[0].detail).toContain("Marcus");
    expect(urgentResults(ehrReducer(state,toggle,meta))).toHaveLength(1);
  });

  it("keeps a saved draft editable when a correction is filed on a signed record", () => {
    const patient = initial.patients[0];
    const note = {...patient.notes[0],kind:"Draft" as const,id:"NOTE-D",subjective:"Visit history"};
    let state = ehrReducer(initial,{type:"saveNote",patientId:patient.id,note},meta);
    state = ehrReducer(state,{type:"saveNote",patientId:patient.id,note:{...note,id:"NOTE-A",kind:"Amendment",amendedNoteId:patient.notes[0].id,amendmentReason:"Clarify exam"}},meta);
    expect(state.noteDrafts?.[patient.id].subjective).toBe("Visit history");
    expect(state.patients[0].notes[0]).toEqual(patient.notes[0]);
    expect(state.audit[0].detail).toContain(patient.notes[0].id);
  });
});

describe("Bedside reassessment", () => {
  const order = initial.marOrders.find(o => o.id === "MAR-008-1")!;
  const patientId = order.patientId;
  const prior = bedsideReadings(initial,patientId)[0];
  const entry = {...prior,...bedsideMonitor[patientId],time:SIM_DAY+"T10:10",id:"FS-NEW",seeded:false};
  it("uses the current patient's newest values for the order and handoff", () => {
    const state = ehrReducer(initial,{type:"documentFlowsheet",entry,task:{...task,patientId,owner:"Rapid response team"}},meta);
    const latest = bedsideReadings(state,patientId)[0];
    expect(computeEws(latest).total).toBe(14);
    expect(bedsideSummary(latest)).toContain("96/58");
    expect(medicationHold(order,prior)).toBeUndefined();
    expect(medicationHold(order,latest)).toContain("below 100");
    expect(medicationHold({...order,holdBelow:undefined},latest)).toContain("below 100");
    expect(medicationHold(order,{...latest,hr:55,sbp:100})).toBeUndefined();
    expect(medicationHold(order,{...latest,patientId:"PT-005"})).toContain("file");
    expect(taskTarget(state,state.tasks.at(-1)!).view).toBe("Flowsheets");
  });
  it("rejects an override after the bedside pressure falls and records a hold once", () => {
    const state = ehrReducer(initial,{type:"documentFlowsheet",entry},meta);
    const record = {id:"MADM-held",orderId:order.id,patientId,slot:"09:00",recordedAt:meta.at,simTime:"10:15",performer:"RN"};
    const give = {type:"administerMedication",administration:{...record,outcome:"Given with override",reason:"Pharmacy verified strength"}} as const;
    expect(ehrReducer(state,give,meta)).toBe(state);
    const hold = {type:"holdMedication",administration:{...record,outcome:"Held",reason:"BP below order limit"}} as const;
    const held = ehrReducer(state,hold,meta);
    expect(held.marAdministrations.at(-1)).toEqual(hold.administration);
    expect(ehrReducer(held,{...hold,administration:{...hold.administration,id:"second-attempt"}},meta)).toBe(held);
  });
  it("does not treat a pen barcode as a correction scale", () => {
    expect(medicationHold(initial.marOrders.find(o => o.drugKey === "insulin lispro")!)).toContain("correction scale");
  });
});

describe("Scheduling and the chart", () => {
  const patient = initial.patients[1];
  const visit = initial.appointments.find(a => a.patientId === patient.id)!;
  it("offers only actions appropriate to the visit time", () => {
    const actions = (date: string, time: string) => visitActions({...visit,date,time}, defaultCourseConfig.appointmentRules);
    expect(actions(SIM_DAY,"10:01")).toEqual({checkIn:true,noShow:false,remind:false});
    expect(actions(SIM_DAY,"10:00").noShow).toBe(true);
    expect(actions("2026-09-22","10:00")).toEqual({checkIn:false,noShow:false,remind:true});
    expect(actions("2026-09-28","10:00")).toEqual({checkIn:false,noShow:false,remind:false});
  });
  it("replaces the scheduled snapshot, keeps history, and includes a new visit once", () => {
    const schedule = [{...visit,date:"2026-09-28",provider:"Dr. Patel",providerId:"PRV-PATEL"}, {...visit,date:"2026-10-01",id:"new"}];
    const rows = chartVisits(patient,schedule,defaultCourseConfig);
    expect(rows.filter(row => row.status === "Scheduled")).toHaveLength(2);
    expect(rows[0].id).toBe("new");
    expect(rows[1]).toMatchObject({date:"2026-09-28 09:30",department:"Family medicine",provider:"Dr. Patel",reason:"Follow-up"});
    expect(rows.some(row => row.status === "Completed")).toBe(true);
  });
});
