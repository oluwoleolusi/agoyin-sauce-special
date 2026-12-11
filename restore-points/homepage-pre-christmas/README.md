# Restore point: homepage-pre-christmas

The homepage as it was before the Christmas 2026 transformation (commit `4a1da47`).
This folder sits outside `src/`, so it is not compiled, bundled or deployed
(TypeScript includes only `src`, Vite builds only what the app imports, ESLint ignores it).

Second copy: the local git tag `homepage-pre-christmas` points at `4a1da47`, e.g.
`git show homepage-pre-christmas:src/pages/HomePage.tsx`.

## Files

| Backup file                            | Restores                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `HomePage.tsx`                         | `src/pages/HomePage.tsx`, the whole file (original hero + "Shop the kitchen")             |
| `index.html.hero-preload-snippet.html` | the `<script>` hero preload block in `index.html`                                         |
| `site-media.test.preload-snippet.ts`   | the "homepage hero preload" test in `supabase/tests/site-media.test.ts`                   |
| `RootLayout.CampaignStrip-snippet.tsx` | the old static campaign strip (only if wanted; it hides itself after the campaign anyway) |

The original hero photos (`public/images/home-hero-ewa-agoyin-*`) and every shared
component it uses were never removed, so nothing else needs restoring.

## Steps

1. `cp restore-points/homepage-pre-christmas/HomePage.tsx src/pages/HomePage.tsx`
2. In `index.html`, replace the hero preload `<script>` with the snippet file.
3. In `supabase/tests/site-media.test.ts`, put back `siteImages.heroMobile, siteImages.heroDesktop`
   in the homepage preload test (see the snippet file).
4. Optional, after Christmas: `HomeChristmasCollections` and `ChristmasBanner` in
   `src/pages/ChristmasPages.tsx` are then unused by the homepage (`ChristmasBanner` is still
   used by `/christmas-gifts`).
5. Check: `npx tsc -b`, `npx vitest run supabase/tests/site-media.test.ts`, view `/` in the browser.
