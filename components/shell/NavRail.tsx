"use client";

import type { MouseEvent } from "react";
import { ActivityIcon } from "./ActivityIcon";
import { Icon } from "@/components/ui/Icon";
import type { View } from "@/lib/config/defaults";
import { hrefFor, NAV_GROUPS, PATIENT_VIEWS, ROLE_BLURBS } from "@/lib/navigation";
import type { Role } from "@/lib/types";

interface Props {
  patientId: string;
  assignment?: string;
  role: Role;
  view: View;
  visible: View[];
  counts: Partial<Record<View, number>>;
  open: boolean;
  onNavigate: (view: View) => void;
}

/** Role-aware activity bar. Links carry real URLs so they can be opened in a new tab. */
export function NavRail({ role, patientId, assignment, view, visible, counts, open, onNavigate }: Props) {
  function follow(event: MouseEvent<HTMLAnchorElement>, target: View) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate(target);
  }

  return (
    <nav id="module-nav" className={`nav-rail${open ? " open" : ""}`} aria-label="FordMS EHR modules">
      <div className="rail-role">
        <span>Working as</span>
        <strong>{role}</strong>
        <small>{ROLE_BLURBS[role]}</small>
      </div>
      {NAV_GROUPS.map((group) => {
        const items = group.views.filter((item) => visible.includes(item));
        if (!items.length) return null;
        return (
          <div className="rail-group" key={group.label}>
            <h2>{group.label}</h2>
            <ul>
              {items.map((item) => (
                <li key={item}>
                  <a
                    href={hrefFor({ view: item, role, patient: PATIENT_VIEWS.has(item) ? patientId : undefined, assignment })}
                    className={view === item ? "active" : ""}
                    aria-current={view === item ? "page" : undefined}
                    onClick={(event) => follow(event, item)}
                  >
                    <ActivityIcon view={item} />
                    <span className="rail-label">{item}</span>
                    {counts[item] ? <span className="rail-count" aria-hidden="true" title={`${counts[item]} open`}>{counts[item]}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="rail-group course-resources">
        <h2>Course resources</h2>
        <ul>
          <li><a href="https://slides.fordms.com"><Icon name="presentation"/><span className="rail-label">Lecture library</span></a></li>
          <li><a href="/slides"><Icon name="presentation" /><span className="rail-label">Final class slides</span></a></li>
          <li><a href="/ehrgo"><Icon name="book" /><span className="rail-label">EHR Go materials</span></a></li>
          <li><a href="/crescent"><Icon name="note" /><span className="rail-label">Crescent Health case</span></a></li>
          <li><a href="/grades"><Icon name="grade" /><span className="rail-label">Grades to date</span></a></li>
          <li><a href="/lab-solutions"><Icon name="flask" /><span className="rail-label">Worked lab solutions</span></a></li>
          <li><a href="/final"><Icon name="chart" /><span className="rail-label">Final project brief</span></a></li>
          <li><a href="/peer-feedback"><Icon name="message" /><span className="rail-label">Peer feedback</span></a></li>
          <li><a href="/spring-poll"><Icon name="calendar" /><span className="rail-label">Spring poll</span></a></li>
        </ul>
      </div>
    </nav>
  );
}
