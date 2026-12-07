"use client";

import { useActionState, useState } from "react";
import { criteria, shares, type FeedbackKind, type Receipt, type ReviewTarget } from "@/lib/peer-feedback";
import { submitReview } from "./actions";

export function ReviewForm({ kind, targets, saved, preview = false }: { preview?: boolean; kind: FeedbackKind; targets: ReviewTarget[]; saved: Receipt | null }) {
  const team = kind === "contribution";
  const [message, action, pending] = useActionState(submitReview.bind(null, kind), "");
  const [edited, setEdited] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const answer of saved?.answers ?? []) {
      answer.ratings.forEach((v, i) => { initial[answer.id + "-rating-" + i] = v; });
      initial[answer.id + "-example"] = answer.example;
    }
    return initial;
  });
  function field(key: string) {
    return { name: key, value: values[key] ?? "", onChange: (event: React.ChangeEvent<HTMLSelectElement | HTMLTextAreaElement>) => {
      setEdited(true);
      setValues(previous => ({ ...previous, [key]: event.target.value }));
    } };
  }
  const hasError = Boolean(message && !message.startsWith("Saved"));
  return <form onSubmit={preview ? event => event.preventDefault() : undefined} action={data => { setEdited(false); action(data); }} className="materials-upload" id={kind}>
    <h2>{team ? "Teammate contributions" : "Other project presentations"}</h2>
    <p>{team ? "Consider preparation, testing, coordination and presenting. How did each teammate’s work compare with an equal share?" :
      "Score the demonstration you observed. Use 1 for little evidence, 3 for adequate evidence and 5 for compelling evidence. The instructor ranks projects by their average peer score."}</p>
    {targets.map(target => <fieldset key={target.id}><legend>{target.name}</legend>
      {(team ? ["Share of the project work"] : criteria).map((label, i) => <label key={label}>{label}
        <select {...field(target.id + "-rating-" + i)} required><option value="">Choose a rating</option>
          {(team ? shares : ["1", "2", "3", "4", "5"]).map(value => <option key={value}>{value}</option>)}
        </select></label>)}
      <label>{team ? "What did you see this teammate contribute, or what was difficult to observe?" : "What did the group demonstrate that most influenced your ratings?"}
        <textarea {...field(target.id + "-example")} required maxLength={400} rows={2} placeholder="One concrete example" /></label>
    </fieldset>)}
    <button className="primary" type="submit" disabled={preview || pending}>{pending ? "Saving…" : (saved || message.startsWith("Saved")) ? "Update review" : "Submit review"}</button>
    <p aria-live="polite" role={hasError ? "alert" : "status"} className={hasError ? "materials-upload-message error" : undefined}>
      {edited ? "Unsaved changes — click Submit to save." : message || (saved ? "Your review is saved." : "")}
    </p>
  </form>;
}
