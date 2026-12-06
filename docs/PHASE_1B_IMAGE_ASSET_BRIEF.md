# Phase 1b image and visual direction brief

**Revision 2:** 2026-12-02. Replaces the 2026-11-30 audit. Planning only: no image has been generated, replaced or wired into the site, and no code has changed.
**Scope:** customer-facing pages as built at commit `7a586e7`, measured against MASTER_PLAN §2 (brand and photography direction), §9.3–9.4 (homepage and product page) and §16 Phase 1b.

**Ground rules:**

- **Existing product photographs are kept** and edited (§7). No replacement product photographs are generated.
- Every new image is tied to a real page section.
- **Performance targets:** Lighthouse mobile 90+; no image over **300 KB** as served.

---

## 1. Summary

|                                                 | Count                                                 |
| ----------------------------------------------- | ----------------------------------------------------- |
| **New images to generate**                      | **14**                                                |
| of which Essential                              | 4                                                     |
| of which Important                              | 7                                                     |
| of which Optional                               | 3                                                     |
| New images that can be generated now            | **14 (all)**                                          |
| Existing product photographs to edit            | 8                                                     |
| Derived assets (resized from existing files)    | favicon set, header logo, product-photo WebP versions |
| Information still blocking any image generation | None                                                  |

### All new images

| ID  | File base                    | Page and section                                                   | Master → crops                | Priority  |
| --- | ---------------------------- | ------------------------------------------------------------------ | ----------------------------- | --------- |
| E1  | `home-hero-ewa-agoyin`       | Homepage hero, photo column (replaces the red text block)          | 3:2 → desktop 5:4, mobile 3:2 | Essential |
| E2  | `home-how-to-serve`          | Homepage "How to serve"                                            | 3:2 → 4:3                     | Essential |
| E3  | `product-serving-ewa-agoyin` | Product gallery, 2nd image: 800g, 3-jar, Kitchen Power, 3 bundles  | 1:1                           | Essential |
| E4  | `about-lead-heritage`        | About page, lead image under the page header                       | 3:2 → desktop 2:1, mobile 4:5 | Essential |
| I1  | `ingredients-flatlay`        | Product page "Ingredients"; homepage brand and quality section     | 3:2                           | Important |
| I2  | `catering-bulk-service`      | Wholesale page; Kitchen Power gallery; "Business & wholesale" card | 3:2 → 1:1, 4:3                | Important |
| I3  | `product-spicy-oil-in-use`   | Spicy oil gallery, 2nd image; Taste of Home gallery, 3rd           | 1:1                           | Important |
| I4  | `product-cooked-beans`       | Beans gallery, 2nd image; Survival Bundle gallery, 3rd             | 1:1                           | Important |
| I5  | `social-share`               | Link preview (`og:image`, `twitter:image`): WhatsApp, Facebook, X  | 3:2 → 1.91:1 (1200×630)       | Important |
| I6  | `about-craft-slow-fry`       | About page, beside "How it is made" paragraph                      | 2:3 → 4:5                     | Important |
| I7  | `about-street-food-culture`  | About page, beside the heritage paragraph                          | 3:2                           | Important |
| O1  | `need-everyday-cooking`      | Homepage "Shop by need": "Everyday home cooking" card              | 3:2 → 4:3                     | Optional  |
| O2  | `need-stock-up`              | Homepage "Shop by need": "Bundles & stock-up" card                 | 3:2 → 4:3                     | Optional  |
| O3  | `sauce-texture`              | Subtle band behind inner page headers (FAQ, Delivery, Contact)     | 3:2 → 3:1                     | Optional  |

File names are bases. Each served file gets a crop and width suffix, for example `home-hero-ewa-agoyin-desktop-1200.webp` (§6). Served files go in `public/images/`; generator masters are kept outside `public/` so they are never deployed.

**Changes from revision 1:** the full-width hero option is dropped, because §4 settles the hero direction. The About page now has three images instead of one held-back image. Two "Shop by need" images replace the single optional card image. The decisions table is replaced by the confirmed decisions in §2.

---

## 2. Confirmed decisions (owner, 2026-12-02)

These are settled and are not to be re-asked.

| Topic                | Decision                                                                                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ginger               | **An ingredient of the sauce.** It may appear in ingredient imagery and stays in the product-photo props.                                                                                                                                                                          |
| Net weight           | **800g**, confirmed.                                                                                                                                                                                                                                                               |
| Beans                | Imagery stays **neutral**; no specific variety is identified.                                                                                                                                                                                                                      |
| Jars and bottles     | **Allowed** where they make visual sense. Never fabricated brand names, logos, illegible labels or misleading packaging: generated containers are plain and unlabelled. Real branded packaging appears only through the edited product photos or by compositing them in an editor. |
| AI-generated imagery | **Approved** for illustrative food and lifestyle use. Generated kitchens, premises, staff or people are never presented as the business's own.                                                                                                                                     |
| Favicon              | The **existing logo mark** is approved as the favicon.                                                                                                                                                                                                                             |
| About page           | Evocative, illustrative food, ingredient, preparation and cultural imagery. No invented business history, no founder or staff portraits, nothing presented as the actual premises.                                                                                                 |
| Brand palette        | Finalised in §3.                                                                                                                                                                                                                                                                   |
| Hero direction       | Settled in §4.                                                                                                                                                                                                                                                                     |

**Follow-up for Phase 1b copy (not an image task):** the published sauce ingredient line reads "chilli peppers, palm oil, onions, salt and seasoning". Since ginger is confirmed, name it in that line so the ingredient image (I1) and the text agree.

---

## 3. Final brand palette

**Basis:**

- MASTER_PLAN §2.1 sets tomato red, white and black as the working palette.
- The site's working tokens already darken the red to `#D32F2F`. The brief's `#E53935` gives only about 4.2:1 against white text, which fails WCAG AA for normal-size text.
- **The logo is not red.** It is gold (sampled `#F2BE13`), butter cream (`#FAF8C2`) and cocoa brown (`#7D512C`), inside a black ring. The supporting colours below are taken from it, so the logo sits naturally on the site instead of clashing with the red.
- The food supplies a deep red-brown sauce and palm-oil orange. The neutrals stay warm so photography reads as natural.

### Palette

