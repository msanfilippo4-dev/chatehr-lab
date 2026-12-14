"use client";

import { useState } from "react";
import { InlineAlert, Panel, SimpleTable, SimulationBadge, Status } from "@/components/ui/primitives";
import type { CodeEntry } from "@/lib/config/types";
import { ACTION } from "@/lib/actions";
import { NavLink } from "@/components/ui/NavLink";
import { formatDob, isAbnormal, matchesPatient, resultFlag, resultValue } from "@/lib/patient";
import type { AuditEvent, NoteVersion, Patient } from "@/lib/types";
import type { ViewProps } from "./shared";

const TABS = ["Summary", "Problems", "Medications", "Allergies", "Vitals", "Results", "Notes", "Encounters", "Audit", "Coding"] as const;
type Tab = (typeof TABS)[number];

function tabFromParam(value: string | undefined): Tab | undefined {
  if (!value) return undefined;
  return TABS.find((tab) => tab.toLowerCase() === value.toLowerCase());
}

export function Patients(props: ViewProps) {
  const { state, dispatch, patient, chartTab } = props;
  const tab = tabFromParam(chartTab) ?? "Summary";

  function chooseTab(next: Tab) {
    props.navigate({ view: "Patients", tab: next });
    if (next === "Audit") dispatch({ type: "reviewAudit", patientId: patient.id });
  }

  return (
    <div className="grid directory records">
      <PatientDirectory {...props} />
      <Panel className="chart-record" title="Chart review" subtitle={patient.location} actions={<>
        <NavLink target={{view:"Encounter",patient:patient.id}} navigate={props.navigate} icon="note">Encounter</NavLink>
        <NavLink target={{view:"Orders & Results",patient:patient.id}} navigate={props.navigate} icon="flask">Orders &amp; Results</NavLink>
        {state.marOrders.some(o => o.patientId === patient.id) && <NavLink target={{view:"eMAR",role:"Nurse",patient:patient.id}} navigate={props.navigate} icon="pill">eMAR</NavLink>}
      </>}>
        <DuplicateAlert {...props} />
        <div className="subtabs" role="tablist" onKeyDown={e => {
          const n = TABS.indexOf(tab);
          const position = ({ ArrowRight: n+1, ArrowLeft: n-1, Home: 0, End: TABS.length-1 } as Record<string,number>)[e.key];
          if (position === undefined) return;
          e.preventDefault();
          const index = (position + TABS.length) % TABS.length;
          chooseTab(TABS[index]);
          e.currentTarget.querySelectorAll("button")[index]?.focus();
        }} aria-label="Chart sections">
          {TABS.map((item) => (
            <button key={item} role="tab" tabIndex={tab === item ? 0 : -1} aria-selected={tab === item} className={tab === item ? "active" : ""} onClick={() => chooseTab(item)}>{item}</button>
          ))}
        </div>
        {tab === "Summary" && <SummaryTab {...props} choose={chooseTab} />}
        {tab === "Problems" && (
          <SimpleTable heads={["Code", "Problem", "Onset", "Status"]} rows={patient.problems.map((item) => [<strong key="c">{item.code}</strong>, item.display, item.onset, item.status ?? "Active"])} />
        )}
        {tab === "Medications" && (
          <SimpleTable
            heads={["Medication", "Instructions", "Route · frequency", "Status"]}
            rows={patient.medications.map((item) => [
              <span key="n">{item.name}{item.indication && <small>For {item.indication.toLowerCase()} · {item.prescriber}</small>}</span>,
              item.sig,
              [item.route, item.frequency].filter(Boolean).join(" · ") || "—",
              <Status key="s" tone={item.status === "Active" ? "good" : "warn"}>{item.status}</Status>,
            ])}
          />
        )}
        {tab === "Allergies" && <AllergiesTab patient={patient} />}
        {tab === "Vitals" && (
          <SimpleTable
            heads={["Date", "Blood pressure", "Heart rate", "Resp rate", "Temp", "SpO₂", "Weight"]}
            rows={patient.vitals.map((item) => [item.date, item.bp, String(item.hr), item.rr ? String(item.rr) : "—", item.temp ?? "—", item.spo2 ? `${item.spo2}%` : "—", item.weight])}
          />
        )}
        {tab === "Results" && <ResultsTab key={patient.id} {...props} />}
        {tab === "Notes" && <NotesTab key={patient.id} patient={patient} />}
        {tab === "Encounters" && (
          <SimpleTable
            heads={["Date", "Type", "Provider", "Department", "Reason", "Status"]}
            rows={(patient.encounters ?? []).map((item) => [item.date, item.type, item.provider, item.department, item.reason, <Status key="s" tone={item.status === "Completed" ? "good" : item.status === "No-show" ? "danger" : "info"}>{item.status}</Status>])}
          />
        )}
        {tab === "Audit" && (
          <SimpleTable
            heads={["Time", "Actor", "Action", "Detail"]}
            rows={state.audit.filter((event) => !event.patientId || event.patientId === patient.id).slice(0, 25).map((event) => [new Date(event.timestamp).toLocaleString(), event.actor, event.action, event.detail])}
          />
        )}
        {tab === "Coding" && (
          <CodeSearch patientId={patient.id} audit={state.audit} icd={props.config.icd10Catalog} cpt={props.config.cptCatalog} version={props.config.meta.version} readOnly={props.readOnly} onUse={(entry) => dispatch({ type: "useCode", patientId: patient.id, entry })} />
        )}
      </Panel>
    </div>
  );
}

