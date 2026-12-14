"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { useSearchParams } from "next/navigation";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
const file = "/slides/files/student.pdf";
function clamp(page: number, count: number) {
  return Math.min(Math.max(1, Math.trunc(page) || 1), count);
}

export default function PdfDeck() {
  const reader = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [count, setCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [screenError, setScreenError] = useState(false);
  const query = useSearchParams();
  const page = clamp(Number(query.get("slide")), count || 1);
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

  useEffect(() => { stage.current?.scrollTo(0,0); }, [page,zoom]);
  function go(target: number) {
    if (!count) return;
    const next = clamp(target, count);
    const url = new URL(window.location.href);
    url.searchParams.set("slide", String(next));
    window.history.replaceState(null, "", url);
  }
  const unavailable = <div className="deck-error" role="alert">
    <p>The slides couldn’t load. Try again or <a href={file}>open the PDF</a>.</p>
    <button type="button" onClick={() => { setCount(0); setAttempt(n => n + 1); }}>Retry slides</button>
  </div>;
  return <section ref={reader} aria-label="Slide viewer" className="course-reader" tabIndex={0} onKeyDown={event => {
    if ((event.target as HTMLElement).closest("select, input, a, button") || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      go(event.key === "Home" ? 1 : count);
    }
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
      <div className="pdf-scale" role="group" aria-label="Slide zoom">
        <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(zoom - .25)}>−</button>
        <button type="button" aria-label="Fit slide" onClick={() => setZoom(1)}>{zoom === 1 ? "Fit" : Math.round(zoom*100)+"%"}</button>
        <button type="button" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom(zoom + .25)}>+</button>
      </div>
      {allowFullscreen && <button type="button" className="full-button" onClick={async () => {
        setScreenError(false);
        try {
          if (fullscreen) await document.exitFullscreen();
          else await reader.current?.requestFullscreen();
        } catch { setScreenError(true); }
      }}>{fullscreen ? "Exit full screen" : "Full screen"}</button>}
    </div>
    {count > 0 && <progress aria-label="Lecture progress" value={page} max={count}/>}
    {screenError && <p className="deck-error" role="status">Full screen isn’t available. You can still read the slides here.</p>}
    <div ref={stage} className="deck-stage" data-zoomed={zoom > 1}>
      {/* Handle file failures inside the reader so the course links stay available. */}
      <Document key={attempt} suspense={false} file={file} onLoadSuccess={({ numPages }) => setCount(numPages)} loading={<p role="status">Loading slides…</p>}
        error={unavailable}
        externalLinkTarget="_blank" externalLinkRel="noopener noreferrer">
        {width > 0 && count > 0 && <Page error={unavailable} pageNumber={page} width={Math.floor(width*zoom)} devicePixelRatio={Math.min(2, 4096 / (width*zoom), window.devicePixelRatio)} renderAnnotationLayer renderTextLayer />}
      </Document>
    </div>
  </section>;
}
