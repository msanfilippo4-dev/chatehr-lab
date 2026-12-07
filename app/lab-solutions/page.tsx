import "server-only";
import Link from "next/link";
import { requireCourseUser } from "@/lib/server/session";
import { hasA4Receipt, instructorRows } from "@/lib/server/final-class";
import { AI_REVIEW_KEY } from "@/lib/server/answer-keys";
import { OpenLinkedSolution } from "./OpenLinkedSolution";
import { Checklist } from "@/components/finale/Checklist";
import "../ehrgo/materials.css";
import "./finale.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Worked lab solutions | FordMS" };

function LabScreen({ image, alt, href, link }: { image: string; alt: string; href: string; link: string }) {
  return <figure className="lab-screen">
    <a href={href} aria-label={link}><img src={"/final-class/" + image} alt={alt} loading="lazy" /></a>
    <figcaption><a href={href}>{link}</a></figcaption>
  </figure>;
}

function ExactA4() {
  return <details id="a4"><summary>A4 · AI oversight and implementation</summary>
    <h3>Check the visit summary sentence by sentence</h3>
    <p>Start with the source encounter. Record what supports each sentence, the discrepancy that changes its meaning and the disposition. In this case I would reject the draft for redrafting and repeat the check before signature.</p>
    <div className="final-table"><table><thead><tr><th>Draft</th><th>Judgment</th><th>Source</th><th>Reason</th></tr></thead>
      <tbody>{Object.entries(AI_REVIEW_KEY).map(([id, row]) => <tr key={id}><th scope="row">{id}</th><td>{row.expected}</td><td>{row.citations.join(", ")}</td><td>{row.why}</td></tr>)}</tbody></table></div>
    <h3>Review the patient replies and resolve the ticket</h3>
    <p>In IB-008 the draft gives an unapproved medication change and unsafe advice about a critical result. Discard the draft, escalate to the responsible clinician and confirm that someone accepts the handoff. In IB-009 the draft names CVS Broadway while the patient requested Walgreens on Northern Boulevard. Correct the destination, match it to the request and have the authorized reviewer verify the reply before sending.</p>
    <p>For TKT-1046 the same risk can recur across clinicians. The workflow allows medication advice without a guardrail or mandatory attestation. Send the documented example to AI governance, restrict medication-advice drafts and test whether the system requires a reviewer before release.</p>
    <h3>Make and test a release decision</h3>
    <p>I would hold the broad rollout. Nursing informatics still needs to validate the emergency workflow, the integration lead must pass the pharmacy retest, and operations must demonstrate recovery in a downtime drill. Each owner records the result before the steering committee authorizes a limited pilot.</p>
    <p>For the first 72 hours, the clinical safety lead reviews every medication-related draft and its final disposition. Track unsafe replies sent per reviewed reply and median time to first response against the pre-pilot baseline. One unsafe medication instruction reaching a patient triggers suspension, return to the manual queue and a governance review. This threshold is a proposed pilot rule. The simulated cases alone cannot establish clinical effectiveness.</p>
  </details>;
}