function PatientDirectory({ state, dispatch, patient, selectPatient, setView }: ViewProps) {
  const [query, setQuery] = useState("");
  const filtered = state.patients.filter((item) => matchesPatient(item,query));
  return (
    <Panel title="Patient search" subtitle={`${filtered.length} of ${state.patients.length} charts`} actions={<button onClick={() => setView("Registration")}>New patient</button>}>
      <input className="search" aria-label="Search patients" placeholder="Name, MRN, or date of birth" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="patient-list">
        {!filtered.length && <p className="empty" role="status">No matches. Try another name, MRN, or birth date.</p>}
        {filtered.map((item) => (
          <button
            aria-current={item.id === patient.id ? "true" : undefined} className={item.id === patient.id ? "selected" : ""}
            key={item.id}
            onClick={() => { selectPatient(item.id); dispatch({ type: "openChart", patientId: item.id }); }}
          >
            <strong>{item.name}</strong>
            <span>MRN {item.mrn} · {formatDob(item.dob)}{item.location ? ` · ${item.location}` : ""}</span>
            {item.duplicateCandidate && <Status tone="warn">Possible duplicate</Status>}
            {item.registeredAt && <Status tone="info">New</Status>}
          </button>
        ))}
      </div>
    </Panel>
  );
}

function DuplicateAlert({ state, dispatch, patient, setView, readOnly }: ViewProps) {
  const duplicate = patient.duplicateCandidate ? state.patients.find((item) => item.id === patient.duplicateCandidate) : null;
  if (!duplicate) return null;
  const escalated = state.audit.some((event) => event.action === "Escalate identity review" && event.patientId === patient.id);
  return (
    <InlineAlert tone="warn" title="Possible duplicate record">
      <p>Compare identifiers with {duplicate.name} ({duplicate.mrn}). Do not merge based on name alone.</p>
      <div className="button-row">
        <button type="button" disabled={readOnly} onClick={() => dispatch({ type: "escalateIdentity", patientId: patient.id, candidateId: duplicate.id })}>
          {escalated ? "Sent to HIM identity queue ✓ (send again)" : "Send to HIM identity queue"}
        </button>
        <button type="button" onClick={() => setView("MPI")}>Open MPI workbench</button>
      </div>
    </InlineAlert>
  );
}

