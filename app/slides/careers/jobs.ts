type Job = {
  employer: string;
  title: string;
  url: string;
  rn: "Required" | "One option" | "—";
  epic: "At hire" | "Within 6 months" | "—";
  masters: "Required" | "Preferred" | "—";
  detail: string;
};

export const jobs: Job[] = [
  { employer: "NYC DOHMH", title: "Informatics Analyst", url: "https://cityjobs.nyc.gov/job/informatics-analyst-division-management-and-systems-coordination-in-queens-jid-38655", rn: "—", epic: "—", masters: "Required", detail: "City Research Scientist. The posting lists an MPH or related graduate degree and relevant experience." },
  { employer: "NYC DOHMH", title: "Computer Informatics Analyst, Public Health Clinics", url: "https://cityjobs.nyc.gov/job/computer-informatics-analyst-bureau-of-public-health-clinics-in-queens-jid-39326", rn: "—", epic: "—", masters: "Required", detail: "City Research Scientist. Use clinic EHR data to track adoption, data quality and workflow performance." },
  { employer: "NYC DOHMH", title: "Lead Informatics Analyst, Communicable Diseases", url: "https://cityjobs.nyc.gov/job/lead-informatics-analyst-bureau-of-communicable-diseases-in-queens-jid-10694", rn: "—", epic: "—", masters: "Required", detail: "City Research Scientist. Lead electronic case reporting and data exchange for outbreak surveillance." },
  { employer: "CDC", title: "Health Scientist (Informatics)", url: "https://www.usajobs.gov/job/893603300", rn: "—", epic: "—", masters: "—", detail: "This senior role accepted a related bachelor’s or higher and required one year of specialized experience equivalent to GS-13." },
  { employer: "NYU Langone", title: "Epic Analyst II, Emergency Department (ASAP)", url: "https://jobs.nyulangone.org/job/23911442/epic-analyst-ii-asap-certification-required-new-york-ny/", rn: "One option", epic: "At hire", masters: "—", detail: "A current clinical license was required. Nursing, respiratory therapy, pharmacy and several allied health professions qualified." },
  { employer: "Northwell Health", title: "Epic Applications Analyst, CCM", url: "https://jobs.northwell.edu/job-3/23861177/epic-applications-analyst-ccm-new-hyde-park-ny/", rn: "—", epic: "At hire", masters: "—", detail: "ClinDoc certification was required. CCM certification was preferred. A bachelor’s or equivalent education and experience qualified." },
  { employer: "NYU Langone", title: "Director, Nursing Informatics", url: "https://jobs.nyulangone.org/job/24132795/director-nursing-informatics-new-york-ny/", rn: "Required", epic: "Within 6 months", masters: "Required", detail: "New York RN license and relevant master’s required. The posting allowed six months after hire to earn Epic certification." },
  { employer: "Northwell Health", title: "Data Scientist, Cancer Informatics and AI/ML", url: "https://jobs.northwell.edu/job-3/23027234/data-scientist-cancer-informatics-and-ai-ml-remote-grant-funded-lake-success-ny/", rn: "—", epic: "—", masters: "Preferred", detail: "A relevant bachelor’s was required. Projects included clinical trial identification and analysis of oncology data." },
];
