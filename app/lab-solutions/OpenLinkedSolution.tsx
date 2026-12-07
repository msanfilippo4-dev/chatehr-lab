"use client";

import { useEffect } from "react";

export function OpenLinkedSolution() {
  useEffect(() => {
    function reveal() {
      const section = document.getElementById(window.location.hash.slice(1));
      if (section instanceof HTMLDetailsElement) {
        section.open = true;
        section.scrollIntoView();
      }
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  return null;
}
