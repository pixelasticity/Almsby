-- Fixture for the A11y workflow only. Loaded into the throwaway Postgres
-- service container that CI starts for the axe scan, never into a real database.
--
-- Why it exists: /s/[gtin] is the page a scanned garment opens, so its
-- accessibility is the product's accessibility. Scanning it without a database
-- renders a 500 and the scan reports a missing <title> — an artefact, not a
-- finding. This row makes the page render as a shopper sees it: a published
-- story with a headline, TipTap body, and a populated passport summary.
--
-- Kept deliberately small and deterministic (fixed ids, fixed GTIN) so a failure
-- points at the page, not at fixture drift. Photos are omitted on purpose: the
-- read path only accepts URLs under the configured R2 host, and a fake remote
-- image would test the network rather than the markup.

INSERT INTO "Business" ("id", "name", "membershipStatus", "gtinSequenceLastUsed", "subscriptionTier", "createdAt")
VALUES ('a11y-fixture-business', 'Northfield Woolworks', 'active', 1, 'starter', now())
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Product" (
  "id", "businessId", "name", "brand", "category", "netContent",
  "countryOfOrigin", "materialComposition", "recyclable",
  "recyclingInstructions", "takebackProgram", "sourcingNotes",
  "status", "createdAt"
) VALUES (
  'a11y-fixture-product', 'a11y-fixture-business',
  'Merino Field Jacket', 'Northfield Woolworks', 'outerwear', '1 jacket',
  'Portugal', '100% merino wool, recycled polyester lining', true,
  'Remove buttons before recycling.', 'https://example.com/takeback',
  'Spun from a single flock in the Douro valley; woven 40km from the workshop.',
  'active', now()
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "GTIN" ("id", "productId", "gtinValue", "source", "createdAt")
VALUES ('a11y-fixture-gtin', 'a11y-fixture-product', '00012345678905', 'own_prefix', now())
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "StoryPage" ("id", "productId", "headline", "bodyContent", "photos", "published", "updatedAt")
VALUES (
  'a11y-fixture-story', 'a11y-fixture-product',
  'A jacket that outlives the season',
  '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Why merino"}]},{"type":"paragraph","content":[{"type":"text","text":"Spun from a single flock in the Douro valley, then woven forty kilometres from the workshop that cuts it."}]}]}'::jsonb,
  '[]'::jsonb,
  true,
  now()
)
ON CONFLICT ("id") DO NOTHING;
