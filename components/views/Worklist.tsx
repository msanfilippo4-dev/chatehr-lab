"use client";

import { Icon } from "@/components/ui/Icon";
import { assignmentWindow } from "@/lib/assignment-window";
import { resultStatus, resultTask, taskTarget, teamTasks, urgentResults, urgentTask } from "@/lib/clinical/handoff";
import { FollowUp } from "./FollowUp";
import { ClinicDay } from "./ClinicDay";
import { Panel, Status } from "@/components/ui/primitives";
import { NavLink } from "@/components/ui/NavLink";
import type { CourseData } from "@/hooks/useCourseData";
import { slotState } from "@/lib/clinical/mar";
import { computeProgress, mergeSavedProgress, toProgressEvent } from "@/lib/progress";
import { isAbnormal, resultValue } from "@/lib/patient";
import type { EHRState } from "@/lib/types";
import type { ViewProps } from "./shared";

/** Role-aware home: what needs attention today across the simulated organization. */
export function Worklist(props: ViewProps & { courseData?: CourseData | null }) {
  const { state, role, navigate } = props;
  const urgent = urgentResults(state);
  const escalations = state.tasks.filter(t => !t.complete && t.sourceFlowsheetId);
  return (
    <div className="worklist-view">
      <div className="worklist-title"><h1>Worklist</h1><span>{role}</span>
        <div className="work-queues" aria-label="Open work">
          {kpis(state).map(item => (
            <NavLink key={item.view} target={item.view === "eMAR" ? {view:"eMAR", role:"Nurse", patient: state.marOrders.find(o => o.times.some(t => slotState(o,t,state.marAdministrations) === "Overdue"))?.patientId} : { view: item.view }} navigate={navigate} className={item.tone} icon={null}>
              <Icon name={item.icon} size={16} />{item.label} <strong title={item.note}>{item.value}</strong>
            </NavLink>
          ))}
        </div>
      </div>
      {(urgent.length > 0 || escalations.length > 0) && <section className="urgent-work" aria-label="Needs immediate review">
        {urgent.map(item => <NavLink key={item.id} navigate={navigate} icon={null} className="urgent-line"
          target={{view:"In Basket", role:item.pool, patient:item.patientId, item:item.id}}>
          <b>Critical result</b><strong>{state.patients.find(p => p.id === item.patientId)?.name}</strong>
          <span>{item.result ? `${item.result.name} ${item.result.value} ${item.result.unit}` : item.subject} · {resultStatus(state,item)}</span>
          <span>{item.status === "Open" ? "Review result" : "Review follow-up"} ›</span>
        </NavLink>)}
        {escalations.map(task => <NavLink key={task.id} navigate={navigate} icon={null} className="urgent-line" target={taskTarget(state,task)}>
          <b>4 West</b><strong>{state.patients.find(p => p.id === task.patientId)?.name}</strong>
          <span>{task.title}</span><span>Review response ›</span>
        </NavLink>)}
      </section>}
      <ClinicDay state={state} navigate={navigate} />
      <WelcomeCard {...props} />
      <div className="grid two-one">
        <ResultsNeedingAction state={state} navigate={navigate} />
        <div className="stack">
          <TaskList {...props} />
          <PortalInbox state={state} navigate={navigate} />
        </div>
      </div>
    </div>
  );
}

function kpis(state: EHRState) {
  const overdue = state.marOrders.reduce((sum, order) => sum + order.times.filter((slot) => slotState(order, slot, state.marAdministrations) === "Overdue").length, 0);
  const openTickets = state.tickets.filter((ticket) => ticket.status !== "Resolved").length;
  const inBasket = state.inBasket.filter((item) => item.status === "Open").length;
  const critical = state.inBasket.filter((item) => item.status === "Open" && item.priority === "Critical").length;
  const claims = state.claims.filter((claim) => claim.status === "Charge review" || claim.status === "Denied").length;
  return [
    { view: "Tickets" as const, icon: "ticket", label: "Tickets", value: openTickets, note: "Service desk queue", tone: openTickets ? ("warn" as const) : ("good" as const) },
    { view: "In Basket" as const, icon: "inbox", label: "In Basket", value: inBasket, note: critical ? `${critical} critical ${critical === 1 ? "result" : "results"} unacknowledged` : "No unacknowledged critical results", tone: critical ? ("danger" as const) : ("neutral" as const) },
    { view: "eMAR" as const, icon: "pill", label: "Overdue doses", value: overdue, note: "eMAR, simulated clock 10:15", tone: overdue ? ("danger" as const) : ("good" as const) },
    { view: "Billing" as const, icon: "dollar", label: "Claim edits", value: claims, note: "Charge review and denials", tone: claims ? ("warn" as const) : ("good" as const) },
  ];
}

