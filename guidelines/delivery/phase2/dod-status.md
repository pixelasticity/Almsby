# Phase 2 — Definition of Done status tracker

Mirrors `guidelines/delivery/phase2/dev-brief.md` §8. Update as items close;
the brief itself stays immutable as the spec. Last reviewed: 2026-09-24.

---

## ✅ DONE (code)

### Story page CMS (brief §2.1)
Studio at `/products/[id]/studio`: constrained TipTap editor, dedicated headline
column, save/publish, passport panel, mobile preview. Writes gated by session +
ownership and validated before persistence (TipTap shape + link-href allowlist).
Covered by `tests/story/studio-actions.test.ts`, `mark-utils`, `tiptap` suites.

### Publish / unpublish (brief §2.5)
`published` round-trips end to end; unpublish returns the page to the friendly
state. **Headline is required to publish** (brief §5) — enforced in
`publishStoryAction`; drafts still save without one.

### Public story page (brief §2.2, §5)
`/s/[gtin]` renders published stories (headline, TipTap body — legacy
BlockComposer rows normalize on read — passport block, badge). Unpublished or
unknown GTINs render Coming Soon as a normal 200 with `robots: noindex`; no
404s, no leaked draft fields. The Coming Soon block is the SAME component the
studio preview renders (`components/story-page/ComingSoon.tsx`) so preview and
public output cannot drift.

### "Powered by Almsby" badge (brief §2.3)
Present on every published page; `href` comes from `env.appUrl` (app origin —
never the resolver domain, AGENTS.md rule 3).

### Passport fields from `Product` (brief §8)
Public page reuses the studio's `PassportSummary` — single source of truth for
gtin / origin / material / recyclable display, read from `Product`, not
duplicated onto `StoryPage`.

### Photo upload (brief §2.1)
The studio's Photos section: heading, helper copy, a count line ("N photos" /
"Uploading N photos…") that appears only once there is something to count, a
drag-and-drop dropzone, and thumbnail previews in a grid that fits **up to 4
columns** (2 on phones).

- **Client-side compression first** (`lib/story/clientCompress.ts`). A phone
  photo (8–20 MB) is downscaled to a 2560px long edge and re-encoded in the
  browser, so `MAX_PHOTO_BYTES` (5 MB) stays a strict server contract instead of
  a wall the maker hits. A file already under 4.5 MB passes through
  **byte-identical**; a re-encode that would grow the file is discarded; a decode
  timeout stops a corrupt file from spinning forever; any failure is logged and
  falls back to the original — server validation, never this module, is the
  boundary.
- **Server Action body limit raised to 6 MB** (`next.config.ts`). The framework
  default is 1 MB, which would have rejected a legitimate compressed photo with a
  framework error instead of our user-safe message.
- **Upload-on-select, persist-on-save.** The photo is written to R2 as soon as it
  is chosen (so the maker sees the real stored image, not a fake local preview),
  and the URL joins `StoryPage.photos` on the next Save/Publish — the same model
  as headline and body. Dirty tracking was extended to photos, plus a
  photo-specific "not saved yet" note.
- **Write-side URL gate** (`lib/story/photos.ts`). Only
  `https://{R2_PUBLIC_DOMAIN}/story-photos/…` URLs are storable; off-domain,
  scheme-trick (`javascript:`, `data:`, protocol-relative, `http:`) and
  non-string entries are refused and logged, with a 12-photo cap. The public page
  renders these as `<img src>`, so this is the same "refuse on write what the
  render path would otherwise neutralize" discipline as the TipTap link allowlist.
- **One shared `PhotoGallery`** renders the studio preview AND the public page in
  the same slot (directly under the headline), so preview parity is structural
  rather than a convention.
- **VERIFIED LIVE** (2026-09-24, dev bucket `almsby-story-photos-dev`, real
  credentials via `.env.local`): uploaded a real PNG → returned
  `https://pub-…r2.dev/story-photos/tmp-live-check/…-live-check.png` → `fetch`
  **200 `image/png`**. Bucket name, key shape, public domain and content type
  confirmed against real R2, not mocks. (One throwaway object now sits in the dev
  bucket — see the orphan-cleanup follow-up.)
- **Tests:** `tests/story/photos.test.ts` (URL gate, cap, duplicates, scheme
  tricks), `tests/story/client-compress.test.ts` (dimension math, passthrough,
  oversized-source refusal, decode-failure fallback), and photo cases added to
  `tests/story/studio-actions.test.ts` (photo persistence on save/publish, URL
  refusal, cap, upload-action session/ownership/no-file gates, error mapping).