| Role                                  | Name          | HEX       | Token (`src/index.css`)  | Use                                                                         |
| ------------------------------------- | ------------- | --------- | ------------------------ | --------------------------------------------------------------------------- |
| **Primary**                           | Tomato Red    | `#D32F2F` | `brand` (unchanged)      | Primary buttons, links, italic headline accent, hero fact bar, focus ring   |
| Primary, pressed or hover             | Deep Tomato   | `#B3261E` | `brand-deep` (unchanged) | Hover and pressed states, error text                                        |
| Primary tint                          | Tomato Mist   | `#FDECEA` | `brand-tint` (unchanged) | Notices, selected states                                                    |
| **Principal light background**        | Warm Ivory    | `#FAF6F0` | `cream` (unchanged)      | Page sections, hero background                                              |
| Surface                               | White         | `#FFFFFF` | `surface` (unchanged)    | Cards, header, forms                                                        |
| Neutral                               | Stone         | `#EDE5DA` | `stone` (unchanged)      | Borders, dividers, quiet panels                                             |
| Neutral                               | Sand          | `#D8CCBC` | `sand` (unchanged)       | Stronger borders, image placeholders                                        |
| **Contrast and headings**             | Deep Charcoal | `#1A1714` | `ink` (was `#000000`)    | Headings, dark sections ("Shop by need"), footer, dark buttons              |
| Body text                             | Charcoal Soft | `#2B2724` | `ink-soft` (unchanged)   | Body copy                                                                   |
| Secondary text                        | Warm Grey     | `#615A53` | `ink-muted` (unchanged)  | Captions, helper text                                                       |
| **Supporting accent** (from the logo) | Agoyin Gold   | `#E9B22A` | new `gold`               | Small highlights only: badges, star or divider marks, accents on dark bands |
| **Supporting accent** (from the logo) | Cocoa         | `#6B4532` | new `cocoa`              | Secondary dark accent, warm text on gold, image grading reference           |
| Status                                | Success       | `#2E7D32` | `success` (unchanged)    | Order status                                                                |
| Status                                | Warning       | `#8A5A00` | `warning` (unchanged)    | Order status                                                                |

**Why these choices:**

- **Deep Charcoal instead of pure black.** It is a warm near-black, which sits better beside food photography and the cocoa tones of the logo. It still gives about 17.8:1 against white and 16.6:1 against ivory.
- **Red is kept to one job: action and emphasis.** Large red areas compete with the food (the current red hero block is the clearest example). In photographs, red appears only through one prop.
- **Gold is decoration only, never text on a light background.** It gives about 1.9:1 against white, so it fails contrast there. On charcoal it passes (about 9:1).
- **Cocoa keeps the logo's warmth available.** It gives about 7.7:1 on ivory and 8.3:1 with white text.

**Contrast checks** (WCAG 2.1, all pass AA for normal text unless noted):

| Pair                         | Ratio                     |
| ---------------------------- | ------------------------- |
| White on Tomato Red          | 5.0:1                     |
| Tomato Red on Warm Ivory     | 4.6:1                     |
| White on Deep Tomato         | 6.5:1                     |
| Deep Charcoal on Warm Ivory  | 16.6:1                    |
| White on Deep Charcoal       | 17.8:1                    |
| Agoyin Gold on Deep Charcoal | ≈9:1                      |
| Agoyin Gold on White         | 1.9:1 ✗ (decoration only) |

**Implementation note:** the only token value that changes is `ink`, and two tokens are added (`gold`, `cocoa`). This is applied during Phase 1b implementation, not in this task.

---

## 4. Homepage hero: review and new direction

### 4.1 What is wrong today (measured)

Measured with headless Edge on the current build. "Viewport" is the visible page area after browser chrome.

| Viewport                             | Hero height | Headline top | Buttons end | Hero ends | Fully visible?                                        |
| ------------------------------------ | ----------- | ------------ | ----------- | --------- | ----------------------------------------------------- |
| 1366×657 (1366×768 laptop)           | 801 px      | 320 px       | 675 px      | 882 px    | **No.** Buttons below the fold; red block cut in half |
| 1536×730 (1920×1080 at 125% scaling) | 801 px      | 320 px       | 675 px      | 882 px    | **No.** Red block cut off                             |
| 1920×969 (desktop)                   | 801 px      | 320 px       | 675 px      | 882 px    | Just                                                  |
| 390×664 (phone)                      | 1,003 px    | 153 px       | 524 px      | 1,068 px  | Text yes; then a full-screen empty red block          |

**Problems:**

- **Too tall.** The section uses `lg:py-24` (96 px top and bottom) around a 4:5 block about 609 px tall. The headline starts 239 px below the header.
- **The red block carries no information.** It repeats the words "Ewa Agoyin" and the ingredient line, with a large empty middle. It is the strongest colour on the page but says nothing a customer needs.
- **No food.** The first screen of a food brand shows no food.
- **Mobile is only the desktop stacked.** On a phone the red block fills a whole screen below the buttons.

### 4.2 Recommended direction: photo-led split hero with a tomato-red fact bar

Keep a split layout, but replace the rounded red card with a large photograph that bleeds to the right edge of the screen. Red moves into a slim fact bar across the bottom of the photo, where it carries useful information. This is stronger than a full-width photo with text over it: the headline and buttons stay on calm ivory, so they are always readable, and the photo is never darkened by an overlay.

**Desktop (1024 px and wider)**

- **Height:** fills the first screen and stops at a sensible maximum. Section height ≈ `clamp(500px, 100svh − header, 720px)`. At 1366×657 the hero is 576 px and ends exactly at the fold.
- **Grid:** the text column takes the left ≈46% of the page container. The photo column runs from the middle of the screen to the **right viewport edge**, full hero height. Rounded corners on the left side only (`2rem`), square on the right where it meets the edge. No drop shadow.
- **Photo:** E1, `object-cover`. The column is between 1:1 and about 1.3:1 at common sizes (640×639 at 1280; 683×576 at 1366; 768×649 at 1536; 960×720 at 1920), so the image is a **5:4** crop with the subject safely central.
- **Tomato-red fact bar:** a 56 px band in `#D32F2F` across the bottom of the photo, with three short facts in white, separated by thin dots. Suggested: "Ready in about a minute · Lagos doorstep delivery · Waybill to other states". Real text, never baked into the image.
- **Typography and spacing:**
  - Padding about 48 px top and bottom (down from 96).
  - Eyebrow "Authentic African cuisine", 12 px, tracked, Tomato Red.
  - Headline in Fraunces, ≈`clamp(2.5rem, 4.2vw, 3.5rem)`, leading 1.02, at most three lines. Keep "ready when you are." in red italic.
  - Intro paragraph at 18 px, at most two lines (about 60 characters per line).
  - Buttons: primary "Shop now" in Tomato Red, secondary "Order sauce by the litre" as a charcoal outline.
  - A small reassurance line under the buttons in Warm Grey ("Pay online or on delivery in Lagos").
