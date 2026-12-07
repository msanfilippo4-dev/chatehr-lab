import { ACTION } from "./actions";
import type { EHRState } from "./types";

const reviewActions = new Set<string>([
  ACTION.AI_DRAFT_REVIEW, ACTION.REVIEW_AI_DRAFT_REPLY, ACTION.UPDATE_IMPLEMENTATION_READINESS,
  ACTION.RECORD_GO_LIVE_RECOMMENDATION,
]);

/** Read the stored fields directly. Seeding a missing field would create misleading recovery evidence. */
export function a4Evidence(state: EHRState) {
  const draft = state.assignmentDrafts?.["FORDMS-A4"];
  const ticket = state.tickets?.find(row => row?.id === "TKT-1046");
  const changedTicket = ticket && (ticket.triage || ticket.resolution || ticket.investigationNote ||
    ticket.draft || ticket.evidence?.length || (ticket.status && ticket.status !== "New"));
  const replies = (state.inBasket ?? []).filter(row => row?.kind === "AI draft reply" &&
    (row.status === "Done" || row.reply || row.outcome || row.completedAt || row.routingNote || row.reviewIssues?.length));
  const aiReviewDraft = state.aiReviewDraft && (Object.keys(state.aiReviewDraft.classifications ?? {}).length || state.aiReviewDraft.disposition || state.aiReviewDraft.note?.trim())
    ? state.aiReviewDraft
    : null;
  const goLiveDraft = state.goLiveDraft && Object.values(state.goLiveDraft.fields ?? {}).some((value) => Boolean(value?.trim()))
    ? state.goLiveDraft
    : null;
  const audit = (state.audit ?? []).filter(event => event && (reviewActions.has(event.action) ||
    event.context?.startsWith("A4:") || event.detail?.includes("TKT-1046") ||
    (event.action === ACTION.COMPLETE_INBASKET_ITEM && event.detail?.startsWith("AI draft reply"))));
  return {
    writtenAnalysis: typeof draft === "string" ? draft : "",
    aiReviews: state.aiReviews ?? [],
    aiReviewDraft,
    goLiveDraft,
    inBasketReplies: replies.map(({ id, subject, reply, outcome, completedAt, routingNote, reviewIssues, status }) =>
      ({ id, subject, reply, outcome, completedAt, routingNote, reviewIssues, status })),
    readinessUpdates: (state.implementation ?? []).filter(row => row?.updatedAt),
    ticket: changedTicket ? {
      id: ticket.id, status: ticket.status, triage: ticket.triage, evidence: ticket.evidence,
      investigationNote: ticket.investigationNote, draft: ticket.draft, resolution: ticket.resolution,
    } : null,
    audit,
  };
}

export type A4Evidence = ReturnType<typeof a4Evidence>;
export function hasA4Evidence(record: A4Evidence) {
  return Boolean(record.writtenAnalysis.trim() || record.aiReviews.length || record.aiReviewDraft || record.goLiveDraft || record.inBasketReplies.length ||
    record.readinessUpdates.length || record.ticket || record.audit.length);
}

export function readableA4Copy(owner: string, source: string, record: A4Evidence) {
  function lines(value: unknown, indent: string): string[] {
    if (Array.isArray(value)) return value.flatMap(item => [...lines(item, indent), ""]);
    if (value && typeof value === "object") return Object.entries(value).flatMap(([key, child]) => {
      if (child == null || child === "" || (Array.isArray(child) && !child.length)) return [];
      const words = key.replace(/([a-z])([A-Z])/g, "$1 $2");
      const label = words[0].toUpperCase() + words.slice(1);
      return typeof child === "object" ? [indent + label, ...lines(child, indent + "  ")] : [indent + label + ": " + child];
    });
    return [indent + String(value)];
  }
  const sections: [string, unknown][] = [
    ["Written analysis", record.writtenAnalysis], ["AI reviews", record.aiReviews], ["AI review draft", record.aiReviewDraft],
    ["Go-live recommendation draft", record.goLiveDraft], ["In Basket replies", record.inBasketReplies],
    ["Readiness updates", record.readinessUpdates], ["Ticket TKT-1046", record.ticket], ["Activity entries", record.audit],
  ];
  return ["FordMS A4 browser recovery", owner, source, ...sections.flatMap(([heading, value]) =>
    value && (!Array.isArray(value) || value.length) ? ["", heading, ...lines(value, "")] : [],
  )].join("\n");
}