#### Roles and captions — a photo now says what it SHOWS (migration `20260926120000`)
The concept design's facets, implemented as a bounded vocabulary rather than
free-text categories: **Materials** (raw components/fabrics before assembly),
**Process** (crafting/assembly in action), **Details** (textures, finishes,
hardware, stitching), **Makers** (artisans, founders, the workshop),
**In use** (the finished product worn, held, used). Each photo also takes an
optional caption (≤160 chars).

- `StoryPage.photos` is now `Json` holding `StoryPhoto[]`
  (`{ url, role?, caption? }`) instead of `String[]` of bare URLs. Migration
  converts legacy values to `{ url }` with NO role and NO caption —
  `normalizeStoryPhotos` reads that shape and the gallery renders **no badge** for
  it. Inventing a role for a photo whose subject we don't know would be a false
  claim on a consumer-facing page.
- Role and caption are both **optional by design**: a photo with no role still
  renders (badge-less), so uploading stays fast and the maker is never blocked by
  a taxonomy question. The uploader prompts for the role on every tile.
- Cover is **positional** — the first photo leads the story, and "Make cover"
  moves a photo to the front. No `isCover` flag that could fall out of sync with
  the array it describes.
- Alt text is now the MOST specific description available: the maker's caption →
  the role label → generic copy (`photoAltText`, unit-tested priority).