- **Vertical balance:** the text block is centred in the hero. Everything above fits in about 420 px, so it fits the 500 px minimum.

**Tablet (768–1023 px)**

- Same split at about 50/50, hero about 560 px tall.
- The headline steps down to about 2.5rem.
- The fact bar shows two facts.

**Mobile (under 768 px): a deliberate stacked composition**

- **The photo comes first:** a full-bleed **3:2** band directly under the header (390×260 on a typical phone), with no top padding. Food is the first thing seen.
- **The fact bar is a 32 px red strip** laid over the bottom edge of the photo, showing one fact ("Ready in about a minute").
- **The text follows** on ivory, with 16 px gutters:
  - eyebrow;
  - headline at about 2.25rem;
  - a one-sentence intro;
  - **full-width stacked buttons**, primary first.
- **Target:** at 390×664 the photo, headline and primary button are all visible without scrolling (about 620 px in total). The secondary button may sit just below.

**What it replaces:** only the hero section of `HomePage.tsx` changes. The rest of the homepage is not redesigned in this step.

**Dimensions that depend on this layout** (recheck if it changes):

- the desktop photo column width (half the viewport) and its 500–720 px height range, which set the 5:4 crop and the 1600 px served width;
- the mobile 3:2 band;
- the 56 px and 32 px fact bars, which set the "keep clear" zone at the bottom of E1.

---

## 5. Global style guide for every generated image

Paste this before the first prompt in a ChatGPT session, or append "Follow the style rules above" to each prompt. It follows MASTER_PLAN §2.1: realistic premium food photography, natural light, appetising texture, uncluttered, editorial, authentic cultural context.

**Look and feel**

- Photorealistic editorial food photography, as if shot on a full-frame camera with a 50–100 mm lens. Moderate depth of field.
- **Light:** soft natural daylight from a side window, gentle shadows, warm but not orange. No flash, no neon, no heavy dark "moody" grading.
- **Palette** (matches §3):
  - surfaces in warm ivory, stone, sand, light natural wood or matte plaster;
  - **one** accent prop at most, in tomato red (a cloth, an enamel rim) or logo gold (a brass or yellow-enamel bowl);
  - the food supplies the deep red-brown sauce and palm-oil orange;
  - black only in shadows, cast-iron pans or one matte dark plate.
- **Props:** few and real. Enamel or ceramic plates, wooden or metal spoons, folded cotton cloth, wooden boards, plain unlabelled glass jars or jugs. One focal dish per image.

**How Ewa Agoyin must look** (accuracy matters to Nigerian customers)

- **Beans (ewa):** cooked until very soft and partly mashed, pale beige to light brown, creamy. Not whole firm beans, baked beans or soup. No identifiable variety.
- **Agoyin sauce:**
  - very dark red-brown to almost black, made of fried ground pepper and onions;
  - a clear sheen of palm oil, with a little orange-red oil pooling at the edges;
  - small visible fried bits;
  - spooned on top of or beside the beans, never stirred in.
- **Companions:** soft white Nigerian bread ("agege bread"); optionally fried ripe plantain (dodo).
- **Ingredients:** chilli peppers, palm oil, onions, ginger, salt. "Seasoning" is not depicted.

**Always avoid**

- **Text:** lettering, logos, brand names, labels, signage or watermarks. Generators garble text, and the logo is never altered.
- **Fabricated packaging:** any jar, bottle or bag must be plain and unlabelled, with no printed label, sticker or brand.
- **Wrong ingredients:** garlic, tomatoes, crayfish, stock cubes, meat, chicken, fish or eggs (chicken is explicitly not an ingredient, MASTER_PLAN §3.2).
- **Claims:** no health symbols, nutrition panels, awards, certificates or regulatory marks.
- **Faces.** Hands and forearms are welcome: varied brown skin tones, short neat nails, no dominant jewellery. Distant figures in the culture image (I7) are soft-focus and unidentifiable.
- **Style:** no cartoon, illustration or 3D-render look, no busy patterned cloths, no clutter.
- **Implied business documentation:** no branded aprons, shop signs, factory lines, or scenes that look like the company's own premises or team.

**Generator practicalities**

- ChatGPT image generation currently outputs 1024×1024, 1536×1024 (3:2) and 1024×1536 (2:3). These sizes can change.
- Generate in the shape named for each image, then crop as described. Each spec gives a **safe area** that must hold the subject so every crop works.
- Where a served size exceeds the native output, upscale with a quality upscaler (at most 1.6×), then sharpen lightly.

---

## 6. Technical requirements

**Formats**

- **Served images:** WebP, quality 75–80. AVIF is optional.
- **`og:image`:** JPEG, because WebP is not reliably shown in WhatsApp and Facebook previews.
- **Transparency:** not used in any photograph. Only the logo derivatives and favicons use PNG with alpha.
- **Masters:** keep the original generator PNGs and the original product photos unchanged, outside `public/`.

**Image containers and served sizes** (measured from the code; CSS pixels; images cover 2× screens)

Page container: `max-w-6xl`, 16/24/32 px gutters, content at most 1088 px. Breakpoints: `sm` 640, `md` 768, `lg` 1024.

