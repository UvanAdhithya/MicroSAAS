import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/check-links/route";

const PAGE = "https://site.test/docs";
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

/** `Response.url` is read-only and empty on constructed responses, so set it here. */
function respond(status: number, { body = null, url = "", location }: { body?: string | null; url?: string; location?: string } = {}) {
  const res = new Response(body, { status, headers: location ? { location } : {} });
  Object.defineProperty(res, "url", { value: url });
  return res;
}

/** Serves `html` as the scanned page and hands every link request to `onLink`. */
function serve(html: string, onLink: (url: string, init?: RequestInit) => Response, finalUrl = PAGE) {
  fetchMock.mockImplementation(async (url, init) =>
    url === PAGE && !init?.method ? respond(200, { body: html, url: finalUrl }) : onLink(url, init)
  );
}

async function scan() {
  const res = await POST(new Request("http://test/api/check-links", { method: "POST", body: JSON.stringify({ url: PAGE }) }));
  return { status: res.status, data: await res.json() };
}

describe("POST /api/check-links", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("resolves relative links against the address the page redirected to", async () => {
    serve('<a href="guide">Guide</a>', () => respond(200), "https://www.site.test/docs/");
    const { data } = await scan();
    expect(data.working.map((l: { url: string }) => l.url)).toEqual(["https://www.site.test/docs/guide"]);
    expect(data.scannedUrl).toBe(PAGE);
  });

  it("merges repeated links, collects their anchor texts and skips non-HTTP links", async () => {
    serve(
      '<a href="/a">One</a><a href="/a"> Two\n words </a><a href="#x">x</a><a href="mailto:a@b.c">m</a><a href="tel:1">t</a>',
      () => respond(200)
    );
    const { data } = await scan();
    expect(data.totalFound).toBe(1);
    expect(data.working[0].anchorTexts).toEqual(["One", "Two words"]);
  });

  it("reports every hop of a redirect chain, resolving relative locations", async () => {
    const hops: Record<string, Response> = {
      "https://site.test/a": respond(301, { location: "/b" }),
      "https://site.test/b": respond(302, { location: "https://other.test/c" }),
      "https://other.test/c": respond(200),
    };
    serve('<a href="/a">A</a>', (url) => hops[url]);
    const { data } = await scan();
    expect(data.working[0]).toMatchObject({
      url: "https://site.test/a",
      status: 200,
      redirectCount: 2,
      finalUrl: "https://other.test/c",
      redirects: [
        { url: "https://site.test/a", status: 301, location: "https://site.test/b" },
        { url: "https://site.test/b", status: 302, location: "https://other.test/c" },
      ],
    });
  });

  it("stops after 5 hops and reports the real final status", async () => {
    let n = 0;
    serve('<a href="/0">Long</a>', (_url, init) =>
      init?.redirect === "follow"
        ? respond(404, { url: "https://site.test/end" })
        : respond(301, { location: `/${++n}` })
    );
    const { data } = await scan();
    expect(data.broken[0]).toMatchObject({ status: 404, redirectCount: 5, finalUrl: "https://site.test/end" });
  });

  it("follows opaque redirects to the final status instead of calling them broken", async () => {
    serve('<a href="/a">A</a>', (_url, init) =>
      init?.redirect === "follow" ? respond(200, { url: "https://site.test/b" }) : Response.error()
    );
    const { data } = await scan();
    expect(data.broken).toEqual([]);
    expect(data.working[0]).toMatchObject({ status: 200, redirectCount: 0 });
  });

  it("retries with GET when HEAD fails", async () => {
    serve('<a href="/a">A</a>', (_url, init) => {
      if (init?.method === "HEAD") throw new Error("HEAD blocked");
      return respond(200);
    });
    expect((await scan()).data.working).toHaveLength(1);
  });

  it("tells timeouts apart from unreachable links", async () => {
    serve('<a href="/slow">S</a><a href="/down">D</a>', (url) => {
      throw Object.assign(new Error("failed"), { name: url.endsWith("/slow") ? "TimeoutError" : "TypeError" });
    });
    const { data } = await scan();
    expect(data.broken.map((l: { error: string }) => l.error)).toEqual(["Timeout", "Unreachable"]);
  });

  it("returns 403 when the page itself blocks the request", async () => {
    fetchMock.mockResolvedValue(respond(403));
    expect((await scan()).status).toBe(403);
  });
});
