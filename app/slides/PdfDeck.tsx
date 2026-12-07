"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
const file = "/slides/files/student.pdf";
function clamp(page: number, count: number) {
  return Math.min(Math.max(1, Math.trunc(page) || 1), count);
}

export default function PdfDeck({ initialPage }: { initialPage: number }) {
  const reader = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [allowFullscreen, setAllowFullscreen] = useState(false);

  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: available, height } = entry.contentRect;
      const w = document.fullscreenElement === reader.current ? Math.min(available, height * 16 / 9) : available;
      setWidth(Math.max(1, Math.floor(w)));
    });
    observer.observe(stage.current);
    const onChange = () => setFullscreen(document.fullscreenElement === reader.current);
    setAllowFullscreen(document.fullscreenEnabled);
    document.addEventListener("fullscreenchange", onChange);
    return () => { observer.disconnect(); document.removeEventListener("fullscreenchange", onChange); };
  }, []);

  useEffect(() => {
    if (count) setPage(clamp(initialPage, count));
  }, [count, initialPage]);

  function go(target: number) {
    if (!count) return;
    const next = clamp(target, count);
    setPage(next);
    const url = new URL(window.location.href);
    url.searchParams.set("slide", String(next));
    window.history.replaceState(null, "", url);
  }
  return <section ref={reader} aria-label="Slide viewer" className="course-reader" tabIndex={0} onKeyDown={event => {
    if ((event.target as HTMLElement).closest("select, input, a, button") || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      go(page + (event.key === "ArrowRight" ? 1 : -1));
    }
  }}>
    <div className="reader-controls">
      <button type="button" onClick={() => go(page - 1)} disabled={page <= 1}>Previous</button>
      <label>Slide <select aria-label="Slide number" value={page} disabled={!count} onChange={event => go(Number(event.target.value))}>
        {Array.from({ length: count || 1 }, (_, i) => <option value={i + 1} key={i}>{i + 1}</option>)}
      </select>{count > 0 && ' of ' + count}</label>
      <button type="button" onClick={() => go(page + 1)} disabled={!count || page >= count}>Next</button>
      {allowFullscreen && <button type="button" className="full-button" onClick={async () => {
        if (fullscreen) await document.exitFullscreen();
        else await reader.current?.requestFullscreen();
      }}>{fullscreen ? "Exit full screen" : "Full screen"}</button>}
    </div>
    <div ref={stage} className="deck-stage">
      <Document file={file} onLoadSuccess={({ numPages }) => setCount(numPages)} loading={<p role="status">Loading slides…</p>}
        error={<p role="alert">The viewer could not open the deck. <a href={file}>Open the PDF</a>.</p>}
        externalLinkTarget="_blank" externalLinkRel="noopener noreferrer">
        {width > 0 && count > 0 && <Page pageNumber={page} width={width} renderAnnotationLayer renderTextLayer />}
      </Document>
    </div>
  </section>;
}