| Container                                 | Display size                                                                               | Served widths (`srcset`) | Target per file              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------ | ---------------------------- |
| Hero photo, desktop 5:4 (proposed, §4)    | 640–960 wide × 500–720 tall                                                                | 800, 1200, 1600          | ≤ 90 / 170 / 260 KB          |
| Hero photo, mobile 3:2 (proposed, §4)     | full width under 768 (≈390×260 typical, up to 767×511)                                     | 800, 1200, 1536          | ≤ 80 / 150 / 220 KB          |
| Section image 4:3 or 3:2 (E2, I1, I2, I7) | ≈524 wide from 1024 (half of the container); full width below                              | 600, 1100                | ≤ 70 / 180 KB                |
| About lead, desktop 2:1 (E4)              | up to 1088×544                                                                             | 1100, 1600, 2176         | ≤ 110 / 190 / 280 KB         |
| About lead, mobile 4:5 (E4)               | ≈358×448 (full width under 640)                                                            | 600, 900                 | ≤ 70 / 130 KB                |
| About portrait 4:5 (I6)                   | ≈420 wide beside text from 768; full width below                                           | 600, 900                 | ≤ 70 / 130 KB                |
| Product gallery 1:1 (E3, I2 crop, I3, I4) | `ProductPage.tsx`, `aspect-square`: 358 on phones, ≈524 from 1024                          | 600, 1100                | ≤ 70 / 160 KB                |
| "Shop by need" card 4:3 (O1, O2, I2 crop) | `md:grid-cols-3`: ≈349 wide from 1024, ≈224 at 768, full width (≈358) on phones            | 480, 800                 | ≤ 50 / 110 KB                |
| Page-header band 3:1 (O3)                 | full viewport width × ≈200–260                                                             | 1200, 2400               | ≤ 60 / 120 KB                |
| Product card 4:5 (edited product photos)  | `ProductCard.tsx`, `aspect-[4/5]`: 358×448 phone, ≈475×594 at 640–1023, ≈347×433 from 1024 | 480, 960                 | ≤ 45 / 120 KB                |
| Cart thumbnail                            | 80–96 px square                                                                            | 192                      | ≤ 15 KB                      |
| `og:image` (I5)                           | 1200×630                                                                                   | one file                 | ≤ 200 KB (JPEG)              |
| Header logo                               | `Logo.tsx`, `h-10 sm:h-12` (40–48 px)                                                      | 96 and 144 px tall       | ≤ 15 KB (PNG or WebP, alpha) |

**Favicon set** (resized from the approved `public/brand/logo.png`; not generated)

- `favicon-32.png` and `favicon-16.png` (or one `favicon.ico` with both sizes), transparent;
- `apple-touch-icon.png`, 180×180, logo on a Warm Ivory `#FAF6F0` square, because iOS ignores transparency;
- `icon-192.png` and `icon-512.png` only if a web manifest is added.
- The full mark is approved at all sizes; detail will soften at 16 px, which is accepted.

**Header logo:** `logo-96.png` and `logo-144.png` (or WebP with alpha), resized from the 949 KB master. The master stays as it is.

**Implementation notes for Phase 1b**

- Always set `width` and `height` (or the aspect ratio) to avoid layout shift.
- The hero image uses `loading="eager"` and `fetchpriority="high"`, with `<picture>` art direction: the 3:2 file below 768 px, the 5:4 file above. Everything else is lazy-loaded, as today.
- `sizes` follows the containers above, for example `(min-width:1024px) 50vw, 100vw` for the hero.

**Reuse rules**

- The same image may appear on **different pages** (for example I2 on the Wholesale page and in the Kitchen Power gallery).
- An image never appears twice on one page, and the hero (E1) is not reused elsewhere on the homepage.

---

## 7. Existing product photographs: required edits

These photos are kept and **edited, not replaced**. Some show signs of AI generation: a small four-point sparkle mark in the bottom-right corner, consistent with Google Gemini's visible watermark, and small label text that can't be read.

**Edits common to all eight**

1. **Harmonise backgrounds and grading.** Today they mix white, grey-white, beige, marble and a sunlit window. Bring them to one warm ivory or stone surface with the soft-light look of §5.
2. **Recompose to 4:5 for cards** by extending the canvas (outpainting), not by cropping into the product. Also produce a **1:1** version for the product page. The products stay fully visible, centred, about 70–80% of the frame height.
3. **Remove all baked-in headlines and captions.** The site shows names and contents as real text.
4. **Remove AI watermarks and promotional stickers** ("50g EXTRA FREE" and similar).
5. **Keep ginger** where it appears as a prop; it is a confirmed ingredient.
6. **Beans labels stay neutral:** no "Honey" or "Drum" variety name is legible.
7. **Export** WebP at the card and gallery sizes in §6. Keep the originals unchanged.

**Resolution:** most originals are below the ≈950×1188 needed for sharp 2× cards. A modest quality upscale is fine, but label text is not artificially sharpened.

**Packaging honesty:** edits remove stickers, captions and watermarks, and make the net weight consistent with the confirmed 800g. They do not invent new label designs. If the printed label changes, replace the photos with real photography of the new label.

| §   | File                      | Issues found                                                                                                                                                                            | Edits required                                                                                                                                                                                           |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7.1 | `sauce-800g.jpeg`         | "50g EXTRA FREE" sticker. Label small print appears to read "750G". Ginger in the props. Hand-held on a white background.                                                               | Remove the sticker. **Any legible net weight reads 800g** (confirmed), or the small print is softened so no conflicting figure is legible. Keep the ginger. Extend to 4:5 and 1:1 on the common surface. |
| 7.2 | `kitchen-power.jpeg`      | **Nutrition Facts panel** visible (unsubstantiated nutrition claims are not allowed, MASTER_PLAN §3.2). Landscape 3:2: cards crop the sides, the product page letterboxes. Ginger prop. | Soften or blank the nutrition panel. Outpaint to 4:5 and 1:1. Keep the ginger. Confirm the visible label name ("Aganyin Alakowe Agoyin Sauce · 4 Liters") is the real packaging or soften it.            |
| 7.3 | `sauce-3-jar-bundle.jpeg` | **Gemini sparkle watermark** bottom right. Stickers on all three jars. Garbled label text. Ginger prop.                                                                                 | Remove the watermark and stickers. Soften garbled text. Keep the ginger. Extend to 4:5.                                                                                                                  |
| 7.4 | `beans-3kg.jpeg`          | Label reads **"Honey Beans - - Ready to Cook"** (variety name and a doubled dash). Garbled logo ring text. Busy sunlit kitchen with onions, ginger and chillies.                        | Make the label neutral (for example "Clean-Picked Beans 3kg", single dash) or soften the variety line. Simplify the props to beans and a wooden scoop. Extend to 4:5.                                    |
| 7.5 | `spicy-oil-1l.jpeg`       | "50g EXTRA FREE" sticker on a 1-litre bottle (grams on a litre product also reads oddly). Hand-held over marble with onions, ginger and chillies.                                       | Remove the sticker. Keep the ginger; reduce other props. Match the common surface. Extend to 4:5.                                                                                                        |
| 7.6 | `taste-of-home.png`       | Baked-in headline **"Ewa Agoyin Combo / Sauce & Spicy Oil Bundle"**, which doesn't match "Taste of Home Bundle". Faint sparkle mark. Stickers on both items. 1.2 MB PNG.                | Remove the headline, watermark and stickers. Extend to 4:5. Convert to WebP.                                                                                                                             |
| 7.7 | `survival-bundle.png`     | **9:16** (768×1364): heavy crop in cards, narrow on the product page. **"Drum Beans"** label. Sparkle watermark. Sticker on the jar. Low resolution. 1.0 MB PNG.                        | Recompose to 4:5 and 1:1 with the jar and bag centred. Neutral beans label. Remove the watermark and sticker. Upscale moderately. Convert to WebP.                                                       |
| 7.8 | `complete-ewa-agoyin.png` | Baked-in caption **"EWA AGOYIN BUNDLE / 1 x Agoyin Sauce, 1 x 3kg Beans, 1 x Agoyin Oil"** near the bottom edge, which cards can clip. **"Drum Beans"** label. Stickers. 1.26 MB PNG.   | Remove the caption and stickers. Neutral beans label. Extend to 4:5. Convert to WebP.                                                                                                                    |
| —   | `logo.png`                | Approved master (transparent PNG). 949 KB is heavy for a 48 px header image.                                                                                                            | Keep unchanged. Create derivatives only (§6).                                                                                                                                                            |

