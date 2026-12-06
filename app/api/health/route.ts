import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

/**
 * Readiness probe. It actually touches the database.
 *
 * It previously returned `{ ok: true }` unconditionally — a plain constant. On
 * 2026-12-05 that endpoint answered `{"ok":true,"service":"almsby","phase":0}`
 * while production's database was unreachable (P1001) and every DB-backed page
 * was returning 500. A health check that cannot detect a dead database is worse
 * than none: it is the thing a monitor trusts to stay quiet.
 *
 * Contract:
 *   200 { ok: true,  db: "up"   } — the database answered
 *   503 { ok: false, db: "down" } — it did not
 *
 * The failure response carries no error text. Connection errors contain hosts,
 * ports and project refs; those belong in the server log, not in a public
 * endpoint. The original error is logged so a 503 can be diagnosed.
 *
 * CI deliberately has no database, so the smoke test in .github/workflows/ci.yml
 * probes the liveness route (/api/ping) instead of this one — "the server
 * booted" and "the database works" are different questions and must stay
 * distinguishable.
 */
export const dynamic = "force-dynamic";

/** A probe that hangs is a failed probe. Vercel's default limit is generous
 *  enough that an unreachable pooler would sit there instead of failing. */
const DB_TIMEOUT_MS = 3000;

async function databaseIsReachable(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      getDb().$queryRaw`SELECT 1`,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`database health check timed out after ${DB_TIMEOUT_MS}ms`)),
          DB_TIMEOUT_MS
        );
      }),
    ]);
    return true;
  } catch (error) {
    console.error("[health] database check failed:", error);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET() {
  const db = await databaseIsReachable();

  return NextResponse.json(
    { ok: db, service: "almsby", phase: 0, db: db ? "up" : "down" },
    { status: db ? 200 : 503 }
  );
}
