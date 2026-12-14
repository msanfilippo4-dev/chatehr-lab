"use client";

import { useMemo, useState } from "react";
import { ConfirmDialog, InlineAlert, PageHeader, Panel, SimulationBadge, Status, type Tone } from "@/components/ui/primitives";
import { NavLink } from "@/components/ui/NavLink";
import type { CourseData } from "@/hooks/useCourseData";
import { postJson } from "@/lib/api";
import { assignmentWindow } from "@/lib/assignment-window";
import { FORDMS_CATEGORY_SHARE } from "@/lib/assignments";
import type { View } from "@/lib/config/defaults";
import type { CourseAssignment, GuidePart, GuideStep } from "@/lib/config/types";
import { roleFromSlug, viewFromSlug, type NavTarget } from "@/lib/navigation";
import { computeProgress, matchesRequirement, mergeSavedProgress, toProgressEvent, type AssignmentProgressResult, type ProgressEvent } from "@/lib/progress";
import { scopedReset } from "@/lib/store/reset";
import type { WorkspaceAction } from "@/lib/store/reducer";
import type { CourseSubmission, EHRState, ProgressRow } from "@/lib/types";
import { wordCount } from "@/lib/writing";
import { formatWhen } from "./shared";

interface Props {
  assignmentId?: string;
  state: EHRState;
  dispatch: (action: WorkspaceAction) => void;
  courseData: CourseData | null;
  readOnly: boolean;
  exportLearnerReport: () => void;
  refreshCourseData: () => Promise<unknown>;
  flushSync: () => Promise<unknown>;
  saveReplacement: (next: EHRState, scope: "assignment", message: string, assignmentId: string) => Promise<void>;
  exportWorkspace?: () => void;
  syncError?: string | null;
  navigate: (target: NavTarget) => void;
}

type Message = { text: string; tone: "success" | "error"; assignmentId?: string };

function cutoffFor(courseData: CourseData | null, id: string) {
  return [courseData?.resetMarkers?.[id], courseData?.resetMarkers?.["*"]].filter(Boolean).sort().at(-1) ?? null;
}

function statusFor(submission: CourseSubmission | undefined, progress: AssignmentProgressResult): { label: string; tone: Tone } {
  if (submission?.status === "graded") return { label: `Graded ${submission.score}/100`, tone: "good" };
  if (submission?.status === "revision_requested" || submission?.status === "returned") return { label: "Returned for revision", tone: "warn" };
  if (submission) return { label: `Submitted v${submission.version}`, tone: "info" };
  if (progress.complete) return { label: "Ready to submit", tone: "good" };
  if (progress.status === "in_progress") return { label: "In progress", tone: "warn" };
  return { label: "Not started", tone: "neutral" };
}

