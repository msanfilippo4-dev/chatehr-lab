"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { signOut, useSession } from "next-auth/react";
import "@/app/accessibility.css";
import "@/app/advanced.css";
import "@/app/views.css";
import "@/app/instructor.css";
import "@/app/admin.css";
import "@/app/shell.css";
import "@/app/clinical.css";
import "@/app/v5-emar.css";
import "@/app/v5-inbasket.css";
import "@/app/v5-billing.css";
import "@/app/v5-tickets.css";
import "@/app/v5-views.css";
import "@/app/v5-core.css";
import { ConfirmDialog, InlineAlert, Panel, SimulationBadge } from "@/components/ui/primitives";
import { Gradebook } from "@/components/instructor/Gradebook";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { download, type ViewProps } from "@/components/views/shared";
import { useCourseData } from "@/hooks/useCourseData";
import { useShellNavigation } from "@/hooks/useShellNavigation";
import { makeId, useWorkspace } from "@/hooks/useWorkspace";
import { apiFetch, postJson } from "@/lib/api";
import { slotState } from "@/lib/clinical/mar";
import { defaultCourseConfig, VIEW_NAMES, type View } from "@/lib/config/defaults";
import { exportEnvelope, importEnvelope, summarizeWorkspaceDiff } from "@/lib/db";
import { ALWAYS_VISIBLE, DEFAULT_ROLE, PATIENT_VIEWS, SWITCHABLE_ROLES } from "@/lib/navigation";
import { computeProgress, toProgressEvent } from "@/lib/progress";
import { fullReset } from "@/lib/store/reset";
import type { EHRState, ProgressRow, Role } from "@/lib/types";
import { NavRail } from "./NavRail";
import { PatientBanner } from "./PatientBanner";
import { TopBar } from "./TopBar";
import { ViewSwitch } from "./ViewSwitch";

export interface PreviewTarget { email: string; name: string; workspace: EHRState | null; progress: ProgressRow[]; submissions: unknown[]; resetMarkers?: Record<string, string> }

type CourseDataSubmissions = NonNullable<ReturnType<typeof useCourseData>["courseData"]>["submissions"];

