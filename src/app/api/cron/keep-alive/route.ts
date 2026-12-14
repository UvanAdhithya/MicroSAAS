import { NextResponse } from "next/server";
import { db } from "@/db";
import { savedReports } from "@/db/schema";

/**
 * Daily database ping, scheduled in vercel.json.
 *
 * Supabase pauses inactive free-tier projects, which takes login and saved
 * reports down with it. One small query a day keeps the project active.
 * Vercel sends CRON_SECRET as a bearer token on scheduled runs.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  // Without the unset check, "Bearer undefined" would be accepted.
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await db.select({ id: savedReports.id }).from(savedReports).limit(1);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Keep-alive query failed:", error);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
