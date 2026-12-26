import { createCourseAdminClient, isFordhamEmail, normalizeEmail } from "@/lib/server/course-db";
import { buildAutoChecks } from "@/lib/server/answer-keys";
import { assignmentBenchmarks } from "@/lib/server/assignment-benchmarks";
import { loadEffectiveAssignments } from "@/lib/server/config";
import { ApiError, apiError, ok } from "@/lib/server/errors";
import { loadEventsForUser } from "@/lib/server/progress";
import { requireInstructor } from "@/lib/server/session";
import { loadSubmissionDetail } from "@/lib/server/submissions";
import { queryParam } from "@/lib/server/validation";
import type { EHRState } from "@/lib/types";

function extractClinicalArtifacts(assignmentId: string, workspace: EHRState | null) {
  if (!workspace) return { notes: [], tickets: [], followUps: [] };
  const code = assignmentId.replace("FORDMS-", "");
  const notes = assignmentId === "FORDMS-A2"
    ? (workspace.patients ?? [])
      .flatMap((patient) => (patient.notes ?? [])
        .filter((note) => note.author === "Student Clinician" || note.kind === "Amendment" || Boolean(note.cosignedAt))
        .map((note) => ({
          id: note.id,
          patientId: patient.id,
          patientName: patient.name,
          kind: note.kind,
          recordedAt: note.recordedAt,
          subjective: note.subjective,
          objective: note.objective,
          assessment: note.assessment,
          plan: note.plan,
          amendmentReason: note.amendmentReason ?? null,
          amendedNoteId: note.amendedNoteId ?? null,
          copiedForwardFrom: note.copiedForwardFrom ?? null,
          cosignedBy: note.cosignedBy ?? null,
        })))
    : [];
  const tickets = (workspace.tickets ?? [])
    .filter((ticket) => ticket.assignment === code)
    .map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      triage: ticket.triage ?? null,
      evidenceIds: ticket.evidence.map((item) => item.id),
      investigationNote: ticket.investigationNote ?? null,
      resolution: ticket.resolution ?? null,
    }));
  const followUps = code === "A2" ? (workspace.tasks ?? []).filter(task =>
    task.sourceFlowsheetId || (workspace.inBasket ?? []).some(item =>
      item.priority === "Critical" && item.patientId === task.patientId && item.taskId === task.id)
  ).map(task => ({
    id: task.id, patient: workspace.patients?.find(p => p.id === task.patientId)?.name ?? task.patientId,
    title: task.title, owner: task.owner, handoff: task.handoff, outcome: task.outcome, complete: task.complete,
  })) : [];
  return { notes, tickets, followUps };
}

export async function GET(request: Request) {
  try {
    await requireInstructor();
    const email = normalizeEmail(queryParam(request, "email"));
    const assignmentId = queryParam(request, "assignmentId");
    if (!isFordhamEmail(email) || !/^FORDMS-A\d$/.test(assignmentId)) throw new ApiError(400, "A student email and assignment id are required.", "VALIDATION");
    const admin = createCourseAdminClient();
    const effective = await loadEffectiveAssignments(admin);
    const assignment = effective.assignments.find((item) => item.id === assignmentId);
    if (!assignment) throw new ApiError(404, "Unknown assignment.", "NOT_FOUND");
    const [detail, progress, workspaceRow, snapshotRow, events] = await Promise.all([
      loadSubmissionDetail(admin, email, assignmentId),
      admin.from("ehr_assignment_progress").select("progress,percent_complete,status,earned_units,imported_units,total_units,updated_at").eq("email", email).eq("assignment_id", assignmentId).maybeSingle(),
      admin.from("ehr_user_workspaces").select("workspace,updated_at").eq("email", email).maybeSingle(),
      admin.from("ehr_workspace_snapshots").select("workspace,created_at").eq("email", email).eq("assignment_id", assignmentId).eq("reason", "pre_submit").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      loadEventsForUser(admin, email).catch(() => []),
    ]);
    if (progress.error) throw progress.error;
    const liveWorkspace = (workspaceRow.error ? null : workspaceRow.data?.workspace ?? null) as EHRState | null;
    const preSubmitWorkspace = (snapshotRow.error || !detail ? null : snapshotRow.data?.workspace ?? null) as EHRState | null;
    const checkWorkspace = preSubmitWorkspace ?? liveWorkspace;
    // Auto-checks use the answer keys, which stay on the server; prefer the pre-submit snapshot when present.
    const autoChecks = checkWorkspace ? buildAutoChecks(assignment.id, checkWorkspace) : null;
    const savedDraft = liveWorkspace?.assignmentDrafts?.[assignment.id] ?? null;
    const submittedCutoff = detail?.header.submitted_at ? Date.parse(detail.header.submitted_at) : null;
    const activityLog = events
      .filter((event) => submittedCutoff == null || Number.isNaN(submittedCutoff) || Date.parse(event.timestamp) <= submittedCutoff + 60_000)
      .slice(-150)
      .reverse();
    const clinicalArtifacts = extractClinicalArtifacts(assignment.id, checkWorkspace);
    return ok({
      assignment: { ...assignment, instructorBenchmark: assignmentBenchmarks[assignment.id] ?? [] },
      progress: progress.data ?? null,
      submission: detail,
      autoChecks,
      autoChecksSource: preSubmitWorkspace ? "pre_submit" : "live",
      savedDraft,
      workspaceUpdatedAt: workspaceRow.data?.updated_at ?? null,
      activityLog,
      clinicalArtifacts,
    });
  } catch (error) {
    return apiError(error);
  }
}
