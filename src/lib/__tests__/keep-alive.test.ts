import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ limit }) }) },
}));

import { GET } from "@/app/api/cron/keep-alive/route";

const call = (authorization?: string) =>
  GET(new Request("http://test/api/cron/keep-alive", { headers: authorization ? { authorization } : {} }));

describe("keep-alive cron", () => {
  beforeEach(() => {
    limit.mockReset().mockResolvedValue([]);
    vi.stubEnv("CRON_SECRET", "test-secret");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects a missing or wrong secret without touching the database", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect(limit).not.toHaveBeenCalled();
  });

  it("rejects everything when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(limit).not.toHaveBeenCalled();
  });

  it("queries the database when authorized", async () => {
    expect((await call("Bearer test-secret")).status).toBe(200);
    expect(limit).toHaveBeenCalledOnce();
  });

  it("returns 503 when the query fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    limit.mockRejectedValue(new Error("paused"));
    expect((await call("Bearer test-secret")).status).toBe(503);
  });
});