- Write path (`validateStoryPhotos`) is strict but **permissive in**: it accepts a
  bare URL string (a maker's tab kept open across a deploy sends the old shape)
  and upgrades it, so a deployment can't fail someone's save over a shape we can
  fix ourselves. Unknown roles and over-long captions are rejected with specific
  copy.
- Read path (`normalizeStoryPhotos`) never throws and never hides a maker's photo
  over a bad tag: an untrusted URL is dropped (logged), while a bad role or
  over-long caption keeps the photo with every field that DID validate.
- **VERIFIED LIVE** (2026-09-24, local Supabase Postgres): migration applied via
  `prisma migrate deploy`; column reads back `jsonb nullable=NO
  default='[]'::jsonb`, **0 rows are a non-array**, the one row that had photos
  survived the legacy conversion, and a structured write→read round-trip through
  the generated Prisma client + `normalizeStoryPhotos` returns the expected
  objects. Dev data was restored afterwards.
- **DEPLOY ORDER matters** (noted in the migration file): apply with the app code
  that reads objects. The previous app version expects bare strings — it would not
  render those rows correctly (it would put an object into `<img src>`), though it
  will not crash. Nothing is in production yet.

#### Studio badge now shows the role, not "Cover"
The uploader grid used to pin a static "Cover" pill on the first tile. It now
shows the photo's role label from the same `story.photoRoles.*` copy the public
gallery renders — chosen in the describe modal's dropdown — and no badge at all
when no role is chosen, exactly like the public page. The describe modal itself
opens on a batch's FIRST landing (not after the last one): the maker describes
early photos while late ones keep uploading behind the modal and append into
its list. Dismissing mid-batch is respected — the rest land quietly in the grid
— and the next batch still opens on its own first landing. Cover stays positional
(the first photo leads; "Make cover" reorders), shown by the hero treatment in
the preview and on the public page. The grid deliberately carries no second
"this one leads" marker, so the badge has one meaning: what the photo shows.

#### Preview fix — draft state is a notice, not a replacement
The studio's phone preview replaced its ENTIRE content with the coming-soon block
whenever the story was unpublished — which is every story, the whole time it is
being written. So the maker could not see the layout they were building; that is
the "preview doesn't work" report, and it was real.

The preview now always renders the draft layout (headline → cover → photo gallery
→ body) with a compact amber strip stating what shoppers currently see
(`previewDraftNotice`). `ComingSoon` remains the public page's real behavior; it
is simply no longer what the preview *becomes*.

#### Preview fix, part two — the report survived the first fix, and had two more causes

The "preview doesn't work" report was still open after the draft-notice change,
so it was chased in the browser rather than in the code. Two independent defects
were found; neither is visible by reading the component, which is why both shipped.

1. **CSP blocked every R2 image (the reason photos were blank anywhere).**
   `middleware.ts` sent `img-src 'self' data: blob:`, which forbids *every*
   external host — including the R2 bucket the photos are actually served from.
   The upload path succeeded, the stored URL was correct, the object existed and
   served `200 image/jpeg`, and the browser simply refused to request it. Every
   `<img>` pointing at R2 was affected on three surfaces (studio thumbnails, phone
   preview, public story page), so the symptom looked like a rendering/layout bug.
   The policy is now built in `lib/csp.ts` (pure, unit-tested) from
   `R2_PUBLIC_DOMAIN` plus the `https://*.r2.dev` wildcard, and the failure mode is
   documented there: this list must grow when a new origin appears, and forgetting
   fails *silently*.
   **Verified in Chrome (Playwright, real R2 object on the published story page):**
   with the fix — `img-src 'self' data: blob: https://*.r2.dev https://pub-…r2.dev`,
   0 CSP violations, image decoded (`naturalWidth` 992) and painted (624×390).
   Control run, forcing the header back to the pre-fix value on the same URL — 2
   violations naming that exact photo and the request blocked. Causation, not
   coincidence.
   **Owed at deploy:** confirm the production header actually lists the production
   bucket host. `middleware.ts` reads `R2_PUBLIC_DOMAIN` where it is *built*, so if
   that variable is absent from the build environment the header degrades to the
   r2.dev wildcard only — silently, which is the class of bug this whole section is
   about. One `curl -I` against staging closes it.
2. **The phone preview could not be shown on desktop at all.** The panels toggled
   with inline `style={{ display: … }}`, and an inline style outranks a media query
   — on desktop `activeTab` is permanently `"edit"` (the tab bar is hidden there),
   so `.previewPanel` stayed `display: none` with no control that could bring it
   back. Visibility is now CSS scoped to `max-width: 767px`, where the tabs exist,
   and the preview shows on desktop (see 3 for what the column count became). The
   same mobile block makes
   `.previewInner` static: it is `position: absolute` inside a panel that has no
   fixed height on mobile, and an absolute child of a zero-height box paints
   nothing — so even the mobile tab, when it did show the panel, showed an empty
   frame.
3. **The passport data no longer sat beside the editor.** Follow-on from (2): with
   the preview panel now visible on desktop, the studio was three columns
   (editor | 280px passport | 450px phone), which squeezed the writing surface to
   ~470px on a 1280px laptop and reflowed the passport on every panel toggle.
   The passport is now a block inside the editor's own scroll column, under the
   photos, and the studio is a clean two-pane layout again (write left, live
   phone right). Judgment call, confirmed with the product owner: passport data
   is authoring *reference* in the studio, so it belongs with what the maker is
   writing, not in a third rail. (The preview-vs-public parity gap below is
   unchanged by this: the phone frame still omits its own passport block.)
4. **The public story page rendered "Paragraph content goes here..."** Real bug,
   and not the one first suspected: `TipTapRenderer` substituted developer filler
   text for *empty* blocks — `"Paragraph content goes here..."` for an empty
   paragraph, `"Untitled Heading"` for an empty heading. TipTap stores an empty
   block as `{ "type": "paragraph" }` with no `content`, and an empty trailing
   paragraph is exactly what pressing Enter at the end of a story leaves behind,
   so a published page printed that filler as if the maker had written it.
   (The DB row for GTIN 10012345678902 is precisely that shape.) Now: empty
   headings render nothing, empty paragraphs render a preserved blank line, and
   the renderer never invents copy. Pinned by `tests/story/tiptap-renderer.test.tsx`.

   **Verified by A/B against the live dev server on the affected published page:**
   pre-fix markup contains 1 occurrence of the filler, post-fix 0 with the empty
   paragraph emitting `<p><br/></p>`; the fix was then restored and the working
   tree re-checked. Renderer-only change — `normalizeTipTapContent` and the write
   path are untouched, so no stored content was rewritten.

5. **Photo uploader, two usability reports (both reproduced in the browser).**
   a. **The caption field rendered with a dropdown arrow.** `story-studio.module.css`
      declared `.uploadCaption` twice — once inside the `composes: select` group,
      once with `composes: input`. A class may be composed from both, so the
      caption text input inherited the select's chevron `background-image` and
      `cursor: pointer`: a text field that looked like a dropdown.
      **A/B (Playwright, real stylesheet):** with `.uploadCaption` back in the
      select group the input computes `background-image: url("data:image/svg+xml,…")`
      and `cursor: pointer`; with the groups split, `none` / `text`. The role
      `<select>` keeps its chevron, so the fix is scoped, not a global change.
   b. **The two fields under every thumbnail were the wrong place to ask.** Role
      and caption sat under *every* tile — a two-field form repeated for each of
      up to 12 photos, whether or not the maker was uploading or editing. They are
      now asked once, in a "Describe your photos" panel that opens under the
      dropzone when an upload finishes (and again from a tile's "Edit details"),
      listing the batch's photos together. Tiles are a thumbnail plus two text
      actions ("Edit details", "Make cover"). Values still write into the same
      unsaved draft — the panel's exit only closes it, since the studio's Save is
      what persists — and its single label says which of the two things pressing
      it means right now: "Skip for now" while nothing has been filled in, "Done"
      once something has. Judgment call, confirmed with the product owner: a batch
      step under the dropzone, not a modal per photo.
      **Verified in Chrome (Playwright, 25 assertions, against a temporary
      harness route since the studio needs a session; harness deleted after):**
      no form control exists on the page until the panel opens; opening from tile 1
      prefills that photo's role/caption and moves focus to the first field; the
      blank photo offers "Skip for now" and the label flips to "Done" on typing;
      removing the photo the panel is showing takes it out of the panel too; no
      horizontal overflow at 390px (measured, documented). Screenshots taken of
      the tiles, the panel (blank and described) and the mobile width.
      **Not executed:** the panel opening *after a real upload* — that path needs
      an authenticated session and an R2 write, so it was read closely, not run.
      It is the same owed manual studio walkthrough listed under PENDING.
      New copy exists in both locales (`lint:i18n`: 303 keys in sync); the Spanish
      is a first draft and wants a human pass like the rest of the studio chrome.

6. **The describe step is a modal now — the first modal in this codebase**
   (`components/ui/Modal.tsx` + `modal.module.css`, built after the owner asked
   for the two fields to live in a modal rather than inline). Built on the native
   `<dialog>` element opened with `showModal()`, so the browser owns focus
   trapping, Escape, background inertness, top-layer rendering (this project has
   no z-index scale) and returning focus to the trigger — the same trade as
   keeping native `<select>` semantics and only restyling it. The component owns
   only the React/element sync, the body scroll lock, and one real `<button>` for
   backdrop dismissal (a click handler on the dialog itself failed
   `jsx-a11y/click-events-have-key-events` — the lint was right, that click had no
   keyboard path).

   **Two defects the browser check caught, both fixed:**
   a. A **closed** dialog painted a full-viewport scrim over the studio and
      swallowed every click on it. `display: flex` on the dialog is an author
      declaration, and an author declaration beats the UA sheet's
      `dialog:not([open]) { display: none }` regardless of specificity — so the
      overlay was live while the modal was shut. Caught by the Playwright run
      (the very first "Edit details" click timed out with "scrim intercepts
      pointer events"), fixed by restating `.dialog:not([open]) { display: none }`.
      Nothing about this is visible to `tsc`, lint, or review.
   b. The scrim reused the ✕'s "Close" label, so two controls announced the same
      name. It is now `aria-hidden` and out of the tab order: Escape and the ✕
      are the keyboard routes.
      **Verified in Chrome (Playwright, 34 assertions against a temporary harness
      route, deleted after):** closed dialog present but painting nothing; opening
      locks body scroll, focuses the first field, prefills role + caption and
      exposes the dialog's accessible name; the frame caps at 544px on desktop and
      366px at a 390px viewport with zero horizontal overflow; the scroll area
      excludes the header (measured with the list padded by cloned items — a real
      multi-photo batch needs a session, so the CSS contract is what got
      measured, not a fabricated batch); the background is inert (a programmatic
      focus on it is refused) and Tab off the last control can only reach browser
      chrome; a card click keeps it open; scrim, ✕ and Escape all close it and
      return focus to the "Edit details" trigger; scrolling is unlocked on close.
      Screenshots taken at both widths.
      **Not executed:** the modal opening *after a real multi-file upload* — the
      same owed manual studio walkthrough as before.

**Flake found on the way, named at last.** `tests/gs1/legacy-barcode.test.ts >
rasterized EAN-13 decodes back to the derived value via zxing` fails
intermittently with `Error: Test timed out in 5000ms.` (captured in a full-suite
run, 2026-09-29). Evidence: in isolation it takes 253–317ms (three runs); the
file's 12 tests total ~1.7s; it has now been seen to fail in 2 of ~11 full-suite
runs today, and always in the slow runs (suite test-time 27s vs 12s clean). Its
sibling decode suite documents this exact hazard — `barcode-decode.test.ts`
passes `}, 15_000)` with the comment that the 5s default "is too tight under
parallel workers" — while this one still runs on the 5s default.
**Not changed on purpose:** this file is the barcode-correctness gate
(AGENTS rule 2, HIGH-RISK — propose, done as proposed: the `it` now carries the same
`15_000` timeout and the same reasoning comment as its sibling decode suite
(`barcode-decode.test.ts`). The decode assertion itself is untouched. The
alternative (fewer parallel vitest workers) was not taken.

**Build note found on the way:** a bare local `npm run build` fails at
`/auth/confirm` because `lib/env.ts` refuses to bake a localhost Supabase URL into
a production build unless `CI` is set. That guard is correct and left alone —
`CI=true npm run build` is green — but it is not obvious, and the failure looks
like a broken app rather than a deliberate guard.


**Follow-ups, explicitly not blockers:** orphaned R2 objects when a maker uploads
then abandons or removes a photo (no delete path yet — an R2 lifecycle rule is the
fix); `next/image` optimization for R2-hosted images (3 `no-img-element` lint
warnings today, one of them the describe panel's thumbnail); ordering is append-only apart from "Make cover" (no
drag-to-reorder yet); the phone preview still omits the passport block that the
public page renders below the body (parity gap, deliberately left out of this
change); and JSON-LD could now carry `image` (Schema.org `Product.image`, built
from the photo URLs) — not added, because brief §6 fixes that field list.

**Owed and flagged rather than quietly skipped:** AGENTS' local migration practice
is `supabase db reset` before a push — it proves migrations apply *from scratch*,
not only incrementally. This change verified its migration by APPLYING it to the
local Supabase database instead, plus the live checks above; the from-scratch reset
is still owed before this branch merges.

### Crawler signals — canonical URL + Schema.org JSON-LD (brief §2.6, §6)
Published pages now emit `<link rel="canonical">` and Schema.org Product JSON-LD.

- **Canonical** (`lib/story/url.ts`): anchored to the **resolver host**, because
  that is where scans and shared barcode links land, and it is the domain that
  cannot move (AGENTS.md rule 3) while `NEXT_PUBLIC_APP_URL` may change freely.
  Unpublished pages emit none — they are already `robots: noindex`, and a
  canonical would advertise a URL that must not be indexed.
- **JSON-LD** (`lib/story/jsonLd.ts`): brief §6 fields exactly (name, brand,
  gtin14, countryOfOrigin, material). Unset Product fields are omitted, never
  emitted as null/"" — "no origin stated" is a different claim from "origin is
  empty". Escaping (`<` → `\u003c`) is proven against a `</script>` payload in
  `tests/story/json-ld.test.ts`, so the tag cannot be broken out of.
- Path shape is single-sourced (`storyPagePath`), shared by the canonical URL
  and the studio's "View live story" link.
- **Adjacent risk flagged, not changed** (HIGH-RISK zone, AGENTS rule 2):
  `app/01/[gtin]/route.ts` still spells its redirect target as the literal
  `/s/${gtin14}`. That is behaviorally identical to `storyPagePath()` today, and
  the resolver's decoupling from story-side modules is deliberate — but the same
  invariant is now described from two files, so a future change to the path
  shape must move BOTH or every scanned barcode lands on a 404. Decide when the
  resolver is next opened: either import the helper there, or add a test pinning
  the redirect target to `storyPagePath()`.

**FLAGGED — deliberate exception to AGENTS.md rule 3, needs your blessing on
the wording:** rule 3 scopes `NEXT_PUBLIC_RESOLVER_URL` to GS1 Digital Link
URIs. The canonical is not a Digital Link URI — it is the resolver *host*, used
to anchor content that is canonically served there. Approved in conversation
(2026-09-24) and implemented with the reasoning in code; the AGENTS rule text
has NOT been amended, so the file and the exception currently disagree on
paper. Suggested carve-out if you agree: "…or to construct canonical URLs for
content served on the resolver domain."

**Adjacent gap noted, deliberately not touched:** `app/layout.tsx` sets no
`metadataBase`. This page does not need one — its canonical is absolute — but
the first relative Open Graph image or relative alternate elsewhere will, and a
repo-wide `metadataBase` decision belongs with that change, not smuggled in
here.

**Manual verification still owed (founder):** the DoD asks for the Google Rich
Results Test. Expect it to report **no eligible rich results** — Google's
Product rich result requires `offers` (or `review`/`aggregateRating`), and a
passport page has no price. That is not a defect and not a reason to invent an
offer: brief §6 / architecture §6 Layer 1 is about *machine legibility* (AI
crawlers, agents), which is what the markup delivers. Record the actual tool
output before ticking that line.



**Decision: Option A — accept dynamic rendering for now** (founder, 2026-09-24).
This DoD line stays **OPEN, annotated — not checked**: the brief asks for ISR
caching and the route demonstrably does not cache. "Code-done" for the
invalidation wiring is true; "phase-done" for this item is not.

Rationale: at current scan volume a per-request render is invisible in latency
and cost, and dynamic rendering satisfies the DoD's underlying intent —
"page updates reflect after publish without a full rebuild" — trivially, with
zero stale-page risk (no stale window can exist when nothing is cached).

Evidence (local probes, 2026-09-24; root cause isolated 2026-12-09 with
`next build` + `next start` + `NEXT_PRIVATE_DEBUG_CACHE=1` + `curl -D -`):

- The route carries `revalidate = false`, and save/publish/unpublish call
  `revalidatePath` (both route-group spellings) after each committed write only.
- Probe: both spellings reach the cache layer as
  `_N_T_/(public)/s/[gtin]/page` and `_N_T_/s/[gtin]/page` tags — batched, no errors.
- BUT the route renders **dynamically per request**: `Cache-Control: private,
  no-cache, no-store`, zero cache events.
- **Confirmed: there are TWO independent gates, and both must be fixed.**
  1. `i18n/request.ts` calls `cookies()`; the root layout's `getLocale()` /
     `getMessages()` and every page's `getTranslations()` all funnel through it.
     Removing the cookie read flips `/` from `ƒ` to `○` — it is the dynamic gate
     for the whole app.
  2. A dynamic segment with no `generateStaticParams` gets no Route Cache entry.
     Adding one to `/s/[gtin]` produced `x-nextjs-cache: HIT` and
     `Cache-Control: s-maxage=31536000` for a listed GTIN, and `MISS` → `HIT`
     for an unlisted one (on-demand generation works).
  Fixing either alone leaves the route dynamic. The 2026-09-24 note that removing
  the cookie "changed nothing" measured the route before it had
  `generateStaticParams`; it was not evidence that cookie-locale was innocent.
  The never-adopted `setRequestLocale` is *not* a separate gate.

**Revisit trigger (when to do Option B):** scan volume makes the per-request
render visible in latency or cost, or custom-domain support lands (each domain
multiplies rendered scans).

**Option B recipe (mechanical when the trigger fires):**

1. Move locale into the URL — cookie-only locale can never be static.
   `localePrefix: 'as-needed'` keeps `/s/{gtin}` canonical in English and adds
   `/es/s/{gtin}`; next-intl then needs the `app/[locale]` restructure and
   `setRequestLocale` in layouts/pages, with `/01/[gtin]` and `/api` outside the
   prefix. (`setRequestLocale` alone, with the cookie still read in
   `getRequestConfig`, does not help.)
2. Add `generateStaticParams` to `/s/[gtin]`: return published GTINs, or `[]`
   for pure on-demand generation (avoids a build-time DB dependency).
3. Keep `revalidate = false` and the existing
   `revalidatePath("/s/[gtin]", "page")` — a route pattern with a dynamic
   segment requires the `type` argument, and the call sites already pass it.
4. Re-run the probe; expect `s-maxage=31536000` and `HIT`, then close this item.

The "public inputs only / no session reads" invariant on the page stays
regardless: a `cookies()`/`headers()`/`getCurrentUser()` call there would
re-dynamic it even after both gates are fixed.

## ❌ PENDING / NOT BUILT

- **Photo upload (brief §2.1).** Done — see the Photos section above; the R2
  bucket is confirmed working end to end against the dev bucket.
- **Physical scan of the live story page (brief §8 item 3).** Real printed Phase 1
  label → resolver → published page, in production. Manual/founder step; the code
  path exists but CI cannot claim it.
- **A full studio session on real data (headline + body + photos → publish →
  scan).** The R2 half is now proven live; the manual walkthrough that a maker can
  complete the whole flow without help is still owed (same class of manual step as
  the scan).

## Out of scope (unchanged)
Compliance dashboard (Phase 3), billing (Phase 4), translated story content
(English-only per brief, content fields kept translation-ready), page-builder
customization, TipTap schema expansion, and any change to `lib/gs1/*`, the
resolver route, or `verify.ts`.