export function Assignments(props: Props) {
  const { state, courseData, readOnly, navigate } = props;
  const assignments = courseData?.assignments ?? [];
  const [selected, setSelected] = useState(assignments[0]?.id);
  const active = props.assignmentId ?? selected;
  const [message, setMessage] = useState<Message>({ text: "", tone: "success" });
  const events = useMemo(() => state.audit.map(toProgressEvent), [state.audit]);
  const guideEvents = useMemo(() => [...events, ...(courseData?.workspace?.audit ?? []).map(toProgressEvent)], [events, courseData?.workspace?.audit]);
  const assignment = assignments.find((item) => item.id === active) ?? assignments[0];

  if (!assignment) {
    return <Panel title="Assignments"><p className="empty">No assignments are available yet.</p></Panel>;
  }

  const progressFor = (item: CourseAssignment) => {
    const cutoff = cutoffFor(courseData, item.id);
    const local = computeProgress(item, events, { resetCutoff: cutoff });
    return mergeSavedProgress(local, courseData?.progress.find((row) => row.assignment_id === item.id), cutoff);
  };
  const progress = progressFor(assignment);
  const access = assignmentWindow(assignment, courseData?.releases.find(row => row.assignment_id === assignment.id));
  const restriction = access.upcoming ? "Submissions haven’t opened yet." : access.closed ? "Submissions are closed. Contact your instructor about an extension." : !access.open ? "This assignment is hidden." : "";
  const submission = courseData?.submissions.find((item) => item.assignment_id === assignment.id);
  const serverRow = courseData?.progress.find((row) => row.assignment_id === assignment.id);
  const cutoff = cutoffFor(courseData, assignment.id);
  const usableEvents = cutoff ? guideEvents.filter((event) => Date.parse(event.timestamp) >= Date.parse(cutoff)) : guideEvents;

  return (
    <div className="assignments-view">
      <PageHeader
        eyebrow="Clinical informatics analyst · Fordham Health"
        title="Assignments"
        subtitle={`Four FordMS assignments share ${FORDMS_CATEGORY_SHARE}% of the course grade equally. Time estimates are for planning; time spent does not affect your grade. Follow the guide; steps tick off as the EHR records your work.`}
        actions={<SimulationBadge />}
      />
      <div className="grid assignment-layout">
        <aside className="stack">
          <Panel title="Your assignments" subtitle="Select one to see its guide">
            <AssignmentList
              assignments={assignments}
              active={assignment.id}
              progressFor={progressFor}
              submissions={courseData?.submissions ?? []}
              onSelect={(id) => {
                setSelected(id);
                navigate({ view: "Assignments", assignment: id });
                setMessage({ text: "", tone: "success" });
              }}
            />
            <div className="assignment-summary">
              <p><a href="/lab-solutions">Worked lab solutions</a></p>
              <strong>Course record</strong>
              <p>Your audit events, progress, submissions, scores, and feedback are saved under your Fordham email. Progress is recalculated on the server after every save.</p>
              <div className="button-row"><button onClick={props.exportLearnerReport}>Download learner report</button></div>
            </div>
          </Panel>
        </aside>
        <div className="stack" key={assignment.id}>
          <AssignmentHeader restriction={restriction} assignment={assignment} progress={progress} submission={submission} serverRow={serverRow} />
          {assignment.guide
            ? <Guide assignment={assignment} events={usableEvents} progress={progress} navigate={navigate} />
            : <LegacyBrief assignment={assignment} />}
          <EvidencePanel progress={progress} />
          <RubricPanel assignment={assignment} />
          <SubmitPanel {...props} restriction={restriction} assignment={assignment} progress={progress} submission={submission} message={message} setMessage={setMessage} readOnly={readOnly} />
          <ResetPanel {...props} assignment={assignment} setMessage={setMessage} />
        </div>
      </div>
    </div>
  );
}

function AssignmentList({ assignments, active, progressFor, submissions, onSelect }: {
  assignments: CourseAssignment[];
  active: string;
  progressFor: (item: CourseAssignment) => AssignmentProgressResult;
  submissions: CourseSubmission[];
  onSelect: (id: string) => void;
}) {
  return (
    <div className="assignment-list">
      {assignments.map((item) => {
        const itemProgress = progressFor(item);
        const itemSubmission = submissions.find((row) => row.assignment_id === item.id);
        const status = statusFor(itemSubmission, itemProgress);
        const chip = itemSubmission?.status === "graded"
          ? `${itemSubmission.score}/100`
          : itemSubmission?.status === "revision_requested" || itemSubmission?.status === "returned"
            ? "Revise"
            : itemSubmission ? "Submitted" : `${itemProgress.percent}%`;
        const due = new Date(item.dueAt).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "America/New_York" });
        return (
          <button
            className={item.id === active ? "selected" : ""}
            key={item.id}
            aria-current={item.id === active ? "true" : undefined}
            onClick={() => onSelect(item.id)}
          >
            <span className="assignment-number">{item.id.replace("FORDMS-", "")}</span>
            <span>
              <strong>{item.shortTitle}</strong>
              <small>{item.estimatedMinutes} min · due {due}</small>
            </span>
            <Status tone={status.tone === "neutral" ? "warn" : status.tone}>{chip}</Status>
          </button>
        );
      })}
    </div>
  );
}

