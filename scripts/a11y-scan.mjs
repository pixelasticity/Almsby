/**
 * Runtime accessibility scan (axe-core + Playwright) — CI gate for the
 * dedicated `A11y` workflow and runnable locally via `npm run scan:a11y`.
 *
 * Scans the public routes with WCAG 2.0/2.1 A+AA rules. Fails (exit 1) when any
 * serious or critical violation is found; moderate/minor violations are logged
 * for triage. Full per-route axe results are written to a11y-report/ as JSON.
 *
 * Two route groups, because they have different prerequisites:
 *   - DB_FREE_ROUTES render with no database.
 *   - DB_ROUTES need a reachable database. CI provides one (a throwaway
 *     Postgres service, migrated and seeded by the workflow), so both groups
 *     run there. Set A11Y_INCLUDE_DB_ROUTES=0 to scan only the DB-free routes
 *     when no database is available; scanning DB routes without one yields a
 *     500 page whose only finding is a missing <title>, which is not a defect.
 *
 * Prerequisites: a production server on :3000 (`npm run build && npm run start`).
 * For the DB-backed routes, seed a disposable database first:
 *   npx prisma migrate deploy
 *   npx prisma db execute --file .github/fixtures/a11y-story.sql --schema prisma/schema.prisma
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE_URL = process.env.A11Y_BASE_URL ?? "http://localhost:3000";
const REPORT_DIR = "a11y-report";

// CI uses the bundled Chromium. Locally on older macOS (where Playwright
// won't download browsers) run with: A11Y_CHANNEL=chrome npm run scan:a11y
const CHANNEL = process.env.A11Y_CHANNEL || undefined;

// Add authenticated routes here once CI provisions a session for them.
const DB_FREE_ROUTES = ["/", "/sign-in", "/sign-up"];

// Need a reachable database. CI migrates a throwaway Postgres and loads
// .github/fixtures/a11y-story.sql before scanning, so these run there too.
const DB_ROUTES = [
  "/s/00012345678905", // published story — the page a scanned garment opens
  "/s/00012345678912", // valid GTIN, no product → Coming Soon (pre-launch state)
];

const INCLUDE_DB_ROUTES = process.env.A11Y_INCLUDE_DB_ROUTES !== "0";
const ROUTES = INCLUDE_DB_ROUTES
  ? [...DB_FREE_ROUTES, ...DB_ROUTES]
  : DB_FREE_ROUTES;

// Violations at this impact level fail the scan.
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

mkdirSync(REPORT_DIR, { recursive: true });

console.log(
  `Scanning ${ROUTES.length} route(s) at ${BASE_URL}: ${ROUTES.join(", ")}` +
    (INCLUDE_DB_ROUTES ? "" : " (DB-backed routes excluded)")
);

const browser = await chromium.launch({ channel: CHANNEL });
let failed = false;

try {
  // AxeBuilder needs a page from an explicit context (browser.newPage() is
  // not supported by @axe-core/playwright).
  const context = await browser.newContext();
  const page = await context.newPage();

  // A page that threw is not a page worth scoring: axe on an error boundary
  // reports the boundary's own styling and says nothing about the route. Track
  // both, so a broken route fails loudly instead of passing as "0 violations".
  let pageErrors = [];
  let consoleErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("console", (m) => {
    // Asset 404s land here too (a missing favicon is not an a11y defect), so
    // these are reported but not treated as failures.
    if (m.type() === "error") consoleErrors.push(m.text());
  });

  // Analyze the settled UI, not entrance animations sampled at partial
  // opacity. Emulating reduced motion makes our global reduce-motion CSS
  // complete all animations instantly — and exercises that code path too.
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const route of ROUTES) {
    pageErrors = [];
    consoleErrors = [];
    const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
    const status = response?.status() ?? 0;

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    const file = `${REPORT_DIR}/${route === "/" ? "root" : route.replaceAll("/", "_")}.json`;
    writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`);

    const blocking = results.violations.filter((v) =>
      BLOCKING_IMPACTS.has(v.impact)
    );

    console.log(
      `\n=== ${route} — HTTP ${status} — ${results.violations.length} violation type(s) ===`
    );

    // A non-2xx response or a thrown page is a failure in its own right: any
    // axe findings on such a page describe the fallback UI, not the route.
    if (status < 200 || status >= 300) {
      console.log(`[BLOCKING] route responded ${status}`);
      failed = true;
    }
    if (pageErrors.length > 0) {
      console.log(`[BLOCKING] ${pageErrors.length} uncaught page error(s):`);
      for (const message of pageErrors.slice(0, 5)) console.log(`  ${message}`);
      failed = true;
    }
    if (consoleErrors.length > 0) {
      console.log(`[warning ] ${consoleErrors.length} console error(s):`);
      for (const message of consoleErrors.slice(0, 5)) console.log(`  ${message}`);
    }

    for (const v of results.violations) {
      const tag = BLOCKING_IMPACTS.has(v.impact) ? "BLOCKING" : "warning ";
      console.log(
        `[${tag}] ${v.impact} ${v.id}: ${v.help} (${v.nodes.length} node(s))`
      );
    }
    if (blocking.length > 0) failed = true;
  }
} finally {
  await browser.close();
}

if (failed) {
  console.error("\na11y scan FAILED — serious/critical violations found.");
  process.exit(1);
}
console.log("\na11y scan passed — no serious/critical violations.");
