import type { AppointmentRules, CourseConfig } from "../config/types";
import { appointments as startingSchedule } from "../seed";
import type { Appointment, Patient } from "../types";
import { SIM_CLOCK, SIM_DAY, toMinutes } from "./mar";

export function visitActions(visit: Appointment, rules: AppointmentRules) {
  const minutes = (Date.parse(visit.date) - Date.parse(SIM_DAY)) / 60000 + toMinutes(visit.time) - toMinutes(SIM_CLOCK);
  const scheduled = visit.status === "Scheduled";
  return {
    checkIn: scheduled && visit.date === SIM_DAY,
    noShow: scheduled && minutes <= -rules.noShowAfterMinutes,
    remind: scheduled && !visit.reminderSentAt && minutes > 0 && minutes <= rules.reminderLeadHours * 60,
  };
}

// The original chart includes a snapshot of each scheduled visit. Follow the
// appointment ID through date and provider changes without duplicating visits.
export function chartVisits(patient: Patient, schedule: Appointment[], config: CourseConfig) {
  const history = patient.encounters ?? [];
  const linked = new Set<string>();
  const current = schedule.filter(a => a.patientId === patient.id).map(a => {
    const initial = startingSchedule.find(row => row.id === a.id && row.patientId === patient.id);
    const snapshot = initial && history.find(e => e.date === initial.date && (e.status === "Scheduled" || e.status === "No-show"));
    if (snapshot) linked.add(snapshot.id);
    const provider = config.providers.find(p => p.id === a.providerId);
    const department = config.specialties.find(s => s.id === provider?.specialtyId)?.name;
    return {
      id: a.id, date: a.date + " " + a.time, type: a.visitType, provider: a.provider,
      department: department ?? "—", reason: snapshot?.reason ?? "—", status: a.status,
    };
  });
  return [...current, ...history.filter(e => !linked.has(e.id))].sort((a, b) => b.date.localeCompare(a.date));
}