function AssignmentHeader({ assignment, progress, submission, serverRow, restriction }: {
  restriction: string;
  assignment: CourseAssignment;
  progress: AssignmentProgressResult;
  submission: CourseSubmission | undefined;
  serverRow: ProgressRow | undefined;
}) {
  const isLate = Date.now() > new Date(assignment.dueAt).getTime();
  const status = statusFor(submission, progress);
  return (
    <Panel title={assignment.title} subtitle={`${assignment.id} · about ${assignment.estimatedMinutes} minutes · individual · introduced week ${assignment.weekIntroduced}`}>
      <div className="assignment-header">
        <div>
          <span>Due</span>
          <strong>{assignment.dueLabel}</strong>
          {restriction ? <small className="danger-text">{restriction}</small> : isLate && !submission && <small className="danger-text">Past due · Submissions are marked late</small>}
        </div>
        <div>
          <span>Action progress</span>
          <strong>{progress.completedUnits}/{progress.totalUnits} · {progress.percent}%</strong>
          {serverRow && serverRow.percent_complete !== progress.percent && <small>Server: {serverRow.percent_complete}% (updates after save)</small>}
        </div>
        <div>
          <span>Status</span>
          <strong>{status.label}</strong>
        </div>
      </div>
      <div
        className="progress-bar"
        role="progressbar"
        aria-label="Assignment progress"
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${progress.percent}%` }} className={progress.hasImportedEvidence ? "imported" : ""} />
      </div>
      <p className="help">The {assignment.estimatedMinutes}-minute estimate is for planning only. Time spent does not affect your grade, and you do not need to restart if you take longer.</p>
      {progress.hasImportedEvidence && (
        <InlineAlert tone="warn" title="Imported evidence">
          <p>{progress.importedUnits} of {progress.completedUnits} completed unit(s) come from an imported workspace. Imported evidence is shown to the instructor separately. Redo those actions here if you want them counted as work done in this workspace.</p>
        </InlineAlert>
      )}
      {(submission?.status === "revision_requested" || submission?.status === "returned") && (
        <div className="return-card">
          <strong>Returned for revision {formatWhen(submission.returned_at)}</strong>
          <p>{submission.return_comment}</p>
          <p className="help">Make the requested changes, then resubmit. A new version is created; earlier versions stay on file.</p>
        </div>
      )}
    </Panel>
  );
}

function stepDone(step: GuideStep, events: ProgressEvent[], progress: AssignmentProgressResult): boolean {
  if (!step.check) return false;
  return events.some((event) => matchesRequirement(step.check!, event)) || progress.requirements.some((requirement) =>
    requirement.complete && requirement.latestEvidence && matchesRequirement(step.check!, requirement.latestEvidence));
}

function linkTarget(step: GuideStep): NavTarget | null {
  if (!step.link) return null;
  const view = viewFromSlug(step.link.view);
  if (!view) return null;
  return { view: view as View, patient: step.link.patient, role: roleFromSlug(step.link.role), tab: step.link.tab };
}

const lectureFor: Record<string,[number,string][]> = {
  "FORDMS-A1": [[2,"Data sources"],[3,"Patient identity and coding"]],
  "FORDMS-A2": [[4,"Orders and results"],[5,"Note integrity"],[6,"Portal routing"]],
  "FORDMS-A3": [[3,"Claims"],[9,"Exchange and population health"],[11,"Measurement"]],
  "FORDMS-A4": [[8,"Decision support"],[10,"Implementation"],[11,"Monitoring"]],
};

function Guide({ assignment, events, progress, navigate }: { assignment: CourseAssignment; events: ProgressEvent[]; progress: AssignmentProgressResult; navigate: (target: NavTarget) => void }) {
  const guide = assignment.guide!;
  const checked = guide.parts.flatMap((part) => part.steps.filter((step) => step.check));
  const done = checked.filter((step) => stepDone(step, events, progress)).length;
  return (
    <section className="panel guide-panel" aria-label="Step-by-step guide">
      <div className="panel-head">
        <div>
          <h2>Step-by-step guide</h2>
          <p>{done} of {checked.length} tracked steps done · links open the right screen, role, and patient</p>
        </div>
      </div>
      <div className="guide-body">
        <div className="guide-situation">
          <h3>Your situation</h3>
          <p>{guide.situation}</p>
          {lectureFor[assignment.id] && <div className="guide-reading">Related lectures
            {lectureFor[assignment.id].map(([week,label]) => <a key={week} href={"https://slides.fordms.com/w/"+week} target="_blank" rel="noreferrer">Week {week} · {label} ↗</a>)}
          </div>}
          {assignment.id === "FORDMS-A2" && <div className="critical-notice">
            <strong>Practice boundary</strong> · These sample orders test decision support. A critical result needs direct clinical escalation under local policy. A task, an order or a voicemail alone cannot confirm that a clinician has assessed the patient. Use the case values only in FordMS.
          </div>}
        </div>
        {guide.parts.map((part, index) => (
          <GuidePartCard key={part.title} part={part} index={index} events={events} progress={progress} navigate={navigate} />
        ))}
      </div>
    </section>
  );
}

function GuidePartCard({ part, index, events, progress, navigate }: { part: GuidePart; index: number; events: ProgressEvent[]; progress: AssignmentProgressResult; navigate: (target: NavTarget) => void }) {
  const tracked = part.steps.filter((step) => step.check);
  const complete = tracked.length > 0 && tracked.every((step) => stepDone(step, events, progress));
  return (
    <article className={`guide-part${complete ? " complete" : ""}`}>
      <header>
        <span className="guide-part-number" aria-hidden="true">{complete ? "✓" : index + 1}</span>
        <h3>Part {index + 1}: {part.title}</h3>
        <span className="time-chip">about {part.minutes} min</span>
      </header>
      <ol className="guide-steps">
        {part.steps.map((step, stepIndex) => (
          <GuideStepRow key={stepIndex} step={step} number={stepIndex + 1} done={stepDone(step, events, progress)} navigate={navigate} />
        ))}
      </ol>
      {part.tip && (
        <aside className="analyst-tip">
          <strong>Analyst tip</strong>
          <p>{part.tip}</p>
        </aside>
      )}
    </article>
  );
}

function GuideStepRow({ step, number, done, navigate }: { step: GuideStep; number: number; done: boolean; navigate: (target: NavTarget) => void }) {
  const target = linkTarget(step);
  const markClass = step.check ? (done ? "step-mark done" : "step-mark") : "step-mark info";
  return (
    <li className={done ? "step-done" : ""}>
      <span className={markClass} aria-label={step.check ? (done ? "Done" : "Not done yet") : "Guidance step"}>{done ? "✓" : number}</span>
      <div>
        <p className="step-text">{step.text}</p>
        {target && step.link && <NavLink target={target} navigate={navigate}>{step.link.label}</NavLink>}
        {step.expect && <p className="expect"><span>You should see:</span> {step.expect.replace("Worklist under My tasks", "Worklist under Team tasks")}</p>}
      </div>
    </li>
  );
}

function LegacyBrief({ assignment }: { assignment: CourseAssignment }) {
  return (
    <Panel title="Scenario and workflow">
      <div className="assignment-body">
        <h3>Scenario</h3>
        <p>{assignment.scenario}</p>
        <h3>Learning objectives</h3>
        <ol>{assignment.objectives.map((item) => <li key={item}>{item}</li>)}</ol>
        <h3>Required workflow</h3>
        <ol>{assignment.workflow.map((item) => <li key={item}>{item}</li>)}</ol>
      </div>
    </Panel>
  );
}

function EvidencePanel({ progress }: { progress: AssignmentProgressResult }) {
  return (
    <Panel title="Action evidence" subtitle="Each required action is credited once per distinct item (patient, appointment, note, order, ticket…)">
      <div className="evidence-list">
        {progress.requirements.map((requirement, index) => (
          <div className={requirement.complete ? "evidence-complete" : ""} key={`${requirement.action}-${index}`}>
            <span aria-hidden="true">{requirement.complete ? "✓" : "○"}</span>
            <span>
              <strong>{requirement.label}</strong>
              {requirement.importedCount > 0 && <span className="imported-tag">{requirement.importedCount} imported</span>}
              <small>
                {requirement.completedCount}/{requirement.minimumCount} required ·{" "}
                {requirement.latestEvidence ? `${formatWhen(requirement.latestEvidence.timestamp)} · ${requirement.latestEvidence.detail}` : "Complete this action in the relevant workspace."}
              </small>
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function RubricPanel({ assignment }: { assignment: CourseAssignment }) {
  return (
    <Panel title="Rubric" subtitle={`100 points · counts equally within the ${FORDMS_CATEGORY_SHARE}% FordMS share of the course grade`}>
      <table>
        <thead><tr><th>Criterion</th><th>Points</th><th>Standard</th></tr></thead>
        <tbody>
          {assignment.rubric.map((item) => (
            <tr key={item.criterion}><td>{item.criterion}</td><td>{item.points}</td><td>{item.standard}</td></tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function SubmitPanel({ state, dispatch, restriction, assignment, progress, submission, message, setMessage, readOnly, flushSync, refreshCourseData, exportWorkspace, syncError }: Props & {
  restriction: string;
  assignment: CourseAssignment;
  progress: AssignmentProgressResult;
  submission: CourseSubmission | undefined;
  message: Message;
  setMessage: (message: Message) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [confirmGradedResubmit, setConfirmGradedResubmit] = useState(false);
  const text = state.assignmentDrafts?.[assignment.id] ?? submission?.reflection ?? "";
  const missingRequirements = progress.requirements.filter((item) => !item.complete);

  async function executeSubmit() {
    setConfirmGradedResubmit(false);
    setSubmitting(true);
    setMessage({ text: "", tone: "success" });
    try {
      await flushSync();
      const payload = await postJson<{ version: number; late: boolean; importedUnits: number }>("/api/course/submit", { assignmentId: assignment.id, reflection: text });
      const late = payload.late ? " (recorded as late)" : "";
      const imported = payload.importedUnits ? `; ${payload.importedUnits} unit(s) rely on imported evidence` : "";
      const confirmation: Message = { text: `Submitted ${assignment.id}. Version ${payload.version} contains ${wordCount(text)} words and is ready for grading${late}${imported}.`, tone: "success", assignmentId: assignment.id };
      setMessage(confirmation);
      try {
        await refreshCourseData();
      } catch {
        setMessage({ ...confirmation, text: `${confirmation.text} The receipt could not be refreshed. Reload to view it; you do not need to resubmit.` });
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Submission failed.";
      setMessage({ text: `${detail} Keep this page open and download a backup before leaving.`, tone: "error", assignmentId: assignment.id });
    } finally {
      setSubmitting(false);
    }
  }

  function requestSubmit() {
    if (submission?.status === "graded") {
      setConfirmGradedResubmit(true);
      return;
    }
    void executeSubmit();
  }

  const gradedFloorApplied = submission?.status === "graded" && submission.score != null && submission.score < 80;

  return (
    <Panel title="Submit for grading" subtitle={restriction || "You can resubmit. Every version is kept and the newest one is graded."}>
      <div className="submission-box">
        {submission?.reflection != null && (
          <section aria-label="Submission receipt" className="feedback-card">
            <h3>Submitted written analysis</h3>
            <p>Version {submission.version} · {formatWhen(submission.submitted_at)} · {wordCount(submission.reflection)} words</p>
            <p className="help">This is the saved analysis available to your instructor. Editing the draft below changes your submission only when you resubmit.</p>
            <p className="student-response">{submission.reflection}</p>
          </section>
        )}
        <p>{assignment.submissionPrompt}</p>
        <label>
          Written analysis
          <textarea
            rows={9}
            value={text}
            onChange={(event) => dispatch({ type: "draftAssignment", assignmentId: assignment.id, text: event.target.value })}
            maxLength={10000}
            placeholder="Write your evidence-based analysis here. Do not include real patient information."
            disabled={readOnly || submitting}
          />
        </label>
        {!progress.complete && (
          <InlineAlert tone="warn" title="Complete the remaining EHR actions to unlock submission">
            <p>Remaining: {missingRequirements.map((item) => `${item.label} (${item.completedCount}/${item.minimumCount})`).join("; ")}.</p>
          </InlineAlert>
        )}
        {syncError && (
          <InlineAlert tone="danger" title="Cloud save needs attention before submitting">
            <p>Keep this page open. Submit will retry saving your workspace first. You can also download a backup copy now.</p>
          </InlineAlert>
        )}
        <div className="submission-actions">
          <span>{wordCount(text)} words · {text.trim().length} / 10,000 characters (150 minimum){progress.complete ? "" : " · complete every required action first"}</span>
          <button type="button" className="primary" disabled={!!restriction || !progress.complete || submitting || readOnly || text.trim().length < 150} onClick={requestSubmit}>
            {submitting ? "Submitting…" : submission ? "Resubmit assignment" : "Submit assignment"}
          </button>
        </div>
        <p className="help">Drafts are saved automatically in this browser and synced to your Fordham course account. A draft is not a submission until you click {submission ? "Resubmit assignment" : "Submit assignment"}.</p>
        {message.text && (!message.assignmentId || message.assignmentId === assignment.id) && (
          <div className="stack">
            <p className={`form-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>
            {message.tone === "error" && exportWorkspace && (
              <div className="button-row">
                <button type="button" onClick={exportWorkspace}>Download workspace backup</button>
              </div>
            )}
          </div>
        )}
        {submission?.feedback && submission.status === "graded" && (
          <div className="feedback-card">
            <strong>
              Instructor feedback · {submission.score}/100
              {gradedFloorApplied ? " (counts as 80/100 in course grade — 80% lab floor)" : ""}
              {" "}· graded {formatWhen(submission.graded_at)}
            </strong>
            <p>{submission.feedback}</p>
          </div>
        )}
        <ConfirmDialog
          open={confirmGradedResubmit}
          title={`Resubmit already-graded ${assignment.id}?`}
          body={<p>Version {submission?.version} is already graded ({submission?.score}/100). Submitting version {(submission?.version ?? 0) + 1} replaces the current posted grade until your instructor grades the new version. Earlier versions remain on file.</p>}
          confirmLabel="Resubmit assignment"
          onConfirm={() => void executeSubmit()}
          onCancel={() => setConfirmGradedResubmit(false)}
        />
      </div>
    </Panel>
  );
}