function VitalTrend({ patient }: {patient: Patient}) {
  const readings = [...patient.vitals].sort((a,b) => a.date.localeCompare(b.date));
  const latest = readings.at(-1);
  if (!latest) return <p>No observations recorded.</p>;
  const points = readings.map(v => ({date:Date.parse(v.date), value:v.hr})).filter(v => Number.isFinite(v.date) && v.value > 0);
  const first = points[0]?.date;
  const last = points.at(-1)?.date ?? first;
  const lo = Math.min(...points.map(v => v.value)), hi = Math.max(...points.map(v => v.value));
  const xy = points.map(v => [8 + 204*(v.date-first)/(last-first || 1), 45-34*(v.value-lo)/(hi-lo || 1)]);
  return <>
    <div className="vital-values">
      <span>BP <b>{latest.bp || "—"}</b> mmHg</span>
      <span>HR <b>{latest.hr || "—"}</b> bpm</span>
      {latest.spo2 && <span>SpO₂ <b>{latest.spo2}%</b></span>}
      <span>Weight <b>{latest.weight || "—"}</b></span>
    </div>
    <small>Chart vitals · {latest.date}</small>
    {last > first && <figure className="trend">
      <figcaption>Heart rate · {lo}–{hi} bpm</figcaption>
      <svg viewBox="0 0 220 56" role="img" aria-label={points.map(v => new Date(v.date).toISOString().slice(0,10) + ", " + v.value + " bpm").join(". ")}>
        <path stroke="#d5e2eb" d="M0 10H220 M0 28H220 M0 46H220" strokeDasharray="3 3"/>
        <polyline fill="none" stroke="#137e85" strokeWidth="2" points={xy.map(pair=>pair.join(",")).join(" ")} />
        {xy.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="3.6" fill="#0e7281" stroke="white"><title>{new Date(points[i].date).toISOString().slice(0,10)} · {points[i].value} bpm</title></circle>)}
      </svg>
      <small>{new Date(first).toISOString().slice(0,10)} <span>{new Date(last).toISOString().slice(0,10)}</span></small>
    </figure>}
  </>;
}

function SummaryTab({ patient, choose, state, navigate }: ViewProps & { choose: (tab:Tab)=>void }) {
  const problems = patient.problems.filter(item=>item.status !== "Resolved");
  const meds = patient.medications.filter(item=>item.status === "Active" || item.status === "On hold" || item.status === "Needs verification");
  const results = [...patient.results].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);
  const notices = state.inBasket.filter(i => i.patientId === patient.id && i.kind === "Result" && i.status === "Open");
  return (
    <div className="clinical-summary">
      <section>
        <button onClick={()=>choose("Results")}>Recent results <span>All results ›</span></button>
        {notices.map(item => <NavLink key={item.id} target={{view:"In Basket",role:item.pool,item:item.id}} navigate={navigate} icon="inbox"
          className={item.priority === "Critical" ? "critical-notice" : "review-link"}>{item.subject} · In Basket ›</NavLink>)}
        {results.map((r,i) => <div className="report-row" key={i}><time>{r.date.slice(5)}</time> {r.name}
          <b className={isAbnormal(r)?"danger-text":""}>{resultValue(r)} {isAbnormal(r) && r.flag}</b></div>)}
        {!results.length && <p>No chart results.</p>}
      </section>
      <section>
        <button onClick={()=>choose("Vitals")}>Vital signs <span>History ›</span></button>
        <VitalTrend patient={patient}/>
        {patient.location && <NavLink target={{view:"Flowsheets",role:"Nurse",patient:patient.id}} navigate={navigate} icon={null}>See bedside flowsheets</NavLink>}
      </section>
      <section>
        <button onClick={()=>choose("Problems")}>Problem list <span>{problems.length} current ›</span></button>
        {problems.map((item,i) => <div className="report-row" key={i}><code>{item.code}</code>{item.display}</div>)}
        {!problems.length && <p>No current problems listed.</p>}
        <button onClick={()=>choose("Allergies")}>Allergies &amp; intolerances <span>Review ›</span></button>
        {patient.allergies.map((item,i) => <div key={i} className="report-row">{item.allergen}<b>{item.reaction}</b></div>)}
        {!patient.allergies.length && <p>No allergy history documented.</p>}
      </section>
      <section>
        <button onClick={()=>choose("Medications")}>Medication list <span>All medications ›</span></button>
        {meds.map((item,i) => <div className="med-line" key={i}><b>{item.name}</b> · {item.status}<small>{item.sig}</small></div>)}
        {!meds.length && <p>No current medications listed.</p>}
      </section>
      <section><h3>Demographics &amp; coverage</h3>
      <dl className="facts">
        <div><dt>Address</dt><dd>{patient.address}</dd></div>
        <div><dt>Phone</dt><dd>{patient.phone}</dd></div>
        <div><dt>Preferred language</dt><dd>{patient.language}{patient.interpreterNeeded ? " · interpreter needed" : ""}</dd></div>
        {patient.genderIdentity && <div><dt>Gender identity · sex assigned at birth</dt><dd>{patient.genderIdentity} · {patient.sexAssignedAtBirth ?? "—"}</dd></div>}
        {patient.legalNameOnCoverage && <div><dt>Legal name on coverage</dt><dd>{patient.legalNameOnCoverage} <small className="help">Use for claims only; address the patient as {patient.name.split(" ")[0]} ({patient.pronouns}).</small></dd></div>}
        <div><dt>Coverage</dt><dd>{patient.insurance}{patient.memberId ? ` · ${patient.memberId}` : ""}</dd></div>
        {patient.proxyAccess?.length ? (
          <div><dt>Proxy access</dt><dd>{patient.proxyAccess.map((proxy) => `${proxy.name} (${proxy.relationship}; ${proxy.scope})`).join("; ")}</dd></div>
        ) : null}
      </dl></section>
      <section>
        <h3>Care team</h3>
        <ul className="care-team">
          {(patient.careTeam ?? []).map((member) => <li key={member.name}><strong>{member.name}</strong><span>{member.role}</span></li>)}
          {!(patient.careTeam ?? []).length && <li className="empty">No care team recorded.</li>}
        </ul>
      </section>
    </div>
  );
}