function WelcomeCard({ state, courseData, navigate }: ViewProps & { courseData?: CourseData | null }) {
  const events = state.audit.map(toProgressEvent);
  const assignments = courseData?.assignments ?? [];
  const available = assignments.filter(item =>
    assignmentWindow(item, courseData?.releases.find(row => row.assignment_id === item.id)).open);
  const submitted = (id: string) => courseData?.submissions.find(row => row.assignment_id === id);
  const returned = available.find(item => ["returned", "revision_requested"].includes(submitted(item.id)?.status ?? ""));
  const next = returned ?? available.find(item => !submitted(item.id));
  const received = assignments.filter(item => submitted(item.id)).length;
  const pastDue = next && Date.parse(next.dueAt) < Date.now();
  const cutoff = next
    ? [courseData?.resetMarkers?.[next.id], courseData?.resetMarkers?.["*"]].filter(Boolean).sort().at(-1) ?? null
    : null;
  const progress = next
    ? mergeSavedProgress(
      computeProgress(next, events, { resetCutoff: cutoff }),
      courseData?.progress.find((row) => row.assignment_id === next.id),
      cutoff,
    )
    : null;
  return (
    <section className="welcome-card" aria-label="Assignment overview">
      <div>
        <span className="overview-label">{returned ? "Revision requested" : next ? "Next assignment" : "Course progress"}</span>
        <h2>{next ? `${next.id.replace("FORDMS-", "")} · ${next.shortTitle}` : assignments.length ? `${received} of ${assignments.length} assignments submitted` : "Assignment guides"}</h2>
        {next && progress && <p>{progress.completedUnits} of {progress.totalUnits} actions complete · {pastDue ? "Past due" : "Due"} {next.dueLabel}</p>}
        <details className="role-description">
          <summary>Your analyst role</summary>
          <p>You’re the clinical informatics analyst at Fordham Health. Dana Okafor, the clinical informatics manager, sends you EHR issues from nurses, physicians, the front desk, HIM, and billing.</p>
        </details>
      </div>
      <NavLink target={{ view: "Assignments", assignment: next?.id }} navigate={navigate} className="cta" icon={null}>
        {next ? "Open assignment guide" : "Review assignments"} <Icon name="arrow" size={17} />
      </NavLink>
    </section>
  );
}

