/**
 * Which company the demo data shows (db:reset and db:seed): DEMO_COMPANY=generic (the default) or apex.
 * - generic: "Demo Manufacturing Co., Pune" with DMC/ numbers and the company line hidden under the logo,
 *   for showing ERPOne to any manufacturing company.
 * - apex: the APEX profile and numbers, for showing APEX itself.
 * Machines, rate card and stories are the same for both.
 */
export type DemoCompany = "generic" | "apex";

export interface CompanyProfile {
  orgName: string;
  orgAddress: string;
  orgGstin: string;
  orgPhone: string;
  orgEmail: string;
  showOrgName: boolean;
  quotePrefix: string;
  ticketPrefix: string;
  leadPrefix: string;
  invInPrefix: string;
  invOutPrefix: string;
  invAdjPrefix: string;
}

/** Prefix of the sample tax invoices (they are uploaded documents, not numbered by ERPOne). */
export const INVOICE_PREFIX: Record<DemoCompany, string> = { generic: "DMC/INV", apex: "MCCIA" };

/** The invoice prefix for the company already saved in Settings (found by its quotation prefix). */
export function invoicePrefixFor(quotePrefix: string): string {
  const company = (Object.keys(COMPANY_PROFILES) as DemoCompany[]).find((c) => COMPANY_PROFILES[c].quotePrefix === quotePrefix);
  return company ? INVOICE_PREFIX[company] : "INV";
}

export const COMPANY_PROFILES: Record<DemoCompany, CompanyProfile> = {
  generic: {
    orgName: "Demo Manufacturing Co., Pune",
    orgAddress: "Plot No. 12, Industrial Estate, Bhosari, Pune 411 026, Maharashtra",
    orgGstin: "27AABCD1234E1Z5",
    orgPhone: "+91 20 4000 1234",
    orgEmail: "info@demo-manufacturing.example",
    showOrgName: false,
    quotePrefix: "DMC/QT",
    ticketPrefix: "DMC/TK",
    leadPrefix: "DMC/EN",
    invInPrefix: "DMC/IN",
    invOutPrefix: "DMC/OUT",
    invAdjPrefix: "DMC/ADJ",
  },
  apex: {
    orgName: "Apex Tech Centre",
    orgAddress: "Plot No. 45, Technology Park, Pune 411 001, Maharashtra",
    orgGstin: "27AABCA5678C1Z3",
    orgPhone: "+91 20 4000 5678",
    orgEmail: "info@apex-tech.example",
    showOrgName: true,
    quotePrefix: "APEX/QT",
    ticketPrefix: "APEX/TK",
    leadPrefix: "APEX/EN",
    invInPrefix: "APEX/IN",
    invOutPrefix: "APEX/OUT",
    invAdjPrefix: "APEX/ADJ",
  },
};

/** DEMO_COMPANY from the environment; anything other than generic or apex stops the script. */
export function demoCompany(value = process.env.DEMO_COMPANY): DemoCompany {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "" || v === "generic") return "generic";
  if (v === "apex") return "apex";
  throw new Error(`DEMO_COMPANY must be "generic" or "apex" (it is "${value}"). Nothing was changed.`);
}
