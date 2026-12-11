# Image and video asset manifest (Phase 1b)

**Updated:** 2026-12-05. The storefront now uses these assets (Phase 1b integration, see §7). Every file the site uses is named in `src/config/siteImages.ts`, and a test (`supabase/tests/site-media.test.ts`) checks that each one exists.

## Summary

|                         | Count                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Masters                 | 17 in `image-masters/` (15 images, 2 videos); Git-ignored, never modified                                                            |
| Web images              | **41** in `public/images/` (38 WebP photo variants, 1 JPEG link preview, 2 WebP video posters); plus 5 logo files in `public/brand/` |
| Web videos              | **2** in `public/videos/`                                                                                                            |
| Largest served image    | 298 KB (every image is under the 300 KB ceiling)                                                                                     |
| Missing generated asset | None                                                                                                                                 |

**Locations:**

- **Masters:** `image-masters/` at the project root. Excluded from Git by `.gitignore`; kept locally and backed up elsewhere. Checksums were identical before and after every processing run.
- **Served assets:** `public/images/` and `public/videos/`. These are meant to be committed.

## 1. Tooling

| Command                | Script                             | What it does                                                                                    |
| ---------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run media:images` | `scripts/media/optimise-images.js` | Rebuilds every image variant below from the masters. Crops and widths are listed in the script. |
| `npm run media:videos` | `scripts/media/prepare-videos.js`  | Copies, remuxes or re-encodes each video as needed (see §4) and extracts its poster.            |

**Dependencies:**

- **`sharp`** (dev dependency only) for images.
- **`ffmpeg` and `ffprobe`** for videos. They are not an npm dependency: install them on the PATH, or point the `FFMPEG` and `FFPROBE` environment variables at them.

Both scripts read `image-masters/` only and are safe to re-run. Re-running produces the same files.

**Image settings:**

- **Photographs:** WebP, quality 84, effort 6, Lanczos resize.
- **Size ceiling:** quality drops in steps of 2 (no lower than 76) only when a file would exceed 300 KB. Two files needed it: 82 and 80.
- **No upscaling:** the largest variant of each image is its master's own resolution.
- **Link-preview image:** JPEG (mozjpeg, quality 84), because WhatsApp and Facebook don't reliably show WebP.

## 2. Image masters

| Master                                  | Pixels    | Ratio  | Format |     Size | Intended use                                                                |
| --------------------------------------- | --------- | ------ | ------ | -------: | --------------------------------------------------------------------------- |
| `home-hero-ewa-agoyin-desktop-1280.jpg` | 1280×1024 | 5:4    | JPEG   |   378 KB | Homepage hero, desktop and tablet photo column                              |
| `home-hero-ewa-agoyin-mobile-1536.jpg`  | 1536×1024 | 3:2    | JPEG   |   498 KB | Homepage hero, mobile band under the header                                 |
| `about-lead-heritage.png`               | 1448×1086 | 4:3    | PNG    | 3,141 KB | About page, lead image                                                      |
| `about-craft-slow-fry.png`              | 1024×1536 | 2:3    | PNG    | 2,650 KB | About page, "how it is made" paragraph                                      |
| `about-street-food-culture.png`         | 1536×1024 | 3:2    | PNG    | 2,575 KB | About page, heritage paragraph                                              |
| `catering-bulk-service.png`             | 1536×1024 | 3:2    | PNG    | 2,513 KB | Wholesale page; homepage "Business & wholesale" card; Kitchen Power gallery |
| `ewa-agoyin-serving-topdown.png`        | 1254×1254 | 1:1    | PNG    | 3,385 KB | Serving image; placement decided at integration                             |
| `ingredients-flatlay.png`               | 1536×1024 | 3:2    | PNG    | 3,108 KB | Product page "Ingredients"; homepage brand and quality section              |
| `need-everyday-cooking.png`             | 1536×1024 | 3:2    | PNG    | 2,693 KB | Homepage "Shop by need": Everyday home cooking                              |
| `need-stock-up.png`                     | 1536×1024 | 3:2    | PNG    | 2,320 KB | Homepage "Shop by need": Bundles & stock-up (**see §6**)                    |
| `prepare-step-01-mash-beans.png`        | 1448×1086 | 4:3    | PNG    | 2,242 KB | Homepage "How to serve", step 1                                             |
| `prepare-step-02-heat-sauce.png`        | 1448×1086 | 4:3    | PNG    | 2,203 KB | Homepage "How to serve", step 2                                             |
| `prepare-step-03-serve-ewa-agoyin.png`  | 1448×1086 | 4:3    | PNG    | 2,855 KB | Homepage "How to serve", step 3                                             |
| `sauce-texture.png`                     | 1536×1024 | 3:2    | PNG    | 2,482 KB | Background band behind inner page headers (under a dark overlay)            |
| `social-share.png`                      | 1734×907  | 1.91:1 | PNG    | 2,388 KB | Link preview (`og:image`, `twitter:image`)                                  |

## 3. Image outputs (`public/images/`)

| Output                                          | Pixels    |   Size | Quality | From (crop)                        | Intended page usage                                                 |
| ----------------------------------------------- | --------- | -----: | ------- | ---------------------------------- | ------------------------------------------------------------------- |
| `home-hero-ewa-agoyin-desktop-640.webp`         | 640×512   |  64 KB | 84      | desktop master, full frame         | Hero, ≥768 px (`<picture>` desktop source)                          |
| `home-hero-ewa-agoyin-desktop-960.webp`         | 960×768   | 124 KB | 84      | 〃                                 | 〃                                                                  |
| `home-hero-ewa-agoyin-desktop-1280.webp`        | 1280×1024 | 194 KB | 84      | 〃                                 | 〃                                                                  |
| `home-hero-ewa-agoyin-mobile-800.webp`          | 800×533   |  82 KB | 84      | mobile master, full frame          | Hero, <768 px (mobile source)                                       |
| `home-hero-ewa-agoyin-mobile-1200.webp`         | 1200×800  | 164 KB | 84      | 〃                                 | 〃                                                                  |
| `home-hero-ewa-agoyin-mobile-1536.webp`         | 1536×1024 | 247 KB | 84      | 〃                                 | 〃                                                                  |
| `about-lead-heritage-desktop-1100.webp`         | 1100×550  | 212 KB | 84      | 2:1 crop, rows 210–934             | About lead, ≥640 px                                                 |
| `about-lead-heritage-desktop-1448.webp`         | 1448×724  | 292 KB | 82      | 〃                                 | 〃                                                                  |
| `about-lead-heritage-mobile-600.webp`           | 600×450   |  93 KB | 84      | full 4:3 frame                     | About lead, <640 px                                                 |
| `about-lead-heritage-mobile-900.webp`           | 900×675   | 189 KB | 84      | 〃                                 | 〃                                                                  |
| `about-craft-slow-fry-600.webp`                 | 600×750   | 124 KB | 84      | 4:5 crop, rows 80–1360             | About, craft paragraph                                              |
| `about-craft-slow-fry-900.webp`                 | 900×1125  | 232 KB | 84      | 〃                                 | 〃                                                                  |
| `about-street-food-culture-600.webp`            | 600×400   |  60 KB | 84      | full 3:2 frame                     | About, heritage paragraph                                           |
| `about-street-food-culture-1100.webp`           | 1100×733  | 149 KB | 84      | 〃                                 | 〃                                                                  |
| `catering-bulk-service-600.webp`                | 600×400   |  54 KB | 84      | full 3:2 frame                     | **Wholesale page**, primary image beside "How it will work"         |
| `catering-bulk-service-1100.webp`               | 1100×733  | 129 KB | 84      | 〃                                 | 〃                                                                  |
| `catering-bulk-service-card-480.webp`           | 480×360   |  42 KB | 84      | 4:3 centre crop                    | **Homepage** "Business & wholesale" card                            |
| `catering-bulk-service-card-800.webp`           | 800×600   |  90 KB | 84      | 〃                                 | 〃                                                                  |
| `catering-bulk-service-square-600.webp`         | 600×600   |  72 KB | 84      | 1:1 centre crop (columns 256–1280) | **Kitchen Power gallery**, secondary image                          |
| `catering-bulk-service-square-1024.webp`        | 1024×1024 | 146 KB | 84      | 〃                                 | 〃                                                                  |
| `ewa-agoyin-serving-topdown-600.webp`           | 600×600   | 124 KB | 84      | full 1:1 frame                     | Placement decided at integration                                    |
| `ewa-agoyin-serving-topdown-card-480.webp`      | 480×360   |  63 KB | 84      | 4:3 crop, rows 157–1097            | **Homepage** "Bundles & stock-up" card (instead of `need-stock-up`) |
| `ewa-agoyin-serving-topdown-card-800.webp`      | 800×600   | 162 KB | 84      | 〃                                 | 〃                                                                  |
| `ewa-agoyin-serving-topdown-1100.webp`          | 1100×1100 | 298 KB | 80      | 〃                                 | 〃                                                                  |
| `ingredients-flatlay-600.webp`                  | 600×400   |  68 KB | 84      | full 3:2 frame                     | Product page "Ingredients"; homepage brand section                  |
| `ingredients-flatlay-1100.webp`                 | 1100×733  | 210 KB | 84      | 〃                                 | 〃                                                                  |
| `need-everyday-cooking-480.webp`                | 480×360   |  50 KB | 84      | 4:3 centre crop                    | "Shop by need" card                                                 |
| `need-everyday-cooking-800.webp`                | 800×600   | 115 KB | 84      | 〃                                 | 〃                                                                  |
| `need-stock-up-480.webp`                        | 480×360   |  38 KB | 84      | 4:3 centre crop                    | "Shop by need" card (**hold, see §6**)                              |
| `need-stock-up-800.webp`                        | 800×600   |  87 KB | 84      | 〃                                 | 〃                                                                  |
| `prepare-step-01-mash-beans-600.webp`           | 600×450   |  47 KB | 84      | full 4:3 frame                     | "How to serve", step 1                                              |
| `prepare-step-01-mash-beans-1100.webp`          | 1100×825  | 100 KB | 84      | 〃                                 | 〃                                                                  |
| `prepare-step-02-heat-sauce-600.webp`           | 600×450   |  48 KB | 84      | full 4:3 frame                     | "How to serve", step 2                                              |
| `prepare-step-02-heat-sauce-1100.webp`          | 1100×825  | 119 KB | 84      | 〃                                 | 〃                                                                  |
| `prepare-step-03-serve-ewa-agoyin-600.webp`     | 600×450   |  79 KB | 84      | full 4:3 frame                     | "How to serve", step 3                                              |
| `prepare-step-03-serve-ewa-agoyin-1100.webp`    | 1100×825  | 213 KB | 84      | 〃                                 | 〃                                                                  |
| `sauce-texture-1200.webp`                       | 1200×400  | 118 KB | 84      | 3:1 crop, rows 256–768             | Inner page-header band                                              |
| `sauce-texture-1536.webp`                       | 1536×512  | 163 KB | 84      | 〃                                 | 〃                                                                  |
| `social-share-1200x630.jpg`                     | 1200×630  | 160 KB | 84 JPEG | full frame resized                 | `og:image` / `twitter:image`                                        |
| `ewa-agoyin-preparation-guide-poster.webp`      | 720×1280  |  87 KB | 82      | video frame at 48.3 s              | Poster for the preparation video (§4)                               |
| `agoyin-sauce-special-product-demo-poster.webp` | 720×1280  |  73 KB | 82      | video frame at 59.9 s              | Poster for the product demo video (§4)                              |

**Differences from the Phase 1b brief:**

- **Largest widths stop at the master's resolution** (no upscaling):

  | Image                     | Brief | Delivered |
  | ------------------------- | ----: | --------: |
  | Desktop hero              |  1600 |      1280 |
  | About lead                |  2176 |      1448 |
  | Sauce-texture band        |  2400 |      1536 |
  | Catering square (gallery) |  1100 |      1024 |

  These are still sharp at the measured display sizes.

- **About lead on mobile** uses the full 4:3 frame. A 4:5 crop would cut both pots in half.
- **The three preparation-step images** replace the single "How to serve" image (E2) in the brief.

### Christmas gift collection (`public/images/christmas-gifts/`, 2026-12-11)

AI-generated presentation images supplied and approved by the business. The original PNGs are kept locally in `local-assets/christmas-gifts/source/` (Git-ignored, outside `public/`, so never deployed) and are read by `scripts/media/optimise-images.js`; outputs are WebP, quality 84, never upscaled.

| Output base (`-{width}.webp`)         | Widths          | From                               | Used on                           |
| ------------------------------------- | --------------- | ---------------------------------- | --------------------------------- |
| `christmas-gift-baskets-hero-desktop` | 800, 1200, 1672 | `christmas-gifts-hero-desktop.png` | `/christmas-gifts` hero, ≥1024 px |
| `christmas-gift-baskets-hero-mobile`  | 600, 800, 1086  | `christmas-gifts-hero-mobile.png`  | `/christmas-gifts` hero, <1024 px |
| `gift-set-taste-of-home`              | 480, 800, 1200  | `gift-set-taste-of-home.png`       | Taste of Home Gift Set card       |
| `gift-set-10-minute-survival`         | 480, 800, 1200  | `gift-set-10-minute-survival.png`  | 10-Minute Survival Gift Set card  |
| `gift-set-complete-ewa-agoyin`        | 480, 800, 1200  | `gift-set-complete-ewa-agoyin.png` | Complete Ewa Agoyin Gift Set card |

`local-assets/christmas-gifts/archive/christmas-gift-collection-campaign-artwork.png` is the earlier campaign artwork with typography, kept unchanged for future use (local only, not deployed, not used on any page).

The gift-set photographs are also the products' catalogue images (`product_images`, migration `20261213220000_gift_set_images.sql`, the 800 px variant), so they appear in the cart, the checkout summary and, through `order_items.image_path`, on order confirmation, order history and admin order details.

## 4. Videos (`public/videos/`)

Both are vertical influencer videos, used with the owner's permission.

| Video                                   | Format                                                         | Dimensions      | Duration | Bitrate (total) | Original | Web file           | Change                         |
| --------------------------------------- | -------------------------------------------------------------- | --------------- | -------: | --------------: | -------: | ------------------ | ------------------------------ |
| `ewa-agoyin-preparation-guide.mp4`      | MP4; H.264 High, yuv420p, 30 fps; AAC (HE-AAC) stereo 44.1 kHz | 720×1280 (9:16) |   59.9 s |       1.74 Mbps |  12.4 MB | 12.4 MB, identical | **None.** Copied byte for byte |
| `agoyin-sauce-special-product-demo.mp4` | MP4; H.264 High, yuv420p, 30 fps; AAC (HE-AAC) stereo 44.1 kHz | 720×1280 (9:16) |   60.1 s |       1.70 Mbps |  12.2 MB | 12.2 MB, identical | **None.** Copied byte for byte |

**Why the videos were not re-encoded:**

- H.264 and AAC in MP4 play natively in every current browser on desktop, Android and iOS.
- The index (`moov` atom) is already at the start of each file, so playback starts after a small first download instead of the whole file.
- 720p at about 1.7 Mbps is a modest bitrate for 9:16 food footage. Re-encoding would cost visible quality to save a few megabytes.
- Nothing downloads until the visitor presses play (below), so file size affects only people who choose to watch.

**Posters** are full-size (720×1280) WebP frames, so the player keeps the same shape before and after playback starts. Both videos have captions burned into almost every frame.

- **Product-demo poster:** the final frame (59.9 s), which shows the finished bowl with no caption.
- **Preparation-guide poster:** the frame at 48.3 s, which carries the short fragment "everyone should".

### Loading and presentation (as built: `src/components/VideoPlayer.tsx`)

- **Click-to-play.** Render a `<button>` containing the poster (`<img loading="lazy" decoding="async">` with width and height set) and a play icon. Give it an accessible name, for example "Play video: how to prepare Ewa Agoyin (1 minute)". **Only on click** swap in the player:

  ```html
  <video
    controls
    playsinline
    autoplay
    preload="none"
    width="720"
    height="1280"
    poster="/images/ewa-agoyin-preparation-guide-poster.webp"
  >
    <source src="/videos/ewa-agoyin-preparation-guide.mp4" type="video/mp4" />
  </video>
  ```

  **As built,** the player has no `autoplay` attribute. The click handler mounts it synchronously and calls `play()` inside the click, which mobile browsers (iOS included) accept with sound.

  No video bytes are requested before the click, and the poster itself is lazy. Checked in a real browser: 0 video requests before the click, 1 after it, and playback starts.

- **Native controls.** The current design has no custom player. `playsinline` keeps iOS from forcing full screen.
- **No autoplay on page load, no preloading, no looping.**
- **Fallback:** on the video's `error` event, keep the poster and show a short message, "This video couldn't load", with a direct link to the MP4. Browsers that can't play MP4 show the text inside `<video>`.
- **Size:**
  - keep the 9:16 shape (`aspect-[9/16]`);
  - cap it at about 360–400 px wide on desktop, so it never takes over the viewport;
  - on phones, use full column width up to about 70% of the screen height.
- **Accessibility:** speech is captioned in the picture; no separate caption track exists. Keep the step list as real text beside the video, as the page already does.

### Placement

- **`ewa-agoyin-preparation-guide.mp4`:** homepage **"How to serve"**, as agreed. It shows the full routine with the jar: cook beans, heat oil, add sauce and protein, serve.
- **`agoyin-sauce-special-product-demo.mp4`:** the **Ewa Agoyin Sauce 800g product page**, inside the existing **"How to prepare"** section (`ProductPage.tsx`, rendered for products with preparation text).
  - It shows the 800g jar being used, which is exactly what someone deciding to buy that product wants to see.
  - It doesn't compete with the homepage video.
  - No new section is needed.

## 5. Deferred: updated product photographs

The owner will supply updated product photographs later. They are recorded as a **pre-deployment task** in LAUNCH_CHECKLIST.md. They are not missing assets and do not block Phase 1b development. The existing product photos and their implementation are unchanged.

## 6. Needing attention before use

| Asset                                         | Issue                                                                                                                                                             | Recommendation                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ewa-agoyin-preparation-guide.mp4`            | **A phone number is burned into the last ~15 seconds:** "+234 903 476 9746". The site's business number is +234 907 951 7387 (`src/config/business.ts`).          | Confirm the number is yours and current. If not, trim the video before about 45 s, or cover the number (needs a re-encode). |
| `need-stock-up` (**not used by the site**)    | **Generated branded packaging:** "800**ml**" on the jar labels (the product is 800g), an invented "AGOYIN OIL" label, and a redrawn logo with a different figure. | Don't publish as is. Retouch to plain unlabelled jars, or use real packaging photography.                                   |
| `home-hero-ewa-agoyin` (both)                 | Technically the weakest of the set: looks like a phone photo, with visible sharpening and noise at full size. The desktop master is only 1280 px.                 | Fine at display size. Use a higher-resolution original if one exists.                                                       |
| `about-lead-heritage`, `about-craft-slow-fry` | The sauce reads as bright, jammy red, lighter than authentic dark Agoyin sauce.                                                                                   | Acceptable as illustrative; a slight darkening grade would match the other images.                                          |
| `about-street-food-culture`                   | Background diners have visible (generated) faces.                                                                                                                 | Acceptable as illustrative; owner's call.                                                                                   |
| `social-share`                                | Tagline baked in: "Authentic Nigerian flavours for home, business & beyond".                                                                                      | Confirm the wording.                                                                                                        |
| Video content                                 | Both videos add proteins (eggs, fish, sausages) and refer to "details in the caption" (social-media phrasing).                                                    | Fine for influencer content. Each video has its own description beside it, and the homepage one links to the 800g jar.      |