function ResultsNeedingAction({ state, navigate }: Pick<ViewProps, "state" | "navigate">) {
  const routed = state.inBasket.filter(item => item.kind === "Result");
  const openResults = routed.filter(item => item.status === "Open" || urgentResults(state).includes(item)).sort((a,b) => Number(b.priority === "Critical") - Number(a.priority === "Critical"));
  const finalOrders = state.orders.filter((order) => order.status === "Final");
  const flagged = state.patients
    .flatMap((patient) => patient.results.filter(result =>
      (isAbnormal(result) || result.status === "Pending") && !routed.some(item =>
        item.patientId === patient.id && item.result?.name === result.name &&
        item.result?.collectedAt.slice(0,10) === result.date && item.result.value === result.value)).map((result, index) => ({ patient, result, key: `${patient.id}-${result.name}-${result.date}-${index}` })))
    .sort((a, b) => b.result.date.localeCompare(a.result.date))
    ;
  return (
    <Panel className="worklist-results" title="Result review" subtitle={`${openResults.length} needing attention · ${finalOrders.length} lab orders awaiting review`}>
      <table>
        <thead><tr><th>Patient</th><th>Result</th><th>Value</th><th>State</th></tr></thead>
        <tbody>
          {openResults.map((item) => {
            const patient = state.patients.find((row) => row.id === item.patientId);
            return (
              <tr key={item.id} className={item.priority === "Critical" ? "row-critical" : ""}>
                <td>{patient?.name}</td>
                <td>{item.result?.name ?? item.subject}<small>{resultTask(state,item)?.owner ?? item.recipient}</small></td>
                <td className="danger-text">{item.result ? `${item.result.value} ${item.result.unit}` : "—"}</td>
                <td>
                  <Status tone={item.priority === "Critical" ? "danger" : "warn"}>{item.priority === "Critical" ? "Critical · " + resultStatus(state,item) : "In Basket · open"}</Status>
                  <NavLink target={{ view: "In Basket", role: item.pool, item: item.id, patient: item.patientId }} navigate={navigate} className="text-link small-link" icon={null}>Open In Basket</NavLink>
                </td>
              </tr>
            );
          })}
          {finalOrders.map((order) => {
            const patient = state.patients.find((row) => row.id === order.patientId);
            return (
              <tr key={order.id}>
                <td>{patient?.name}</td>
                <td>{order.name}</td>
                <td>{order.result}<NavLink target={{ view:"Orders & Results", patient:order.patientId }} navigate={navigate} className="text-link small-link" icon={null}>Review order</NavLink></td>
                <td><Status tone={order.acknowledgedAt ? "warn" : "danger"}>{order.acknowledgedAt ? "Acknowledged · follow-up open" : "Final · not acknowledged"}</Status></td>
              </tr>
            );
          })}
          {!openResults.length && !finalOrders.length && <tr><td colSpan={4}>No open results in these queues.</td></tr>}
        </tbody>
      </table>
      {flagged.length > 0 && <details className="result-history">
        <summary>Other flagged or pending tests in chart history ({flagged.length})</summary>
        <p>These tests have no linked inbox item. Check the chart for any previous follow-up.</p>
        <table><thead><tr><th>Patient</th><th>Test</th><th>Value</th><th>State</th></tr></thead>
        <tbody>
          {flagged.map(({ patient, result, key }) => (
            <tr key={key}>
              <td><NavLink target={{view:"Patients",patient:patient.id,tab:"Results"}} navigate={navigate} className="text-link" icon={null}>{patient.name}</NavLink></td>
              <td>{result.name}<small>{result.date}</small></td>
              <td className={isAbnormal(result) ? "danger-text" : ""}>{resultValue(result)}</td>
              <td><Status tone="neutral">{result.status === "Pending" ? "Ordered · no result" : `${result.flag} · in chart`}</Status></td>
            </tr>
          ))}
        </tbody>
      </table></details>}
    </Panel>
  );
}

function TaskList(props: ViewProps) {
  const tasks = teamTasks(props.state);
  const active = tasks.filter(t => !t.complete).sort((a,b) =>
    Number(urgentTask(props.state,b)) - Number(urgentTask(props.state,a)) || a.due.localeCompare(b.due));
  const done = tasks.filter(t => t.complete);
  const list = (rows: typeof tasks) => <ul className="task-list">
    {rows.map(task => <li key={task.id}><FollowUp task={task} {...props} showPatient /></li>)}
  </ul>;
  return <Panel title="Team tasks" subtitle={`${active.length} open · Select a name to review the source.`}>
    {active.length ? list(active) : <p className="empty">No open tasks.</p>}
    {!!done.length && <details className="result-history"><summary>Completed tasks ({done.length})</summary>{list(done)}</details>}
  </Panel>;
}

function PortalInbox({ state, navigate }: Pick<ViewProps, "state" | "navigate">) {
  const newMessages = state.messages.filter(message => message.status !== "Resolved").sort((a,b) => b.date.localeCompare(a.date));
  return (
    <Panel title="Portal messages" subtitle={`${newMessages.length} awaiting a response`}>
      <ul className="task-list">
        {newMessages.map((message) => {
          const patient = state.patients.find((row) => row.id === message.patientId);
          return (
            <li key={message.id}>
              <NavLink target={{ view: "Portal", patient: message.patientId }} navigate={navigate} className="text-link" icon={null}>{message.subject}</NavLink>
              <small>{patient?.name}{message.proxy ? " · proxy" : ""} · {message.date} · {message.routedTo ?? "New"}</small>
            </li>
          );
        })}
        {!newMessages.length && <li className="empty">No messages awaiting a response.</li>}
      </ul>
    </Panel>
  );
}
