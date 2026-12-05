-- EarlyAccessEmail: the landing page waitlist was visual-only until now. It
-- validated the address, rendered "You're in! We'll reach out before launch.",
-- and threw the address away — there was no table, no action, no write.
--
-- No backfill is possible or needed: nothing was ever stored, so there are no
-- rows to migrate and no historical signups to recover.
--
-- `email` is UNIQUE and written lowercased by lib/waitlist/actions.ts. The
-- constraint does double duty: a double submit becomes a no-op, and a duplicate
-- is reported to the visitor as ordinary success. Saying "already subscribed"
-- would confirm list membership to anyone who guesses an address.
--
-- No IP and no user agent are stored. Abuse control before launch is a honeypot
-- field plus this unique constraint. If the table ever fills with junk, add a
-- hashed-IP throttle — do not widen this schema to collect network identifiers
-- by default.

CREATE TABLE "EarlyAccessEmail" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "locale" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EarlyAccessEmail_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EarlyAccessEmail_email_key" ON "EarlyAccessEmail"("email");
CREATE INDEX "EarlyAccessEmail_createdAt_idx" ON "EarlyAccessEmail"("createdAt");
