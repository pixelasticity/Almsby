import { isValidEmail } from "@/lib/input";

/** RFC 5321 upper bound on a forward path. Longer than this is not an address. */
export const MAX_EMAIL_LENGTH = 254;

export type SupportedLocale = "en" | "es";

/**
 * Normalize a raw waitlist email for storage, or null if it is not usable.
 *
 * Lowercased on purpose: the UNIQUE index is what makes a double submit a no-op,
 * and "You@Example.com" vs "you@example.com" are the same person. Trimmed because
 * pasting from an email client routinely carries a trailing space, which would
 * otherwise create a second row for someone who signed up twice.
 */
export function normalizeWaitlistEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL_LENGTH) return null;
  return isValidEmail(email) ? email : null;
}

/**
 * Only locales the launch email can actually be written in. Anything else is
 * stored as null rather than persisted: a junk locale would silently pick a
 * fallback at send time, and we would not know which one.
 */
export function normalizeWaitlistLocale(raw: string): SupportedLocale | null {
  const value = raw.trim().toLowerCase();
  return value === "en" || value === "es" ? value : null;
}
