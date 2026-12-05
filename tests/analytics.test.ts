import { afterEach, describe, expect, it, vi } from "vitest";
import { GA_CONSENT_DEFAULT, GA_MEASUREMENT_ID, trackEvent } from "@/lib/analytics";

afterEach(() => {
  delete window.gtag;
  delete window.dataLayer;
});

describe("GA_CONSENT_DEFAULT", () => {
  it("denies every consent signal for every visitor", () => {
    // This is a privacy decision, not a preference. The app has no consent
    // banner, so there is nothing that could ever grant these — the only honest
    // configuration is denied, which makes GA4 cookieless and aggregate-only.
    // A test pins it because flipping one value to "granted" writes cookies for
    // EU visitors and nothing else in the suite would notice.
    expect(GA_CONSENT_DEFAULT).toEqual({
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    });
  });

  it("names the ad signals explicitly instead of omitting them", () => {
    // Consent Mode treats an omitted signal as unknown, not as denied. Dropping
    // a key here would silently weaken the default rather than trip a type.
    expect(Object.keys(GA_CONSENT_DEFAULT).sort()).toEqual([
      "ad_personalization",
      "ad_storage",
      "ad_user_data",
      "analytics_storage",
    ]);
  });
});

describe("GA_MEASUREMENT_ID", () => {
  it("is the landing-page property, not a placeholder", () => {
    expect(GA_MEASUREMENT_ID).toMatch(/^G-[A-Z0-9]{6,}$/);
  });
});

describe("trackEvent", () => {
  it("forwards the event name and params to gtag", () => {
    const gtag = vi.fn();
    window.gtag = gtag;

    trackEvent("waitlist_signup", { locale: "es" });

    expect(gtag).toHaveBeenCalledWith("event", "waitlist_signup", { locale: "es" });
  });

  it("does nothing when gtag is absent", () => {
    // The tag is landing-page only by design, and an ad blocker can remove it.
    // Neither may throw inside a form that already succeeded.
    expect(() => trackEvent("waitlist_signup")).not.toThrow();
  });
});
