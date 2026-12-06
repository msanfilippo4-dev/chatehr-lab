"use client";

import { useActionState, useState } from "react";
import { fridays, dateLabel, type Ballot } from "@/lib/spring-poll";
import { submitVote } from "./actions";

export function BallotForm({ saved, preview = false }: { preview?: boolean; saved: Ballot | null }) {
  const [vote, setVote] = useState<Ballot>(saved ?? { available: [], preferred: [], none: false });
  const [message, action, pending] = useActionState(submitVote, "");
  const [edited, setEdited] = useState(false);
  function change(next: Ballot) { setVote(next); setEdited(true); }
  function toggle(date: string, key: "available" | "preferred", checked: boolean) {
    const next = { ...vote, none: false };
    next[key] = checked ? [...vote[key], date] : vote[key].filter(d => d !== date);
    if (key === "preferred" && checked && !next.available.includes(date)) next.available = [...next.available, date];
    if (key === "available" && !checked) next.preferred = next.preferred.filter(d => d !== date);
    change(next);
  }
  return <form onSubmit={preview ? event => event.preventDefault() : undefined} action={data => { setEdited(false); action(data); }}>
    <fieldset disabled={pending}><legend>Which Fridays can you attend from 6:00 to 9:00 p.m. Eastern at Lincoln Center?</legend>
      <p>Select every date you can attend on campus. Mark as many favorites as you like. A preferred date also counts as available.</p>
      <table><thead><tr><th scope="col">Friday</th><th scope="col">Can attend</th><th scope="col">Prefer</th></tr></thead>
        <tbody>{fridays.map(date => <tr key={date}><th scope="row">{dateLabel(date)}</th>
          {(["available", "preferred"] as const).map(key => <td key={key}><label><input type="checkbox" name={key} value={date}
            aria-label={(key === "available" ? "Can attend " : "Prefer ") + dateLabel(date)} checked={vote[key].includes(date)}
            onChange={e => toggle(date, key, e.target.checked)} /></label></td>)}</tr>)}</tbody></table>
      <label className="none"><input type="checkbox" name="none" checked={vote.none}
        onChange={e => change({ none: e.target.checked, available: [], preferred: [] })} /> None of these Fridays work for me</label>
      <button type="submit" disabled={preview || (!vote.available.length && !vote.none)}>{pending ? "Saving…" : "Save my vote"}</button>
    </fieldset>
    <p role="status">{edited && !preview ? "Unsaved changes" : message || (saved ? "Your vote is saved." : "")}</p>
  </form>;
}
