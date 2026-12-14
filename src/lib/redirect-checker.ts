import { fetchHop, USER_AGENT, type RedirectHop } from "@/lib/redirect-chain";

/* ─────────────────────────────────────────────────────────
 * Redirect Checker logic: trace one URL and explain the result.
 * ─────────────────────────────────────────────────────────
 * Unlike the link checker, every hop is validated before it is
 * fetched, and a chain is never handed to the runtime to follow,
 * so a public URL cannot redirect us to a private address. This
 * checks names and literal IPs only; it does not resolve DNS.
 * ───────────────────────────────────────────────────────── */

// Googlebot also gives up after 10 hops.
const MAX_HOPS = 10;
// One budget for the whole chain, within the edge function limit.
const TRACE_TIMEOUT_MS = 10000;

export type Outcome =
  | "ok"
  | "http-error"
  | "loop"
  | "too-many"
  | "blocked"
  | "timeout"
  | "unreachable";

export interface RedirectTrace {
  url: string;
  redirects: RedirectHop[];
  redirectCount: number;
  /** The last address reached, or the one that could not be fetched. */
  finalUrl: string;
  finalStatus: number | null;
  outcome: Outcome;
}

interface Verdict {
  tone: "good" | "warn" | "bad";
  title: string;
  detail: string;
}

/* ── Address checks ─────────────────────────────────────── */

/** True when the URL is http(s) and does not point at a private or local host. */
export function isPublicHttpUrl(url: URL): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.replace(/\.$/, "");

  // IPv6: allow only global unicast (2000::/3), which excludes loopback,
  // link-local, unique-local and IPv4-mapped addresses.
  if (host.startsWith("[")) return /^\[[23][0-9a-f]{3}:/.test(host);

  // The URL parser has already normalised decimal, hex and short IPv4 forms.
  const ip = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const [a, b, c] = ip.slice(1).map(Number);
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }

  // Single-label names ("localhost", "intranet") are never public sites.
  return host.includes(".") && !/\.(localhost|local|internal)$/.test(host);
}

/** Parse user input, assuming https when no scheme was typed. Null if invalid. */
export function parseTarget(input: string): URL | null {
  const raw = input.trim();
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

/* ── Tracing ────────────────────────────────────────────── */

async function fetchStep(url: string, signal: AbortSignal): Promise<Response> {
  const res = await fetchHop(url, signal);
  // Some servers answer HEAD with an error but serve GET normally
  if (res.status < 400) return res;
  const retry = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal,
    redirect: "manual",
  });
  await retry.body?.cancel();
  return retry;
}

export async function traceRedirects(start: string): Promise<RedirectTrace> {
  const signal = AbortSignal.timeout(TRACE_TIMEOUT_MS);
  const redirects: RedirectHop[] = [];
  const visited = new Set<string>();
  let current = start;

  const finish = (outcome: Outcome, finalStatus: number | null = null): RedirectTrace => ({
    url: start,
    redirects,
    redirectCount: redirects.length,
    finalUrl: current,
    finalStatus,
    outcome,
  });

  try {
    while (true) {
      if (!isPublicHttpUrl(new URL(current))) return finish("blocked");
      if (visited.has(current)) return finish("loop");
      if (redirects.length >= MAX_HOPS) return finish("too-many");
      visited.add(current);

      const res = await fetchStep(current, signal);
      // Opaque response: the runtime hid the redirect from us
      if (res.status === 0) return finish("unreachable");

      const location = res.headers.get("location");
      const isRedirect = res.status >= 300 && res.status < 400 && res.status !== 304;
      if (!isRedirect || !location) {
        return finish(res.status >= 200 && res.status < 300 ? "ok" : "http-error", res.status);
      }

      const next = new URL(location, current);
      next.hash = ""; // never sent to the server, so it must not hide a loop
      redirects.push({ url: current, status: res.status, location: next.href });
      current = next.href;
    }
  } catch (err: unknown) {
    return finish(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "unreachable");
  }
}

/* ── Plain-language verdict ─────────────────────────────── */

const isTemporary = (status: number) => status === 302 || status === 303 || status === 307;

export function describeTrace({
  redirects,
  finalStatus,
  outcome,
}: Pick<RedirectTrace, "redirects" | "finalStatus" | "outcome">): Verdict {
  const count = redirects.length;

  switch (outcome) {
    case "loop":
      return {
        tone: "bad",
        title: "Redirect loop",
        detail:
          "The chain returns to an address it already visited, so this tool never reached a page. Some sites do this only to visitors without cookies. If browsers fail too, check for conflicting redirect rules.",
      };
    case "too-many":
      return {
        tone: "bad",
        title: `${MAX_HOPS} or more redirects`,
        detail: `We stopped after ${MAX_HOPS} hops, which is also where Googlebot gives up. Redirect the first address straight to the final page.`,
      };
    case "blocked":
      return {
        tone: "bad",
        title: "Redirects to a non-public address",
        detail: "The chain points to a private, local or non-HTTP address, so we did not follow it.",
      };
    case "timeout":
      return {
        tone: "bad",
        title: "Timed out",
        detail: "The check did not finish within 10 seconds. The server may be slow, or may ignore automated requests.",
      };
    case "unreachable":
      return {
        tone: "bad",
        title: "Could not reach this address",
        detail: "The connection failed. Check the spelling, the DNS records and the HTTPS certificate.",
      };
    case "http-error":
      return {
        tone: "bad",
        title: `${count > 0 ? "Redirects to" : "Returns"} an error (HTTP ${finalStatus})`,
        detail:
          finalStatus === 401 || finalStatus === 403 || finalStatus === 429
            ? "The server refused our request. It may still open in a browser, because some sites block automated checks."
            : "The address does not end at a working page. Point it at one that exists.",
      };
  }

  if (count === 0) {
    return { tone: "good", title: "No redirects", detail: "This address loads directly. Nothing to fix." };
  }

  const temporary = redirects.some((hop) => isTemporary(hop.status));

  if (count === 1) {
    return temporary
      ? {
          tone: "warn",
          title: "One temporary redirect",
          detail:
            "That is correct for a short-term move. If the move is permanent, use a 301 or 308, so search engines know to show the new address.",
        }
      : {
          tone: "good",
          title: "One permanent redirect",
          detail: "This is a healthy setup. Update your own links to point straight at the final URL.",
        };
  }

  return {
    tone: "warn",
    title: `${count} hops: link straight to the final URL`,
    detail:
      "Each hop adds a round trip before the page loads. Redirect the first address directly to the last one." +
      (temporary
        ? " At least one hop is temporary (302, 303 or 307). If the move is permanent, use a 301 or 308."
        : ""),
  };
}
