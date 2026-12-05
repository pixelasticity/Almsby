"use server";

import { getDb } from "@/lib/db";
import { coerceFormString } from "@/lib/input";
import {
  normalizeWaitlistEmail,
  normalizeWaitlistLocale,
} from "@/lib/waitlist/normalize";

/** Result of a waitlist submit. Codes map 1:1 to keys in `waitlist.*`. */
export type WaitlistState =
  | { status: "idle" }
  | { status: "ok" }
  | { status: "error"; code: "invalid" | "saveFailed" };

/**
 * Honeypot input. Hidden from people in CSS, so a real submit leaves it empty;
 * a bot that fills every field it finds does not. Named "company" because a
 * plausible-looking field is more convincing than "honeypot" or "website".
 */
const HONEYPOT_FIELD = "company";

/**
 * Prisma's unique-violation check. Deliberately structural rather than
 * `instanceof PrismaClientKnownRequestError`: in dev, hot reload can hand this
 * module a different Prisma class instance than the client that threw, which
 * makes `instanceof` silently false and turns a duplicate signup into a shown
 * error.
 */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function joinWaitlistAction(
  _prev: WaitlistState | undefined,
  formData: FormData
): Promise<WaitlistState> {
  // A filled honeypot means a bot. Return the ordinary success shape so the bot
  // learns nothing, and write nothing.
  if (coerceFormString(formData, HONEYPOT_FIELD).trim() !== "") {
    return { status: "ok" };
  }

  const email = normalizeWaitlistEmail(coerceFormString(formData, "email"));
  const locale = normalizeWaitlistLocale(coerceFormString(formData, "locale"));

  if (!email) {
    return { status: "error", code: "invalid" };
  }

  try {
    await getDb().earlyAccessEmail.create({
      data: { email, locale, source: "landing" },
    });
  } catch (error) {
    // Already on the list is success from the visitor's side. Reporting it
    // would confirm list membership to anyone who guesses an address, so it is
    // absorbed silently: no error, no duplicate row, no leak.
    if (isUniqueViolation(error)) return { status: "ok" };

    // Fail loud: log the ORIGINAL error (pool exhaustion, migration missing,
    // permissions), and show the visitor a real message rather than a fake
    // "You're in!" for a write that did not happen.
    console.error("[waitlist] signup failed:", error);
    return { status: "error", code: "saveFailed" };
  }

  return { status: "ok" };
}
