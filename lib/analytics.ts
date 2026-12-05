/**
 * Analytics for the public landing page.
 *
 * The measurement ID lives here so the loader and the event helper cannot drift
 * apart — a second hardcoded ID is how funnels silently split in two.
 */
export const GA_MEASUREMENT_ID = "G-SYP9NXEQX2";

/**
 * Consent Mode v2 defaults — every signal denied, for every visitor.
 *
 * Why denied rather than granted: this product sells compliance, and it has an
 * `es` locale, so EU visitors are real. There is no consent banner and there is
 * not going to be one before launch (a banner is design, copy and a legal
 * review, not a code tweak). Denying by default means GA4 stores no cookies and
 * no identifiers, and sends cookieless pings instead — aggregate page and event
 * counts, no per-person history, nothing joinable across sites.
 *
 * The trade is deliberate and it costs something: without `analytics_storage`
 * there are no returning-visitor numbers, no user-level attribution, and GA4
 * models/blanks parts of the report. That is acceptable for a funnel measured
 * in "did anyone sign up", and it is the only honest option without a banner.
 *
 * `ad_*` are denied because this site never runs ads. They are listed explicitly
 * because Consent Mode treats an omitted signal as unknown, not as denied.
 */
export const GA_CONSENT_DEFAULT = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
} as const;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Fire a GA4 event.
 *
 * A missing `gtag` is a no-op, not an error: the tag is loaded on the landing
 * page only, deliberately not in the app, and a blocked or absent script must
 * never break a form that has already succeeded. The database row is the source
 * of truth; this is the funnel around it.
 */
export function trackEvent(
  name: string,
  params?: Record<string, unknown>
): void {
  if (typeof window === "undefined") return;
  window.gtag?.("event", name, params);
}