---

## 8. Image specifications

Each "Prompt" is ready to paste into ChatGPT image generation after the §5 style guide. The prompts repeat the key exclusions on purpose.

### E1 · `home-hero-ewa-agoyin` (Essential)

- **Page and section:** Homepage, hero (§4). Desktop: the photo column bleeding to the right edge. Mobile: the full-bleed band under the header.
- **Purpose:** the first impression. Appetite, warmth and authenticity: "real Ewa Agoyin, ready for your table".
- **Generate:** 1536×1024 (3:2, landscape).
- **Crops and dimensions:**
  - **Desktop:** 5:4, centre crop 1280×1024, upscaled to **1600×1280**. Served 800, 1200, 1600.
  - **Mobile:** the full **3:2** frame, **1536×1024**. Served 800, 1200, 1536.
- **Composition and camera angle:**
  - three-quarter view, about 40° above the table;
  - a generous enamel plate of soft beans topped with a thick spoonful of dark agoyin sauce, oil glistening;
  - a hand (wrist and hand only) tearing a piece of agege bread just above the plate's edge, entering from the upper right;
  - a small bowl of extra sauce and a folded tomato-red cloth to one side, partly cropped.
- **Subject placement and negative space:**
  - **Safe area:** the plate, bread and hand sit inside the **central 1024×1024 square** of the frame, with the plate's centre at about 50% across and 45% down. Both crops keep this square.
  - **Bottom 15% kept clear of key detail:** the red fact bar covers 56 px (desktop) or 32 px (mobile) there. Table surface or cloth is fine.
  - **Left 10% calm and light:** it meets the ivory text column on desktop.
  - Top 15% calm: soft plaster wall or out-of-focus background.
- **Lighting, mood and style:** soft daylight from the left, warm and fresh, premium and inviting. Warm ivory plaster wall, light natural wood table.
- **Output:** WebP, quality ≈78. Desktop ≤ 260 KB at 1600; mobile ≤ 220 KB at 1536.
- **Include:** visible palm-oil sheen; creamy mashed beans; real crumb texture in the bread.
- **Avoid:** labels or text, jars with labels, garlic, tomatoes, meat or egg, faces, a top-down angle (that is E3), clutter.
- **Prompt:**
  > Photorealistic editorial food photograph, landscape 3:2. A generous white enamel plate with a thin tomato-red rim holds Nigerian Ewa Agoyin: very soft, partly mashed pale-brown beans topped with a thick spoonful of very dark red-brown, almost black, agoyin pepper sauce glistening with palm oil, a little orange-red oil pooling at the edges. A hand with brown skin and short neat nails (hand and wrist only, entering from the upper right) tears a piece of soft white Nigerian agege bread just above the plate. To the side, partly out of frame, a small bowl of extra dark sauce and a folded tomato-red cotton cloth. Light natural wood table, warm ivory plaster wall behind. Three-quarter view about 40 degrees. Soft natural window light from the left. Keep the plate, bread and hand inside the central square of the frame, the plate centred slightly above the middle. Keep the left tenth, the top sixth and the bottom sixth calm and simple. Premium, warm, appetising, authentic, uncluttered. No text, no logos, no labels, no packaging, no face, no garlic, no tomatoes, no meat or egg.

### E2 · `home-how-to-serve` (Essential)

- **Page and section:** Homepage, "How to serve: Hot and ready in minutes". Desktop: the left column, under the intro, beside the three steps. Mobile: full width between the intro and the steps.
- **Purpose:** makes "ready in about a minute" believable by showing the pan, oil and sauce.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** crop to **4:3, 1365×1024**. Served 600, 1100. Same crop on desktop and mobile.
- **Composition and camera angle:**
  - close, about 60° from above;
  - a small black frying pan on a home hob, with a little red palm oil and a spoonful of dark agoyin sauce being stirred with a wooden spoon;
  - a hand on the spoon, entering from the right;
  - a plate of soft beans waiting at the left edge, partly out of frame.
- **Subject placement and negative space:** the pan centred within the central 4:3 area; nothing overlays the image.
- **Lighting, mood and style:** bright home kitchen, daylight, calm and homely.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 180 KB at 1100.
- **Avoid:** large flames, labels or text, garlic, faces, branded cookware.
- **Prompt:**
  > Photorealistic editorial food photograph, landscape 3:2. Close view from about 60 degrees above: a small black frying pan on a home stove, with a little red palm oil and a spoonful of very dark red-brown agoyin pepper sauce being gently stirred with a wooden spoon held by a hand entering from the right (hand and wrist only, brown skin, short neat nails). At the left edge, partly out of frame, a plate of soft mashed pale-brown beans waits. Light stone worktop, warm ivory wall, soft natural daylight from a window, calm homely mood. Keep the pan centred so the image can be cropped to 4:3. No text, no logos, no labels, no face, no garlic, no large flames.

### E3 · `product-serving-ewa-agoyin` (Essential)

