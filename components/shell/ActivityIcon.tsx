import type { View } from "@/lib/config/defaults";
import { Icon, VIEW_ICONS } from "@/components/ui/Icon";

const glyphs: Partial<Record<View,React.ReactNode>> = {
  Worklist: <><rect x="3.5" y="4" width="17" height="18" rx="2" fill="#fcfeff"/><rect x="7" y="2" width="10" height="5" rx="1" fill="#4499d4"/><path d="M11 11h6m-6 4h6m-6 4h5"/><path stroke="#0d8169" strokeWidth="2" d="m6 11 1 1 2-3M6 16h2"/></>,
  Patients: <><path d="M2 20V5a2 2 0 0 1 2-2h6l2 3h9v14z" fill="#f4bf59" stroke="#915e1d"/><rect x="4" y="7" width="18" height="14" rx="2" fill="#fffcf0"/><circle cx="10" cy="12" r="2" fill="#549bd4"/><path d="M6 18q4-7 8 0z" fill="#549bd4"/><path d="M15 12h4m-4 3h4"/></>,
  "In Basket": <><rect x="4" y="3" width="16" height="15" rx="1" fill="#fff"/><path d="M7 7h10M7 10h6"/><path d="M2 13h6l2 3h4l2-3h6v8H2z" fill="#f2b751" stroke="#925619"/></>,
  "Orders & Results": <><path d="M4 3h8M6 3v10l-3 6q0 2 2 2h8q2 0 1-2l-4-6V3" fill="white"/><path d="M5 16h7l2 4H3z" fill="#55b7ab"/><path stroke="#b53b54" d="M15 8h7m-3.5-3.5v7" strokeWidth="2.8"/></>,
  eMAR: <><path d="M5 3h11v18H5z" fill="#fff"/><path d="M4 2h13v4H4zM5 10h11v7H5z" fill="#5ab5b3"/><rect x="15" y="11" width="6" height="12" rx="3" fill="#fae4ba" transform="rotate(34 18 17)"/><path stroke="#b23a32" strokeWidth="4" d="m20 14-1 1.5"/></>,
  Analytics: <><path d="M3 3v18h19"/><path d="M7 17v-6m6 6V5m6 12V9" stroke="#217cb7" strokeWidth="3.8"/><path d="M13 17V5" stroke="#138878" strokeWidth="3.8"/></>,
  Tickets: <><path d="M2 6h20v4c-3 0-3 5 0 5v4H2v-4c3 0 3-5 0-5z" fill="#e1f3fd"/><path d="M15 6v13" strokeDasharray="2 2"/><path d="M6 12.5h6m-3-3v6" stroke="#b03b3a" strokeWidth="2"/></>,
  Assignments: <><path d="M3 3h14v18H3z" fill="#fff"/><path stroke="#117971" d="M6 7h8m-8 4h5M6 15h3"/><path d="m12 17 7-12 3 2-7 12-4 2z" fill="#fbc65c" stroke="#8f5b1f"/></>,
};
export function ActivityIcon({view}: {view: View}) {
  return glyphs[view] ? <svg className="activity-icon" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="#315979" strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round">{glyphs[view]}</svg>
    : <Icon name={VIEW_ICONS[view] ?? "chart"} size={19}/>;
}
