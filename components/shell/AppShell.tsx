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
import "@/app/rounds.css";
import "@/app/follow-up.css";
import { ConfirmDialog, InlineAlert, Panel, SimulationBadge } from "@/components/ui/primitives";
import { Gradebook } from "@/components/instructor/Gradebook";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { download, type ViewProps } from "@/components/views/shared";
import { useCourseData } from "@/hooks/useCourseData";
import { useShellNavigation } from "@/hooks/useShellNavigation";
import { makeId, useWorkspace } from "@/hooks/useWorkspace";
import { apiFetch } from "@/lib/api";
import { urgentResults } from "@/lib/clinical/handoff";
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
  const auth = useSession();
  return <AccountShell key={auth.data?.user?.email ?? auth.status} initialView={initialView} auth={auth} />;
}

function AccountShell({ initialView, auth }: { initialView?: View; auth: ReturnType<typeof useSession> }) {
  const { data: session, status: sessionStatus } = auth;
  const { courseData, refresh, mergeProgress, error: courseError } = useCourseData();
  const [bootstrapped, setBootstrapped] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [pendingImport, setPendingImport] = useState<ReturnType<typeof importEnvelope> | null>(null);
  const [actionError, setActionError] = useState("");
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
    if (sessionStatus === "unauthenticated") {
      // WebKit can cancel the session request when Back is followed immediately by
      // Forward. Don't let the departing page replace the destination with login.
      const url = window.location.href;
      let timer: number;
      function redirectIfCurrent() {
        window.clearTimeout(timer);
        if (document.visibilityState !== "visible") return;
        timer = window.setTimeout(() => {
          if (window.location.href !== url || document.visibilityState !== "visible") return;
          const target = encodeURIComponent(window.location.pathname + window.location.search);
          window.location.replace(`/login?callbackUrl=${target}`);
        }, 350);
      }
      redirectIfCurrent();
      document.addEventListener("visibilitychange", redirectIfCurrent);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", redirectIfCurrent);
      };
    }
    if (sessionStatus !== "authenticated" || bootstrapped) return;
    refresh().catch(() => undefined).finally(() => setBootstrapped(true));
  }, [sessionStatus, bootstrapped, refresh]);

  // Apply the URL (deep link) once the published configuration has loaded.
  const initialized = useRef(false);
  useEffect(() => {
    if (!bootstrapped || !courseData || initialized.current) return;
    initialized.current = true;
    nav.initialize();
  }, [bootstrapped, courseData, nav]);

  useEffect(() => {
    if (!railOpen) return;
    const desktop = window.matchMedia("(min-width: 901px)");
    const close = () => {
      setRailOpen(false);
      document.querySelector<HTMLButtonElement>(".nav-toggle")?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    desktop.addEventListener("change", close);
    document.querySelector<HTMLElement>("#module-nav a.active, #module-nav a")?.focus();
    window.addEventListener("keydown", onKeyDown);
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [railOpen]);

  useEffect(() => {
    document.title = `${view} | FordMS EHR`;
    setRailOpen(false);
  }, [view]);

  const workspace = useWorkspace({
    owner,
    role,
    enabled: !!courseData && courseData.user.email === owner && sessionStatus === "authenticated",
    cloudSavedAt: courseData?.workspaceUpdatedAt ?? null,
    resetAt: Object.values(courseData?.resetMarkers ?? {}).sort().at(-1) ?? null,
    readOnly: Boolean(preview),
    cloudWorkspace: preview ? preview.workspace : courseData?.workspace,
    hydrateKey: preview ? `preview:${preview.email}` : "self",
    onProgress: mergeProgress,
    onConflict: refresh,
  });
  const { state, dispatch, saveReplacement, ready, storage, syncError, hasUnsavedChanges, flushSync, retrySync } = workspace;
  dispatchRef.current = dispatch;

  const selectedPatient = state.patients.find((item) => item.id === nav.patientId);
  const patient = selectedPatient ?? state.patients[0];
  const missingChart = PATIENT_VIEWS.has(view) && !selectedPatient;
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
    setActionError("");
    file.text().then((text) => setPendingImport(importEnvelope(text, owner))).catch(() => {
      setActionError("Import failed. Choose a FordMS workspace export (JSON). Your current workspace is unchanged.");
    });
  }

  async function confirmImport() {
    if (!pendingImport || preview || workspace.conflict) return;
    const { eventCount, exportedAt, state: imported } = pendingImport;
    const importEvent = {
      id: makeId("AUD"), timestamp: new Date().toISOString(), actor: `${role} learner`,
      action: "Import workspace", provenance: "earned" as const,
      detail: `Imported ${eventCount} event(s)${exportedAt ? ` exported ${exportedAt}` : ""}. Imported evidence is tracked separately.`,
    };
    setActionError("");
    try {
      await saveReplacement({ ...imported, audit: [importEvent, ...imported.audit] }, "import", "Imported workspace saved to your course account.");
      setNotice(`Imported ${eventCount} event(s). Imported evidence is labeled and counted separately from work done in this workspace.`);
      await refresh().catch(() => undefined);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The import could not be confirmed. Keep this page open and download a backup.");
    } finally {
      setPendingImport(null);
    }
  }

  async function resetAll() {
    if (preview || workspace.conflict) return;
    setActionError("");
    try {
      await saveReplacement(fullReset(state, `${role} learner`), "all", "Workspace reset and saved to your Fordham course account.");
      setNotice("Course workspace reset to the synthetic starting state. Submitted assignment versions were kept.");
      nav.reset({ view: "Worklist", patientId: "PT-001" });
      await refresh().catch(() => undefined);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The reset could not be confirmed. Keep this page open and download a backup.");
    } finally {
      setConfirmFullReset(false);
    }
  }

  async function handleSignOut() {
    if (!preview && ready && !workspace.conflict && hasUnsavedChanges) {
      try {
        await flushSync();
      } catch {
        setActionError("Your latest changes could not be saved to your course account yet. Download a backup copy or retry saving before signing out.");
        return;
      }
    }
    await signOut({ callbackUrl: "/login" });
  }

  async function enterPreview(email: string) {
    if (workspace.conflict) return;
    if (hasUnsavedChanges) await flushSync();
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

  if (!courseData || courseData.user.email !== owner) {
    return <main className="loading-main">
      <Panel title="Your course workspace">
        <InlineAlert tone="danger" title="We couldn’t load your course records">
          {courseError || "Check that you’re signed in to the correct Fordham account."}
        </InlineAlert>
        <div className="button-row">
          <button type="button" className="primary" onClick={() => void refresh().catch(() => undefined)}>Retry loading workspace</button>
          <button type="button" onClick={() => void signOut({ callbackUrl: "/login" })}>Sign out</button>
        </div>
      </Panel>
    </main>;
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
    basketId: nav.item,
    assignmentId: nav.assignment ?? (view === "Assignments" ? courseData.assignments[0]?.id : undefined),
  };
  const previewCourseData = preview && courseData
    ? { ...courseData, workspace: preview.workspace, resetMarkers: preview.resetMarkers ?? {}, progress: preview.progress, submissions: preview.submissions as CourseDataSubmissions }
    : courseData;
  const conflictDiff = ready && !preview && workspace.conflict ? summarizeWorkspaceDiff(workspace.conflict.workspace, state) : null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#practice-ehr-main" onClick={() => document.getElementById("practice-ehr-main")?.focus()}>Skip to main content</a>
      <TopBar
        view={view}
        name={session?.user?.name ?? "Fordham learner"}
        email={owner}
        courseRole={courseRole}
        role={role}
        roles={roles}
        patients={state.patients}
        onRoleChange={(next) => { setRailOpen(false); nav.changeRole(next); }}
        onOpenPatient={(patientId) => { setRailOpen(false); nav.navigate({ view: "Patients", patient: patientId }); }}
        onExport={exportWorkspace}
        onImport={importWorkspace}
        onReset={() => setConfirmFullReset(true)}
        onSignOut={() => void handleSignOut()}
        onToggleNav={() => setRailOpen((open) => !open)}
        navOpen={railOpen}
        preview={Boolean(preview)}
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
        {railOpen && <button type="button" aria-label="Close navigation" tabIndex={-1} className="rail-backdrop" onClick={() => setRailOpen(false)} />}
        <NavRail patientId={nav.patientId} assignment={nav.assignment} role={role} view={view} visible={visibleViews} counts={counts} open={railOpen} onNavigate={(target) => { setRailOpen(false); nav.setView(target); }} />
        <div className="shell-content" inert={railOpen}>
          <div className="status-strip">
            <div className="storage-line" role="status" aria-live="polite">
              <span className={storage.tone === "error" ? "storage-error" : storage.tone === "busy" ? "storage-busy" : "storage-ok"} />
              {preview ? "Preview mode · Read only" : storage.message}
            </div>
            {ready && !preview && workspace.conflict && conflictDiff && (
              <section className="feedback-card recovery-card" aria-label="Workspace recovery">
                <h3>Choose your saved workspace</h3>
                <p>This browser and your course account have different copies. Download both copies for safekeeping before choosing. The copy you choose becomes your workspace.</p>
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
                  <button type="button" onClick={() => download("fordms-course-recovery.json", JSON.stringify(exportEnvelope(state, owner), null, 2))}>Download course account copy</button>
                </div>
              </section>
            )}
            {ready && !preview && !workspace.conflict && syncError && (
              <InlineAlert tone="danger" title="Cloud save could not finish">
                <p>{syncError} Keep this page open and do not clear browser data. Retry saving or download a backup copy before leaving.</p>
                <div className="button-row">
                  <button type="button" className="primary" onClick={() => void retrySync()}>Retry cloud save</button>
                  <button type="button" onClick={exportWorkspace}>Download backup copy</button>
                </div>
              </InlineAlert>
            )}
            {actionError && <InlineAlert tone="danger" title="Workspace action couldn’t finish">
              <p>{actionError}</p>
              <button className="text-button" type="button" onClick={() => setActionError("")}>Dismiss</button>
            </InlineAlert>}
            {notice && (
              <div className="notice-line" role="status">
                <span className="storage-ok" />
                {notice}
                <button className="text-button" onClick={() => setNotice("")}>Dismiss</button>
              </div>
            )}
          </div>
          {ready && !workspace.conflict && PATIENT_VIEWS.has(view) && selectedPatient && <PatientBanner patient={selectedPatient} critical={urgentResults(state,selectedPatient.id)[0]?.status} />}
          <main id="practice-ehr-main" tabIndex={-1}>
            {!ready && view !== "Gradebook" && view !== "Admin" && <p className="empty">Preparing the workspace…</p>}
            {view === "Gradebook" && isStaff && <Gradebook courseRole={courseRole} onPreview={enterPreview} />}
            {view === "Admin" && isStaff && <AdminConsole courseRole={courseRole} onConfigPublished={() => refresh().catch(() => undefined)} />}
            {ready && !workspace.conflict && missingChart && (
              <InlineAlert tone="warn" title="This chart isn’t in your workspace">
                <p>Use patient search to choose a chart. Check the record number before continuing.</p>
                <button type="button" onClick={() => nav.selectPatient(patient.id, "Patients")}>Open patient directory</button>
              </InlineAlert>
            )}
            {ready && !workspace.conflict && !missingChart && view !== "Gradebook" && view !== "Admin" && (
              <ViewSwitch
                view={view}
                viewProps={viewProps}
                courseData={previewCourseData}
                readOnly={Boolean(preview)}
                exportLearnerReport={exportLearnerReport}
                refreshCourseData={refresh}
                flushSync={flushSync}
                saveReplacement={saveReplacement}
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
        open={Boolean(pendingImport) && !workspace.conflict && !preview}
        title="Import this workspace?"
        body={<p>This file contains {pendingImport?.eventCount} recorded actions. Importing replaces your current charts and drafts after saving a backup to your account. Submitted versions are kept and imported evidence is tracked separately.</p>}
        confirmLabel="Import workspace"
        danger
        onConfirm={confirmImport}
        onCancel={() => setPendingImport(null)}
      />
      <ConfirmDialog
        open={confirmFullReset && !workspace.conflict && !preview}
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