- **Page and section:** product page gallery, second image, for Ewa Agoyin Sauce 800g, the 3-jar bundle, Kitchen Power, Taste of Home, 10-Minute Survival and Complete bundles.
- **Purpose:** the "food use" view the master plan asks for (§9.4): what the customer will eat.
- **Generate:** 1024×1024 (1:1).
- **Dimensions:** upscale to **1200×1200**. Served 600, 1100. Same image on desktop and mobile.
- **Composition and camera angle:** **top-down (90°)** flat view, so it differs from the hero. One plate: soft beans with sauce on top, two slices of agege bread, a few slices of fried ripe plantain, and a small spoon.
- **Subject placement and negative space:** the plate centred and filling about 70% of the frame, with even margins all round. The `object-contain` square keeps it whole.
- **Lighting, mood and style:** even soft daylight; clean, bright and inviting. Ivory linen, with a corner of tomato-red napkin.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 160 KB at 1100.
- **Avoid:** text, labels, more than one plate, garlic, meat or egg.
- **Prompt:**
  > Photorealistic top-down food photograph, square 1:1. Centred white ceramic plate of Nigerian Ewa Agoyin: soft, partly mashed pale-brown beans with a generous layer of very dark red-brown, almost black, agoyin pepper sauce on top, shiny with palm oil. On the plate beside the beans: two slices of soft white agege bread and a few slices of golden fried ripe plantain. A small metal spoon at the side. Warm ivory linen tablecloth with the corner of a tomato-red cotton napkin. Even soft natural daylight, clean and appetising, the plate fills about 70% of the frame with even margins. No text, no logos, no packaging, no people, no garlic, no meat or egg.

### E4 · `about-lead-heritage` (Essential)

- **Page and section:** About page, a wide lead image directly under the page header, above the story text.
- **Purpose:** sets the emotional tone of the brand story: simple ingredients and a cherished Lagos dish, made with care. It is illustrative, not a picture of the business.
- **Generate:** 1536×1024 (3:2).
- **Crops and dimensions:**
  - **Desktop:** **2:1**, centre crop 1536×768, upscaled to **2176×1088**. Served 1100, 1600, 2176.
  - **Mobile:** **4:5**, centre crop 819×1024, upscaled to **900×1125**. Served 600, 900.
- **Composition and camera angle:** slightly elevated eye level along a long rustic wooden table.
  - Left: fresh red chilli peppers, red onions and a piece of ginger in a woven basket.
  - **Centre:** a deep dark pot of glossy agoyin sauce with a wooden ladle resting in it.
  - Right: a plate of finished Ewa Agoyin with bread.
- **Subject placement and negative space:**
  - **The pot and ladle sit in the central 819 px-wide column**, which is the mobile crop.
  - Basket and plate fall in the outer thirds; they are cropped away on phones.
  - In the 2:1 desktop crop the top and bottom 12% of the master are removed, so keep the pot rim and ladle within the middle 70% vertically.
  - No text overlays the image.
- **Lighting, mood and style:** warm late-morning daylight; heritage, craft, unhurried.
- **Output:** WebP, ≤ 280 KB at 2176; ≤ 130 KB at the 900 mobile size.
- **Avoid:** anything that reads as a specific kitchen, factory or shop; people; text, labels; garlic, tomatoes.
- **Prompt:**
  > Photorealistic editorial photograph, landscape 3:2, slightly elevated eye level. A long rustic wooden table in warm late-morning daylight. Left third: fresh red chilli peppers, whole red onions and a knob of fresh ginger in a woven basket. Centre, in the middle third of the frame: a deep dark cast-iron cooking pot full of very dark red-brown agoyin pepper sauce, glossy with palm oil, a wooden ladle resting in it. Right third: a plate of soft mashed beans topped with the dark sauce, with a chunk of soft white agege bread. Warm ivory plaster wall behind, unhurried heritage mood, uncluttered. Keep the pot and ladle centred and within the middle of the frame vertically. No text, no logos, no labels, no people, no garlic, no tomatoes.

### I1 · `ingredients-flatlay` (Important)

- **Page and section:** product page "Ingredients" section for the sauce products, above or beside the ingredient line. Also the homepage brand and quality section (MASTER_PLAN §9.3 item 5) once Phase 1b adds it.
- **Purpose:** makes the short, honest ingredient list visual.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** keep **3:2**. Served 600, 1100 on desktop and mobile.
- **Composition and camera angle:** top-down flat lay, five evenly spaced groups with generous space:
  - fresh and dried red chilli peppers;
  - whole and halved red onions;
  - a knob of fresh ginger, one piece sliced;
  - a small glass bowl of red palm oil;
  - a small bowl of coarse salt.
- **Subject placement and negative space:** groups spread across the frame, none touching the edges (at least 6% margin), so a mobile crop to 4:3 loses nothing important.
- **Lighting, mood and style:** bright, even, clean and honest. Warm ivory stone surface.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 180 KB at 1100.
- **Avoid:** garlic, tomatoes, crayfish, stock cubes, branded seasoning, labels or text. "Seasoning" is not depicted.
- **Prompt:**
  > Photorealistic top-down flat lay, landscape 3:2, on a warm ivory stone surface. Five neatly spaced groups with generous empty space between them and away from the edges: fresh and dried red chilli peppers; whole and halved red onions; a knob of fresh ginger with one piece sliced; a small clear glass bowl of deep red palm oil; a small ceramic bowl of coarse white salt. Soft even natural daylight, clean, honest, premium. Nothing else in the frame. No garlic, no tomatoes, no stock cubes, no packaging, no text, no logos, no people.

### I2 · `catering-bulk-service` (Important)

- **Page and section:**
  - Wholesale page, beside "How it will work";
  - Kitchen Power product gallery, second image (1:1 crop);
  - homepage "Shop by need": "Business & wholesale" card (4:3 crop).
- **Purpose:** shows bulk and business use: caterers, bukas, events.
- **Generate:** 1536×1024 (3:2).
- **Crops and dimensions:**
  - **3:2** full frame for the Wholesale page. Served 600, 1100.
  - **1:1** centre crop (1024×1024) for the gallery. Served 600, 1100 (upscaled to 1100).
  - **4:3** centre crop for the card. Served 480, 800.
- **Composition and camera angle:** eye level to slightly elevated. A clean catering buffet counter with two large stainless-steel trays (soft beans; dark agoyin sauce with a ladle), neat rows of served plates, and a stack of bread. A server's hands ladle sauce.
- **Subject placement and negative space:** both trays inside the **central square**, so the 1:1 and 4:3 crops keep them.
- **Lighting, mood and style:** bright, clean, professional.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 180 KB at 1100; card ≤ 110 KB at 800.
- **Avoid:** faces, branded aprons, signage, text, labels, crowds.
- **Prompt:**
  > Photorealistic editorial photograph, landscape 3:2. A clean professional catering buffet counter: two large stainless-steel catering trays, one full of soft mashed pale-brown beans, one full of very dark red-brown agoyin pepper sauce glossy with palm oil with a ladle in it. Beside them, neat rows of white plates already served with beans and sauce, and a stack of soft white agege bread. A server's hands (no face, plain charcoal sleeves) ladle sauce onto a plate. Keep both trays inside the central square of the frame. Bright, clean, professional, appetising. No text, no logos, no signage, no labels, no faces.

