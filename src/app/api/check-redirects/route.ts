import { NextResponse } from "next/server";
import { isPublicHttpUrl, parseTarget, traceRedirects } from "@/lib/redirect-checker";

/** Redirect Checker — Edge API route. The logic lives in src/lib/redirect-checker.ts. */

export const runtime = "edge";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const badRequest = (error: string) =>
  NextResponse.json({ error }, { status: 400, headers: corsHeaders });

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const input = body && typeof body === "object" && "url" in body ? body.url : null;
  if (typeof input !== "string" || !input.trim()) return badRequest("A valid URL is required.");

  const target = parseTarget(input);
  if (!target) return badRequest("Invalid URL format.");
  if (!isPublicHttpUrl(target)) return badRequest("Enter a public http or https address.");

  target.hash = "";
  return NextResponse.json(await traceRedirects(target.href), { headers: corsHeaders });
}
