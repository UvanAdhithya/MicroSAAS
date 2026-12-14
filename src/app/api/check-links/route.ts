import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { checkLink, USER_AGENT, type LinkResult } from "@/lib/redirect-chain";

/* ─────────────────────────────────────────────────────────
 * Broken Link Checker — Edge API Route
 * ─────────────────────────────────────────────────────────
 * 1. Fetches target page HTML, extracts all <a href> links
 * 2. Resolves relative URLs against the page's base
 * 3. Captures the anchor text pointing at each link, so a
 *    broken URL can actually be located on the page
 * 4. Walks each redirect chain hop by hop (max 5 hops)
 * 5. Returns categorized working/broken link arrays
 *
 * Redirect chains are reported rather than flattened: every
 * hop leaks link equity, and two or more hops usually signal
 * a misconfiguration (http→https→www, a stale canonical
 * target, an outdated CMS permalink).
 *
 * Links are checked in concurrent batches to stay within
 * serverless execution time limits.
 * ───────────────────────────────────────────────────────── */

export const runtime = "edge";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

/* ── Types ──────────────────────────────────────────────── */

interface LinkEntry {
  url: string;
  anchorTexts: string[];
}

/* ── Browser-like fetch headers ─────────────────────────── */

const fetchHeaders: Record<string, string> = {
  "User-Agent": USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Ch-Ua": '"Not/A)Brand";v="8", "Chromium";v="126", "Google Chrome";v="126"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Upgrade-Insecure-Requests": "1",
};

/* ── Helper: process links in batches ───────────────────── */

async function checkLinksInBatches(
  links: LinkEntry[],
  batchSize: number = 10
): Promise<LinkResult[]> {
  const results: LinkResult[] = [];

  for (let i = 0; i < links.length; i += batchSize) {
    const batch = links.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map((link) => checkLink(link.url, link.anchorTexts))
    );
    results.push(...batchResults);
  }

  return results;
}

/* ── Main handler ───────────────────────────────────────── */

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const target = body.url;

    if (!target || typeof target !== "string") {
      return NextResponse.json(
        { error: "A valid URL is required." },
        { status: 400, headers: corsHeaders }
      );
    }

    // Parse & normalize
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(
        target.startsWith("http") ? target : `https://${target}`
      );
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format." },
        { status: 400, headers: corsHeaders }
      );
    }

    // Fetch the page HTML
    let response: Response;
    try {
      response = await fetch(parsedUrl.href, {
        headers: fetchHeaders,
        signal: AbortSignal.timeout(10000),
        redirect: "follow",
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "TimeoutError";
      const msg = isTimeout
        ? "The request timed out."
        : "Could not reach the website.";
      return NextResponse.json(
        { error: msg },
        { status: 502, headers: corsHeaders }
      );
    }

    if (!response.ok) {
      if (response.status === 403 || response.status === 401) {
        return NextResponse.json(
          { error: `The site blocked our request (HTTP ${response.status}).` },
          { status: 403, headers: corsHeaders }
        );
      }
      return NextResponse.json(
        { error: `Received HTTP ${response.status} from the target site.` },
        { status: response.status, headers: corsHeaders }
      );
    }

    // Parse HTML and extract links, keyed by resolved URL so every link on the
    // page can carry the anchor text that points at it
    const html = await response.text();
    // The page may have redirected; relative links belong to where it landed
    const pageUrl = response.url || parsedUrl.href;
    const $ = cheerio.load(html);
    const linkMap = new Map<string, Set<string>>();

    $("a[href]").each((_, el) => {
      const href = $(el).attr("href")?.trim();
      if (!href) return;

      // Skip anchors, mailto, tel, javascript
      if (
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:")
      ) {
        return;
      }

      // Resolve relative URLs
      try {
        const resolved = new URL(href, pageUrl).href;

        let texts = linkMap.get(resolved);
        if (!texts) {
          texts = new Set<string>();
          linkMap.set(resolved, texts);
        }

        // Collapse whitespace; image/icon links have no text and record nothing
        const text = $(el).text().replace(/\s+/g, " ").trim();
        if (text) texts.add(text);
      } catch {
        // Skip malformed URLs
      }
    });

    // Cap by unique URL, not by anchor
    const uniqueLinks = Array.from(linkMap.keys());

    // Cap at 50 links to stay within edge function time limits
    const linksToCheck: LinkEntry[] = uniqueLinks.slice(0, 50).map((url) => ({
      url,
      anchorTexts: Array.from(linkMap.get(url) ?? []),
    }));

    // Check all links in batches of 10
    const results = await checkLinksInBatches(linksToCheck, 10);

    const working = results.filter((r) => r.ok);
    const broken = results.filter((r) => !r.ok);

    return NextResponse.json(
      {
        scannedUrl: parsedUrl.href,
        totalFound: uniqueLinks.length,
        totalChecked: linksToCheck.length,
        working,
        broken,
      },
      { headers: corsHeaders }
    );
  } catch (error: unknown) {
    console.error("Link checker error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500, headers: corsHeaders }
    );
  }
}