### I3 · `product-spicy-oil-in-use` (Important)

- **Page and section:** Spicy Ewa Agoyin Oil gallery, second image; Taste of Home Bundle gallery, third image.
- **Purpose:** shows what the oil is for: heating the sauce (preparation step 1) or drizzling.
- **Generate:** 1024×1024 (1:1).
- **Dimensions:** upscale to 1200×1200. Served 600, 1100 on desktop and mobile.
- **Composition and camera angle:** close-up at about 45°. A thin stream of deep red-orange oil pours from a plain unlabelled glass bottle into a hot black pan, shimmering. A small bowl of dark sauce waits beside it with a spoon.
- **Subject placement and negative space:** the pour and pan centred, about 65% of the frame, even margins for `object-contain`.
- **Lighting, mood and style:** soft daylight, warm, appetising.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 160 KB at 1100.
- **Avoid:** labels or stickers on the bottle, text, faces, garlic.
- **Prompt:**
  > Photorealistic close-up food photograph, square 1:1, about 45 degrees. A thin stream of deep red-orange spicy palm oil pours from a plain unlabelled clear glass bottle into a hot black frying pan, the oil shimmering. Beside the pan, a small bowl of very dark red-brown agoyin pepper sauce waits with a spoon. Light stone worktop, warm ivory background, soft natural daylight. Subject centred with even margins. No text, no logos, no labels or stickers, no faces, no garlic.

### I4 · `product-cooked-beans` (Important)

- **Page and section:** Clean & Handpicked Beans 3kg gallery, second image; 10-Minute Survival Bundle gallery, third image.
- **Purpose:** shows the beans cooked: soft, clean, ready for the sauce.
- **Generate:** 1024×1024 (1:1).
- **Dimensions:** upscale to 1200×1200. Served 600, 1100 on desktop and mobile.
- **Composition and camera angle:** three-quarter angle. A deep bowl of freshly cooked, very soft, lightly mashed beans with a wisp of steam and a wooden spoon resting in it. A small heap of dry beans in soft focus behind.
- **Subject placement and negative space:** bowl centred, about 65% of the frame.
- **Lighting, mood and style:** soft daylight, simple, wholesome.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 160 KB at 1100.
- **Avoid:** any identifiable bean variety (keep a generic light-brown bean), sauce on top (that is E3), text, labels.
- **Prompt:**
  > Photorealistic food photograph, square 1:1, three-quarter angle. A deep ivory ceramic bowl of freshly cooked very soft, lightly mashed pale-brown beans with a wisp of steam, a wooden spoon resting in the bowl. In soft focus behind, a small heap of dry light-brown beans on a wooden board. Warm ivory background, soft natural daylight, simple and wholesome. Bowl centred. No sauce on top, no text, no logos, no labels, no people.

### I5 · `social-share` (Important)

- **Page and section:** `og:image` and `twitter:image` in `index.html`: the preview shown when the site is shared on WhatsApp, Facebook or X. There is none today.
- **Purpose:** an appetising, on-brand preview card, important for WhatsApp referrals.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** crop to 1536×804, resize to **1200×630 (1.91:1)**. One file for every platform.
- **Composition and camera angle:** three-quarter view. The dish fills the **left 55%**. The **right 45% is plain Warm Ivory**, for the real logo and the wordmark "Agoyin Sauce Special" in Deep Charcoal, added afterwards in an image editor from `logo.png`.
- **Subject placement and negative space:** the plate's centre at about 28% across. Nothing in the right 45%. Keep the plate within the middle 80% vertically, so the crop to 804 px tall keeps it whole.
- **Lighting, mood and style:** soft light from the left, warm and inviting.
- **Output:** **JPEG**, quality ≈82, ≤ 200 KB.
- **Optional enhancement:** composite the edited real 800g jar photo (§7.1) beside the plate in the editor. Never generate the jar.
- **Avoid:** generated logos or text, labels, people.
- **Prompt:**
  > Photorealistic food photograph, landscape 3:2. On the left half of the frame, a plate of Nigerian Ewa Agoyin (soft mashed pale-brown beans topped with very dark red-brown agoyin pepper sauce glossy with palm oil) with a chunk of soft white agege bread, three-quarter angle, a corner of tomato-red cloth beneath. The right 45% of the frame is a plain, evenly lit warm ivory background with nothing in it. Keep the plate within the middle of the frame vertically. Soft natural window light from the left. No text, no logos, no labels, no packaging, no people.

### I6 · `about-craft-slow-fry` (Important)

- **Page and section:** About page, a portrait image beside the paragraph on how the sauce is made (desktop: image beside the text; mobile: full width above it).
- **Purpose:** conveys care and craft: peppers and onions slowly fried in palm oil. Illustrative of the traditional method, not a picture of the business's kitchen.
- **Generate:** 1024×1536 (2:3, portrait).
- **Dimensions:** crop to **4:5, 1024×1280**. Served 600, 900. Same crop on desktop and mobile.
- **Composition and camera angle:** close, about 50° from above. A deep pot over a low flame (flame just visible at the bottom edge), dark sauce bubbling gently, palm oil glossy on the surface. A long wooden spoon stirs it, with a hand and forearm entering from the top right. Steam rising.
- **Subject placement and negative space:** the pot's surface and the spoon in the central area; the 4:5 crop removes about 8% from the top and bottom, so keep the flame and the spoon's handle inside the middle 84% vertically.
- **Lighting, mood and style:** warm, low side light, slightly deeper than the other images but not dark. Rich textures; intimate, crafted.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 130 KB at 900.
- **Avoid:** an industrial kitchen, stainless-steel factory equipment, branded items, faces, text, garlic.
- **Prompt:**
  > Photorealistic editorial photograph, portrait 2:3, about 50 degrees from above. A deep dark cast-iron pot over a low flame, with very dark red-brown agoyin pepper sauce bubbling gently, glossy palm oil on the surface, small fried bits of pepper and onion visible. A long wooden spoon stirs it, held by a hand and forearm with brown skin entering from the top right (no face). Steam rises softly. Warm low side light, rich textures, intimate and crafted, a simple home setting. Keep the pot and spoon in the central part of the frame. No text, no logos, no labels, no face, no garlic, no industrial equipment.

