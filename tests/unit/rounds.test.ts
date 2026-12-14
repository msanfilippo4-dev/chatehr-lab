import { describe, expect, it } from "vitest";
import { fiveRightsCheck } from "@/lib/clinical/mar";
import { allergySummary, isAbnormal, matchesPatient, resultFlag } from "@/lib/patient";
import { buildInitialState } from "@/lib/seed";
import { drawerItems, marOrders, unitWristbands } from "@/lib/seeds/inpatient";
import { computeEws } from "@/lib/clinical/ews";
import { hrefFor } from "@/lib/navigation";

const {patients} = buildInitialState();
const inpatient = patients.find(p=>p.id==="PT-005")!;
const band = unitWristbands.find(w=>w.mrn===inpatient.mrn)!;
function scan(key: string, wristband = band) {
  const order = marOrders.find(o=>o.drugKey===key)!;
  const item = drawerItems.find(i=>i.drugKey===key)!;
  return fiveRightsCheck({order, item, slot:order.times[0], patient:inpatient, wristband, administrations:[]});
}

describe("Clinical review", () => {
  it("checks DOB even with a matching MRN", () => {
    expect(scan("heparin", {...band, dob:"2001-01-01"}).blocking).toBe(true);
    expect(scan("heparin").blocking).toBe(false);
  });
  it.each(["heparin","insulin lispro"])("does not convert %s to mg or verify a dose from the container", key => {
    const check = scan(key).checks.find(c=>c.right==="Dose");
    expect(check?.message).not.toContain(" mg");
    expect(check?.message).toContain("Verify");
  });
  it("distinguishes unrecorded allergies, intolerances, and explicit NKDA", () => {
    expect(allergySummary({...inpatient,allergies:[]}).tone).toBe("neutral");
    expect(allergySummary(patients.find(p=>p.id==="PT-003")!).text).toContain("Intolerance");
    expect(allergySummary(patients.find(p=>p.id==="PT-002")!).text).toBe("NKDA");
  });
  it("does not interpret an absent lab flag as normal", () => {
    const pending = patients.flatMap(p=>p.results).find(r=>r.status==="Pending")!;
    expect(resultFlag(pending)).toBe("—");
    expect(isAbnormal({...pending,flag:"High"})).toBe(false);
    expect(resultFlag({...pending,status:"Final",flag:""})).toBe("Unflagged");
  });
  it("finds charts by surname first, punctuation and DOB", () => {
    expect(matchesPatient(inpatient,"Obrien, James")).toBe(true);
    expect(matchesPatient(inpatient,"05/08/1959")).toBe(true);
    expect(matchesPatient(inpatient,"5/8/1959")).toBe(true);
    expect(matchesPatient(inpatient,"02/01/1978")).toBe(false);
  });
});

it("does not label missing supplemental oxygen information as room air", () => {
  const partial = computeEws({hr:76,rr:18,sbp:130,spo2:96,consciousness:"Alert",temp:37});
  expect(partial.missing).toContain("Supplemental oxygen");
  expect(partial.response).toContain("Incomplete");
  expect(partial.parameters.some(p=>p.value==="Room air")).toBe(false);
});
it("deep links to a specific result and drops that reference outside the inbox", () => {
  expect(hrefFor({view:"In Basket",role:"Physician/APP",item:"IB-001"})).toContain("item=IB-001");
  expect(hrefFor({view:"Patients",item:"IB-001"})).not.toContain("item=");
});
