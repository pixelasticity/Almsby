// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock("@/lib/db", () => ({
  getDb: () => ({ $queryRaw: queryRaw }),
}));

import { GET } from "@/app/api/health/route";

beforeEach(() => {
  queryRaw.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("reports up when the database answers", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, service: "almsby", phase: 0, db: "up" });
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it("reports down with a 503 when the database is unreachable", async () => {
    // The exact failure that shipped: production's pooler was unreachable and
    // this endpoint answered {"ok":true}. A monitor reading it learned nothing.
    const original = new Error("P1001: Can't reach database server at db.example:5432");
    queryRaw.mockRejectedValue(original);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({ ok: false, service: "almsby", phase: 0, db: "down" });
    // Logged in full, so a 503 can actually be diagnosed...
    expect(logged).toHaveBeenCalledWith("[health] database check failed:", original);
  });

  it("never puts connection details in the response body", async () => {
    queryRaw.mockRejectedValue(
      new Error(
        "FATAL: (ENOTFOUND) tenant/user postgres.ohejdpmvccpufqludvru not found at aws-1-us-west-2.pooler.supabase.com:5432"
      )
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const body = JSON.stringify(await (await GET()).json());

    // Hosts, project refs and credentials stay in the server log. This endpoint
    // is public and unauthenticated.
    expect(body).not.toContain("pooler.supabase.com");
    expect(body).not.toContain("ohejdpmvccpufqludvru");
    expect(body).not.toContain("ENOTFOUND");
  });
});
