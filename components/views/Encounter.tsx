"use client";

import { useEffect, useState } from "react";
import { Field, InlineAlert, PageHeader, Panel, SimulationBadge } from "@/components/ui/primitives";
import { allergySummary } from "@/lib/patient";
import { bedsideReadings, bedsideSummary, caseBrief } from "@/lib/clinical/handoff";
import { NavLink } from "@/components/ui/NavLink";
import { SIMULATION_DATE } from "@/lib/seed";
import type { NoteVersion } from "@/lib/types";
import { nowIso, type ViewProps } from "./shared";

const SECTIONS = ["subjective", "objective", "assessment", "plan"] as const;
type Section = (typeof SECTIONS)[number];
type Draft = Record<Section, string>;

const PLACEHOLDERS: Record<Section, string> = {
  subjective: "Patient-reported symptoms, history, and concerns",
  objective: "Observed or measured findings actually obtained",
  assessment: "Clinical interpretation and supported diagnoses",
  plan: "Orders, treatment, education, and follow-up",
};

export function Encounter(props: ViewProps) {
  const { state, patient, dispatch, config, makeId, readOnly } = props;
  const savedDraft = state.noteDrafts?.[patient.id];
  const note: Draft = {
    subjective: savedDraft?.subjective ?? "",
    objective: savedDraft?.objective ?? "",
    assessment: savedDraft?.assessment ?? "",
    plan: savedDraft?.plan ?? "",
  };
  const templateId = savedDraft?.templateId ?? config.noteTemplates[0]?.id ?? "";
  const copiedFrom = savedDraft?.copiedFrom;
  const verified = savedDraft?.verified ?? false;
  const reason = savedDraft?.reason ?? "";
  const amendId = savedDraft?.amendId;
  const [message, setMessage] = useState("");
  const signedNotes = patient.notes.filter((item) => item.kind === "Signed");
  const lastSigned = signedNotes[signedNotes.length - 1];
  const original = signedNotes.find(n => n.id === amendId) ?? lastSigned;
  const template = config.noteTemplates.find((item) => item.id === templateId);

  useEffect(() => {
    setMessage("");
  }, [patient.id]);

  function updateDraft(changes: Partial<NonNullable<ViewProps["state"]["noteDrafts"]>[string]>) {
    dispatch({
      type: "draftEncounterNote",
      patientId: patient.id,
      draft: {
        ...note,
        templateId,
        copiedFrom,
        amendId,
        verified,
        reason,
        ...changes,
      },
    });
  }

  function applyTemplate() {
    if (!template) return;
    if (SECTIONS.some(key => note[key].trim()) && !window.confirm("Replace the text in this draft with the selected template?")) return;
    updateDraft({
      subjective: template.subjective,
      objective: template.objective,
      assessment: template.assessment,
      plan: template.plan,
      copiedFrom: undefined,
      verified: false,
    });
  }

  function copyForward() {
    if (!template?.copyForwardAllowed) {
      setMessage("This template does not allow copy-forward. Document the encounter from the source evidence.");
      return;
    }
    if (!lastSigned) {
      setMessage("There is no signed note to copy forward.");
      return;
    }
    if (note.assessment.trim() && !window.confirm("Replace this assessment with the prior assessment?")) return;
    updateDraft({
      assessment: lastSigned.assessment,
      copiedFrom: lastSigned.id,
      verified: false,
    });
    setMessage("Prior assessment copied. Check it against today’s findings. Write the current history, exam and plan separately.");
  }

  function save(kind: NoteVersion["kind"]) {
    if (kind === "Signed" && reason.trim()) {
      setMessage("Save or clear the pending correction before signing a new note.");
      return;
    }
    if (kind === "Draft" && !SECTIONS.some(key => note[key].trim())) {
      setMessage("Write part of the note before saving a draft.");
      return;
    }
    if (kind === "Signed" && SECTIONS.some(key => !note[key].trim() || config.noteTemplates.some(t => t[key].trim() === note[key].trim()))) {
      setMessage("Complete all four SOAP sections with the findings from this visit before signing.");
      return;
    }
    if (kind === "Signed" && copiedFrom && !verified) {
      setMessage("Confirm that copied-forward content was re-verified before signing.");
      return;
    }
    if (kind === "Amendment" && (!original || !reason.trim())) {
      setMessage("A signed note and an amendment reason are required.");
      return;
    }
    const version: NoteVersion = {
      id: makeId("NOTE"),
      author: "Student Clinician",
      recordedAt: nowIso(),
      kind,
      ...(kind === "Amendment"
        ? { subjective:"", objective:"", assessment:"", plan:"", amendmentReason: reason.trim(), amendedNoteId: original?.id, confidential: original?.confidential, encounterId: original?.encounterId }
        : { ...note, templateId, copiedForwardFrom: copiedFrom }),
      source: kind !== "Amendment" && copiedFrom ? "Copied forward" : "Typed",
    };
    dispatch({ type: "saveNote", patientId: patient.id, note: version });
    if (kind === "Signed") setMessage("Note signed. Signed content cannot be edited; use an amendment for corrections.");
    else if (kind === "Amendment") setMessage("Amendment added. The original signed note remains in history.");
    else setMessage("Draft saved. Continue editing here or come back to finish.");
  }

  const success = /^(Note signed|Amendment|Draft)/.test(message);

  return (
    <div className="encounter-view">
      <PageHeader eyebrow="Documentation" title="Encounter note" subtitle="Use only facts from this visit. To correct a signed note, add an amendment so readers can see the original entry." actions={<SimulationBadge />} />
      <div className="grid two-one">
        <Panel title="SOAP note" subtitle={`${patient.name} · ${SIMULATION_DATE}`}>
          <div className="note-template-bar">
            <Field label="Template">
              <select value={templateId} onChange={(event) => updateDraft({ templateId: event.target.value })} disabled={readOnly}>
                {config.noteTemplates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <button type="button" onClick={applyTemplate} disabled={readOnly}>Apply template</button>
            <button type="button" onClick={copyForward} disabled={!lastSigned || readOnly}>Copy forward last signed note</button>
          </div>
          {template && <p className="help">{template.guidance}</p>}
          <div className="soap-grid">
            {SECTIONS.map((key) => (
              <label key={key}>
                <span>{key[0].toUpperCase()} · {key}</span>
                <textarea rows={5} value={note[key]} onChange={(event) => updateDraft({ [key]: event.target.value })} placeholder={PLACEHOLDERS[key]} disabled={readOnly} />
              </label>
            ))}
          </div>
          {copiedFrom && (
            <label className="field copy-verify">
              <span>
                <input type="checkbox" checked={verified} onChange={(event) => updateDraft({ verified: event.target.checked })} disabled={readOnly} /> I re-verified every statement copied from {copiedFrom} against today&apos;s encounter.
              </span>
            </label>
          )}
          <div className="form-actions">
            <button type="button" onClick={() => save("Draft")} disabled={readOnly}>Save draft</button>
            <button type="button" className="primary" onClick={() => save("Signed")} disabled={readOnly}>Sign note</button>
          </div>
          {message && <p className={`form-message ${success ? "success" : "error"}`} role="status">{message}</p>}
        </Panel>
        <div className="stack">
          <ChartEvidence {...props} />
          <Panel title="Amendment" subtitle="Signed content remains in history">
            <div className="form-stack">
              {original && <>
                <Field label="Signed note to correct">
                  <select value={original.id} disabled={readOnly || !!reason.trim()} onChange={e => updateDraft({amendId:e.target.value})}>
                    {[...signedNotes].reverse().map(n => <option value={n.id} key={n.id}>{new Date(n.recordedAt).toLocaleDateString()} · {n.author} · {n.id}</option>)}
                  </select>
                </Field>
                <p>{original.assessment}</p>
              </>}
              <label>Correction and reason
              <textarea rows={3} aria-label="Reason for amendment" placeholder="What was incorrect, what should it say, and why?" value={reason} onChange={(event) => updateDraft({ reason: event.target.value, amendId:original?.id })} disabled={readOnly || !original} /></label>
              <div><button type="button" onClick={() => save("Amendment")} disabled={readOnly}>Add amendment</button></div>
            </div>
            {!lastSigned && <p className="help">Sign a complete note before creating an amendment.</p>}
          </Panel>
          <CosignPanel {...props} lastSigned={lastSigned} />
        </div>
      </div>
    </div>
  );
}

/** The facts the learner may document, drawn from the chart (Liu Huang has a scripted visit). */
function ChartEvidence({ patient, state, navigate }: ViewProps) {
  const brief = caseBrief(patient);
  const vitals = patient.vitals[0];
  const latest = bedsideReadings(state,patient.id)[0];
  const allergy = allergySummary(patient);
  const scripted = patient.id === "PT-001";
  return (
    <Panel title="Chart evidence" subtitle="Separate today’s findings from earlier records.">
      <dl className="facts">
        <div><dt>Reason for review</dt><dd>{brief?.reason ?? "No visit reason recorded"}</dd></div>
        {brief && <div><dt>History and context</dt><dd>{brief.history}</dd></div>}
        <div><dt>{latest ? "Bedside assessment" : vitals?.date === SIMULATION_DATE ? "Today’s vitals" : "Prior vitals"}</dt><dd>
          {latest ? `${latest.time.replace("T"," ")} · ${bedsideSummary(latest)}` :
            vitals ? `${vitals.date} · BP ${vitals.bp}, HR ${vitals.hr}${vitals.temp ? ", T "+vitals.temp : ""}${vitals.spo2 ? ", SpO₂ "+vitals.spo2+"%" : ""}` : "No vitals recorded"}
        </dd></div>
        {scripted ? <>
          <div><dt>Exam</dt><dd>Right lateral shoulder tenderness. Pain limits active motion. The clinician did not perform a neurologic exam.</dd></div>
          <div><dt>Dr. Chen’s plan</dt><dd>Rest, modified activity, ice and physical therapy. Follow up in four weeks. No new prescriptions or imaging today.</dd></div>
        </> : <div><dt>Exam</dt><dd>No additional exam findings supplied for today.</dd></div>}
        <div><dt>Active problems</dt><dd>{patient.problems.filter(i => i.status !== "Resolved").map(i => i.display).join(", ") || "None listed"}</dd></div>
        <div><dt>Allergy history</dt><dd className={allergy.tone === "danger" ? "danger-text" : ""}>{allergy.text}</dd></div>
      </dl>
      <NavLink target={{view:"Patients",patient:patient.id,tab:"Notes"}} navigate={navigate} icon={null} className="text-link chart-help">Read note history ›</NavLink>
    </Panel>
  );
}

function CosignPanel({ patient, config, dispatch, readOnly, lastSigned }: ViewProps & { lastSigned: NoteVersion | undefined }) {
  const cosigner = config.providers.find((provider) => config.providerRoles.find((role) => role.id === provider.roleId)?.canCosign);
  return (
    <Panel title="Co-signature" subtitle="Local policy determines which notes need a second signature.">
      {lastSigned ? (
        <div className="stack">
          <p>
            Most recent signed note: <strong>{lastSigned.id}</strong>
            {lastSigned.cosignedBy ? ` · co-signed by ${lastSigned.cosignedBy}` : lastSigned.cosignRequestedFrom ? " · co-signature requested" : " · no co-signature requested"}
          </p>
          {!lastSigned.cosignedBy && cosigner && (
            <div><button disabled={readOnly} onClick={() => dispatch({ type: "cosignNote", patientId: patient.id, noteId: lastSigned.id, by: cosigner.name })}>Co-sign as {cosigner.name} (simulated)</button></div>
          )}
        </div>
      ) : <p className="empty">No signed note yet.</p>}
      <InlineAlert tone="info" title="Integrity rule">
        <p>Signing creates an immutable version. Corrections are amendments that point back to the signed note.</p>
      </InlineAlert>
    </Panel>
  );
}
