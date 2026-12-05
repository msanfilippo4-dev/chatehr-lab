"use client";

import { useEffect, useState } from "react";
import { download } from "@/components/views/shared";
import { a4Evidence, hasA4Evidence, readableA4Copy, type A4Evidence } from "@/lib/a4-recovery";
import { inspectBrowserCopies } from "@/lib/db";
import { wordCount } from "@/lib/writing";

interface RecoveredCopy { source: string; evidence: A4Evidence }

export default function BrowserRecovery({ owner }: { owner: string }) {
  const [result, setResult] = useState<{ copies: RecoveredCopy[]; issue: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    void inspectBrowserCopies(owner).then(stored => {
      const copies: RecoveredCopy[] = [];
      let issue = stored.issue;
      for (const { source, workspace } of stored.copies) {
        try {
          const evidence = a4Evidence(workspace);
          if (hasA4Evidence(evidence)) copies.push({ source, evidence });
        } catch { issue = true; }
      }
      if (active) setResult({ copies, issue });
    }).catch(() => { if (active) setResult({ copies: [], issue: true }); });
    return () => { active = false; };
  }, [owner]);

  return <section className="materials-section" aria-labelledby="browser-work">
    <h2 id="browser-work">Work saved in this browser</h2>
    <p>Use the computer, browser, and profile where you worked on A4. This page reads the saved copies without opening or changing your simulation.</p>
    <div aria-live="polite">
      {!result && <p>Checking browser storage…</p>}
      {result?.issue && <p>Some browser storage could not be read. Any copies that could be recovered appear below.</p>}
      {result && !result.issue && !result.copies.length && <p>No saved A4 work was found for your account in this browser. You can still give your instructor any analysis you saved separately.</p>}
    </div>
    {result?.copies.map(({ source, evidence }) => <article className="materials-card" key={source}>
      <div className="materials-card-heading">
        <h3>{source}</h3>
        <p>{wordCount(evidence.writtenAnalysis)} analysis words · {evidence.aiReviews.length} AI reviews · {evidence.inBasketReplies.length} In Basket replies · {evidence.readinessUpdates.length} readiness updates · {evidence.ticket ? 1 : 0} ticket records · {evidence.audit.length} activity entries</p>
        {evidence.writtenAnalysis && <details><summary>Read saved analysis</summary>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{evidence.writtenAnalysis}</p></details>}
        <button className="primary" onClick={() => download(
          "A4-" + source.toLowerCase().replaceAll(" ", "-") + ".txt", readableA4Copy(owner, source, evidence), "text/plain;charset=utf-8",
        )}>Download readable copy</button>{" "}
        <button onClick={() => download(
          "A4-" + source.toLowerCase().replaceAll(" ", "-") + ".json",
          JSON.stringify({ assignment: "FORDMS-A4", owner, source, ...evidence }, null, 2),
        )}>Download original field values</button>
      </div>
    </article>)}
  </section>;
}