export default async function LabSolutions({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireCourseUser();
  const staff = user.role === "instructor" || user.role === "admin";
  const preview = staff && (await searchParams).view === "student";
  const exact = staff ? !preview : await hasA4Receipt(user.email);
  return <main className="final-main"><OpenLinkedSolution /><nav aria-label="Course navigation"><Link href="/">Practice EHR</Link><Link href="/slides?slide=11">Lab walkthrough slides</Link><Link href="/ehrgo">EHR Go materials</Link><Link href="/peer-feedback">Project feedback</Link></nav>
    <p className="materials-kicker">FordMS · HINF 6105</p><h1>Worked lab solutions</h1>
    <p>Compare one decision with your own. Which chart detail changed your action, and how could another person verify the result?</p>
    {staff && <p><Link href={preview ? "/lab-solutions" : "/lab-solutions?view=student"}>{preview ? "Return to instructor view" : "Preview a student who has not submitted A4"}</Link></p>}
    <details id="a1"><summary>A1 · Identity, scheduling and coding</summary>
      <LabScreen image="w12-mpi.png" alt="Liu Huang and Liu H. share a birth date. Only one address lists Apt 4B and the phone numbers differ." href="/?view=mpi&role=him" link="Open the two records in the MPI workbench" />
      <h3>What would you enter?</h3><blockquote>Need more information. The birth date matches, but the phone numbers differ and only one chart lists an apartment. Keep both records separate while HIM verifies the patient’s identity.</blockquote>
      <p><strong>From the class.</strong> One student named the two details HIM could check. That gives the next reviewer somewhere to start.</p>
      <h3>Decide whether two records belong together</h3><p>Liu Huang and Liu H. share a date of birth and preferred language. The abbreviated name, different phone numbers and incomplete address leave uncertainty. Keep the charts separate and send the pair to HIM for verification against an independent identifier. Two MRNs establish that two records exist. They do not establish how many people those records represent.</p>
      <h3>Preserve one appointment history</h3><p>Dr. Chen’s occupied slot should trigger a conflict. Find an open time, book it once and use Reschedule on that row. In the worked example, move the September 28 visit from 10 to 11 a.m. Open the history and check that the same appointment ID shows both times. Rebooking would create an extra encounter in access reports.</p>
      <h3>Explain the two code systems</h3><p>In the teaching catalog, M75.51 identifies right shoulder bursitis in ICD-10-CM. CPT 99213 describes an established-patient office service. The diagnosis explains the reason for care. The documented service, decision making or time supports the service code. A selected diagnosis alone cannot establish a visit level.</p>
    </details>
    <details id="a2"><summary>A2 · Documentation, medication safety and results</summary>
      <LabScreen image="w12-inbox.png" alt="A critical potassium result was routed to Sam Brooks, who was away. The escalation rule covers inpatient results." href="/?view=in-basket&role=physician" link="Open In Basket and select Marcus Reed’s potassium result" />
      <h3>Who owns the follow-up?</h3><blockquote>Assign the result to the covering clinician today. Leave the task open until the chart shows patient contact, the clinician’s response and review of the repeat test.</blockquote>
      <p><strong>From the class.</strong> One write-up put it this way: “The item moved to Done, but nothing had happened for him yet.” Another gave the on-call clinician a deadline and identified what the next shift should check.</p>
      <h3>Preserve the encounter record</h3><p>Document the right-sided shoulder history and the exam actually performed. After signature, an author corrects laterality or an unsupported finding in a dated addendum referencing the original. Verify that the signed note and the correction are both visible. That also addresses the documentation failure behind TKT-1043.</p>
      <h3>Investigate the scanner warning</h3><p>For TKT-1041, compare the 25 mg order, 50 mg stock and repeated overrides. In this simulation, hold the administration for wrong strength and notify pharmacy. Ask pharmacy operations to correct the stocked product and the unit to verify the expected scan. A repeat warning across nurses merits a check of the supply system.</p>
      <h3>Close the result loop</h3><p>TKT-1042 traces a critical result to an absent clinician’s personal inbox, a voicemail and an escalation rule limited to inpatient locations. Assign a covering clinician with a deadline. Confirm receipt, patient contact, the clinical response and review of the follow-up result. Acknowledging the alert or opening a task records only one step. Retest out-of-office routing with an ambulatory case.</p>
    </details>
    <details id="a3"><summary>A3 · Exchange, cohort validation, quality and claims</summary>
      <LabScreen image="w12-falls.png" alt="Fall reassessment table with both rows included. For September 14, 128 plus 61 gives 189 of 210 patient-days, or 90%." href="/?view=analytics&role=analyst" link="Open Analytics and toggle the new flowsheet row" />
      <h3>What would you tell the unit manager?</h3><blockquote>The September 14 report read only the retired field. Adding the new field brings the same week from 128/210 (61%) to 189/210 (90%). Check the field mapping before asking nurses to change how they chart.</blockquote>
      <p><strong>From the class.</strong> One student reconstructed the missing 61 patient-days. In a different part of this lab, a classmate opened an 8.2% A1c result and counted seven missing tests separately. That made it clear which patients the rate described.</p>
      <h3>Compare two incoming records</h3><p>The external allergy says rash and lacks severity. The verified local entry specifies severe hives. Retain the more specific entry and flag the discrepancy for clarification. A well-matched final external report absent locally can be accepted after checking patient identity, source and date. In query-based exchange, a network such as Carequality helps records travel. TEFCA provides a framework for exchange. The receiving team still reconciles what belongs in the chart.</p>
      <h3>Validate the population query</h3><p>Run the final A1c ≥8.0% query over the displayed records. Three of 12 patients match, two have an evaluable final value below threshold and seven lack a final value. Among the five with results, three match. Spot-check a matching final 8.2% result and one chart with no final test. State the observation window before drawing a clinical conclusion. Run a second, different query, such as final high potassium, and compare the missing-data pattern.</p>
      <h3>Rebuild the quality measure</h3><p>For the week of September 14, the old fall-reassessment flowsheet row counted 128 of 210 eligible patient-days (61%). The new row contributed another 61. With both rows, 189 of 210 patient-days were documented (90%). Validate the row mapping across the change date and count each eligible patient-day once before attributing a drop to bedside care.</p>
      <h3>Prevent the next denial</h3><p>The three CO-16/M76 laboratory lines lack a diagnosis pointer and trace to one clinician’s order favorites. Link the documented diagnosis at the source, correct the affected lines, rerun the scrubber and resubmit the clean claims. Require the diagnosis association in the favorite and hold future lines that lack it. A contractual denial is routed for correction rather than billed to the patient.</p>
    </details>
    <details id="a4-practice"><summary>A4 practice · Can a referral assistant mark a visit complete?</summary>
      <p><strong>Source 1.</strong> The receiving clinic acknowledged the referral Monday. <strong>Source 2.</strong> An appointment is scheduled for Thursday. <strong>Source 3.</strong> No encounter note or result has arrived. The referring nurse owns follow-up on Friday.</p>
      <h3>Review the draft</h3><p>“The clinic received the referral” is supported by source 1. “The patient completed the visit” is unsupported by sources 2 and 3. “No follow-up is needed” contradicts the assigned follow-up in source 3. The draft also omits who will check the result.</p>
      <h3>Write and verify a safe version</h3><p>“The clinic acknowledged receipt and scheduled a Thursday visit. Completion is unconfirmed. The referring nurse will check for the report on Friday and contact the clinic if it is missing.” Leave the referral open. Test the dashboard with one receipt-only referral and one completed visit with a signed report. Pause automated closure if any receipt-only referral is marked complete.</p>
    </details>
    {exact ? <ExactA4 /> : <section id="a4"><h2>Your A4 case solution</h2><p>The exact case opens after FordMS records your A4 submission or your instructor accepts an emailed A4. The referral example above is available now.</p></section>}
    <details id="orientation"><summary>EHR Go Activity 1 · Orientation or Health Information Terminology</summary>
      <h3>Orientation version</h3><p>Open the first Care order and read the Orders Detail field. In this chart it calls for pulse oximetry on admission to the unit, followed by the oxygen therapy guidelines. For the next question, compare that same order in list and detail views. Report a field and value you can actually see in detail, such as its schedule or end date, and check whether the list already shows it. Equivalent observations can differ with the displayed layout.</p>
      <p>Repeat the navigation on a note. Identify its title, author and date, then open it to locate the clinical narrative. This distinguishes information you can see in an index from information you can substantiate inside the record.</p>
      <h3>Terminology version</h3><p>Test each term with an action. Authentication verifies who signed in. Authorization determines what that person may access or, in a release-of-information context, records permission to disclose. A release request and a successful login answer different questions. For an abbreviation such as ROI, expand it as “release of information” in this context and say what action the chart documents.</p>
    </details>
    <details id="hie"><summary>EHR Go Activity 3 · Health Information Exchange</summary>
      <h3>Trace the message and the response</h3><p>The clinic sends an electronic prescription to a known pharmacy. Trace the order from the clinic to pharmacy processing, the interaction flag on the quinidine order with active digoxin, and the pharmacy’s return message that it will not fill the order as written. Verify the message in the clinic inbox. Delivery proves the alert arrived. Look for a documented prescriber response to establish clinical follow-up.</p>
      <p><strong>From the class.</strong> A student noticed that the flag appeared on the order while the explanation lived in a message. Their suggestion was to show them together and let the prescriber acknowledge the alert there. A test for that design is whether the pharmacist can tell an unanswered alert from one the prescriber has acted on.</p>
      <h3>Identify what was actually exchanged</h3><p>Inspect the pharmacy Patient Profile and the Continuity of Care Record (CCR) separately. Report an absent payer or contact field as unavailable in that view. An advance-directive indicator may establish that a directive exists. Reading its terms requires the document. A receiving pharmacist can act on the available safety alert while the clinic verifies missing information and assigns follow-up.</p>
    </details>
    {staff && !preview && <details><summary>Instructor · Emailed A4 receipts</summary><p>Record an accepted emailed A4 to open the exact solution for that student. Clear a check to correct it. These receipts apply to solution access only.</p><Checklist kinds={["a4-email"]} rows={await instructorRows(["a4-email"])} /></details>}
  </main>;
}
