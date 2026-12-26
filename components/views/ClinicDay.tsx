"use client";

import { useState } from "react";
import { NavLink } from "@/components/ui/NavLink";
import { Status } from "@/components/ui/primitives";
import { ageOn, allergySummary, formatDob } from "@/lib/patient";
import { bedsideReadings, bedsideSummary, caseBrief } from "@/lib/clinical/handoff";
import { SIM_CLOCK, slotState } from "@/lib/clinical/mar";
import { SIMULATION_DATE } from "@/lib/seed";
import type { Appointment, Patient } from "@/lib/types";
import type { ViewProps } from "./shared";
import { UnitMap } from "./UnitMap";

type Context = Pick<ViewProps, "state" | "navigate">;
const dateKey = (day: Date) => day.toISOString().slice(0, 10);

function ClinicCalendar({ value, change, dates }: { value: string; change: (key: string) => void; dates: Set<string> }) {
  const month = new Date(value.slice(0, 7) + "-01T00:00Z");
  function offset(n: number) {
    return new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth() + n,1));
  }
  const cells = Array.from({ length: month.getUTCDay() + Math.round((+offset(1) - +month)/86400000) },
    (_,i) => new Date(+month + (i - month.getUTCDay()) * 86400000));
  return <div className="clinic-cal">
    <div><button aria-label="Previous month" onClick={() => change(dateKey(offset(-1)))}>‹</button>
      <strong>{month.toLocaleString("en-US",{month:"long", year:"numeric", timeZone:"UTC"})}</strong>
      <button aria-label="Next month" onClick={() => change(dateKey(offset(1)))}>›</button></div>
    <section aria-label="Select clinic date">
      {"SMTWTFS".split("").map((d,i) => <small key={i}>{d}</small>)}
      {cells.map(date => {
        const key = dateKey(date);
        return date < month ? <span key={key}/> : <button key={key} className={dates.has(key) ? "has-visits" : ""}
          aria-label={key + (dates.has(key) ? ", appointments" : "")} aria-pressed={key === value}
          onClick={() => change(key)}>{date.getUTCDate()}</button>;
      })}
    </section>
    <button onClick={() => change(SIMULATION_DATE)}>Today · Sep 21</button>
  </div>;
}

