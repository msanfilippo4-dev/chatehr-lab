"use client";

import { useEffect, useMemo, useState } from "react";
import { FollowUp } from "./FollowUp";
import { resultStatus, resultTask, urgentResults, validCriticalTask } from "@/lib/clinical/handoff";
import { NavLink } from "@/components/ui/NavLink";
import { PageHeader, Segmented, SimulationBadge, Status, Tip } from "@/components/ui/primitives";
import { AI_REPLY_ISSUES, INBASKET_OUTCOMES } from "@/lib/seeds/inbasket";
import { SIMULATION_DATE } from "@/lib/seed";
import type { EHRState, InBasketItem, InBasketKind, Patient } from "@/lib/types";
import type { ViewProps } from "./shared";
import { formatDob } from "@/lib/patient";

function formatWhen(date?: string | null) {
  if (!date) return "—";
  return new Date(date).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hourCycle: "h23", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
}

type Pool = InBasketItem["pool"];

const FOLDERS: { kind: InBasketKind; label: string; color: string }[] = [
  { kind: "Result", label: "Results", color: "red" },
  { kind: "Advice request", label: "Patient Advice Requests", color: "" },
  { kind: "Refill request", label: "Rx Refill Requests", color: "" },
  { kind: "Co-sign", label: "Co-sign Notes", color: "" },
  { kind: "AI draft reply", label: "AI Draft Replies", color: "maroon" },
];

const TASK_OWNERS = ["Dr. Lin Chen", "Covering provider on call", "Clinic nurse triage pool", "Dr. Ana Morales"];

function patientName(state: EHRState, id: string) {
  return state.patients.find((patient) => patient.id === id)?.name ?? id;
}

function priorityTone(priority: InBasketItem["priority"]) {
  return priority === "Critical" ? "danger" : priority === "High" ? "warn" : "neutral";
}

