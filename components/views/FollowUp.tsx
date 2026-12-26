"use client";

import { NavLink } from "@/components/ui/NavLink";
import { Status } from "@/components/ui/primitives";
import { taskTarget, urgentTask } from "@/lib/clinical/handoff";
import { SIM_DAY } from "@/lib/clinical/mar";
import type { Task } from "@/lib/types";
import type { ViewProps } from "./shared";

type Props = Pick<ViewProps, "state" | "dispatch" | "navigate" | "readOnly"> & { task: Task; showPatient?: boolean };

/** The worklist and the originating result or flowsheet edit the same follow-up. */
export function FollowUp({ task, state, dispatch, navigate, readOnly, showPatient }: Props) {
  const urgent = urgentTask(state, task);
  const patient = state.patients.find(p => p.id === task.patientId);
  const due = urgent ? "Now" : task.due === SIM_DAY ? "Today" : task.due;
  const save = () => dispatch({ type: "toggleTask", id: task.id });
  return <div className="follow-up">
    <div className="follow-up-heading">
      {showPatient && <NavLink target={taskTarget(state,task)} navigate={navigate} className="text-link" icon={null}>
        {patient?.name ?? task.patientId} ›
      </NavLink>}
      <Status tone={task.complete ? "good" : urgent ? "danger" : "neutral"}>{task.complete ? "Complete" : due}</Status>
      <span>{task.owner || "Unassigned"}</span>
    </div>
    <p>{task.title}</p>
    {task.complete ? <>
      {task.outcome && <p className="task-outcome">{task.outcome}</p>}
      <small>{task.completedBy}{task.completedAt && " · Saved " + new Date(task.completedAt).toLocaleString()}</small>
      {!readOnly && <button className="task-reopen" type="button" onClick={save}>Reopen</button>}
    </> : urgent && !task.handoff ? <>
      <button type="button" disabled={readOnly} onClick={() => dispatch({type:"callTeam",id:task.id})}>
        {task.sourceFlowsheetId ? "Call response team" : "Call clinician"} (simulation)
      </button>
    </> : <details open={!!task.outcomeDraft || !!task.handoff}>
      <summary>{task.outcomeDraft ? "Continue outcome note" : "Record outcome"}</summary>
      {task.handoff && <p className="task-outcome" role="status"><b>Simulated call</b> · {task.handoff}</p>}
      <label>{urgent ? "Who responded, when, and what happened next?" : "What did the team do, and what was the outcome?"}
        <textarea rows={3} maxLength={1200} disabled={readOnly} value={task.outcomeDraft ?? ""}
          onChange={e => dispatch({ type:"draftTaskOutcome", id: task.id, text: e.target.value })} />
      </label>
      <button type="button" className="primary" disabled={readOnly || !task.outcomeDraft?.trim()} onClick={save}>Complete task</button>
    </details>}
  </div>;
}