export function ClinicDay({ state, navigate }: Context) {
  const [day, change] = useState(SIMULATION_DATE);
  const [provider, filter] = useState("");
  const [status, setStatus] = useState("");
  const [unit, setUnit] = useState(false);
  const [visit, selectVisit] = useState("");
  const [bed, selectBed] = useState("");
  const beds = state.patients.filter(p => p.location?.startsWith("4 West") && p.encounters?.some(e => e.status === "Active admission"))
    .sort((a,b) => a.location!.localeCompare(b.location!));
  const appointments = state.appointments.filter(a => a.date === day && (!provider || a.provider === provider) &&
    (status ? a.status === status : a.status !== "Canceled")).sort((a,b) => a.time.localeCompare(b.time));
  const active = appointments.find(a => a.id === visit) ?? appointments.filter(a => a.status === "Checked in").at(-1) ?? appointments[0];
  const patient = unit ? beds.find(p => p.id === bed) ?? beds[0] : state.patients.find(p => p.id === active?.patientId);
  const providers = [...new Set(state.appointments.map(a => a.provider))].sort();
  const dates = new Set(state.appointments.filter(a => a.status !== "Canceled").map(a => a.date));
  const longDate = new Date(day).toLocaleDateString("en-US",{ weekday: "short", month:"short", day:"numeric", year:"numeric", timeZone:"UTC" });
  return <section className="clinic-day" aria-label="Patient worklist">
    <div className="clinic-strip">
      <button aria-pressed={!unit} onClick={() => setUnit(false)}>Clinic schedule</button>
      <button aria-pressed={unit} onClick={() => setUnit(true)}>4 West <span>({beds.length})</span></button>
      <span>{unit ? "Medical–surgical" : "Lincoln Center Clinic"}</span>
      <b>Simulation · Sep 21, 2026 · {SIM_CLOCK} ET</b>
    </div>
    <div className={"clinic-grid" + (unit ? " inpatient" : "")}>
      {!unit && <div className="clinic-sidebar">
        <label className="compact-date">Clinic date<input type="date" value={day} onChange={e => { if (e.target.value) change(e.target.value); }} /></label>
        <ClinicCalendar value={day} change={change} dates={dates} />
        <label>Provider<select value={provider} onChange={e => filter(e.target.value)}>
          <option value="">All providers</option>{providers.map(p => <option key={p}>{p}</option>)}</select></label>
        <label>Visit status<select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All except canceled</option>{[...new Set(state.appointments.map(a=>a.status).concat("Canceled"))].map(s => <option key={s}>{s}</option>)}</select></label>
      </div>}
      {unit ? <div className="ward">
        <UnitMap beds={beds} selected={patient?.id ?? ""} select={selectBed}/>
        <div className="bed-list">{beds.map(p => {
          const orders = state.marOrders.filter(o => o.patientId === p.id);
          const slots = orders.flatMap(o => o.times.map(t => slotState(o,t,state.marAdministrations)));
          const last = state.flowsheets.filter(f => f.patientId === p.id).sort((a,b) => b.time.localeCompare(a.time))[0];
          return <button key={p.id} aria-pressed={patient?.id === p.id} onClick={() => selectBed(p.id)}>
            <strong>{p.location}</strong> {p.name} · MRN {p.mrn}
            <small>{last ? "Last flowsheet " + last.time.replace("T"," ").slice(5,16) : "No flowsheet entries"}</small>
            <span>Due {slots.filter(s=>s==="Due").length} · Overdue {slots.filter(s=>s==="Overdue").length}</span>
          </button>;
        })}</div>
        {!beds.length && <p>No active admissions on 4 West.</p>}
      </div> : <div className="clinic-list">
        <div className="visit-count"><strong>{longDate}</strong> {appointments.length} visits
          <NavLink navigate={navigate} target={{view:"Schedule"}} className="text-link" icon={null}>Manage schedule ›</NavLink>
        </div>
        <div className="table-scroll">
          <table aria-label="Clinic appointments">
            <thead><tr><th>Time</th><th>Patient / MRN</th><th>Reason for visit</th><th>Provider</th><th>Status</th></tr></thead>
            <tbody>{appointments.map(a => {
              const p = state.patients.find(p => p.id === a.patientId);
              return <tr key={a.id} className={a.id === active?.id ? "is-current" : ""} onClick={() => selectVisit(a.id)}>
                <td><button aria-pressed={active?.id === a.id} aria-label={"Preview " + (p?.name ?? a.patientId) + " at " + a.time}>{a.time}</button><small>{a.duration} min</small></td>
                <td>{p ? <NavLink target={{view:"Patients",patient:p.id}} navigate={navigate} className="text-link" icon={null}>{p.name}</NavLink> : a.patientId}<small>{p?.mrn}</small></td>
                <td className="visit-type">{p && a.date === SIMULATION_DATE && !a.createdAt && caseBrief(p)
                  ? <>{caseBrief(p)?.reason}<small>{a.visitType}</small></> : a.visitType}</td><td className="visit-provider">{a.provider}</td>
                <td><Status tone={a.status === "Checked in" ? "good" : a.status === "No-show" ? "danger" : "neutral"}>{a.status}</Status></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {!appointments.length && <p className="chart-help">No visits match these filters. <button onClick={() => {change(SIMULATION_DATE);filter("");setStatus("");}}>Show today’s visits</button></p>}
      </div>}
      {patient ? <Preview appointment={unit ? undefined : active} patient={patient} state={state} navigate={navigate} unit={unit} /> : <div className="preview">No patient selected.</div>}
    </div>
  </section>;
}

function Preview({patient:p, state, navigate, unit, appointment}: Context & {patient:Patient;unit:boolean;appointment?:Appointment}) {
  const allergy = allergySummary(p);
  const brief = unit || (appointment?.date === SIMULATION_DATE && !appointment.createdAt) ? caseBrief(p) : undefined;
  const latest = unit && bedsideReadings(state,p.id)[0];
  return <aside className="preview" aria-label="Patient preview" aria-live="polite">
    <div><small>{unit ? p.location : "Visit preview"}</small>
      <h2>{p.name}</h2><span>{ageOn(p.dob)} y · DOB {formatDob(p.dob)} · MRN {p.mrn}</span></div>
    <div className="preview-actions">
      <NavLink navigate={navigate} target={{view:"Patients",patient:p.id}} icon={null}>Open chart</NavLink>
      {unit ? <>
        <NavLink navigate={navigate} target={{view:"eMAR",role:"Nurse",patient:p.id}} icon={null}>eMAR</NavLink>
        <NavLink navigate={navigate} target={{view:"Flowsheets",role:"Nurse",patient:p.id}} icon={null}>Flowsheets</NavLink>
      </> : <>
        <NavLink navigate={navigate} target={{view:"Patients",patient:p.id,tab:"Results"}} icon={null}>Results</NavLink>
        <NavLink navigate={navigate} target={{view:"Encounter",patient:p.id}} icon={null}>Encounter</NavLink>
      </>}
    </div>
    {brief && <div className="visit-focus">
      <small>{brief.reason}</small>
      <p>{brief.history}</p>
      {latest && <p><strong>{latest.time.slice(11,16)}</strong> · {bedsideSummary(latest)}</p>}
      <p>{brief.question}</p>
      <NavLink target={brief.link} navigate={navigate} className="text-link" icon={null}>{brief.action} ›</NavLink>
    </div>}
    <div><small>Safety &amp; communication</small>
      <Status tone={allergy.tone}>{allergy.text}</Status>
      {p.duplicateCandidate && <Status tone="warn">Possible duplicate</Status>}
      <p>{p.language}{p.interpreterNeeded && " · Interpreter needed"} {p.pronouns && " · " + p.pronouns}</p></div>
    {!brief && <div><small>Problem list</small>
      {p.problems.filter(i => i.status !== "Resolved").map(i => <p key={i.code}><code>{i.code}</code> {i.display}</p>)}
      {!p.problems.some(i => i.status !== "Resolved") && "No active problems recorded"}</div>}
    <div><small>Primary care</small>{p.pcp || "No PCP recorded"}</div>
  </aside>;
}
