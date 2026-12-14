/* ─────────────────────────────────────────────────────────
 * Redirect chain walker, shared by the link and redirect tools.
 * ─────────────────────────────────────────────────────────
 * Follows one URL hop by hop and reports every redirect on the
 * way. Uses only fetch, so it runs on the edge runtime.
 * ───────────────────────────────────────────────────────── */

export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/* ── Chain limits ───────────────────────────────────────── */

// Hops followed per link before giving up on walking the chain.
const MAX_REDIRECTS = 5;
// ONE budget shared by every hop of a single link — per-hop budgets would
// multiply to 25s+ per link and blow the edge function limit.
const CHAIN_TIMEOUT_MS = 8000;

export interface RedirectHop {
  /** The address that responded with the redirect. */
  url: string;
  /** The 3xx status code it responded with. */
  status: number;
  /** The resolved target of the redirect. */
  location: string;
}

export interface LinkResult {
  url: string;
  status: number | null;
  ok: boolean;
  error?: string;
  /** Anchor texts pointing at this URL, in document order, deduped. */
  anchorTexts: string[];
  /** One entry per hop actually followed. Empty when there were none. */
  redirects: RedirectHop[];
  /** redirects.length, for easy display. */
  redirectCount: number;
  /** Present only when redirects were followed and the final address differs. */
  finalUrl?: string;
}

/* ── Helper: one hop, with HEAD→GET fallback ────────────── */

export async function fetchHop(url: string, signal: AbortSignal): Promise<Response> {
  try {
    // Try HEAD first (lighter), fall back to GET if HEAD is blocked
    return await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal,
      redirect: "manual",
    });
  } catch {
    // Some servers block HEAD — retry with GET
    return await fetch(url, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
      signal,
      redirect: "manual",
    });
  }
}

/* ── Helper: follow-redirects request (opaque fallback) ─── */

async function fetchFollowing(url: string, signal: AbortSignal): Promise<Response> {
  try {
    return await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal,
      redirect: "follow",
    });
  } catch {
    return await fetch(url, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
      signal,
      redirect: "follow",
    });
  }
}

/* ── Helper: build a terminal (non-redirect) result ─────── */

function buildResult(
  url: string,
  anchorTexts: string[],
  redirects: RedirectHop[],
  status: number,
  finalAddress: string
): LinkResult {
  const result: LinkResult = {
    url,
    status,
    ok: status >= 200 && status < 400,
    anchorTexts,
    redirects,
    redirectCount: redirects.length,
  };

  if (redirects.length > 0 && finalAddress !== url) {
    result.finalUrl = finalAddress;
  }

  return result;
}

/* ── Helper: resolve a link we cannot walk (opaque 3xx) ─── */

// Used when `redirect: "manual"` hands back an opaque response (status 0, no
// readable Location) or when the hop budget runs out. We let the runtime follow
// the chain so we can report the TRUE final status — reporting the 301/302
// itself would mark every redirected link as "broken".
async function resolveFollowing(
  url: string,
  anchorTexts: string[],
  redirects: RedirectHop[],
  signal: AbortSignal
): Promise<LinkResult> {
  const res = await fetchFollowing(url, signal);
  // res.url is the address the runtime actually landed on
  return buildResult(url, anchorTexts, redirects, res.status, res.url || url);
}

/* ── Helper: check a single link ────────────────────────── */

export async function checkLink(url: string, anchorTexts: string[]): Promise<LinkResult> {
  // One timeout covers all hops of this link's chain
  const signal = AbortSignal.timeout(CHAIN_TIMEOUT_MS);
  const redirects: RedirectHop[] = [];
  let current = url;

  try {
    for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
      const res = await fetchHop(current, signal);
      const status = res.status;
      const location = res.headers.get("location");
      // 304 is a cache validation response, not a redirect
      const isRedirect = status >= 300 && status < 400 && status !== 304;

      // Readable 3xx with a Location header — record the hop and continue
      if (isRedirect && location) {
        let next: string;
        try {
          next = new URL(location, current).href;
        } catch {
          // Unresolvable Location — fall back to letting the runtime follow
          return await resolveFollowing(url, anchorTexts, redirects, signal);
        }
        redirects.push({ url: current, status, location: next });
        current = next;
        continue;
      }

      // Opaque redirect: status 0 (no readable metadata) or a 3xx with no
      // Location. The chain cannot be walked, so resolve the real final status.
      if (status === 0 || (isRedirect && !location)) {
        return await resolveFollowing(url, anchorTexts, [], signal);
      }

      return buildResult(url, anchorTexts, redirects, status, current);
    }

    // Hop budget exhausted — the chain is longer than we will walk, so let the
    // runtime follow it to a final status while keeping the hops we observed.
    return await resolveFollowing(url, anchorTexts, redirects, signal);
  } catch (err: unknown) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      url,
      status: null,
      ok: false,
      error: isTimeout ? "Timeout" : "Unreachable",
      anchorTexts,
      redirects,
      redirectCount: redirects.length,
    };
  }
}
