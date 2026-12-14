"use client";

import { useMemo, useState } from "react";
import { Field, PageHeader, Panel, SimulationBadge } from "@/components/ui/primitives";
import { queryDefinitions } from "@/lib/query-definitions";
import type { Patient } from "@/lib/types";
import { nowIso, type ViewProps } from "./shared";

const fraction = (count:number, total:number) => total ? `${count} of ${total} (${Math.round(count / total * 100)}%)` : "No patients";
type Stratum = "insurance" | "language" | "sex";

export function QueryStudio({ state, dispatch, makeId, readOnly }: ViewProps) {
  const [queryName, setQueryName] = useState(queryDefinitions[0].name);
  const [latest, setLatest] = useState<{ ids: string[]; missing: string[] } | null>(null);
  const [stratifyBy, setStratifyBy] = useState<Stratum>("insurance");
  const [drafts, setDrafts] = useState<Record<string,{validation?:string; definition?:string}>>({});
  const validationNote = drafts[queryName]?.validation ?? "";
  const saveNote = drafts[queryName]?.definition ?? "";
  const updateDraft = (field:"validation"|"definition", value:string) =>
    setDrafts(prev => ({ ...prev, [queryName]: { ...prev[queryName], [field]:value } }));
  const [status, setStatus] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const query = queryDefinitions.find((item) => item.name === queryName) ?? queryDefinitions[0];

  const evaluated = useMemo(() => state.patients.map((patient) => ({ patient, result: query.test(patient, state) })), [query, state]);
  const matches = evaluated.filter((row) => row.result === true).map((row) => row.patient);
  const missing = evaluated.filter((row) => row.result === null).map((row) => row.patient);
  const displayed = latest ? state.patients.filter((p) => latest.ids.includes(p.id)) : [];
  const keyOf = (p: Patient) => (stratifyBy === "insurance" ? p.insurance : stratifyBy === "language" ? p.language : p.sex);
  const total = state.patients.length;
  const known = total - (latest?.missing.length ?? 0);
  const groups = latest ? [...new Set(state.patients.map(keyOf))].map(label => {
    const patients = state.patients.filter(p => keyOf(p) === label);
    return {
      label: label || "Unspecified",
      numerator: patients.filter(p => latest.ids.includes(p.id)).length,
      denominator: patients.length,
      missing: patients.filter(p => latest.missing.includes(p.id)).length,
    };
  }) : [];
  function runQuery() {
    const ids = matches.map((p) => p.id);
    const present = [...new Set(state.patients.map(keyOf))];
    const stratification = present.map((label) => ({
      label,
      count: matches.filter((p) => keyOf(p) === label).length,
    }));
    setLatest({ ids, missing: missing.map((p) => p.id) });
    dispatch({
      type: "runQuery",
      run: {
        id: makeId("QRY"),
        name: query.name,
        definition: query.definition,
        executedAt: nowIso(),
        rowCount: ids.length,
        patientIds: ids,
        denominator: state.patients.length,
        missing: missing.length,
        stratification,
      },
    });
    setStatus({ text: `${ids.length} of ${total} patients matched. ${missing.length} could not be assessed.`, tone: "success" });
  }

  function saveDefinition() {
    if (saveNote.trim().length < 20) {
      setStatus({ text: "Write a definition note of at least 20 characters before saving.", tone: "error" });
      return;
    }
    dispatch({ type: "saveQuery", definition: { id: makeId("QDEF"), name: query.name, baseQuery: query.sql, note: saveNote.trim(), createdAt: nowIso() } });
    updateDraft("definition", "");
    setStatus({ text: `Saved a reusable definition for "${query.name}".`, tone: "success" });
  }

  function recordValidation() {
    if (!latest || validationNote.trim().length < 80) {
      setStatus({ text: "Run a query and enter a validation note of at least 80 characters.", tone: "error" });
      return;
    }
    dispatch({ type: "validateQuery", name: query.name, rowCount: displayed.length, note: validationNote.trim() });
    setStatus({ text: "Validation evidence recorded.", tone: "success" });
  }

  return (
    <div className="query-view">
      <PageHeader
        eyebrow="Analytics"
        title="Population Query Studio"
        subtitle="Which patients meet the same rule? Run a search, then check the results against a chart."
        actions={<SimulationBadge />}
      />
      <div className="grid two-one">
        <div className="stack">
          <Panel title="Cohort definition" subtitle="A cohort is the group of people who meet your rule.">
            <div className="query-builder">
              <Field label="Cohort definition">
                <select aria-label="Cohort definition" value={queryName} onChange={(e) => { setQueryName(e.target.value); setLatest(null); setStatus(null); }}>
                  {queryDefinitions.map((item) => <option key={item.name}>{item.name}</option>)}
                </select>
              </Field>
              <p>{query.definition}</p>
              <p>The saved count includes all <b>{total} patients</b> in this workspace. This is the denominator. We flag charts with too little information to decide.</p>
              <details><summary>How the database finds matches (SQL)</summary>
                <p>Read the lines after WHERE as a checklist. Each patient must meet all the conditions.</p>
                <pre className="query-preview" aria-label="Query logic preview">{query.sql}</pre>
              </details>
              <div><button className="primary" onClick={runQuery} disabled={readOnly}>Run cohort query</button></div>
              {status && <p className={`form-message ${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>{status.text}</p>}
            </div>
          </Panel>
          {latest && (
            <Panel title="Query result" subtitle="Check individual charts against the rule.">
              <div className="count-breakdown">
                <div className="count-bar" aria-hidden="true">
                  {[displayed.length,known-displayed.length,latest.missing.length].map((n,i)=>
                    <i key={i} style={{flexGrow:n}}/>)}
                </div>
                <div className="count-labels">
                  <span><b>{displayed.length}</b> matched</span>
                  <span><b>{known-displayed.length}</b> did not match</span>
                  <span><b>{latest.missing.length}</b> unknown</span>
                </div>
                {latest.missing.length > 0 && <p>{known
                  ? <>Among charts with usable data, <b>{fraction(displayed.length,known)}</b> matched. Across all charts, <b>{fraction(displayed.length,total)}</b> matched. Which group answers your question?</>
                  : "No chart has enough information to apply this rule. You cannot estimate a rate among patients tested."}</p>}
              </div>
              <table>
                <thead><tr><th>Patient</th><th>MRN</th><th>Coverage</th><th>Rule</th><th>Chart entry</th></tr></thead>
                <tbody>
                  {state.patients.map(p => {
                    const unknown = latest.missing.includes(p.id);
                    return <tr key={p.id} className={unknown ? "missing-row" : undefined}>
                      <td>{p.name}</td><td>{p.mrn}</td><td>{p.insurance}</td>
                      <td>{unknown ? "Unknown" : latest.ids.includes(p.id) ? "Match" : "No match"}</td>
                      <td>{query.evidence(p,state)}</td></tr>;
                  })}
                </tbody>
              </table>
            </Panel>
          )}
          <Panel title="Saved query definitions" subtitle="Write the rule so a classmate can repeat the search.">
            <div className="form-stack panel-pad">
              <Field label="Definition note" hint="State the time window, status requirement, threshold, and denominator.">
                <input value={saveNote} onChange={(e) => updateDraft("definition", e.target.value)} placeholder="Who counts, over what period, and why?" />
              </Field>
              <div><button onClick={saveDefinition} disabled={readOnly}>Save definition</button></div>
            </div>
            <div className="run-list">
              {state.savedQueries.slice(0, 5).map((item) => <p key={item.id}><strong>{item.name}</strong><span>{item.note}</span></p>)}
              {!state.savedQueries.length && <p className="empty">No saved definitions.</p>}
            </div>
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Compare groups" subtitle="Stratification means applying the same rule to each group.">
            <div className="form-stack panel-pad">
              <Field label="Group patients by">
                <select value={stratifyBy} onChange={(e) => setStratifyBy(e.target.value as Stratum)}>
                  <option value="insurance">Coverage</option>
                  <option value="language">Preferred language</option>
                  <option value="sex">Sex</option>
                </select>
              </Field>
            </div>
            {!latest ? <p className="help panel-pad">Run a query to compare groups.</p> : <><table className="strat-table">
              <thead><tr><th>Group</th><th>Matched</th><th>Unknown</th><th>Match %</th></tr></thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.label}>
                    <td>{g.label}</td>
                    <td>{g.numerator} of {g.denominator}</td>
                    <td>{g.missing}</td>
                    <td>{g.denominator > g.missing ? `${Math.round((g.numerator / g.denominator) * 100)}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="help panel-pad">Each percentage uses everyone in that group. A dash means every chart in the group lacks usable data. Small groups and gaps in the record can make comparisons misleading.</p></>}
          </Panel>
          <Panel title="Validation checklist" subtitle="Check the count before sharing it.">
            <ul className="checklist">
              <li>Confirm the denominator and time window.</li>
              <li>Inspect units, status, and missing values.</li>
              <li>Test a sample against the source chart.</li>
              <li>Explain what the count can and cannot tell you.</li>
              <li>Record the exact cohort definition.</li>
            </ul>
            <div className="form-stack panel-pad">
              <Field label="Validation note">
                <textarea rows={5} value={validationNote} onChange={(e) => updateDraft("validation", e.target.value)} placeholder="State the denominator. Which chart did you check? What data were missing or unreliable? What can’t you conclude?" />
              </Field>
              <div><button className="primary" onClick={recordValidation} disabled={readOnly}>Record validation</button></div>
            </div>
          </Panel>
          <Panel title="Saved query runs" subtitle="Your six most recent searches">
            <div className="run-list">
              {state.queryRuns.length
                ? state.queryRuns.slice(0, 6).map((run) => (
                  <p key={run.id}><strong>{run.name}</strong><span>{run.rowCount}/{run.denominator ?? "?"} rows · {run.missing ?? 0} missing · {new Date(run.executedAt).toLocaleString()}</span></p>
                ))
                : <p className="empty">No queries have been run.</p>}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
