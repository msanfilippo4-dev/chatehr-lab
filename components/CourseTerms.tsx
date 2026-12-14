"use client";

import { useRef, useState } from "react";
import { findTerms, terms, type Term } from "@/lib/course-terms";
import styles from "./CourseTerms.module.css";

export default function CourseTerms({ suggested, label }: { suggested: Term[]; label: string }) {
  const [search,setSearch] = useState("");
  const [all,setAll] = useState(false);
  const list = useRef<HTMLDListElement>(null);
  const query = search.trim();
  const results = query || all ? findTerms(query) : suggested;
  return <div className={styles.help}>
    <input type="search" value={search} autoComplete="off" aria-label="Search course terms" placeholder="Try “who counts” or “FHIR”"
      onChange={e=>{setSearch(e.target.value);list.current?.scrollTo(0,0);}}/>
    <div className={styles.options}>
      <strong role="status">{query ? results.length+" "+(results.length===1?"match":"matches") : all ? "All terms" : label}</strong>
      <button type="button" onClick={()=>{setSearch("");setAll(!query && !all);list.current?.scrollTo(0,0);}}>
        {query || all ? "Suggested" : "All terms"}</button>
    </div>
    {results.length ? <dl ref={list} tabIndex={0} aria-label="Course definitions">
      {results.map(id=><div key={id}><dt>{terms[id][0]}</dt><dd>{terms[id][1]}</dd></div>)}
    </dl> : <p>Try a shorter phrase, such as “claim” or “blood pressure”.</p>}
  </div>;
}
