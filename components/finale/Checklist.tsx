"use client";

import { useState } from "react";
import { setFinalClassMark } from "./actions";

type Kind = "asked" | "answered" | "a4-email";
type Row = { id: string; name: string; team: string; values: Partial<Record<Kind, boolean>> };
const labels: Record<Kind, string> = {
  asked: "Asked another team", answered: "Answered about own project", "a4-email": "Emailed A4 accepted",
};

function Mark({ row, kind }: { row: Row; kind: Kind }) {
  const [checked, setChecked] = useState(Boolean(row.values[kind]));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  async function change(next: boolean) {
    setStatus("saving");
    try {
      await setFinalClassMark(row.id, kind, next);
      setChecked(next);
      setStatus("saved");
    } catch { setStatus("error"); }
  }
  return <><label className="final-mark"><input type="checkbox" checked={checked} disabled={status === "saving"}
    onChange={event => void change(event.target.checked)} aria-label={row.name + " · " + labels[kind]} />
    <span className="final-no-print">{checked ? "Recorded" : "Open"}</span></label>
    <small role="status" className="final-no-print">{status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Could not save. Try again." : ""}</small></>;
}

export function Checklist({ rows, kinds }: { rows: Row[]; kinds: Kind[] }) {
  return <div className="final-table"><table><thead><tr><th scope="col">Student</th>{kinds.map(kind => <th key={kind} scope="col">{labels[kind]}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.name}<small>{row.team}</small></th>
      {kinds.map(kind => <td key={kind}><Mark row={row} kind={kind} /></td>)}</tr>)}</tbody></table></div>;
}

export function PrintChecklist() {
  return <button className="final-no-print" type="button" onClick={() => window.print()}>Print checklist</button>;
}