export function InBasket(props: ViewProps) {
  const { state, role } = props;
  const requested = state.inBasket.find(row => row.id === props.basketId);
  function firstOpen(p:Pool):InBasketKind {
    return FOLDERS.find(folder => state.inBasket.some(i=>i.pool===p && i.kind===folder.kind && i.status==="Open"))?.kind ?? "Result";
  }
  const [pool, setPool] = useState<Pool>(requested?.pool ?? (role === "Nurse" ? "Nurse" : "Physician/APP"));
  const [folder, setFolder] = useState<InBasketKind>(requested?.kind ?? firstOpen(pool));
  const [showDone, setShowDone] = useState(requested?.status === "Done");
  const [selectedId, setSelectedId] = useState<string | null>(props.basketId ?? null);
  const [showList, setShowList] = useState(!requested);

  useEffect(() => {
    setPool(requested?.pool ?? (role === "Nurse" ? "Nurse" : "Physician/APP"));
  }, [role, requested?.pool]);

  const openIn = (p: Pool, kind?: InBasketKind) => state.inBasket.filter((item) => item.pool === p && item.status === "Open" && (!kind || item.kind === kind)).length;

  const items = useMemo(
    () => state.inBasket
      .filter((item) => item.pool === pool && item.kind === folder && (showDone || item.status === "Open" || item.id === selectedId))
      .sort((a, b) => Number(a.status === "Done") - Number(b.status === "Done") ||
        ["Critical","High","Routine"].indexOf(a.priority) - ["Critical","High","Routine"].indexOf(b.priority) ||
        Date.parse(a.receivedAt) - Date.parse(b.receivedAt)),
    [state.inBasket, pool, folder, showDone, selectedId],
  );
  const selected = items.find((item) => item.id === selectedId) ?? (selectedId ? null : items[0]);

  return (
    <div className="inbasket">
      <PageHeader
        title="In Basket"
        eyebrow="Clinical"
        subtitle="Check the chart, decide who needs to respond and record the plan. Times are Eastern."
        actions={(
          <>
            <Segmented
              label="Pool"
              value={pool}
              onChange={(value) => { setPool(value); setFolder(firstOpen(value)); setSelectedId(null); setShowList(true); }}
              options={[
                { value: "Physician/APP", label: "Physician/APP pool", count: openIn("Physician/APP") },
                { value: "Nurse", label: "Nurse pool", count: openIn("Nurse") },
              ]}
            />
            <SimulationBadge />
          </>
        )}
      />
      <div className={`split three ${selected && !showList ? "reading-message" : ""}`}>
        {selected && !showList && <button type="button" className="ib-mobile-back" onClick={() => setShowList(true)}>
          ‹ {FOLDERS.find(entry => entry.kind === folder)?.label} · All messages
        </button>}
        <aside className="folder-list" aria-label="In Basket folders">
          <h2>Folders</h2>
          <select className="ib-mobile-folder" aria-label="Folder" value={folder}
            onChange={e => { setFolder(e.target.value as InBasketKind); setSelectedId(null); }}>
            {FOLDERS.map(entry => <option key={entry.kind} value={entry.kind}>{entry.label} ({openIn(pool,entry.kind)})</option>)}
          </select>
          {FOLDERS.map((entry) => {
            const count = openIn(pool, entry.kind);
            return (
              <button
                key={entry.kind}
                type="button"
                className={folder === entry.kind ? "active" : ""}
                aria-pressed={folder === entry.kind}
                onClick={() => { setFolder(entry.kind); setSelectedId(null); setShowList(true); }}
              >
                <span>{entry.label}</span>
                <span className={`folder-count ${count ? entry.color : "zero"}`} aria-hidden="true">{count}</span>
              </button>
            );
          })}
          <label className="ib-show-done">
            <input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} />
            Show completed
          </label>
        </aside>
        <section className="pane ib-list" aria-label="Messages">
          {items.length ? (
            <ul className="queue">
              {items.map((item) => (
                <li key={item.id}>
                  <QueueItem taskStatus={item.kind === "Result" ? resultStatus(state,item) : undefined} item={item} name={patientName(state, item.patientId)} selected={selected?.id === item.id} onSelect={() => {
                    setSelectedId(item.id);
                    setShowList(false);
                    props.navigate({view:"In Basket", role:item.pool, item:item.id, patient:item.patientId});
                  }} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty ib-empty">No {showDone ? "" : "open "}items in this folder.</p>
          )}
        </section>
        <section className="pane ib-detail" aria-label="Selected item">
          {selected
            ? <ItemDetail key={selected.id} item={selected} {...props} onPin={() => setSelectedId(selected.id)} />
            : <p className="empty">Select an item to review it.</p>}
        </section>
      </div>
    </div>
  );
}

function QueueItem({ item, name, selected, onSelect, taskStatus }: { taskStatus?:string; item: InBasketItem; name: string; selected: boolean; onSelect: () => void }) {
  const urgent = item.priority !== "Routine";
  return (
    <button type="button" className={`queue-item${selected ? " selected" : ""}`} onClick={onSelect} aria-current={selected ? "true" : undefined}>
      <span className="queue-top">
        <strong>{name} — {item.subject}</strong>
        <span className="queue-meta">{formatWhen(item.receivedAt)}</span>
      </span>
      <span className="queue-body">{item.body}</span>
      <span className="queue-tags">
        {urgent && <span className="dot" aria-hidden="true" />}
        {urgent && <Status tone={priorityTone(item.priority)}>{item.priority}</Status>}
        {item.status === "Done" && <Status tone={taskStatus === "Follow-up open" || taskStatus === "Needs an owner" ? "warn" : "good"}>{taskStatus ?? "Done"}</Status>}
        {item.aiDraft && item.status === "Open" && <Status tone="info">Draft reply</Status>}
      </span>
    </button>
  );
}

function ItemDetail({ item, state, dispatch, navigate, makeId, readOnly, onPin }: { item: InBasketItem; onPin: () => void } & ViewProps) {
  const patient = state.patients.find((row) => row.id === item.patientId);
  const name = patient?.name ?? item.patientId;
  const task = resultTask(state, item);
  const critical = urgentResults(state,item.patientId).find(i => i.id !== item.id);
  const needsOwner = item.kind === "Result" && item.priority === "Critical" && !task;
  const refill = item.messageId === "MSG-007" && state.inBasket.find(i => i.patientId === item.patientId && i.kind === "Refill request");
  const prior = item.result && patient?.results.filter(r => r.name === item.result?.name && r.status === "Final" &&
    r.date < item.result.collectedAt.slice(0,10)).sort((a,b) => b.date.localeCompare(a.date))[0];
  return (
    <div className="ib-detail-body">
      {needsOwner && <div className="critical-notice" role="note"><strong>{item.status === "Open" ? "Unacknowledged critical result" : "No follow-up assigned"}</strong> · Reach the covering clinician now. Confirm who received the result and record the response. Voicemail alone does not confirm receipt.</div>}
      {critical && <NavLink target={{view:"In Basket",role:critical.pool,item:critical.id,patient:critical.patientId}} navigate={navigate} icon={null} className="critical-notice">
        {critical.subject} · {resultStatus(state,critical)}. A portal reply cannot replace direct contact. Review result ›
      </NavLink>}
      <header className="ib-detail-head">
        <h2 className="pane-title">{item.subject}</h2>
        <p className="pane-sub">
          {name}{patient && ` · MRN ${patient.mrn} · DOB ${formatDob(patient.dob)}`} · from {item.from} · received {formatWhen(item.receivedAt)}
        </p>
        <dl className="def-grid">
          <dt>Recipient</dt><dd>{item.recipient}</dd>
          {patient && <><dt>Language</dt><dd>{patient.language}{patient.interpreterNeeded && " · Interpreter needed"}</dd></>}
        </dl>
        {patient && (
          <div className="context-links">
          <NavLink target={{ view: "Patients", patient: patient.id, tab:item.kind === "Result" ? "Results" : "Summary" }} navigate={navigate} icon="chart">
            Open {patient.name}&apos;s chart
          </NavLink>
          {item.kind === "Result" && <NavLink target={{view:"Orders & Results",patient:patient.id,role:"Physician/APP"}} navigate={navigate} icon="flask">Orders &amp; Results</NavLink>}
          {item.messageId && <NavLink target={{view:"Portal", patient:patient.id}} navigate={navigate} icon={null}>Portal messages</NavLink>}
          </div>
        )}
      </header>
      {item.routingNote && (
        <div className="inline-alert warn ib-routing">
          <strong>Routing note</strong>
          <p>{item.routingNote}</p>
        </div>
      )}
      {item.kind !== "AI draft reply" && item.kind !== "Co-sign" && <p className="ib-message">{item.body}</p>}
      {item.kind === "Result" && item.result && <ResultCard result={item.result} prior={prior && `${prior.value} ${prior.unit ?? ""} on ${prior.date}`} />}
      {refill && <NavLink target={{view:"In Basket",role:refill.pool,item:refill.id,patient:refill.patientId}} navigate={navigate} className="review-link" icon={null}>
        Refill request · {refill.outcome ?? "Awaiting decision"} · {refill.refill?.pharmacy} ›
      </NavLink>}
      {item.kind === "Refill request" && item.refill && <RefillCard refill={item.refill} />}
      {item.kind === "Co-sign" && patient && <NoteCard patient={patient} noteId={item.noteId} />}
      {item.kind === "AI draft reply" && (
        <>
          <div className="ib-patient-message">
            <span>Patient message</span>
            <p>{item.body}</p>
          </div>
          {item.aiDraft && (
            <div className="card ai ib-ai-card">
              <h3>Draft for review</h3>
              <p className="ib-ai-meta">Suggested text only. Check each claim against the chart.</p>
              <p className="ib-ai-text">{item.aiDraft.text}</p>
            </div>
          )}
        </>
      )}
      {task && <div className="ib-linked-task">
        <h3>{task.complete ? "Follow-up complete" : "Follow-up open"}</h3>
        <FollowUp task={task} state={state} dispatch={dispatch} navigate={navigate} readOnly={readOnly} />
      </div>}
      {item.status === "Done" && !needsOwner
        ? <DoneSummary item={item} />
        : <ActionForm item={item} state={state} patientName={name} dispatch={dispatch} makeId={makeId} readOnly={readOnly} onPin={onPin} />}
      {item.kind === "AI draft reply"
        ? <Tip>Check the patient, preferred language, medication list and documented plan. Escalate urgent concerns to a clinician. Simulated replies stay in this workspace.</Tip>
        : item.kind === "Result"
          ? <Tip>Acknowledging a result records that you saw it. Check who will act, when the patient was reached and where the team recorded the outcome.</Tip>
          : null}
    </div>
  );
}

function ResultCard({ result, prior }: { prior?:string; result: NonNullable<InBasketItem["result"]> }) {
  const abnormal = Boolean(result.flag);
  return (
    <div className={`card ib-result${/critical/i.test(result.flag) ? " critical" : ""}`}>
      <span className="ib-result-name">{result.name}</span>
      <strong className={`ib-result-value${abnormal ? " abnormal" : ""}`}>{result.value} {result.unit}</strong>
      {result.flag && <span className="chip-pill danger">{result.flag}</span>}
      <dl className="def-grid">
        {prior && <><dt>Previous</dt><dd>{prior}</dd></>}
        <dt>Reference range</dt><dd>{result.range}</dd>
        <dt>Collected</dt><dd>{formatWhen(result.collectedAt)}</dd>
        <dt>Ordered by</dt><dd>{result.orderedBy}</dd>
      </dl>
    </div>
  );
}

function RefillCard({ refill }: { refill: NonNullable<InBasketItem["refill"]> }) {
  return (
    <div className="card soft">
      <h3>Refill request</h3>
      <dl className="def-grid">
        <dt>Medication</dt><dd>{refill.medication}</dd>
        <dt>Pharmacy</dt><dd>{refill.pharmacy}</dd>
        <dt>Last filled</dt><dd>{refill.lastFilled}</dd>
        {refill.note && (<><dt>Note</dt><dd>{refill.note}</dd></>)}
      </dl>
    </div>
  );
}

function NoteCard({ patient, noteId }: { patient: Patient; noteId?: string }) {
  const note = patient.notes.find((row) => row.id === noteId);
  if (!note) return <p className="empty">The note {noteId} is not in this chart.</p>;
  return (
    <div className="card soft ib-note">
      <h3>{note.id} · {note.author} · {formatWhen(note.recordedAt)}</h3>
      <p><b>S:</b> {note.subjective}</p>
      <p><b>O:</b> {note.objective}</p>
      <p><b>A:</b> {note.assessment}</p>
      <p><b>P:</b> {note.plan}</p>
      {note.cosignedBy && <p className="help">Co-signed by {note.cosignedBy} {formatWhen(note.cosignedAt)}</p>}
    </div>
  );
}

function DoneSummary({ item }: { item: InBasketItem }) {
  return (
    <div className="card ib-done">
      <p className="form-message success" role="status">Completed · {item.kind === "Result" ? "Result acknowledged" : item.outcome} · Saved {formatWhen(item.completedAt)}</p>
      <dl className="def-grid">
        {item.reply && (<><dt>Reply</dt><dd>{item.reply}</dd></>)}
        {item.reviewIssues && (<><dt>Issues noted</dt><dd>{item.reviewIssues.length ? item.reviewIssues.join("; ") : "None"}</dd></>)}
      </dl>
    </div>
  );
}

function defaultTaskText(item: InBasketItem, patientName: string) {
  if (item.id === "IB-001") return `Escalate ${patientName}’s critical potassium now. Confirm clinician receipt and document patient contact, the plan and the outcome.`;
  return `Follow up ${item.result?.name ?? "result"} with ${patientName}`;
}

function ActionForm({ item, state, patientName, dispatch, makeId, readOnly, onPin }: { item: InBasketItem; patientName: string; onPin: () => void } & Pick<ViewProps, "state" | "dispatch" | "makeId" | "readOnly">) {
  const critical = item.priority === "Critical" && item.kind === "Result";
  const choices = INBASKET_OUTCOMES[item.kind];
  const outcomes = critical ? choices.filter(o => o.includes("follow-up"))
    : item.kind === "Refill request" ? choices.filter(o => item.pool === "Nurse" ? o !== "Approve refill" : o !== "Approve per nurse protocol")
    : choices;
  const isAi = item.kind === "AI draft reply";
  const savedDraft = state.inBasketDrafts?.[item.id];
  const outcome = savedDraft && outcomes.includes(savedDraft.outcome) ? savedDraft.outcome : isAi || item.kind === "Refill request" ? "" : outcomes[0];
  const owners = critical ? ["Covering provider on call", "Dr. Lin Chen"] : TASK_OWNERS;
  const owner = savedDraft?.owner && owners.includes(savedDraft.owner) ? savedDraft.owner : critical ? "" : owners[0];
  const due = critical ? SIMULATION_DATE : savedDraft?.due ?? SIMULATION_DATE;
  const taskText = savedDraft?.taskText ?? defaultTaskText(item, patientName);
  const reply = savedDraft?.reply ?? (isAi ? item.aiDraft?.text ?? "" : "");
  const issues = savedDraft?.issues ?? [];
  const [error, setError] = useState("");
  const withTask = item.kind === "Result" && /follow-up/i.test(outcome);
  const directReply = outcome === "Reply to patient" || outcome === "Deny and message patient";

  function updateDraft(changes: Partial<NonNullable<EHRState["inBasketDrafts"]>[string]>) {
    setError("");
    dispatch({
      type: "draftInBasket",
      itemId: item.id,
      draft: { outcome, reply, issues, owner, due, taskText, ...changes },
    });
  }

  function toggleIssue(issue: string, on: boolean) {
    updateDraft({ issues: on ? [...issues, issue] : issues.filter((row) => row !== issue) });
  }

  function complete() {
    setError("");
    const draft = item.aiDraft?.text ?? "";
    if (!outcome) return setError("Choose how to handle this request.");
    const task = withTask ? { id: makeId("TASK"), patientId: item.patientId, title: taskText.trim(), due, complete: false, owner } : undefined;
    if (critical && !validCriticalTask(task,item.patientId)) return setError("Choose the clinician taking responsibility now and describe the next step.");
    if (directReply && reply.trim().length < 10) {
      setError("Write a reply to the patient (10+ characters) before completing.");
      return;
    }
    if (withTask && (taskText.trim().length < 10 || !due || due < SIMULATION_DATE || !owner)) {
      setError("Describe the follow-up task and give it a due date.");
      return;
    }
    if (isAi && outcome === "Edit and send" && (!reply.trim() || reply.trim() === draft.trim())) {
      setError("Edit the draft before sending, or choose Send as drafted.");
      return;
    }
    if (isAi && outcome === "Discard and write own reply" && (reply.trim().length < 20 || reply.trim() === draft.trim())) {
      setError("Write your own reply (20+ characters) that replaces the draft.");
      return;
    }
    onPin();
    const sendsReply = isAi ? outcome !== "Discard and route to clinician" : directReply;
    dispatch({
      type: "completeInBasket",
      itemId: item.id,
      outcome,
      reply: sendsReply ? (isAi && outcome === "Send as drafted" ? draft : reply.trim()) : undefined,
      task,
      reviewIssues: isAi ? issues : undefined,
      cosigner: item.kind === "Co-sign" ? "Dr. Chen" : undefined,
    });
  }

  return (
    <div className="ib-action card">
      <h3>{isAi ? "Your review" : "Action"}</h3>
      {isAi && (
        <fieldset className="ib-issues">
          <legend>Issues found in the draft</legend>
          <div className="check-grid">
            {AI_REPLY_ISSUES.map((issue) => (
              <label key={issue} className={issues.includes(issue) ? "checked" : ""}>
                <input type="checkbox" checked={issues.includes(issue)} onChange={(event) => toggleIssue(issue, event.target.checked)} disabled={readOnly} />
                <span>{issue}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="form-stack">
        <label>
          {isAi ? "Decision" : "Action"}
          <select aria-label={isAi ? "Decision" : "Action"} value={outcome} onChange={(event) => updateDraft({ outcome: event.target.value })} disabled={readOnly}>
            {(isAi || item.kind === "Refill request") && <option value="">Choose an action</option>}
            {outcomes.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        {withTask && (
          <div className="ib-task-grid">
            <label>
              Task owner
              <select aria-label="Task owner" value={owner} onChange={(event) => updateDraft({ owner: event.target.value })} disabled={readOnly}>
                {critical && <option value="">Choose a clinician</option>}
                {owners.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label>
              {critical ? "Due now" : "Due date"}
              <input type="date" aria-label="Task due date" value={due} min={SIMULATION_DATE} onChange={(event) => updateDraft({ due: event.target.value })} disabled={readOnly || critical} />
            </label>
            <label className="wide">
              Task
              <textarea rows={2} aria-label="Task description" value={taskText} onChange={(event) => updateDraft({ taskText: event.target.value })} disabled={readOnly} />
            </label>
          </div>
        )}
        {directReply && (
          <label>
            Reply
            <textarea aria-label="Reply to patient" rows={4} value={reply} onChange={(event) => updateDraft({ reply: event.target.value })} placeholder="Tell the patient who will follow up and when." disabled={readOnly} />
          </label>
        )}
        {isAi && (outcome === "Edit and send" || outcome === "Discard and write own reply") && (
          <label>
            Reply text
            <textarea aria-label="Reply text" rows={5} value={reply} onChange={(event) => updateDraft({ reply: event.target.value })} disabled={readOnly} />
          </label>
        )}
        {outcome === "Send as drafted" && <p className="critical-notice">This will record the original text exactly as shown. No message leaves this simulation.</p>}
        <div className="button-row">
          <button type="button" className="primary" onClick={complete} disabled={readOnly}>Complete</button>
        </div>
        {error && <p className="form-message error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
