import "server-only";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { forgetStopped, usageSecret } from "@/lib/usage/collect";
import { ERP_MODULES, REPORT_VERSION, appVersion, daysToReport, moduleOfArea, reportUrl, userCode } from "@/lib/usage/rules";

const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

async function getState(): Promise<Record<string, string>> {
  const r = await rows<{ key: string; value: string }>(sql`select key, value from usage_state`);
  return Object.fromEntries(r.map((x) => [x.key, x.value]));
}
const setState = (key: string, value: string) =>
  db.execute(sql`insert into usage_state (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`);
const clearState = (...keys: string[]) => db.execute(sql`delete from usage_state where key in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)})`);

/** One work-done count for a day. A failing query only drops that one count, never the whole report. */
async function countOf(metric: string, q: ReturnType<typeof sql>, into: Record<string, number>) {
  try {
    const n = Number((await rows<{ n: number }>(q))[0]?.n ?? 0);
    if (n > 0) into[metric] = n;
  } catch (e) {
    console.error("[usage] count failed:", metric, e instanceof Error ? e.message : "error");
  }
}

type Stat = [number, number, number, number]; // calls, errors, slow, minutes (the ERP does not measure errors or slow calls)

/** One day's report. Calls = pages opened (counted by the page frame) + things changed (read from the Activity log). */
async function buildDay(d: string, secret: string) {
  const [opens, writes, logins, accounts] = await Promise.all([
    rows<{ code: string; module: string; calls: number; minutes: number }>(sql`select code, module, calls, minutes from usage_daily where day = ${d}::date`),
    rows<{ user_id: string; area: string; n: number }>(sql`
      select user_id, area, count(*)::int as n from activity_log
      where user_id is not null and area <> 'Sign-in' and (created_at at time zone 'utc')::date = ${d}::date group by 1, 2`),
    rows<{ ok: number; failed: number }>(sql`
      select count(*) filter (where success)::int as ok, count(*) filter (where not success)::int as failed
      from sign_in_attempts where (created_at at time zone 'utc')::date = ${d}::date`),
    rows<{ registered: number; fresh: number }>(sql`
      select count(*)::int as registered, count(*) filter (where (created_at at time zone 'utc')::date = ${d}::date)::int as fresh
      from app_users where can_sign_in and deactivated_at is null and (created_at at time zone 'utc')::date <= ${d}::date`),
  ]);
  const users = new Map<string, Record<string, Stat>>();
  const at = (code: string, mod: string): Stat => {
    const m = users.get(code) ?? {};
    users.set(code, m);
    return (m[mod] ??= [0, 0, 0, 0]);
  };
  for (const r of opens) { const s = at(r.code, r.module); s[0] += Number(r.calls); s[3] += Number(r.minutes); }
  for (const w of writes) { const mod = moduleOfArea(w.area); if (mod) at(userCode(secret, w.user_id), mod)[0] += Number(w.n); }

  const counts: Record<string, number> = {};
  const onDay = (col: string) => sql.raw(`(${col} at time zone 'utc')::date`);
  await Promise.all([
    countOf("erp.enquiries_created", sql`select count(*)::int as n from leads where ${onDay("created_at")} = ${d}::date`, counts),
    countOf("erp.quotations_created", sql`select count(*)::int as n from quotations where ${onDay("created_at")} = ${d}::date`, counts),
    countOf("erp.customers_added", sql`select count(*)::int as n from customers where ${onDay("created_at")} = ${d}::date`, counts),
    countOf("erp.payments_recorded", sql`select count(*)::int as n from payments where ${onDay("created_at")} = ${d}::date`, counts),
    countOf("erp.stock_records", sql`select count(*)::int as n from inv_documents where ${onDay("created_at")} = ${d}::date`, counts),
    countOf("erp.jobs_created", sql`select count(*)::int as n from jobs where ${onDay("created_at")} = ${d}::date`, counts),
  ]);
  return {
    day: d,
    registered: Number(accounts[0]?.registered ?? 0),
    newUsers: Number(accounts[0]?.fresh ?? 0),
    logins: Number(logins[0]?.ok ?? 0),
    failedLogins: Number(logins[0]?.failed ?? 0),
    anonCalls: 0,
    users: [...users].map(([c, m]) => ({ c, m })),
    counts,
  };
}

async function post(url: string, body: string, headers: Record<string, string>) {
  return fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body, signal: AbortSignal.timeout(10_000), redirect: "error" });
}

/**
 * For the daily cron: sends the days not yet reported to the product owner, then remembers the last one. The first time it registers this
 * installation (the owner answers with an install id and a secret that signs every later report). Never throws for a network problem: it
 * returns what happened, and tomorrow's run sends whatever is still missing.
 */
export async function sendUsageReport(): Promise<{ status: string; days?: number }> {
  const base = reportUrl(process.env.USAGE_REPORT_URL);
  const key = usageSecret();
  if (!base || !key) return { status: "off" };
  const st = await getState();
  if (st.stopped === "1") return { status: "stopped" };

  let installId = st.install_id;
  let secret = st.secret;
  if (!installId || !secret) {
    const res = await post(`${base}/api/v1/register`, JSON.stringify({ v: REPORT_VERSION, appVersion: appVersion(), product: "erp" }), {});
    if (res.status === 410) { await setState("stopped", "1"); forgetStopped(); return { status: "stopped" }; }
    if (!res.ok) return { status: `register-failed-${res.status}` };
    const j = (await res.json().catch(() => null)) as { installId?: unknown; secret?: unknown } | null;
    if (typeof j?.installId !== "string" || typeof j.secret !== "string") return { status: "register-invalid" };
    installId = j.installId;
    secret = j.secret;
    await setState("install_id", installId);
    await setState("secret", secret);
  }

  const [t] = await rows<{ today: string; first: string | null }>(sql`
    select to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD') as today, (select to_char(min(day), 'YYYY-MM-DD') from usage_daily) as first`);
  const days = daysToReport(st.reported_through ?? null, t.first, t.today);
  if (!days.length) return { status: "nothing-new", days: 0 };

  const body = JSON.stringify({ v: REPORT_VERSION, appVersion: appVersion(), modules: [...ERP_MODULES], days: await Promise.all(days.map((d) => buildDay(d, key))) });
  const res = await post(`${base}/api/v1/report`, body, { "x-install-id": installId, "x-signature": createHmac("sha256", secret).update(body).digest("hex") });
  if (res.status === 410) { await setState("stopped", "1"); forgetStopped(); return { status: "stopped" }; }
  // The owner does not know this installation (its database was reset) or the secret no longer matches: register again next time.
  if (res.status === 401) { await clearState("install_id", "secret"); return { status: "unknown-install" }; }
  if (!res.ok) return { status: `report-failed-${res.status}` };
  await setState("reported_through", days[days.length - 1]);
  return { status: "sent", days: days.length };
}