## 7. Where each asset is used (Phase 1b integration, 2026-12-05)

| Page and section                         | Assets                                                                                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage hero                            | `home-hero-ewa-agoyin-mobile-*` (under 1024 px), `home-hero-ewa-agoyin-desktop-*` (from 1024 px). Preloaded on `/` only, by a small inline script in `index.html` |
| Homepage "Shop by need"                  | `need-everyday-cooking-*`, `ewa-agoyin-serving-topdown-card-*`, `catering-bulk-service-card-*`                                                                    |
| Homepage "How to serve"                  | `ewa-agoyin-preparation-guide.mp4` and poster; `prepare-step-01/02/03-*` ("From pot to plate")                                                                    |
| Product page, 800g sauce                 | `agoyin-sauce-special-product-demo.mp4` and poster, in "How to prepare"                                                                                           |
| Product page, sauce products and bundles | `ingredients-flatlay-*`, in "Ingredients"                                                                                                                         |
| Product page, Kitchen Power              | `catering-bulk-service-square-*`, as the second gallery image (thumbnails switch between them)                                                                    |
| About                                    | `about-lead-heritage-desktop-*` / `-mobile-*` (from / under 640 px), `about-craft-slow-fry-*`, `about-street-food-culture-*`                                      |
| Wholesale                                | `catering-bulk-service-*`, beside "How it will work"                                                                                                              |
| Header logo                              | `brand/logo-96.png`, `brand/logo-144.png` (7 KB and 12 KB, replacing the 949 KB master in the header)                                                             |
| Favicons                                 | `brand/favicon-32.png`, `brand/favicon-16.png`, `brand/apple-touch-icon.png` (180×180 on Warm Ivory)                                                              |
| Link previews                            | `social-share-1200x630.jpg` as `og:image` and `twitter:image`. The absolute URL is filled from `VITE_APP_BASE_URL` at build; without it, the tags are left out    |

**Generated but not used yet:**

- `need-stock-up-*` (on hold, see §6);
- `ewa-agoyin-serving-topdown-600/1100`;
- `sauce-texture-*`. The optional page-header band wasn't applied, to avoid restyling every page header.
