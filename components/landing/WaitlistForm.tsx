"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";
import { trackEvent } from "@/lib/analytics";
import { joinWaitlistAction, type WaitlistState } from "@/lib/waitlist/actions";
import styles from "@/styles/landing.module.css";

const IDLE: WaitlistState = { status: "idle" };

/**
 * Landing-page waitlist.
 *
 * This used to be visual-only: it validated the address locally, showed
 * "You're in!", and wrote nothing. It now posts to a server action that actually
 * stores the row, and only renders the confirmation when that write succeeded.
 * A failed write shows an error — it must never look like a signup that worked.
 */
export default function WaitlistForm() {
  const tr = useTranslations("waitlist");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(joinWaitlistAction, IDLE);
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);

  // Fire once per successful submit. A re-render must not double-count, and a
  // duplicate address (which also returns "ok") counts as one signup, because
  // that is what it is from the funnel's point of view.
  const tracked = useRef(false);
  useEffect(() => {
    if (state.status !== "ok" || tracked.current) return;
    tracked.current = true;
    trackEvent("waitlist_signup", { locale });
  }, [state.status, locale]);

  if (state.status === "ok") {
    return (
      <div role="status" className={styles.formSuccess}>
        <span className={styles.checkBadge}>
          <CheckIcon />
        </span>
        {tr("success")}
      </div>
    );
  }

  const errorCode = state.status === "error" ? state.code : null;
  const errorMessage =
    errorCode === "saveFailed"
      ? tr("saveFailed")
      : errorCode === "invalid"
        ? tr("error")
        : null;

  return (
    <form className={styles.form} action={formAction} noValidate>
      <input type="hidden" name="locale" value={locale} />

      {/* Honeypot. Off-screen, unfocusable, on no real person's path. A bot that
          fills every input it parses trips it and gets the ordinary success
          shape while nothing is stored. */}
      <div className={styles.honeypot} aria-hidden="true">
        <label htmlFor="waitlist-company">Company</label>
        <input
          id="waitlist-company"
          name="company"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div
        className={styles.inputWrap}
        style={
          errorCode
            ? { borderColor: "#ef4444" }
            : focused
              ? { borderColor: "#16a34a", boxShadow: "0 0 0 3px rgba(22,163,74,0.12)" }
              : undefined
        }
      >
        <input
          type="email"
          name="email"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={tr("emailPlaceholder")}
          aria-label={tr("emailLabel")}
          aria-invalid={errorCode ? true : undefined}
          aria-describedby={
            errorCode ? "waitlist-helper waitlist-error" : "waitlist-helper"
          }
          disabled={pending}
        />
      </div>

      <button
        type="submit"
        className={styles.formButton}
        disabled={pending}
        aria-busy={pending || undefined}
      >
        <span>{pending ? tr("pending") : tr("submit")}</span>
        <ArrowRightIcon aria-hidden="true" />
      </button>

      <p className={styles.formHelper} id="waitlist-helper">
        {tr("helper")}
      </p>

      {errorMessage ? (
        <p role="alert" className={styles.formError} id="waitlist-error">
          {errorMessage}
        </p>
      ) : null}
    </form>
  );
}
