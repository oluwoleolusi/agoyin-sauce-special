# Christmas 2026 campaign: kept for reuse

The Christmas 2026 campaign ended on 20 December 2026 and was removed from the
live site on 2026-12-19 (migration `20261219120000_end_christmas_campaign.sql`).
These files are kept for a future seasonal campaign. They are not compiled,
tested or routed (TypeScript, ESLint, Prettier and Vitest ignore
`restore-points/`).

| File | Was |
| --- | --- |
| `ChristmasPages.tsx` | `src/pages/` — the sale, gift and Kitchen Power landing pages |
| `christmas.ts`, `christmas.test.tsx` | `src/features/campaign/` — campaign dates and copy |
| `preview-campaign.ts` | `src/features/catalogue/` — preview-mode gift sets and offers |
| `christmas-campaign.test.ts` | `supabase/tests/` — database tests for the campaign migrations |

Still in the app: the artwork in `public/images/christmas-gifts/` and its
entries in `src/config/siteImages.ts`; the Santa-hat logo, which switches back
automatically on 11 January 2027, Lagos time (`src/components/Logo.tsx`); the
`campaign_offers` table (all offers switched off; its history is kept); and
`order_gift_details`, now used by the permanent Gift Service.

To reuse: restore the files to where they were, add routes in
`src/router.tsx`, and add a migration with new offers and pricing rules. Old
links (`/christmas-sale`, `/christmas-gifts`, `/christmas-kitchen-power`)
currently redirect to `/shop`.
