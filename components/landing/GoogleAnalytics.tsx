"use client";

import { useEffect } from "react";
import { GA_CONSENT_DEFAULT, GA_MEASUREMENT_ID } from "@/lib/analytics";

/**
 * Google Analytics 4, mounted on the public landing page ONLY.
 *
 * Deliberately not in a layout: nothing inside the authenticated app (product
 * names, GTINs, business details) and nothing on a customer-facing story page
 * should be sent to Google. The landing page is the only surface it measures.
 *
 * The tag is injected from client code rather than rendered as a
 * `<Script src="…">` tag because the CSP uses `'strict-dynamic'`: a script
 * element created by the already-trusted app bundle is allowed, while a
 * parser-inserted third-party tag would need its own per-request nonce. That
 * would mean reading the nonce in this component, which couples a client island
 * to per-request headers for no benefit — the page is dynamic anyway (cookie
 * locale), so the injection is simply the simpler correct path, not an
 * optimisation.
 *
 * CONSENT: every signal is denied by default, before `config` — see
 * GA_CONSENT_DEFAULT for why. The result is cookieless aggregate measurement:
 * page and event counts with no stored identifiers. Nothing in this app ever
 * calls `consent` with "update", because there is no banner to grant from; if one
 * is ever added, that call belongs here and nowhere else.
 *
 * ORDER MATTERS. `consent` must be queued before `config`, which is why it is
 * the first thing pushed. Google reads the state at tag-configuration time, so a
 * default sent afterwards is ignored for the page view that already fired —
 * silently, with the cookie already written, which is the exact failure this
 * ordering prevents.
 */
export default function GoogleAnalytics() {
  useEffect(() => {
    if (document.getElementById("ga-gtag")) return;

    window.dataLayer = window.dataLayer || [];
    // GA4's documented bootstrap pushes the `arguments` object; pushing an
    // array is equivalent and keeps this typed without an `any` cast.
    window.gtag = (...args: unknown[]) => {
      window.dataLayer?.push(args);
    };

    window.gtag("consent", "default", GA_CONSENT_DEFAULT);
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID, { anonymize_ip: true });

    const script = document.createElement("script");
    script.id = "ga-gtag";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);
  }, []);

  return null;
}
