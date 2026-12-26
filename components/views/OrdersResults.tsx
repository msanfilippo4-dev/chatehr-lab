"use client";

import { useMemo, useState } from "react";
import { NavLink } from "@/components/ui/NavLink";
import { FollowUp } from "./FollowUp";
import { resultStatus, urgentResults } from "@/lib/clinical/handoff";
import { Field, InlineAlert, PageHeader, Panel, SimulationBadge, Status } from "@/components/ui/primitives";
import type { AlertRule, CourseConfig } from "@/lib/config/types";
import { SIMULATION_DATE } from "@/lib/seed";
import type { Order, Patient } from "@/lib/types";
import { nowIso, type ViewProps } from "./shared";

interface FiredAlert { rule: AlertRule; text: string }

const OWNERS = ["Dr. Lin Chen", "Dr. Ravi Patel", "Dr. Ana Morales", "Covering provider on call", "Clinic nurse triage pool"];

/** Evaluate the configured alert rules for a draft order. */
function evaluateAlerts(config: CourseConfig, name: string, type: Order["type"], patient: Patient, existing: Order[]): FiredAlert[] {
  const fired: FiredAlert[] = [];
  for (const rule of config.alertRules) {
    let pattern: RegExp;
    try {
      pattern = new RegExp(rule.orderPattern, "i");
    } catch {
      continue;
    }
    if (!pattern.test(name)) continue;
    if (rule.kind === "allergy") {
      let allergen: RegExp | null = null;
      if (rule.allergenPattern) {
        try { allergen = new RegExp(rule.allergenPattern, "i"); } catch { continue; }
      }
      if (type === "Medication" && allergen && patient.allergies.some((item) => allergen.test(item.allergen))) {
        const documented = patient.allergies.map((item) => `${item.allergen}${item.reaction ? ` (${item.reaction}, ${item.severity})` : ""}`).join("; ");
        fired.push({ rule, text: `${rule.message} Documented: ${documented}.` });
      }
    } else if (rule.kind === "duplicate") {
      if (existing.some((order) => order.name.toLowerCase() === name.toLowerCase() && order.status !== "Reviewed")) fired.push({ rule, text: rule.message });
    } else if (rule.kind === "interaction") {
      // Teaching flaw (see ticket TKT-1048): any potassium ever flagged High triggers this rule.
      if (type === "Medication" && patient.results.some((result) => result.name === "Potassium" && result.flag === "High")) fired.push({ rule, text: rule.message });
    }
  }
  return fired;
}

function alertTitle(rule: AlertRule) {
  const kind = rule.kind === "allergy" ? "Drug-allergy warning" : rule.kind === "duplicate" ? "Possible duplicate order" : "Interaction warning";
  return `${rule.severity}: ${kind}`;
}

export function OrdersResults(props: ViewProps) {
  const { state, patient } = props;
  const existing = state.orders.filter((order) => order.patientId === patient.id);
  return (
    <div className="orders-view">
      <PageHeader eyebrow="Clinical" title="Orders & Results" subtitle="Practice orders generate sample results immediately. The original lab report stays in the chart." actions={<SimulationBadge />} />
      {urgentResults(state,patient.id).map(item => <div key={item.id} className="critical-notice order-context">
        <b>{item.subject} · {resultStatus(state,item)}</b><span>Confirm direct clinician contact. Entering an order leaves follow-up open.</span>
        <NavLink target={{view:"In Basket",item:item.id,role:item.pool,patient:patient.id}} navigate={props.navigate} className="text-link" icon={null}>Review result ›</NavLink>
      </div>)}
      <div className="grid two-one">
        <OrderList key={"history-" + patient.id} {...props} existing={existing} />
        <OrderEntry key={"entry-" + patient.id} {...props} existing={existing} />
      </div>
    </div>
  );
}

