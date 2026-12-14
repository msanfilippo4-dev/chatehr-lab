import { describe, expect, it } from "vitest";
import { initialState } from "@/lib/seed";
import { queryDefinitions } from "@/lib/query-definitions";
import { findTerms } from "@/lib/course-terms";
import type { PatientResult } from "@/lib/types";

const a1c:PatientResult = {name:"Hemoglobin A1c", date:"2026-04-01", value:"8.0", unit:"%", flag:"High", status:"Final"};
const patient = initialState.patients[0];
const [sugar, bp, potassium, messages] = queryDefinitions;
const run = (results: PatientResult[]) => sugar.test({...patient,results},initialState);

describe("Cohort rules",()=>{
  it("checks the entire history and shows the matching result even after a lower value",()=>{
    const results = [{...a1c, value:"6.1", date:"2026-06-01", flag:""},a1c];
    expect(run(results)).toBe(true);
    expect(sugar.evidence({...patient,results},initialState)).toContain("8.0");
    expect(run(results.slice(0,1))).toBe(false);
  });
  it("keeps pending, unusable and missing data separate from a negative finding",()=>{
    expect(run([])).toBeNull();
    expect(run([{...a1c,status:"Pending"}])).toBeNull();
    expect(run([{...a1c,value:"unknown"}])).toBeNull();
    expect(run([{...a1c,unit:"mmol/mol"}])).toBeNull();
    const k={...a1c,name:"Potassium",unit:"mmol/L",value:"5.5"};
    expect(potassium.test({...patient,results:[{...k,status:"Pending"}]},initialState)).toBeNull();
    expect(potassium.test({...patient,results:[{...k,flag:"",value:"4.0"},k]},initialState)).toBe(true);
    expect(messages.test(patient,{...initialState,messages:[]})).toBe(false);
  });
  it("uses the latest documented blood pressure entry and leaves a blank unknown",()=>{
    const v={...patient.vitals[0],date:"2026-04-01",bp:"120/75"};
    const check=(reading:string)=>bp.test({...patient,vitals:[v,{...v,bp:reading,date:"2026-05-01"}]},initialState);
    expect(check("140/80")).toBe(true);
    expect(check("135/78")).toBe(false);
    expect(check("")).toBeNull();
  });
  it("finds terms from a plain question or an abbreviation",()=>{
    expect(findTerms("who counts?")[0]).toBe("denominator");
    expect(findTerms("patient matching")[0]).toBe("mpi");
    expect(findTerms("eMAR")[0]).toBe("emar");
  });
});
