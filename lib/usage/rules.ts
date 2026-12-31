import { createHmac } from "node:crypto";

/**
 * The rules of the anonymous usage report. Plain code with no database or Next.js, so the tests can ask it.
 *
 * WHAT LEAVES this installation, once a day, to the product owner (USAGE_REPORT_URL): per person (a keyed-hash CODE, never a name) and
 * module, how many calls (page opens + things changed) and active minutes; whole-site sign-in counts; how many accounts exist; and a few
 * counts of work done (enquiries, quotations, payments...). NEVER names, emails, phone numbers, IP addresses, customers, amounts, page
 * addresses with ids, or anything typed. Off unless USAGE_REPORT_URL is set.
 */
export const REPORT_VERSION = 1;
export const KEEP_DAYS = 45;
export const MAX_BACKFILL_DAYS = 14;

/** Module keys the owner's dashboard shows. The "erp-" prefix keeps them apart from App Hub's modules (both have a "crm", for one). */
export const ERP_MODULES = ["erp-crm", "erp-customers", "erp-quotations", "erp-orders", "erp-inventory", "erp-planning", "erp-rate-card", "erp-settings", "erp-home"] as const;
export type ErpModule = (typeof ERP_MODULES)[number];

const BY_FIRST_SEGMENT: Record<string, ErpModule> = {
  crm: "erp-crm", customers: "erp-customers", quotations: "erp-quotations", orders: "erp-orders", inventory: "erp-inventory",
  planning: "erp-planning", "rate-card": "erp-rate-card", settings: "erp-settings",
};
/** The module a page address belongs to: /crm/enquiries/... -> erp-crm; the home page, profile and anything else -> erp-home. */
export function moduleOfPath(path: string): ErpModule {
  const first = path.split("?")[0].split("/")[1]?.toLowerCase() ?? "";
  return BY_FIRST_SEGMENT[first] ?? "erp-home";
}

const BY_AREA: Record<string, ErpModule> = {
  CRM: "erp-crm", Customers: "erp-customers", Quotations: "erp-quotations", Orders: "erp-orders", Inventory: "erp-inventory",
  Planning: "erp-planning", "Rate Card": "erp-rate-card", Users: "erp-settings", Roles: "erp-settings", Settings: "erp-settings",
};
/** The module an Activity-log area belongs to, or null (sign-ins are counted as sign-ins, not as use of a module). */
export function moduleOfArea(area: string): ErpModule | null {
  return BY_AREA[area] ?? null;
}

/** The address the report goes to, or null (reporting off). https only, except a server on this same machine (for testing). */
export function reportUrl(raw: string | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** A person's code: a keyed hash of their id (key: this installation's secret), so it cannot be turned back into the person or matched in another installation. */
export function userCode(secret: string, userId: string): string {
  return createHmac("sha256", secret).update(`usage-code:${userId}`).digest("base64url").slice(0, 16);
}

/** The release the host built (Vercel sets both), or "dev". */
export function appVersion(env: Record<string, string | undefined> = process.env): string {
  const ref = (env.VERCEL_GIT_COMMIT_REF ?? "").replace(/[^A-Za-z0-9._/-]/g, "").slice(0, 40);
  const sha = (env.VERCEL_GIT_COMMIT_SHA ?? "").replace(/[^a-f0-9]/gi, "").slice(0, 7);
  return ref || sha ? `${ref || "?"}@${sha || "?"}` : "dev";
}

/** The dates (YYYY-MM-DD) after `through` and before `today`, oldest first, never more than `max`. */
export function daysToReport(through: string | null, firstData: string | null, today: string, max = MAX_BACKFILL_DAYS): string[] {
  const t = Date.parse(`${today}T00:00:00Z`);
  const yesterday = t - 86_400_000;
  const floor = t - max * 86_400_000;
  let start = through ? Date.parse(`${through}T00:00:00Z`) + 86_400_000 : firstData ? Math.min(Date.parse(`${firstData}T00:00:00Z`), yesterday) : yesterday;
  start = Math.max(start, floor);
  const out: string[] = [];
  for (let d = start; d <= yesterday; d += 86_400_000) out.push(new Date(d).toISOString().slice(0, 10));
  return out;
}
