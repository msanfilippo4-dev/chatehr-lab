"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { ROLE_BLURBS } from "@/lib/navigation";
import { initials, matchesPatient, formatDob } from "@/lib/patient";
import type { CourseRole, Patient, Role } from "@/lib/types";

interface Props {
  name: string;
  email: string;
  courseRole: CourseRole;
  role: Role;
  roles: Role[];
  patients: Patient[];
  onRoleChange: (role: Role) => void;
  onOpenPatient: (patientId: string) => void;
  onExport: () => void;
  onImport: (event: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
  onSignOut: () => void;
  onToggleNav: () => void;
  navOpen?: boolean;
  readOnly: boolean;
  preview: boolean;
  configVersion: number;
}

export function TopBar(props: Props) {
  const { name, email, courseRole, role, roles, patients, readOnly, configVersion, navOpen = false } = props;
  return (
    <header className="topbar">
      <button type="button" className="icon-button nav-toggle" aria-label="Show or hide navigation" aria-expanded={navOpen} aria-controls="module-nav" onClick={props.onToggleNav}>
        <Icon name="menu" />
      </button>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">F</span>
        <div>
          <strong>FordMS</strong>
          <small>Fordham Health  ·  Training EHR</small>
        </div>
      </div>
      <PatientSearch patients={patients} onOpen={props.onOpenPatient} disabled={readOnly && !props.preview} />
      <div className="top-actions">
        <label className="role-label">
          <span>Working as</span>
          <select aria-label="Select simulated role" value={role} onChange={(event) => props.onRoleChange(event.target.value as Role)} title={ROLE_BLURBS[role]}>
            {roles.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <WorkspaceMenu {...props} />
        <div className="account-chip" title={`${email} · ${courseRole} · config v${configVersion}`}>
          <span className="avatar" aria-hidden="true">{initials(name) || "FL"}</span>
          <span className="account-text">
            <strong>{name}</strong>
            <small>{courseRole}{props.preview ? " · preview" : ""}</small>
          </span>
        </div>
      </div>
    </header>
  );
}

function WorkspaceMenu({ onExport, onImport, onReset, onSignOut, readOnly, configVersion, email }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function close(event: MouseEvent) {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false;
    }
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details className="workspace-menu" ref={ref} onKeyDown={(event) => {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    }}>
      <summary aria-label="Workspace menu">Workspace</summary>
      <div className="menu-panel" role="group" aria-label="Workspace actions" onClick={(event) => {
        if (ref.current && (event.target as HTMLElement).closest("button")) ref.current.open = false;
      }}>
        <p className="menu-caption">{email}<br />Course configuration v{configVersion}</p>
        <button type="button" onClick={onExport} disabled={readOnly}>Export evidence</button>
        <label className="buttonlike">
          Import workspace file
          <input aria-label="Import workspace" type="file" accept="application/json" onChange={(event) => { onImport(event); if (ref.current) ref.current.open = false; }} disabled={readOnly} />
        </label>
        <button type="button" className="danger-button" onClick={onReset} disabled={readOnly}>Reset all</button>
        <hr />
        <button type="button" onClick={onSignOut}>Sign out</button>
      </div>
    </details>
  );
}

function PatientSearch({ patients, onOpen, disabled }: { patients: Patient[]; onOpen: (id: string) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const listId = useId();
  const search = query.trim().toLowerCase();
  const matches = search.length < 2 ? [] : patients.filter(patient => matchesPatient(patient, search));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.altKey || event.ctrlKey || event.defaultPrevented ||
        document.querySelector('[aria-modal="true"], dialog[open]') ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,textarea,select")))) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const expanded = open && matches.length > 0;

  function choose(id: string) {
    onOpen(id);
    setQuery("");
    setIndex(0);
    setOpen(false);
  }

  return (
    <div className="top-search" role="search">
      <Icon name="search" size={16} />
      <input
        ref={input} role="combobox" aria-keyshortcuts="/"
        aria-label="Find a patient"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && matches[index] ? `${listId}-${index}` : undefined}
        placeholder="Patient lookup   ·   Name, MRN, DOB"
        disabled={disabled}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setIndex(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key === "Enter" && expanded && matches[index]) {
            event.preventDefault();
            choose(matches[index].id);
          }
          if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            const next = open ? (index + step + matches.length) % matches.length : 0;
            setOpen(true);
            setIndex(next);
            document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
          }
        }}
        onBlur={() => setOpen(false)}
      />
      <kbd aria-hidden="true">/</kbd>
      {expanded && (
        <ul className="search-results" id={listId} role="listbox" aria-label="Matching patients">
          {matches.map((patient, i) => (
            <li key={patient.id} role="option" id={`${listId}-${i}`} aria-selected={i === index}
              onMouseDown={(event) => event.preventDefault()} onClick={() => choose(patient.id)}>
              <strong>{patient.name}</strong>
              <span>MRN {patient.mrn} · DOB {formatDob(patient.dob)}</span>
            </li>
          ))}
        </ul>
      )}
      {open && search.length >= 2 && !matches.length && <p className="search-results no-matches" role="status">No patients found. Check the name, MRN, or birth date.</p>}
    </div>
  );
}