function AllergiesTab({ patient }: { patient: Patient }) {
  return (
    <>
      <SimpleTable
        heads={["Allergen", "Type", "Reaction", "Severity", "Verified"]}
        rows={patient.allergies.map((item) => [
          <strong key="a">{item.allergen}</strong>,
          item.type ? <Status key="t" tone={item.type === "Allergy" ? "danger" : "warn"}>{item.type}</Status> : "—",
          item.reaction || "Not recorded",
          item.severity,
          item.verified ?? "—",
        ])}
      />
      <p className="help chart-help">Verify the substance, symptoms, severity and timing. Record suspected immune reactions separately from intolerances. Both may affect prescribing. Alert behavior depends on the reaction and local rules.</p>
    </>
  );
}

function ResultsTab({ patient, state, navigate }: ViewProps) {
  const [mode, setMode] = useState("All");
  const rows = patient.results.filter(r => mode === "All" || (mode === "Flagged" ? isAbnormal(r) : r.status === "Pending"));
  return (<>
    <div className="review-filter"><label>Show <select value={mode} onChange={e=>setMode(e.target.value)}><option>All</option><option>Flagged</option><option>Pending</option></select></label>
      <span>{rows.length} tests · Ranges supplied by the reporting lab</span></div>
    <table>
      <thead><tr><th>Date</th><th>Test</th><th>Value</th><th>Reference range</th><th>Flag</th><th>Status</th><th>LOINC</th></tr></thead>
      <tbody>
        {rows.map((result, index) => {
          const routed = state.inBasket.find(i => i.patientId === patient.id && i.result?.name === result.name && i.result.collectedAt.slice(0,10) === result.date && i.result.value === result.value);
          return (
          <tr key={`${result.name}-${result.date}-${index}`}>
            <td>{result.date}</td>
            <td>{result.name}{result.orderedBy && <small>Ordered by {result.orderedBy}</small>}</td>
            <td className={isAbnormal(result) ? "abnormal" : ""}>{resultValue(result)}</td>
            <td>{result.range ?? "—"}</td>
            <td>{routed?.priority === "Critical" || isAbnormal(result) ? <Status tone="danger">{routed?.result?.flag ?? resultFlag(result)}</Status> : resultFlag(result)}</td>
            <td>{result.status}{routed && <NavLink className="text-link small-link" icon={null} navigate={navigate} target={{view:"In Basket",item:routed.id,role:routed.pool}}>In Basket · {routed.status}</NavLink>}</td>
            <td><code>{result.loinc ?? "—"}</code></td>
          </tr>
        );})}
        {!rows.length && <tr><td colSpan={7} className="empty">No results in this view.</td></tr>}
      </tbody>
    </table></>
  );
}

