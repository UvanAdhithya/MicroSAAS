import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/check-redirects/route";
import { describeTrace, isPublicHttpUrl, parseTarget, type RedirectTrace } from "@/lib/redirect-checker";

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const to = (location: string, status = 301) => new Response(null, { status, headers: { location } });

async function check(url: unknown) {
  const res = await POST(
    new Request("http://test/api/check-redirects", { method: "POST", body: JSON.stringify({ url }) })
  );
  return { status: res.status, data: (await res.json()) as RedirectTrace };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("isPublicHttpUrl", () => {
  it.each([
    "http://localhost", "http://localhost.", "http://app.localhost", "http://intranet", "http://db.internal",
    "http://127.0.0.1", "http://2130706433", "http://0x7f.1", "http://10.1.2.3", "http://172.16.0.1",
    "http://192.168.1.1", "http://169.254.169.254", "http://100.64.0.1", "http://0.0.0.0",
    "http://[::1]", "http://[fd00::1]", "http://[fe80::1]", "http://[::ffff:127.0.0.1]",
    "ftp://site.test", "file:///etc/hosts",
  ])("rejects %s", (url) => expect(isPublicHttpUrl(new URL(url))).toBe(false));

  it.each(["https://site.test", "http://8.8.8.8", "http://172.32.0.1", "http://[2606:4700::1111]"])(
    "allows %s",
    (url) => expect(isPublicHttpUrl(new URL(url))).toBe(true)
  );
});

it("assumes https only when no scheme was typed", () => {
  expect(parseTarget("httpbin.org")?.href).toBe("https://httpbin.org/");
  expect(parseTarget("http://site.test")?.href).toBe("http://site.test/");
  expect(parseTarget("ftp://site.test")?.protocol).toBe("ftp:");
});

describe("POST /api/check-redirects", () => {
  it("rejects bad and private input without fetching", async () => {
    for (const url of [undefined, " ", "http://", "http://127.0.0.1", "localhost:3000", "ftp://site.test"]) {
      expect((await check(url)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports no redirects", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect((await check("site.test")).data).toMatchObject({ outcome: "ok", redirectCount: 0, finalStatus: 200 });
  });

  it("lists every hop and resolves relative locations", async () => {
    const pages: Record<string, () => Response> = {
      "http://site.test/a": () => to("https://site.test/a"),
      "https://site.test/a": () => to("/b", 302),
      "https://site.test/b": () => new Response(null, { status: 200 }),
    };
    fetchMock.mockImplementation(async (url) => pages[url]());
    const { data } = await check("http://site.test/a#top");
    expect(data).toMatchObject({ outcome: "ok", redirectCount: 2, finalUrl: "https://site.test/b" });
    expect(data.redirects.map((hop) => hop.status)).toEqual([301, 302]);
  });

  it("detects loops, even when only the fragment changes", async () => {
    fetchMock.mockImplementation(async () => to("/a#again"));
    expect((await check("https://site.test/a")).data).toMatchObject({ outcome: "loop", redirectCount: 1 });
  });

  it("stops after 10 hops", async () => {
    let n = 0;
    fetchMock.mockImplementation(async () => to(`/${++n}`));
    expect((await check("https://site.test/0")).data).toMatchObject({ outcome: "too-many", redirectCount: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("never fetches a private address that a public page redirects to", async () => {
    fetchMock.mockImplementation(async () => to("http://169.254.169.254/latest"));
    expect((await check("https://site.test")).data).toMatchObject({ outcome: "blocked", redirectCount: 1 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("retries with GET when the server rejects HEAD", async () => {
    fetchMock.mockImplementation(
      async (_url, init) => new Response(null, { status: init?.method === "HEAD" ? 405 : 200 })
    );
    expect((await check("site.test")).data).toMatchObject({ outcome: "ok", finalStatus: 200 });
  });

  it("tells errors, timeouts and dead hosts apart", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await check("site.test")).data).toMatchObject({ outcome: "http-error", finalStatus: 404 });
    fetchMock.mockRejectedValue(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect((await check("site.test")).data.outcome).toBe("timeout");
    fetchMock.mockRejectedValue(new TypeError("dns"));
    expect((await check("site.test")).data.outcome).toBe("unreachable");
  });
});

describe("describeTrace", () => {
  const hop = (status: number) => ({ url: "https://a.test/", status, location: "https://b.test/" });
  const verdict = (statuses: number[]) =>
    describeTrace({ outcome: "ok", finalStatus: 200, redirects: statuses.map(hop) });

  it("rates chains by length and permanence", () => {
    expect(verdict([]).tone).toBe("good");
    expect(verdict([301])).toMatchObject({ tone: "good", title: "One permanent redirect" });
    expect(verdict([302])).toMatchObject({ tone: "warn", title: "One temporary redirect" });
    expect(verdict([301, 301, 301]).title).toBe("3 hops: link straight to the final URL");
    expect(verdict([301, 301]).detail).not.toMatch(/temporary/);
    expect(verdict([301, 302]).detail).toMatch(/temporary/);
  });
});