function OrderList({ patient, state, navigate, dispatch, makeId, readOnly, existing }: ViewProps & { existing: Order[] }) {
  const [owners, setOwners] = useState<Record<string,string>>({});
  const tasks = state.tasks.filter(t => t.patientId === patient.id && t.sourceOrderId);
  const original = state.inBasket.filter(i => i.kind === "Result" && i.patientId === patient.id);

  return (
    <Panel title="Orders and results" subtitle={`${patient.name} · Confirm receipt, then assign follow-up and track the task to completion.`}>
      {original.map(i => <NavLink key={i.id} target={{view:"In Basket",role:i.pool,item:i.id,patient:patient.id}} navigate={navigate} className="review-link" icon={null}>
        Original report · {i.result?.collectedAt.slice(0,10)} · {i.subject} · {resultStatus(state,i)} ›
      </NavLink>)}
      {existing.length > 0 && <table>
        <thead><tr><th>Type</th><th>Order</th><th>Status</th><th>Result</th><th>Action</th></tr></thead>
        <tbody>
          {existing.map((order) => (
            <tr key={order.id}>
              <td>{order.type}</td>
              <td>
                {order.name}
                <small>{order.details}</small>
                {order.overrideReason && <small className="danger-text">Override: {order.overrideReason}</small>}
              </td>
              <td>
                <Status tone={order.status === "Reviewed" ? "good" : order.status === "Final" ? "warn" : "neutral"}>{order.status}</Status>
                {order.acknowledgedAt && <small>Acknowledged {new Date(order.acknowledgedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>}
              </td>
              <td>{order.result ?? "—"}</td>
              <td>
                <div className="button-row">
                  {order.status === "Final" && !order.acknowledgedAt && (
                    <button type="button" disabled={readOnly} onClick={() => dispatch({ type: "acknowledgeResult", orderId: order.id })}>Acknowledge</button>
                  )}
                  {order.status === "Final" && <>
                    <label>Follow-up task owner
                      <select disabled={readOnly} value={owners[order.id] ?? ""} onChange={e => setOwners({...owners,[order.id]:e.target.value})}>
                        <option value="">Choose a recipient</option>
                        {OWNERS.map(owner => <option key={owner}>{owner}</option>)}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={readOnly || !owners[order.id]}
                      onClick={() => dispatch({
                        type: "reviewResult",
                        orderId: order.id,
                        task: { id: makeId("TASK"), patientId: patient.id, title: `Follow up ${order.name}: ${order.result ?? "order"}`, due: SIMULATION_DATE, complete: false, owner: owners[order.id] },
                      })}
                    >
                      Create follow-up
                    </button>
                  </>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>}
      {!existing.length && <p className="empty">No practice orders yet. Choose an order for {patient.name} to check for warnings.</p>}
      {tasks.length > 0 && <div className="order-follow">
        <h3>Result follow-up</h3>
        {tasks.map(task => <FollowUp key={task.id} task={task} state={state} dispatch={dispatch} navigate={navigate} readOnly={readOnly} />)}
      </div>}
    </Panel>
  );
}

function OrderEntry({ config, patient, dispatch, makeId, readOnly, existing }: ViewProps & { existing: Order[] }) {
  const medications = config.medicationExamples;
  const labs = config.labExamples;
  const [type, setType] = useState<Order["type"]>("Medication");
  const [name, setName] = useState("");
  const [details, setDetails] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [message, setMessage] = useState("");
  const alerts = useMemo(() => evaluateAlerts(config, name, type, patient, existing), [config, name, type, patient, existing]);
  const needsOverride = alerts.some((alert) => alert.rule.requiresOverrideReason);
  const options = type === "Medication" ? medications.map((item) => item.name) : labs.map((item) => item.name);

  function choose(orderType: Order["type"], value: string) {
    if (type !== orderType || name !== value) setOverrideReason("");
    setType(orderType);
    setMessage("");
    if (orderType === "Medication") {
      const med = medications.find((item) => item.name === value);
      setName(med?.name ?? value);
      setDetails(med?.id === "MED-SZC" && med.sig === "Mix one packet in water and drink now; repeat BMP in 6 hours"
        ? "Training order only · confirm the plan with the responsible clinician" : med?.sig ?? "");
    } else {
      const lab = labs.find((item) => item.name === value) ?? labs[0];
      setName(lab?.name ?? value);
      setDetails(lab ? `${lab.specimen} · ${patient.location ? "ward collection" : "clinic collection"}` : "");
    }
  }

  function place() {
    if (!name || !details.trim()) return setMessage("Choose an order and enter the details.");
    if (needsOverride && overrideReason.trim().length < 15) {
      setMessage("Choose an alternative or record a specific clinical reason (15+ characters) for overriding the warning.");
      return;
    }
    const lab = labs.find((item) => item.name === name);
    const order: Order = {
      id: makeId("ORD"),
      patientId: patient.id,
      type,
      name,
      details,
      status: type === "Laboratory" && lab?.sampleResult?.trim() ? "Final" : "Submitted",
      orderedAt: nowIso(),
      warnings: alerts.map((alert) => `${alert.rule.severity}: ${alert.rule.kind}`),
      ...(type === "Laboratory" ? { result: lab?.sampleResult ?? "Result pending" } : {}),
    };
    dispatch({ type: "placeOrder", order, overrideReason: needsOverride ? overrideReason.trim() : undefined });
    if (type === "Laboratory") setMessage(order.status === "Final" ? "Laboratory order placed. A simulated final result is now waiting for acknowledgment." : "Laboratory order placed. No sample result is configured.");
    else if (needsOverride) setMessage("Order placed with a documented override. The alert and your reason are in the audit trail.");
    else setMessage("Order placed.");
    setOverrideReason("");
  }

  return (
    <Panel title="Enter simulated order" subtitle="Confirm the patient, indication and order details before submitting.">
      <div className="form-stack panel-pad">
        <Field label="Order type">
          <select value={type} onChange={(event) => choose(event.target.value as Order["type"], "")} disabled={readOnly}>
            <option>Medication</option>
            <option>Laboratory</option>
          </select>
        </Field>
        <Field label={type === "Medication" ? "Medication" : "Test"}>
          <select value={name} onChange={(event) => choose(type, event.target.value)} disabled={readOnly}>
            {options.map((option) => <option key={option}>{option}</option>)}
            {!name && <option value="">Choose a medication</option>}
          </select>
        </Field>
        {type === "Medication" && /sodium zirconium cyclosilicate/i.test(name) && (
          <InlineAlert tone="warn" title="Order-entry exercise only">
            <p>Escalate a critical result directly to the responsible clinician. This binder has a delayed onset and is unsuitable for emergency treatment of life-threatening hyperkalemia. <a href="https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8833d6e6-33ab-4ea9-b78f-3ec30a904ef8" target="_blank" rel="noreferrer">Prescribing information</a></p>
          </InlineAlert>
        )}
        <Field label="Details">
          <textarea rows={3} value={details} onChange={(event) => setDetails(event.target.value)} disabled={readOnly} />
        </Field>
        {alerts.map((alert) => (
          <InlineAlert key={alert.rule.id} tone={alert.rule.severity === "Critical" ? "danger" : "warn"} title={alertTitle(alert.rule)}>
            <p>{alert.text}</p>
            {alert.rule.kind === "interaction" && <p>Potassium history · {patient.results.filter(r => r.name === "Potassium" && r.status === "Final").map(r => `${r.date} · ${r.value} ${r.unit ?? ""}`).join(" / ")}</p>}
          </InlineAlert>
        ))}
        {needsOverride && (
          <div className="override-box">
            <Field label="Override reason (required to continue)" hint="A specific clinical justification, or choose an alternative instead.">
              <textarea rows={2} disabled={readOnly} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder="What did you verify, and who confirmed the plan?" />
            </Field>
          </div>
        )}
        <div><button className="primary" onClick={place} disabled={readOnly || !name}>Submit simulated order</button></div>
        {message && <p className={`form-message ${message.startsWith("Choose") ? "error" : "success"}`} role="status">{message}</p>}
      </div>
    </Panel>
  );
}
