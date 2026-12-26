"use client";

import { useState } from "react";
import { NavLink } from "@/components/ui/NavLink";
import { urgentResults, resultStatus } from "@/lib/clinical/handoff";
import { Field, InlineAlert, PageHeader, Panel, SimulationBadge, Status } from "@/components/ui/primitives";
import type { RoutingRule } from "@/lib/config/types";
import { resultValue } from "@/lib/patient";
import type { PortalMessage } from "@/lib/types";
import type { ViewProps } from "./shared";

/** Pool used when no routing rule matches a message. */
export const GENERAL_POOL = "General message pool (unowned)";

const SPANISH_HINT = /\b(hola|gracias|presión|medicina|necesita|pueden|buenas|mis|lecturas)\b/i;

export function suggestedRoute(rules: RoutingRule[], text: string): RoutingRule | null {
  for (const rule of rules) {
    try {
      if (new RegExp(rule.keywordPattern, "i").test(text)) return rule;
    } catch {
      /* an invalid published pattern is skipped */
    }
  }
  return null;
}

export function Portal(props: ViewProps) {
  const { state, patient } = props;
  const patientMessages = state.messages.filter((message) => message.patientId === patient.id);
  return (
    <div className="portal-view">
      <PageHeader
        eyebrow="Patient portal"
        title="Portal messages"
        subtitle="Who should respond, and how soon? Check the suggested team against the full message. A keyword can miss urgency."
        actions={<SimulationBadge />}
      />
      <div className="grid two-one">
        <Panel title="Portal inbox" subtitle={`${patient.name} · ${patientMessages.length} ${patientMessages.length === 1 ? "message" : "messages"}`}>
          {urgentResults(state,patient.id).map(i => <NavLink key={i.id} navigate={props.navigate} target={{view:"In Basket", role:i.pool, item:i.id, patient:patient.id}} className="critical-notice" icon={null}>
            {i.subject} · {resultStatus(state,i)}. Check clinician contact before replying ›
          </NavLink>)}
          {patientMessages.map((message) => <MessageCard key={message.id} {...props} message={message} />)}
          {!patientMessages.length && <p className="empty">No portal messages for {patient.name}.</p>}
          {patient.proxyAccess?.length ? (
            <InlineAlert tone="info" title="Proxy access on file">
              <p>{patient.proxyAccess.map((proxy) => `${proxy.name} (${proxy.relationship}) · ${proxy.scope}`).join("; ")}. Proxy scope limits what the proxy can see and send.</p>
            </InlineAlert>
          ) : null}
        </Panel>
        <PatientView key={props.patient.id} {...props} />
      </div>
    </div>
  );
}

function MessageCard({ state, navigate, config, dispatch, message, readOnly }: ViewProps & { message: PortalMessage }) {
  const suggestion = suggestedRoute(config.routingRules, `${message.subject} ${message.body}`);
  const pools = [...new Set([...config.routingRules.map((rule) => rule.routeTo), GENERAL_POOL])];
  const [routeTo, setRouteTo] = useState(suggestion?.routeTo ?? "");
  const linked = state.inBasket.find(i => i.patientId === message.patientId && i.messageId === message.id);
  const category = config.messageCategories.find((item) => item.id === suggestion?.categoryId);
  const spanish = SPANISH_HINT.test(`${message.subject} ${message.body}`);
  const statusText = `${message.status}${message.routedTo ? ` → ${message.routedTo}` : ""}`;

  return (
    <article className="message">
      <header>
        <div>
          <strong>{message.subject}</strong>
          <span>{message.from} · {message.date}{message.proxy ? " · proxy sender" : ""}{spanish ? " · written in Spanish" : ""}</span>
        </div>
        <Status tone={message.status === "New" ? "warn" : "good"}>{statusText}</Status>
      </header>
      <p lang={spanish ? "es" : undefined}>{message.body}</p>
      {linked && <div className="context-links"><NavLink target={{view:"In Basket",role:linked.pool,item:linked.id,patient:linked.patientId}} navigate={navigate} className="text-link" icon={null}>
        {linked.outcome ?? (linked.aiDraft ? "Review draft reply" : "Open request")} ›
      </NavLink></div>}
      {linked?.reply && <p className="prior-vitals"><strong>Recorded reply</strong> · {linked.reply}</p>}
      {message.status === "New" && (
        <div className="form-stack">
          {suggestion ? (
            <small>Suggested: <strong>{category?.name}</strong> · {suggestion.priority} · {suggestion.routeTo}</small>
          ) : (
            <small className="danger-text">No routing rule matched this message. It would fall to the {GENERAL_POOL.toLowerCase()} with no owner.</small>
          )}
          <Field label="Route to">
            <select value={routeTo} onChange={(event) => setRouteTo(event.target.value)} disabled={readOnly}>
              {!suggestion && <option value="">Choose a team</option>}
              {pools.filter(pool => pool !== GENERAL_POOL).map(pool => <option key={pool}>{pool}</option>)}
            </select>
          </Field>
          <div className="button-row">
            <button disabled={readOnly || !routeTo} onClick={() => dispatch({ type: "routeMessage", id: message.id, routedTo: routeTo, categoryId: suggestion?.categoryId })}>Route message</button>
            {!linked && <button disabled={readOnly} onClick={() => dispatch({ type: "resolveMessage", id: message.id })}>Mark resolved</button>}
          </div>
        </div>
      )}
      {message.status === "Routed" && linked?.status !== "Open" && (
        <div className="button-row">
          <button disabled={readOnly} onClick={() => dispatch({ type: "resolveMessage", id: message.id })}>Mark resolved</button>
        </div>
      )}
    </article>
  );
}

