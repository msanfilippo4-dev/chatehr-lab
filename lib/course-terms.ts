// Study help only. Keep definitions independent of the chart, graded cases and answer keys.
// Each entry has a display name, a short explanation and optional words learners might search for.
export const terms = {
  ehr: ["Electronic health record (EHR)", "The digital chart the care team uses to record and share information. It can include notes, orders and test results.", "emr medical record"],
  encounter: ["Encounter", "One visit, admission or other contact with a care team. A patient’s chart usually contains many encounters."],
  workflow: ["Workflow", "The steps people take to complete a task, including handoffs. Follow a lab result from the lab to the clinician and patient."],
  mrn: ["Medical record number (MRN)", "The number an organization uses to identify a chart. A different hospital may give the same person another number."],
  dob: ["Date of birth (DOB)", "One detail used to confirm identity. Two patients can share a birth date."],
  mpi: ["Master patient index (MPI)", "A directory that links people to their record numbers. A possible match still needs verification.", "patient matching identity duplicate"],
  him: ["Health information management (HIM)", "The team that helps maintain accurate records, resolve identity problems and handle requests for copies."],
  merge: ["Chart merge", "An authorized team combines records after confirming both belong to one person. A mistaken merge can mix two people’s test results.", "duplicate"],
  field: ["Structured field", "A place for one specific fact, such as temperature in degrees Celsius. Reports can count entries in that field and miss the same fact in a note.", "data element discrete free text"],
  provenance: ["Provenance", "Where a fact came from, who recorded it and when. A home blood pressure reading and a clinic measurement have different sources.", "source origin"],
  interface: ["Interface", "A connection that passes data between systems. If the connection fails, the lab may have a result the clinic cannot see.", "integration"],
  hl7: ["HL7 version 2 (v2)", "A standard for sending messages about events such as an admission or a new lab result. The receiving system must know how to read each field.", "ADT ORU"],
  lis: ["Laboratory information system (LIS)", "The lab’s system for tracking specimens, tests and results. A result can be final here before it appears in the chart."],
  final: ["Final result", "The lab has finished and released this version of the result. Check for later corrections and whether the care team reviewed it.", "pending status"],
  ack: ["Acknowledgment", "Check who acknowledged what. A system can confirm message receipt. A clinician can record seeing a result. Each is a separate step from acting on it.", "ACK acknowledged follow up"],
  loop: ["Closed-loop follow-up", "The team checks that the right person received the finding, acted on it, communicated as needed and recorded the outcome.", "close loop handoff follow up"],
  pool: ["Inbox pool", "A shared queue for a team. A message can be in the right queue while still waiting for someone to take responsibility.", "in basket routing"],
  escalate: ["Escalation", "Bring a concern to someone who can act on it. For urgent concerns, use the local urgent pathway and confirm someone received the message.", "critical result urgent"],
  cpoe: ["Computerized provider order entry (CPOE)", "The clinician enters a request for a test, medication or procedure. Other staff and systems carry out the order."],
  cds: ["Clinical decision support (CDS)", "Information offered at a decision point, such as an allergy warning while ordering. Check which patient facts triggered it.", "alert BPA"],
  override: ["Override", "Someone continues past a warning. Review what they saw, their reason and what happened next before judging the decision.", "alert fatigue"],
  emar: ["Electronic medication administration record (eMAR)", "Shows scheduled doses and what staff documented giving, holding or delaying. A scheduled time alone cannot tell you what happened."],
  bcma: ["Barcode medication administration (BCMA)", "Scanning the wristband and medication helps compare them with the order. Nurses still check the order and whether the dose is appropriate now.", "scanner barcode"],
  flowsheet: ["Flowsheet", "A grid of repeated observations. Follow one row across time to see how the same measurement changed.", "vitals nursing"],
  news: ["National Early Warning Score 2 (NEWS2)", "A score based on vital signs and level of consciousness that helps flag deterioration. FordMS uses a teaching version. Follow local escalation policy in practice.", "ews"],
  soap: ["SOAP note", "Subjective is what the patient reports. Objective is what you observe or measure. Assessment is your interpretation. Plan is what happens next."],
  amendment: ["Amendment", "A dated correction or addition linked to an earlier entry. In FordMS the original signed note remains visible.", "addendum correction"],
  reconcile: ["Reconciliation", "Compare sources, investigate differences and record which information to use. A medication on an old list may have been stopped.", "med rec discrepancies conflicts"],
  portal: ["Patient portal", "A secure way for patients to view parts of their record, request care or message the team."],
  proxy: ["Proxy access", "Another person uses their own account to see permitted information on a patient’s behalf. Check the scope and whether it is still active.", "caregiver"],
  privacy: ["Protected health information (PHI)", "Under HIPAA, identifiable health information protected by the rule. Even a visit date linked to a name can reveal care.", "privacy"],
  audit: ["Audit log", "A record of selected actions, accounts and times. An entry may show a chart was opened. Look for other evidence to understand why.", "trail access log"],
  access: ["Role-based access", "What someone can see or change depends on their work role. They still need a work-related reason to open a particular chart.", "rbac permissions"],
  downtime: ["Downtime", "A period when a system is unavailable. Teams use backup procedures and check for missed or duplicate entries when service returns.", "outage recovery"],
  hie: ["Health information exchange (HIE)", "Sharing health information between organizations. Check that an outside record belongs to the right person before using it."],
  interop: ["Interoperability", "Different systems can exchange information and use it correctly. A receiving chart needs to know what a number measures and in which units."],
  fhir: ["Fast Healthcare Interoperability Resources (FHIR)", "A standard for exchanging health information in defined pieces called resources. One Observation can describe a lab result.", "HL7 fire resource"],
  api: ["Application programming interface (API)", "Rules for how one program asks another for information or an action. An authorized app can ask the chart for recent results."],
  json: ["JSON", "A text format that pairs field names with values. In “status” and “final”, the first names the field and the second tells you its value.", "code data"],
  loinc: ["LOINC", "A set of codes for tests and observations. The code identifies what was measured. The result and units go in other fields.", "lab codes test"],
  snomed: ["SNOMED CT", "A clinical vocabulary for recording concepts such as findings, conditions or procedures. A code helps systems recognize a concept even when wording differs."],
  rx: ["RxNorm", "A standard way to name drugs and ingredients. A code may describe an ingredient alone or a specific strength and form.", "drug medication code"],
  uscdi: ["U.S. Core Data for Interoperability (USCDI)", "A versioned list of health data to exchange in the U.S. Check which version a particular program uses.", "standards"],
  claim: ["Claim", "A request for payment sent to a payer, such as an insurer, for services provided."],
  scrubber: ["Claim scrubber", "Software that checks a claim for problems before it goes to the payer. A missing diagnosis link can stop a claim here.", "edit billing"],
  denial: ["Denial", "A payer decision to decline payment for all or part of a claim. Read the reason before deciding whether to correct or appeal it.", "billing"],
  icd: ["ICD-10-CM", "The U.S. classification used to report diagnoses. The record must support the code.", "diagnosis billing"],
  cpt: ["Current Procedural Terminology (CPT)", "Codes used to report services and procedures. A claim line can link a service to the diagnosis that explains why it was provided.", "billing pointer"],
  cohort: ["Cohort", "A group defined by a shared condition or event. For example, everyone discharged from one unit during April.", "population"],
  query: ["Query", "A question turned into rules a database can check. “Which patients have a final result?” requires a test name and a result status.", "search"],
  sql: ["Structured Query Language (SQL)", "A language for working with databases. SELECT says what to return. FROM names the source. WHERE sets the conditions."],
  denominator: ["Denominator", "The total you compare against. If 8 of 10 eligible visits had a screening, the denominator is 10 visits. One person may have several visits.", "who counts eligible rate"],
  numerator: ["Numerator", "The part you count. If 8 of 10 eligible visits had a screening, the numerator is the 8 visits with a screening.", "matches rate"],
  missing: ["Missing data", "A blank leaves the answer unknown. A blank smoking history could mean nobody asked, the patient declined or the answer is in another chart.", "unknown null"],
  stratify: ["Stratification", "Calculate the same measure separately for each group. Compare screening rates by preferred language and check how many people each rate represents.", "stratify subgroup equity"],
  day: ["Patient-day", "One patient counted for one day of care. Three patients each on a unit for two counted days contribute six patient-days."],
  validate: ["Validation", "Check a result against another source. For a report, trace several included and excluded cases back to their charts.", "spot check"],
  sensitivity: ["Sensitivity", "Of everyone who had the condition, what fraction did the tool flag? Missed cases lower sensitivity.", "true positive rate recall"],
  specificity: ["Specificity", "Of everyone without the condition, what fraction did the tool correctly leave unflagged? False alarms lower specificity.", "true negative rate"],
  ppv: ["Positive predictive value (PPV)", "Of everyone the tool flagged, what fraction actually had the condition? This depends in part on how common the condition is.", "precision alerts"],
  prevalence: ["Prevalence", "The share of a population with a condition at a specified time or during a defined period.", "frequency base rate"],
  auroc: ["Area under the ROC curve (AUROC)", "How well a score tends to rank people with the outcome above people without it. You still need a cutoff to decide who gets an alert.", "auc discrimination"],
  bias: ["Bias", "A systematic error in what is measured or predicted. Counting clinic visits as a measure of need can miss people who struggle to get care.", "equity"],
  draft: ["Generative AI", "Software that produces new content such as a visit summary. Compare every claim with the source and look for important omissions.", "llm hallucination artificial intelligence"],
  ticket: ["Ticket", "A request to investigate a problem. Record who is affected, what happened, what should have happened and how to check the fix.", "triage"],
  root: ["Root cause", "An underlying reason a problem occurred. A missing result may reflect incorrect routing, a failed connection or several problems together.", "investigation"],
  build: ["Build", "How staff configure the system, including which chart fields a report reads and which inbox gets each result.", "configuration"],
  live: ["Go-live", "The point when a team starts using a new system or change for real care. A readiness check asks what still needs to work before then.", "implementation rollout"],
  rollback: ["Rollback", "Returning to an earlier setup if a change is unsafe. The plan must also account for records entered after the switch.", "revert backout"],
  balance: ["Balancing measure", "Something you track to catch unintended effects. If a new form speeds documentation, check whether staff miss more fields.", "tradeoff quality"],
  baseline: ["Baseline", "The starting measurement before a change. Use the same definition afterward so the comparison is meaningful.", "before improvement"],
} as const;

export type Term = keyof typeof terms;
const normalize = (s:string) => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const index = (Object.keys(terms) as Term[]).map(id => ({
  id, title: normalize(terms[id][0]), text: normalize(terms[id].join(" "))
})).sort((a,b) => a.title.localeCompare(b.title,"en"));

export function findTerms(input:string) {
  const words = normalize(input).split(" ").filter(Boolean);
  const matches = (text:string) => words.every(word => text.includes(word));
  return index.filter(item => matches(item.text))
    .sort((a,b) => Number(matches(b.title))-Number(matches(a.title)))
    .map(item => item.id);
}
