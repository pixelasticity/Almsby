/**
 * The consumer-facing story page — the page a scanned barcode actually opens.
 *
 * PUBLIC INPUTS ONLY (load-bearing): this route reads `params`, the public
 * story query, and translations — and nothing session-scoped. A single
 * getCurrentUser()/cookies()/headers() call here would opt the route into
 * dynamic rendering and silently kill `revalidate = false` below (no error,
 * just every scan hitting Postgres). Future edits: do not add session reads.
 *
 * ISR per Phase 2 brief §4 ("required, not optional"): revalidate = false states
 * the intent, and save/publish bust the route via revalidatePath — BUT the
 * route currently renders DYNAMIC anyway, so today every scan is fresh and the
 * invalidation calls are inert no-ops. Diagnosed 2026-12-09: TWO gates, both
 * required. (1) i18n/request.ts reads cookies(), via the root layout's
 * getLocale()/getMessages() and every getTranslations(). (2) A dynamic segment
 * with no generateStaticParams gets no Route Cache entry. Removing cookies alone
 * makes the app static-capable but leaves this route uncached; adding
 * generateStaticParams alone does nothing while cookies are read. The full
 * cause and migration recipe are in dod-status.md (§ISR) — accepted as dynamic
 * for now (option A) with a revisit trigger. Not a bug in this file. Do not add
 * session reads regardless: they would re-dynamic the route even after both
 * gates are fixed.
 *
 * Crawler signals: published pages carry a canonical URL on the resolver host
 * (one page, two hosts — see lib/story/url.ts) plus Schema.org Product JSON-LD
 * (lib/story/jsonLd.ts). Coming-soon pages carry neither; they stay noindex.
 *
 * Draft safety: an unpublished or unknown story renders Coming Soon as a
 * normal 200 with noindex — never a 404, never a leaked draft (brief §5).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isValidGtin, toGtin14 } from "@/lib/gs1/gtin";
import { getProductWithStoryByGtin } from "@/lib/story/queries";
import { normalizeTipTapContent } from "@/lib/story/tiptap";
import { normalizeStoryPhotos } from "@/lib/story/photos";
import { storyPageCanonicalUrl } from "@/lib/story/url";
import { buildProductJsonLd, serializeJsonLd } from "@/lib/story/jsonLd";
import TipTapRenderer from "@/components/story-page/TipTapRenderer";
import ComingSoon from "@/components/story-page/ComingSoon";
import PhotoGallery from "@/components/story-page/PhotoGallery";
import PassportSummary from "@/components/story-studio/PassportSummary";
import { env } from "@/lib/env";
import shellStyles from "@/styles/pageShell.module.css";
import styles from "./page.module.css";

export const revalidate = false; // Indefinite Data Cache; revalidatePath clears it on publish.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ gtin: string }>;
}): Promise<Metadata> {
  const { gtin } = await params;
  const t = await getTranslations("story");
  // Coming-soon (unpublished, unknown, malformed): indexable only when real
  // content is live — draft and placeholder states must never be crawled.
  if (!isValidGtin(gtin)) return { title: t("title"), robots: { index: false } };
  const gtin14 = toGtin14(gtin)!;
  const product = await getProductWithStoryByGtin(gtin14);
  if (!product?.storyPage?.published) {
    return { title: t("title"), robots: { index: false } };
  }
  return {
    title: product.storyPage.headline || product.name,
    // ONE page, TWO hosts: scans arrive on the resolver domain (the resolver
    // redirects host-relative), while the dashboard's "View live story" link
    // uses the app domain. Consolidate crawl signals on the resolver host — the
    // permanent one — so the two copies never compete with each other.
    // Unpublished pages deliberately get NO canonical: they also carry
    // robots noindex, and a canonical would advertise a URL that should not be
    // indexed at all.
    alternates: { canonical: storyPageCanonicalUrl(gtin14) },
  };
}

export default async function StoryPage({
  params,
}: {
  params: Promise<{ gtin: string }>;
}) {
  const { gtin } = await params;
  const t = await getTranslations("story");
  if (!isValidGtin(gtin)) notFound();

  const product = await getProductWithStoryByGtin(toGtin14(gtin)!);
  const story = product?.storyPage;

  // Unknown GTIN OR unpublished story → the same friendly 200 state (brief
  // §5): no error, no 404 for a well-formed identifier, no draft fields shown.
  if (!product || !story?.published) {
    return (
      <section className={shellStyles.shell}>
        <ComingSoon
          title={t("comingSoonTitle")}
          body={t("comingSoonBody")}
          styles={styles}
        />
      </section>
    );
  }

  // Normalize the unconstrained Json? body here (legacy BlockComposer arrays
  // self-migrate to TipTap docs) — the renderer never sees raw stored shapes.
  const body = normalizeTipTapContent(story.bodyContent);

  return (
    <section className={shellStyles.shell}>
      {/* Schema.org Product data for crawlers / AI legibility (brief §6).
          serializeJsonLd escapes every `<`, so no Product field can close this
          tag. This is the one sanctioned dangerouslySetInnerHTML in the story
          path and NOT the thing brief §9 forbids: none of it is story HTML (the
          payload is built from Product columns, never from the TipTap body) and
          it renders no DOM. See lib/story/jsonLd.ts. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildProductJsonLd(product)),
        }}
      />
      <h1 className={styles.headline}>{story.headline || product.name}</h1>
      {/* Photos sit directly under the headline — the emotional hook before the
          prose. Rendered by the SAME component the studio preview uses, in the
          same slot, so the maker's view and the shopper's cannot drift.
          normalizeStoryPhotos repairs legacy/partial rows on read: a photo that
          predates roles renders without a badge rather than never rendering. */}
      <PhotoGallery
        photos={normalizeStoryPhotos(story.photos)}
        styles={styles}
        roleLabel={(role) => t(`photoRoles.${role}`)}
        altFallback={(index) => t("photoAlt", { number: index + 1 })}
      />
      {body && (
        <div className={styles.body}>
          <TipTapRenderer content={body} />
        </div>
      )}
      {/* Single source of truth for passport field display: the SAME component
          the studio preview renders, reading the passport.* keys. */}
      <PassportSummary product={product} />
      {/* Referral-loop badge (GTM plan): links to the app origin — a NON
          Digital-Link URL, so it comes from env.appUrl, never the resolver URL
          (AGENTS.md rule 3). The variable is deliberately not spelled out here:
          CI greps for it, and prose in a comment should not trip a guard
          meant for code. */}
      <a className={styles.badge} href={env.appUrl}>
        {t("poweredBy")}
      </a>
    </section>
  );
}
