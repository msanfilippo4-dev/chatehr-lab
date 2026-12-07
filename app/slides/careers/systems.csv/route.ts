import { requireCourseUser } from "@/lib/server/session";
import systems from "../systems.json";

export async function GET() {
  await requireCourseUser();
  const rows = [
    ["AHRQ system ID (2023)", "Health system", "Headquarters city", "Headquarters state", "Reporting hospital IDs (2024)", "Reporting NYC hospital IDs (2024)"],
    ...systems.map(s => [s.id, s.name, s.city, s.state, s.hospitals, s.nyc]),
  ];
  const csv = rows.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
  return new Response(csv + "\r\n", { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="Epic-reporting-health-systems-2024.csv"',
    "Cache-Control": "private, no-store",
  } });
}