function PatientView({ patient, dispatch, readOnly }: ViewProps) {
  const [reconcileNote, setReconcileNote] = useState("");
  const [sent,setSent] = useState(false);
  const proxy = patient.proxyAccess?.[0];
  // The full-access adolescent case intentionally exposes a confidential-note
  // indicator for the privacy ticket. A scheduling delegate has no chart access.
  const canViewNotes = proxy && /^full portal access\b/i.test(proxy.scope);
  const proxyNotes = canViewNotes ? patient.notes.filter((note) => note.kind !== "Draft") : [];
  const exposed = proxyNotes.filter(note => note.confidential);
  const active = patient.medications.filter(m=>m.status==="Active");
  const other = patient.medications.filter(m=>m.status!=="Active");
  return (
    <Panel title="Patient view" subtitle="Patient account · Training preview">
      <div className="portal-card">
        <h3>Your health summary</h3>
        <p>Check this list against the medicines you take at home. Tell the clinic if a dose has changed or if a medicine is missing.</p>
        <h4>Current medicines</h4>
        {active.length
          ? active.map((item) => <p key={item.name}>{item.name}<small>{item.sig}</small></p>)
          : <p>No medicines are marked active.</p>}
        {other.length > 0 && <><h4>Other medicines on file</h4>{other.map((item,i)=><p key={i}>{item.name} · {item.status}</p>)}</>}
        <h4>Recent results</h4>
        {!patient.results.length && <p>No results yet.</p>}
        {patient.results.slice(0, 5).map((result, index) => (
          <p key={`${result.name}${result.date}${index}`}>
            {result.name}: {resultValue(result)}
            <small>{result.date} · {result.flag ? `${result.flag.toLowerCase()} (reference ${result.range ?? "not shown"})` : result.status === "Pending" ? "waiting for the laboratory" : "no flag reported"}</small>
          </p>
        ))}
        {proxy && (
          <>
            <h4>Proxy access · {proxy.name}</h4>
            <p>{proxy.relationship} · {proxy.scope}</p>
            {canViewNotes ? <b>Visit notes visible to {proxy.name} (proxy)</b> : <p>This access does not include visit notes.</p>}
            {proxyNotes.map((note) => (
              <p key={note.id}>
                {new Date(note.recordedAt).toLocaleDateString()} · {note.author}
                <small>{note.confidential ? "Confidential adolescent note" : note.assessment}</small>
              </p>
            ))}
          </>
        )}
        <Field label="Report a difference in your record">
          <textarea rows={3} placeholder="Which medicine or dose looks different?" value={reconcileNote} onChange={(event) => {setSent(false);setReconcileNote(event.target.value);}} disabled={readOnly} />
        </Field>
        <button disabled={readOnly || !reconcileNote.trim()} onClick={() => {
          dispatch({type:"reconciliationRequest",patientId:patient.id,detail:reconcileNote.trim()});
          setSent(true); setReconcileNote("");
        }}>Send reconciliation request</button>
        {sent && <p role="status">Request recorded for staff review. The medication list is unchanged.</p>}
      </div>
      {exposed.length > 0 && (
        <InlineAlert tone="danger" title="Confidential note visible to proxy">
          <p>The proxy scope is &ldquo;{proxy?.scope}&rdquo;, so {exposed.length} confidential adolescent note(s) appear in the proxy view. Report this through the analyst ticket queue.</p>
        </InlineAlert>
      )}
      <InlineAlert tone="info" title="Message routing">
        <p>FordMS records the correction request in the audit trail and leaves the medication list unchanged. In practice, a clinician reviews the discrepancy with the patient. Use the clinic’s urgent contact process for time-sensitive concerns.</p>
      </InlineAlert>
    </Panel>
  );
}
