/**
 * Daily usage report (vercel.json: 00:30 UTC): sends the finished days to the product owner when USAGE_REPORT_URL is set, then tidies old
 * counts. Only Vercel's cron may call it. A failure is logged and tried again tomorrow; it never touches the app's own data.
 */
import { isVercelCron } from "@/lib/cron-auth";
import { usageTidy } from "@/lib/usage/collect";
import { sendUsageReport } from "@/lib/usage/report";
import { KEEP_DAYS } from "@/lib/usage/rules";

export async function GET(request: Request) {
  if (!isVercelCron(request)) return Response.json({ error: "Not allowed." }, { status: 401 });
  let usage = "error";
  try {
    usage = (await sendUsageReport()).status;
    await usageTidy(KEEP_DAYS);
  } catch (e) {
    console.error("[cron] usage report failed:", e instanceof Error ? e.message : "unknown error");
  }
  return Response.json({ ok: true, usage }, { headers: { "Cache-Control": "no-store" } });
}
