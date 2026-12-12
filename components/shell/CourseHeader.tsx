"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

const links = [
  ["/", "Practice EHR"], ["/?view=assignments", "Assignments"], ["/quizzes", "Quizzes"],
  ["/ehrgo", "EHR Go materials"], ["/grades", "Grades"], ["/slides", "Final class slides"],
  ["/lab-solutions", "Worked lab solutions"], ["/crescent", "Crescent Health case"],
  ["/final", "Project instructions"], ["/peer-feedback", "Peer feedback"], ["/spring-poll", "Spring poll"],
] as const;

export function CourseHeader({ current, staff = false }: { current: string; staff?: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);
  const link = ([href, label]: (typeof links)[number]) => href === "/final"
    ? <a key={href} href={href}>{label}</a>
    : <Link key={href} href={href} prefetch={false} aria-current={href === current ? "page" : undefined}>{label}</Link>;
  return (
    <header className="topbar">
      <Link href="/" className="brand materials-brand" prefetch={false}>
        <span className="brand-mark" aria-hidden="true">F</span>
        <span><strong>FordMS</strong><small>{current === "/spring-poll" ? "AI in Healthcare · Spring 2027" : "HINF 6105 · Fall 2026"}</small></span>
      </Link>
      <nav className="materials-nav" aria-label="Course navigation">
        {links.slice(0, 5).map(link)}
        <details key={current} className="course-links" ref={menu} onKeyDown={event => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary>Course links</summary>
          <div>
            {staff && <Link href="/?view=gradebook" prefetch={false}>Instructor Gradebook</Link>}
            {links.map(link)}
          </div>
        </details>
      </nav>
    </header>
  );
}