export function AppShell({ initialView }: { initialView?: View }) {
  const { data: session, status: sessionStatus } = useSession();
  const { courseData, refresh, mergeProgress, error: courseError } = useCourseData();
  const [bootstrapped, setBootstrapped] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [confirmFullReset, setConfirmFullReset] = useState(false);
  const [notice, setNotice] = useState("");
  const [railOpen, setRailOpen] = useState(false);
  const owner = (session?.user?.email ?? "").toLowerCase();
  const courseRole = courseData?.user.role ?? ((session?.user as { courseRole?: "student" | "instructor" | "admin" } | undefined)?.courseRole ?? "student");
  const isStaff = courseRole !== "student";
  const config = courseData?.config ?? defaultCourseConfig;

  const viewsFor = useCallback((role: Role) => config.simulatedRoles.find((item) => item.role === role)?.views ?? [], [config]);
  const dispatchRef = useRef<(action: Parameters<ViewProps["dispatch"]>[0]) => void>(() => undefined);
  const onOpenChart = useCallback((patientId: string) => dispatchRef.current({ type: "openChart", patientId }), []);
  const nav = useShellNavigation({ initialView, viewsFor, isStaff, onOpenChart });
  const { role, view } = nav;

  useEffect(() => {
    if (sessionStatus === "unauthenticated" && typeof window !== "undefined") {
      const target = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      window.location.assign(`/login?callbackUrl=${target}`);
      return;
    }
    if (sessionStatus !== "authenticated" || bootstrapped) return;
    refresh().catch(() => undefined).finally(() => setBootstrapped(true));
  }, [sessionStatus, bootstrapped, refresh]);

  // Apply the URL (deep link) once the published configuration has loaded.
  const initialized = useRef(false);
  useEffect(() => {
    if (!bootstrapped || initialized.current) return;
    initialized.current = true;
    nav.initialize();
  }, [bootstrapped, nav]);

  useEffect(() => {
    if (!railOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setRailOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [railOpen]);

  const onProgress = useCallback((rows: ProgressRow[]) => { if (!preview) mergeProgress(rows); }, [mergeProgress, preview]);
  const workspace = useWorkspace({
    owner,
    role,
    enabled: !!courseData && courseData.user.email === owner && sessionStatus === "authenticated",
    cloudSavedAt: courseData?.workspaceUpdatedAt ?? null,
    resetAt: Object.values(courseData?.resetMarkers ?? {}).sort().at(-1) ?? null,
    readOnly: Boolean(preview),
    cloudWorkspace: preview ? preview.workspace : courseData?.workspace,
    hydrateKey: preview ? `preview:${preview.email}` : "self",
    onProgress,
  });
  const { state, dispatch, replace, commitServerState, ready, storage, setStorage, syncError, hasUnsavedChanges, flushSync, retrySync } = workspace;
  dispatchRef.current = dispatch;

  const patient = state.patients.find((item) => item.id === nav.patientId) ?? state.patients[0];
  const roles = useMemo(() => SWITCHABLE_ROLES.filter((item) => config.simulatedRoles.some((entry) => entry.role === item)), [config]);
  const visibleViews = useMemo(
    () => VIEW_NAMES.filter((item) => viewsFor(role).includes(item) || ALWAYS_VISIBLE.has(item) || ((item === "Gradebook" || item === "Admin") && isStaff)),
    [viewsFor, role, isStaff],
  );
  const counts = useMemo(() => railCounts(state, role), [state, role]);

  function exportWorkspace() {
    download(`fordms-workspace-${owner.split("@")[0] || "learner"}.json`, JSON.stringify(exportEnvelope(state, owner), null, 2));
    dispatch({ type: "noteExport", kind: "workspace" });
  }

  function exportLearnerReport() {
    const events = state.audit.map(toProgressEvent);
    const markers = preview ? (preview.resetMarkers ?? {}) : (courseData?.resetMarkers ?? {});
    const report = {
      generatedAt: new Date().toISOString(),
      course: "HINF 6105 Electronic Health Records",
      learner: owner,
      workspaceVersion: state.version,
      configVersion: courseData?.configVersion ?? 0,
      progress: (courseData?.assignments ?? []).map((assignment) => {
        const cutoff = [markers[assignment.id], markers["*"]].filter(Boolean).sort().at(-1) ?? null;
        return { id: assignment.id, title: assignment.title, ...computeProgress(assignment, events, { resetCutoff: cutoff }) };
      }),
      submissions: courseData?.submissions ?? [],
      auditEvidence: state.audit,
    };
    download("fordms-learner-evidence.json", JSON.stringify(report, null, 2));
    dispatch({ type: "noteExport", kind: "report" });
  }

  function importWorkspace(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || preview) return;
    file.text().then(async (text) => {
      const imported = importEnvelope(text, owner);
      const importEvent = {
        id: makeId("AUD"),
        timestamp: new Date().toISOString(),
        actor: `${role} learner`,
        action: "Import workspace",
        detail: `Imported ${imported.eventCount} event(s)${imported.exportedAt ? ` exported ${imported.exportedAt}` : ""}; imported evidence is tracked separately`,
        provenance: "earned" as const,
      };
      const next: EHRState = { ...imported.state, audit: [importEvent, ...imported.state.audit] };
      try {
        const result = await postJson<{ resetAt: string }>("/api/course/reset", { scope: "import", workspace: next });
        commitServerState(next, result.resetAt, `Imported ${imported.eventCount} event(s) and saved to your course account.`);
        setNotice(`Imported ${imported.eventCount} event(s). Imported evidence is labeled and counted separately from work done in this workspace.`);
        await refresh().catch(() => undefined);
      } catch {
        replace(next);
        setNotice("Import saved locally, but the cloud copy could not be updated yet. It will retry on your next action.");
      }
    }).catch(() => setNotice("Import failed. Choose a FordMS workspace export (JSON) created by this application."));
  }

  async function resetAll() {
    setConfirmFullReset(false);
    const next = fullReset(state, `${role} learner`);
    try {
      const result = await postJson<{ resetAt: string }>("/api/course/reset", { scope: "all", workspace: next });
      commitServerState(next, result.resetAt, "Course workspace reset and saved to your Fordham course account.");
      setNotice("Course workspace reset to the synthetic starting state. Submitted assignment versions were kept.");
      nav.reset({ view: "Worklist", patientId: "PT-001" });
      await refresh().catch(() => undefined);
    } catch {
      replace(next);
      nav.reset({ view: "Worklist", patientId: "PT-001" });
      setStorage({ message: "Reset saved locally; the cloud copy will update on your next action.", tone: "error" });
    }
  }

  async function handleSignOut() {
    if (!preview && ready && !workspace.conflict && hasUnsavedChanges) {
      try {
        await flushSync();
      } catch {
        setNotice("Your latest changes could not be saved to your course account yet. Download a backup copy or retry saving before signing out.");
        return;
      }
    }
    await signOut({ callbackUrl: "/login" });
  }

  async function enterPreview(email: string) {
    const payload = await apiFetch<{ student?: { name?: string }; workspace: EHRState | null; progress: ProgressRow[]; submissions: unknown[]; resetMarkers?: Record<string, string> }>(`/api/instructor/preview?email=${encodeURIComponent(email)}`);
    setPreview({ email, name: payload.student?.name ?? email, workspace: payload.workspace, progress: payload.progress, submissions: payload.submissions, resetMarkers: payload.resetMarkers ?? {} });
    nav.reset({ view: "Worklist", role: DEFAULT_ROLE, patientId: "PT-001" });
  }

  function exitPreview() {
    setPreview(null);
    nav.reset({ view: "Gradebook" });
    refresh().catch(() => undefined);
  }

  if (sessionStatus === "loading" || sessionStatus === "unauthenticated" || (sessionStatus === "authenticated" && !bootstrapped)) {
    return (
      <div className="app-shell">
        <main id="practice-ehr-main" tabIndex={-1} className="loading-main">
          <Panel title="FordMS" subtitle={sessionStatus === "unauthenticated" ? "Redirecting to course sign in" : "Loading your Fordham course workspace"}>
            <p className="empty">{sessionStatus === "unauthenticated" ? "Signing you in with your Fordham account…" : "Connecting to your course account…"}</p>
          </Panel>
        </main>
      </div>
    );
  }

  const viewProps: ViewProps = {
    state,
    dispatch,
    config,
    patient,
    role,
    selectPatient: nav.selectPatient,
    setView: nav.setView,
    makeId,
    readOnly: Boolean(preview),
    navigate: nav.navigate,
    chartTab: nav.chartTab,
  };
  const previewCourseData = preview && courseData
    ? { ...courseData, workspace: preview.workspace, resetMarkers: preview.resetMarkers ?? {}, progress: preview.progress, submissions: preview.submissions as CourseDataSubmissions }
    : courseData;
  const conflictDiff = ready && !preview && workspace.conflict ? summarizeWorkspaceDiff(workspace.conflict.workspace, state) : null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#practice-ehr-main" onClick={() => document.getElementById("practice-ehr-main")?.focus()}>Skip to main content</a>
      <TopBar
        name={session?.user?.name ?? "Fordham learner"}
        email={owner}
        courseRole={courseRole}
        role={role}
        roles={roles}
        patients={state.patients}
        onRoleChange={nav.changeRole}
        onOpenPatient={(patientId) => nav.navigate({ view: "Patients", patient: patientId })}
        onExport={exportWorkspace}
        onImport={importWorkspace}
        onReset={() => setConfirmFullReset(true)}
        onSignOut={() => void handleSignOut()}
        onToggleNav={() => setRailOpen((open) => !open)}
        navOpen={railOpen}
        readOnly={Boolean(preview) || !ready || !!workspace.conflict}
        configVersion={courseData?.configVersion ?? 0}
      />
      {preview && (
        <div className="preview-banner" role="status">
          <span>Preview mode: viewing {preview.name} ({preview.email}) read-only. Nothing you do here is saved to the student&apos;s record.</span>
          <button onClick={exitPreview}>Exit preview</button>
        </div>
      )}
      <div className="shell-body">
        <NavRail role={role} view={view} visible={visibleViews} counts={counts} open={railOpen} onNavigate={(target) => { setRailOpen(false); nav.setView(target); }} />
        <div className="shell-content">
          <div className="status-strip">
            <div className="storage-line" role="status" aria-live="polite">
              <span className={storage.tone === "error" ? "storage-error" : storage.tone === "busy" ? "storage-busy" : "storage-ok"} />
              {courseError && !courseData ? `${courseError} ` : ""}{storage.message}
            </div>
            {ready && !preview && workspace.conflict && conflictDiff && (
              <section className="feedback-card recovery-card" aria-label="Workspace recovery">
                <h3>Choose your saved workspace</h3>
                <p>This browser and your course account have different copies. Download the browser copy first if you want a backup, then choose which copy to continue with.</p>
                <ul className="recovery-summary">
                  <li><strong>This browser:</strong> {conflictDiff.browserActions} recorded EHR action(s){conflictDiff.browserLatestAt ? ` · latest ${new Date(conflictDiff.browserLatestAt).toLocaleString()}` : ""}</li>
                  <li><strong>Your course account:</strong> {conflictDiff.cloudActions} recorded EHR action(s){conflictDiff.cloudLatestAt ? ` · latest ${new Date(conflictDiff.cloudLatestAt).toLocaleString()}` : ""}</li>
                  {conflictDiff.drafts.map((row) => (
                    <li key={row.assignmentId}>
                      <strong>{row.assignmentId.replace("FORDMS-", "")} written analysis:</strong> {row.browserChars} character(s) in this browser · {row.cloudChars} character(s) in your course account
                    </li>
                  ))}
                </ul>
                <div className="button-row">
                  <button type="button" className="primary" onClick={() => workspace.resolveConflict(true)}>Use browser copy</button>
                  <button type="button" onClick={() => workspace.resolveConflict(false)}>Use course account copy</button>
                  <button type="button" onClick={() => download("fordms-browser-recovery.json", JSON.stringify(exportEnvelope(workspace.conflict!.workspace, owner), null, 2))}>Download browser copy</button>
                </div>
              </section>
            )}
            {ready && !preview && !workspace.conflict && syncError && (
              <InlineAlert tone="danger" title="Cloud save could not finish">
                <p>{syncError} Your work is still kept in this browser — do not clear browser data. Retry saving or download a backup copy before closing the page.</p>
                <div className="button-row">
                  <button type="button" className="primary" onClick={() => void retrySync()}>Retry cloud save</button>
                  <button type="button" onClick={exportWorkspace}>Download backup copy</button>
                </div>
              </InlineAlert>
            )}
            {courseError && !courseData && <button type="button" onClick={() => refresh().catch(() => undefined)}>Retry loading workspace</button>}
            {notice && (
              <div className="notice-line" role="status">
                <span className="storage-ok" />
                {notice}
                <button className="text-button" onClick={() => setNotice("")}>Dismiss</button>
              </div>
            )}
          </div>
          {PATIENT_VIEWS.has(view) && patient && <PatientBanner patient={patient} />}
          <main id="practice-ehr-main" tabIndex={-1}>
            {!ready && view !== "Gradebook" && view !== "Admin" && <p className="empty">Preparing the workspace…</p>}
            {view === "Gradebook" && isStaff && <Gradebook courseRole={courseRole} onPreview={enterPreview} />}
            {view === "Admin" && isStaff && <AdminConsole courseRole={courseRole} onConfigPublished={() => refresh().catch(() => undefined)} />}
            {ready && !workspace.conflict && view !== "Gradebook" && view !== "Admin" && (
              <ViewSwitch
                view={view}
                viewProps={viewProps}
                courseData={previewCourseData}
                readOnly={Boolean(preview)}
                exportLearnerReport={exportLearnerReport}
                refreshCourseData={refresh}
                flushSync={flushSync}
                replaceWorkspace={replace}
                commitServerState={commitServerState}
                exportWorkspace={exportWorkspace}
                syncError={syncError}
              />
            )}
          </main>
          <footer>
            <span>Fordham University · HINF 6105 Electronic Health Records</span>
            <span>All names and clinical data are fictional · not for clinical use <SimulationBadge /></span>
            <button onClick={() => window.print()}>Print current view</button>
          </footer>
        </div>
      </div>
      <ConfirmDialog
        open={confirmFullReset}
        title="Reset the entire workspace?"
        body={<p>Every chart change, order, note draft, and audit event in this workspace returns to the synthetic starting state. Your submitted assignment versions are kept. Export your evidence first if you need a copy. To reset a single assignment instead, use the Assignments view.</p>}
        confirmLabel="Reset everything"
        danger
        onConfirm={resetAll}
        onCancel={() => setConfirmFullReset(false)}
      />
    </div>
  );
}

/** Open-work badges for the navigation rail. */
function railCounts(state: EHRState, role: Role): Partial<Record<View, number>> {
  const pool = role === "Nurse" ? "Nurse" : role === "Physician/APP" ? "Physician/APP" : null;
  const inBasket = state.inBasket.filter((item) => item.status === "Open" && (!pool || item.pool === pool)).length;
  const overdue = state.marOrders.reduce((sum, order) => sum + order.times.filter((slot) => slotState(order, slot, state.marAdministrations) === "Overdue").length, 0);
  const billing = state.claims.filter((claim) => claim.status === "Charge review" || claim.status === "Denied").length;
  const tickets = state.tickets.filter((ticket) => ticket.status !== "Resolved").length;
  return { "In Basket": inBasket, eMAR: overdue, Billing: billing, Tickets: tickets };
}