function ResetPanel({ state, assignment, readOnly, saveReplacement, refreshCourseData, setMessage }: Props & {
  assignment: CourseAssignment;
  setMessage: (message: Message) => void;
}) {
  const [confirm, setConfirm] = useState(false);

  async function resetAssignment() {
    try {
      const next = scopedReset(state, assignment, "learner");
      await saveReplacement(next, "assignment", `Reset ${assignment.id}. Signed notes and other assignments were kept.`, assignment.id);
      await refreshCourseData().catch(() => undefined);
      setMessage({ text: `${assignment.id} was reset. Earlier evidence for this assignment no longer counts; your submissions are unchanged.`, tone: "success", assignmentId: assignment.id });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Reset failed.", tone: "error", assignmentId: assignment.id });
    } finally {
      setConfirm(false);
    }
  }

  return (
    <Panel title="Reset this assignment only" subtitle="Keeps signed notes, other assignments, and every submission">
      <p className="help">Use this if you want a clean start on {assignment.id}. Earlier evidence and any unsubmitted draft for this assignment are cleared; submitted versions and other assignments stay untouched.</p>
      <button type="button" className="danger-button" disabled={readOnly} onClick={() => setConfirm(true)}>Reset {assignment.id}</button>
      <ConfirmDialog
        open={confirm}
        title={`Reset ${assignment.id}?`}
        body={<p>This clears the work and any unsubmitted written draft tied to {assignment.shortTitle.toLowerCase()} and records a reset marker. Signed notes, amendments, other assignments, and submitted versions are preserved. Export your evidence first if you want a copy.</p>}
        confirmLabel="Reset assignment"
        danger
        onConfirm={resetAssignment}
        onCancel={() => setConfirm(false)}
      />
    </Panel>
  );
}
