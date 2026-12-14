import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analyze-seo/route";

const fetchMock = vi.fn<typeof fetch>();

async function analyze(body: unknown) {
  const res = await POST(new Request("http://test/api/analyze-seo", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, data: await res.json() };
}

describe("POST /api/analyze-seo", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("extracts metadata, headings, canonical and language", async () => {
    fetchMock.mockResolvedValue(new Response(`<html lang="en"><head>
      <title> Hello </title>
      <meta name="description" content="A page">
      <meta property="og:title" content="OG hello">
      <meta name="twitter:card" content="summary">
      <link rel="canonical" href="https://site.test/">
      <link rel="icon" href="/icon.png">
      </head><body><h1>Main</h1><h1> </h1><h2>One</h2><h2>Two</h2></body></html>`));
    const { status, data } = await analyze({ url: "site.test" });
    expect(status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe("https://site.test/");
    expect(data).toMatchObject({
      title: "Hello",
      metaDescription: "A page",
      og: { title: "OG hello", image: null },
      twitter: { card: "summary" },
      h1Tags: ["Main"],
      h2Tags: ["One", "Two"],
      canonical: "https://site.test/",
      favicon: "/icon.png",
      language: "en",
    });
  });

  it("returns nulls and empty lists for a bare page", async () => {
    fetchMock.mockResolvedValue(new Response("<p>Hi</p>"));
    const { data } = await analyze({ url: "https://site.test" });
    expect(data).toMatchObject({ title: null, metaDescription: null, canonical: null, language: null, h1Tags: [], h2Tags: [] });
    expect(data.favicon).toBe("/favicon.ico");
  });

  it("rejects missing and malformed URLs without fetching", async () => {
    expect((await analyze({})).status).toBe(400);
    expect((await analyze({ url: "http://" })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps upstream failures to clear statuses", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await analyze({ url: "site.test" })).status).toBe(403);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect((await analyze({ url: "site.test" })).status).toBe(404);
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    const timedOut = await analyze({ url: "site.test" });
    expect(timedOut.status).toBe(502);
    expect(timedOut.data.error).toMatch(/timed out/i);
  });
});
