import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { moduleOfPath, reportUrl, userCode } from "@/lib/usage/rules";

/**
 * Counts how the ERP is used, anonymously (see rules.ts). Everything here is off unless USAGE_REPORT_URL is set, and a failed count never
 * matters to the person using the page (the beat route swallows errors). Writes ("things changed") are not counted here: the daily report
 * reads them from the Activity log, so no existing code is touched.
 */
export const usageOn = () => reportUrl(process.env.USAGE_REPORT_URL) !== null;
export const usageSecret = () => process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || "";

const today = sql`(now() at time zone 'utc')::date`;

/** Once the owner has switched this installation's reporting off, counting stops too (checked at most every 15 minutes per server). */
let stoppedCache: { v: boolean; at: number } | undefined;
async function isStopped(): Promise<boolean> {
  if (stoppedCache && Date.now() - stoppedCache.at < 15 * 60_000) return stoppedCache.v;
  const r = await db.execute(sql`select 1 from usage_state where key = 'stopped' and value = '1'`);
  stoppedCache = { v: r.rows.length > 0, at: Date.now() };
  return stoppedCache.v;
}
export const forgetStopped = () => { stoppedCache = undefined; };

/** One page opened (a call) or one active minute, for this person in the module this address belongs to. */
export async function noteUse(userId: string, pathname: string, kind: "open" | "minute"): Promise<void> {
  const secret = usageSecret();
  if (!usageOn() || !secret || (await isStopped())) return;
  const code = userCode(secret, userId);
  const mod = moduleOfPath(pathname);
  await db.execute(sql`
    insert into usage_daily (day, code, module, calls, minutes) values (${today}, ${code}, ${mod}, ${kind === "open" ? 1 : 0}, ${kind === "minute" ? 1 : 0})
    on conflict (day, code, module) do update set calls = usage_daily.calls + excluded.calls, minutes = usage_daily.minutes + excluded.minutes`);
}

/** For the daily job: counts older than `keepDays` go. */
export async function usageTidy(keepDays: number): Promise<number> {
  const r = await db.execute(sql`delete from usage_daily where day < ${today} - ${keepDays}::int`);
  return r.rowCount ?? 0;
}