### I7 · `about-street-food-culture` (Important)

- **Page and section:** About page, beside the heritage paragraph on Ewa Agoyin as a Lagos street-food tradition (desktop: alternate side from I6; mobile: full width).
- **Purpose:** the cultural context of the dish: early-morning Lagos street food, respectful and nostalgic.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** keep **3:2**. Served 600, 1100. On phones use the same frame, or a centred 4:3 crop.
- **Composition and camera angle:** eye level, a little distance. A simple wooden stand with a covered pot of beans and a pot of dark sauce, a stack of agege bread wrapped in paper, enamel plates. Soft dawn light; a quiet street softly out of focus behind, with one or two distant, unidentifiable figures at most.
- **Subject placement and negative space:** the stand centred in the middle third; nothing important in the outer 12% on either side.
- **Lighting, mood and style:** soft golden dawn light, gentle haze, warm and dignified.
- **Avoid:** recognisable faces, signage or any text, poverty clichés, litter, clutter, anything that reads as the business's own stall.
- **Output:** WebP, ≤ 70 KB at 600, ≤ 180 KB at 1100.
- **Prompt:**
  > Photorealistic editorial photograph, landscape 3:2, eye level. Early morning on a quiet Lagos street in soft golden dawn light with gentle haze. A simple clean wooden food stand holds a large covered pot of beans and a pot of very dark red-brown agoyin pepper sauce glossy with palm oil, a stack of soft white agege bread wrapped in brown paper, and a few enamel plates. The street behind is softly out of focus, with at most one or two distant unidentifiable figures. Warm, respectful, nostalgic mood, uncluttered. Stand centred in the middle third. No text, no signage, no logos, no labels, no recognisable faces, no litter.

### O1 · `need-everyday-cooking` (Optional)

- **Page and section:** homepage "Shop by need": "Everyday home cooking" card, as an image at the top of the card on the charcoal band.
- **Purpose:** home use: a family table.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** **4:3** centre crop. Served 480, 800 on desktop and mobile.
- **Composition and camera angle:** about 45°. A wooden family table with two or three plates of Ewa Agoyin, bread in the middle, hands reaching in (no faces).
- **Subject placement and negative space:** plates in the central 4:3 area; no overlay.
- **Lighting, mood and style:** warm daylight, relaxed and homely.
- **Output:** WebP, ≤ 50 KB at 480, ≤ 110 KB at 800.
- **Avoid:** faces, text, labels, clutter.
- **Prompt:**
  > Photorealistic lifestyle food photograph, landscape 3:2, about 45 degrees. A warm wooden family table with two or three plates of Nigerian Ewa Agoyin (soft mashed beans topped with very dark agoyin pepper sauce glossy with palm oil), a basket of soft white agege bread in the middle, and two or three hands with brown skin reaching in (no faces). Warm daylight, relaxed and homely, uncluttered. Keep the plates in the central part of the frame. No text, no logos, no labels, no faces.

### O2 · `need-stock-up` (Optional)

- **Page and section:** homepage "Shop by need": "Bundles & stock-up" card.
- **Purpose:** a well-stocked kitchen, ready for quick meals. It avoids repeating a bundle product photo, because the bundles also appear in the homepage product grid.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** **4:3** centre crop. Served 480, 800.
- **Composition and camera angle:** straight-on, eye level. A tidy open kitchen shelf: plain unlabelled glass jars of dark sauce, a plain glass bottle of red oil, a woven sack or plain cloth bag of dry beans, and a stack of plates.
- **Subject placement and negative space:** the shelf grouping in the central 4:3 area.
- **Lighting, mood and style:** soft daylight, orderly and calm.
- **Output:** WebP, ≤ 50 KB at 480, ≤ 110 KB at 800.
- **Avoid:** any label, sticker or printed brand on the jars, bottle or bag; text; clutter.
- **Prompt:**
  > Photorealistic interior food photograph, landscape 3:2, straight-on at eye level. A tidy open wooden kitchen shelf against a warm ivory wall: three plain unlabelled glass jars filled with very dark red-brown pepper sauce, a plain unlabelled glass bottle of deep red palm oil, a small plain cloth bag of dry light-brown beans, and a short stack of white enamel plates. Soft daylight, calm and orderly. Keep the grouping in the central part of the frame. No labels, no stickers, no text, no logos, no people.

### O3 · `sauce-texture` (Optional)

- **Page and section:** a subtle background band behind inner page headers (FAQ, Delivery, Contact), under a Deep Charcoal overlay of at least 70% so white text passes WCAG AA.
- **Purpose:** gives plain page headers warmth without adding content.
- **Generate:** 1536×1024 (3:2).
- **Dimensions:** **3:1** crop (1536×512), upscaled to **2400×800**. Served 1200, 2400. Same on mobile (`object-cover`, centred).
- **Composition and camera angle:** macro, straight down. The dark sauce surface with palm-oil sheen and fine texture. No objects, no single focal point, evenly lit.
- **Subject placement and negative space:** uniform texture across the frame.
- **Output:** WebP, ≤ 60 KB at 1200, ≤ 120 KB at 2400. It compresses well because it sits under an overlay.
- **Prompt:**
  > Photorealistic macro photograph, landscape 3:2, straight down. The surface of very dark red-brown agoyin pepper sauce with a glossy sheen of palm oil and fine fried texture, filling the whole frame evenly. No objects, no spoon, no edges, no single focal point. Soft even light. No text.

---

## 9. Priorities and order of work

1. **Essential** (first visual refinement):
   - E1 hero, E2 how to serve, E3 serving image, E4 About lead;
   - **plus the eight product-photo edits (§7)**, because they appear on every listing;
   - plus the favicon set and header logo (§6).
2. **Important:** I1 ingredients, I2 catering, I3 spicy oil in use, I4 cooked beans, I5 social share, I6 About craft, I7 About culture.
3. **Optional:** O1 everyday card, O2 stock-up card, O3 texture band. Make O1 and O2 together or not at all: "Shop by need" should give images to all three cards or none (I2 covers the third).

**Can be generated now:** all 14 (E1–E4, I1–I7, O1–O3).

**Not generated:**

- the favicon set and header logo, resized from `logo.png`;
- the product-photo edits (§7), done in an image editor;
- the logo and wordmark on I5, added in an editor;
- any packaging or scale shot, which needs real photography of the products.
