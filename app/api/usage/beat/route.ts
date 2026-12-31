import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { noteUse, usageOn } from "@/lib/usage/collect";

/**
 * "This person opened a page" / "is using the page right now": the page frame (components/usage-beat.tsx) calls it. Adds to the
 * anonymous usage counts (lib/usage). Answers 404 while usage reporting is off and 401 to someone not signed in, so the page stops asking.
 */
export async function POST(req: Request) {
  if (!usageOn()) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  try {
    const body = (await req.json().catch(() => null)) as { p?: unknown; k?: unknown } | null;
    const path = typeof body?.p === "string" ? body.p.slice(0, 200) : "/";
    await noteUse(user.id, path, body?.k === "open" ? "open" : "minute");
  } catch {
    /* counting never matters to the page */
  }
  return new NextResponse(null, { status: 204 });
}
