"use client";

import { useRef, useState } from "react";
import { setFinalClassMark } from "./actions";

type Kind = "asked" | "answered" | "a4-email";
type Channel = "room" | "zoom" | "chat";
type MarkDetail = { checked: boolean; channel?: Channel; note?: string; recordedAt?: string };
type Row = {
  id: string;
  name: string;
  team: string;
  values: Partial<Record<Kind, boolean>>;
  details?: Partial<Record<Kind, MarkDetail>>;
};
const labels: Record<Kind, string> = {
  asked: "Asked another team",
  answered: "Answered about own project",
  "a4-email": "Emailed A4 accepted",
};
const channelLabels: Record<Channel, string> = {
  room: "Room",
  zoom: "Zoom",
  chat: "Chat",
};

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function MarkCell({
  row,
  kind,
  detail,
  showMeta,
  onSaved,
  onPending,
}: {
  row: Row;
  kind: Kind;
  detail: MarkDetail;
  showMeta: boolean;
  onSaved: (next: MarkDetail) => void;
  onPending: (save: Promise<void>) => void;
}) {
  const [checked, setChecked] = useState(detail.checked);
  const [channel, setChannel] = useState<Channel | "">(detail.channel ?? "");
  const [note, setNote] = useState(detail.note ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const queue = useRef(Promise.resolve());
  const latest = useRef(0);
  const confirmed = useRef(detail);

  function save(nextChecked: boolean, nextChannel: Channel | "", nextNote: string) {
    const version = ++latest.current;
    const meta = showMeta ? {
      ...(nextChannel ? { channel: nextChannel } : {}),
      ...(nextNote.trim() ? { note: nextNote.trim() } : {}),
    } : undefined;
    setChecked(nextChecked);
    setChannel(nextChannel);
    setStatus("saving");
    // Blurring a note can immediately be followed by a channel or checkbox click.
    const write = queue.current.then(() => setFinalClassMark(row.id, kind, nextChecked, meta));
    const result = write.then(() => {
      const saved = { checked: nextChecked, ...meta };
      confirmed.current = saved;
      onSaved(saved);
      if (version === latest.current) setStatus("saved");
    }, (error: unknown) => {
      if (version === latest.current) {
        setChecked(confirmed.current.checked);
        setChannel(confirmed.current.channel ?? "");
        setStatus("error");
      }
      throw error;
    });
    queue.current = result.catch(() => {});
    onPending(result);
  }

  return (
    <div className="final-cell">
      <div className="final-mark-row">
        <label className="final-mark">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => void save(event.target.checked, channel, note)}
            aria-label={row.name + " · " + labels[kind]}
          />
          <span className="final-no-print">{checked ? "Recorded" : "Open"}</span>
        </label>
        <small role="status" className="final-no-print final-status">
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Could not save. Try again." : ""}
        </small>
      </div>
      {showMeta && (
        <div className="final-meta final-no-print">
          <div className="final-channels" role="group" aria-label={row.name + " · " + labels[kind] + " channel"}>
            {(["room", "zoom", "chat"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={channel === option ? "final-chip active" : "final-chip"}
                aria-pressed={channel === option}
                onClick={() => {
                  const nextChannel = channel === option ? "" : option;
                  void save(true, nextChannel, note);
                }}
              >
                {channelLabels[option]}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="final-note"
            maxLength={160}
            value={note}
            placeholder="Optional note (topic or question)"
            aria-label={row.name + " · " + labels[kind] + " note"}
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => {
              if (note.trim() !== (detail.note ?? "").trim()) {
                void save(checked || Boolean(note.trim()), channel, note);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

export function Checklist({ rows, kinds }: { rows: Row[]; kinds: Kind[] }) {
  const isQA = kinds.includes("asked") && kinds.includes("answered");
  const [live, setLive] = useState<Record<string, Partial<Record<Kind, MarkDetail>>>>(() => {
    const init: Record<string, Partial<Record<Kind, MarkDetail>>> = {};
    for (const row of rows) {
      init[row.id] = {};
      for (const kind of kinds) {
        init[row.id][kind] = row.details?.[kind] ?? { checked: Boolean(row.values[kind]) };
      }
    }
    return init;
  });

  const confirmed = useRef(live);
  const pending = useRef(new Set<Promise<void>>());
  const [csvError, setCsvError] = useState("");

  function track(save: Promise<void>) {
    pending.current.add(save);
    const done = () => { pending.current.delete(save); };
    void save.then(done, done);
  }

  function update(rowId: string, kind: Kind, next: MarkDetail) {
    confirmed.current = {
      ...confirmed.current,
      [rowId]: { ...confirmed.current[rowId], [kind]: next },
    };
    setLive(confirmed.current);
    setCsvError("");
  }

  const total = rows.length;
  const askedCount = rows.filter((row) => live[row.id]?.asked?.checked).length;
  const answeredCount = rows.filter((row) => live[row.id]?.answered?.checked).length;
  const bothCount = rows.filter((row) => live[row.id]?.asked?.checked && live[row.id]?.answered?.checked).length;
  const needAsk = rows.filter((row) => !live[row.id]?.asked?.checked).map((row) => row.name.split(" ")[0]);
  const needAnswer = rows.filter((row) => !live[row.id]?.answered?.checked).map((row) => row.name.split(" ")[0]);

  async function downloadCsv() {
    try {
      await Promise.all([...pending.current]);
    } catch {
      setCsvError("A change could not be saved. Check the entry and download again.");
      return;
    }
    const header = ["Student", "Team", ...kinds.flatMap((kind) => isQA ? [labels[kind], `${labels[kind]} channel`, `${labels[kind]} note`] : [labels[kind]])];
    const body = rows.map((row) => [
      row.name,
      row.team,
      ...kinds.flatMap((kind) => {
        const d = confirmed.current[row.id]?.[kind];
        return isQA ? [d?.checked ? "Yes" : "No", d?.channel ?? "", d?.note ?? ""] : [d?.checked ? "Yes" : "No"];
      }),
    ]);
    const csv = [header, ...body].map((line) => line.map(csvCell).join(",")).join("\n") + "\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "HINF6105-Dec7-QA-participation.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      {isQA && (
        <section className="final-summary final-no-print" aria-label="Live Q&A tally">
          <div className="final-summary-stats">
            <div><strong>{askedCount} / {total}</strong><span>asked a question</span></div>
            <div><strong>{answeredCount} / {total}</strong><span>answered a question</span></div>
            <div><strong>{bothCount} / {total}</strong><span>completed both</span></div>
          </div>
          {(needAsk.length > 0 || needAnswer.length > 0) ? (
            <p className="final-waiting">
              {needAsk.length > 0 && <><strong>Still need a question from:</strong> {needAsk.join(", ")}.{" "}</>}
              {needAnswer.length > 0 && <><strong>Still need an answer from:</strong> {needAnswer.join(", ")}.</>}
            </p>
          ) : (
            <p className="final-waiting complete">Everyone has asked and answered at least once.</p>
          )}
        </section>
      )}
      <div className="final-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Student</th>
              {kinds.map((kind) => <th key={kind} scope="col">{labels[kind]}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  {row.name}
                  <small>{row.team}</small>
                </th>
                {kinds.map((kind) => (
                  <td key={kind}>
                    <MarkCell
                      row={row}
                      kind={kind}
                      detail={live[row.id]?.[kind] ?? { checked: Boolean(row.values[kind]) }}
                      showMeta={isQA}
                      onSaved={(next) => update(row.id, kind, next)}
                      onPending={track}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isQA && (
        <div className="final-actions final-no-print">
          <button type="button" className="final-btn" onClick={downloadCsv}>Download CSV</button>
          {csvError && <span role="alert">{csvError}</span>}
          <button type="button" className="final-btn" onClick={() => window.print()}>Print checklist</button>
        </div>
      )}
    </>
  );
}

export function PrintChecklist() {
  return <button className="final-btn final-no-print" type="button" onClick={() => window.print()}>Print checklist</button>;
}
