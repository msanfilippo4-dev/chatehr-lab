"use client";

import dynamic from "next/dynamic";

const PdfDeck = dynamic(() => import("./PdfDeck"), { ssr: false, loading: () => <p role="status">Opening slides…</p> });

export function SlideReader() {
  return <PdfDeck />;
}