function NotesTab({ patient }: { patient: Patient }) {
  const [query, setQuery] = useState("");
  const filtered = patient.notes.filter(n => [n.author,n.kind,n.subjective,n.objective,n.assessment,n.plan,n.amendmentReason].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  if (!patient.notes.length) return <p className="empty chart-help">No notes have been created in this practice workspace.</p>;
  return (
    <div className="timeline">
      <div className="review-filter"><input type="search" aria-label="Find in notes" placeholder="Search author, note text or status" value={query} onChange={e => setQuery(e.target.value)}/><span>{filtered.length} of {patient.notes.length} entries</span></div>
      {filtered.map((note) => <NoteCard key={note.id} note={note} />)}
    </div>
  );
}

function NoteCard({ note }: { note: NoteVersion }) {
  return (
    <article className={note.confidential ? "confidential-note" : ""}>
      <header>
        <strong>
          {note.kind}
          {note.cosignedBy && <span className="cosign"> · co-signed by {note.cosignedBy}</span>}
          {!note.cosignedBy && note.cosignRequestedFrom && <span className="cosign-pending"> · co-signature requested from {note.cosignRequestedFrom}</span>}
        </strong>
        <span>{new Date(note.recordedAt).toLocaleString()} · {note.author} · {note.id}</span>
      </header>
      <div className="note-tags">
        {note.source && <Status tone={note.source === "AI scribe draft accepted" ? "warn" : "neutral"}>Source: {note.source}</Status>}
        {note.confidential && <Status tone="danger">Confidential adolescent note · not for proxy</Status>}
      </div>
      <p><b>S:</b> {note.subjective}</p>
      <p><b>O:</b> {note.objective}</p>
      <p><b>A:</b> {note.assessment}</p>
      <p><b>P:</b> {note.plan}</p>
      {note.amendmentReason && <p><b>Reason:</b> {note.amendmentReason}</p>}
      {note.copiedForwardFrom && <p className="help">Content copied forward from {note.copiedForwardFrom} and re-verified before signing.</p>}
    </article>
  );
}

export function CodeSearch({ patientId, audit, icd, cpt, version, readOnly = false, onUse }: { patientId: string; audit: AuditEvent[]; icd: CodeEntry[]; cpt: CodeEntry[]; version: number; readOnly?: boolean; onUse: (entry: CodeEntry) => void }) {
  const [query, setQuery] = useState("");
  const [system, setSystem] = useState<"All" | "ICD-10-CM" | "CPT">("All");
  const rows = [...icd, ...cpt].filter((code) => (system === "All" || code.system === system) && `${code.system} ${code.code} ${code.display} ${code.use}`.toLowerCase().includes(query.toLowerCase()));
  const icdVersion = icd[0]?.version ?? "FY2027";
  const recorded = audit.filter((event) => event.action === ACTION.USE_CODE_EXAMPLE && event.patientId === patientId && event.provenance !== "imported");
  return (
    <div>
      <InlineAlert tone="info" title={`Teaching code list · configuration version ${version}`}>
        <p>Examples only. {icdVersion} ICD-10-CM applies to dates of service beginning {icd[0]?.effectiveDate ?? "October 1, 2026"}. CPT descriptions are plain-language summaries, not official descriptors. For the September 2026 clinic simulation use FY2026. Select the release in effect for the encounter or inpatient discharge date.</p>
      </InlineAlert>
      {recorded.length > 0 && <p className="form-message success" role="status">Code recorded: {recorded[0].detail}. Return to Assignments to see your completed steps. You do not need to record the same code again.</p>}
      <div className="filter-bar">
        <input className="search" aria-label="Search codes" placeholder="Search code, term, or use" value={query} onChange={(event) => setQuery(event.target.value)} />
        <label>
          System
          <select aria-label="Code system" value={system} onChange={(event) => setSystem(event.target.value as typeof system)}>
            <option>All</option>
            <option>ICD-10-CM</option>
            <option>CPT</option>
          </select>
        </label>
      </div>
      <table>
        <thead><tr><th>System</th><th>Code</th><th>Display</th><th>Represents</th><th>Teaching note</th><th>Evidence</th></tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.system}-${row.code}-${index}`}>
              <td>{row.system}<small>{row.version} · {row.status}</small></td>
              <td><strong>{row.code}</strong></td>
              <td>{row.display}</td>
              <td>{row.use}</td>
              <td><small>{row.teachingNote}</small></td>
              <td><button type="button" disabled={readOnly} onClick={() => onUse(row)} aria-label={`Record use of ${row.system} ${row.code} for ${patientId}`}>{recorded.some((event) => event.context === `${row.system}:${row.code}`) ? "Recorded ✓ (record again)" : "Record use"}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="help chart-help">Diagnosis codes explain why a service happened; CPT codes describe what service was performed. <SimulationBadge /></p>
    </div>
  );
}
