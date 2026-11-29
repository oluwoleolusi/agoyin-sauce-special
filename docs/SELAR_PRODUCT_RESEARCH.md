# Selar product research

**Storefront:** https://selar.com/m/aganyinsaucespecial
**Checked:** 2026-11-28, in Microsoft Edge (headless, automated with Playwright), read-only.

**Method:**

- loaded the storefront and all 8 product pages;
- selected every option in each dropdown and recorded the page after each choice;
- clicked "Add to cart" once, with no option chosen, to see whether the option is enforced;
- clicked the quantity stepper.

**Not done:** no checkout was started, nothing was purchased, no payment was attempted, no account was used and nothing on the store was changed. The cookie banner was left unanswered.

**Labels used below:**

- ✅ **Verified directly:** seen on the live page.
- 🟡 **Inferred, unconfirmed:** a reasonable reading that the page does not state outright.
- ⛔ **Unavailable:** could not be seen or does not exist on Selar.

## Storefront-level findings

| Finding                                                                                                                                | Status |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Store name "Agoyin Sauce Special".                                                                                                     | ✅     |
| Tagline: "Authentic, smoky Lagos Agoyin Sauce … Export-safe, tightly sealed & long shelf life … Tracked door-to-door shipping."        | ✅     |
| 8 products listed, all marked PHYSICAL, sorted "Newest first".                                                                         | ✅     |
| Social links: Instagram, Facebook, YouTube and TikTok, all for `ewa_agoyinspecialist` (Facebook: `ewaagoyinspecialist`). No X/Twitter. | ✅     |
| "Bank Transfer Available" (on Selar's own checkout).                                                                                   | ✅     |
| Every product shows "(0 Ratings)". There are no written reviews.                                                                       | ✅     |
| The 800g page shows four images titled "Customer review 1–4". They are images, not Selar reviews, and were **not** used on this site.  | ✅     |
| International shipping (UK, USA, Canada) via WhatsApp quote is mentioned on several product pages.                                     | ✅     |

## Products

Prices are as displayed. No option changed any price.

### 1. Taste of Home Bundle: ₦20,380 (`/tasteofhomebundle`)

- ✅ "For nostalgia & comfort food lovers 🏡". Includes: "1 Jar Ewa Agoyin Sauce", "1 Litre Agoyin Oil". "Brings back authentic Lagos Ewa Agoyin taste anywhere".
- ✅ No selectable options. Quantity stepper starts at 1.
- ✅ Image: `https://files.selar.co/product-images/2026/products/aganyinsaucespecial/taste-of-home-bundle-selar.com-6a7051067bc51.png` (896×1195, same dimensions as the supplied `taste-of-home.png`).
- 🟡 The image's own caption reads "Ewa Agoyin Combo — Sauce & Spicy Oil Bundle", not "Taste of Home Bundle".
- **Matches the owner's confirmed contents:** 800g sauce + 1L oil.

### 2. 10-Minute Survival Bundle: ₦21,940 (`/10-minutesurvivalbundle`)

- ✅ "For busy professionals on the go ⏱️". Includes: "1 Jar Ewa Agoyin Sauce", "Beans (Drum or Oloyin)". "Fast Nigerian meals in minutes, no long cooking process".
- ✅ **Required** option "Bean Type\*" (dropdown, placeholder "Choose Bean Type"): "Oloyin (Honey) Beans", "Drum Beans". Price stays ₦21,940 for both.
- ✅ Clicking "Add to cart" with no bean type shows the error "Please select Bean Type".
- ✅ Image: `…/10-minute-survival-bundle-selar.com-6a67d88db0da0.png` (768×1364).
- 🟡 Selar does not state the bean quantity. The owner confirmed **3kg**, and the product image shows a 3kg pack.

### 3. Complete Ewa Agoyin Bundle: ₦29,790 (`/morningpeacebundle`)

- ✅ "For stress-free family breakfasts". Includes: "1 Jar Ewa Agoyin Sauce", "1 Pack Beans (Drum or Oloyin)", "1 Litre Agoyin Oil". "Perfect complete Ewa Agoyin setup for home use".
- ✅ **Required** "Bean Type\*": "Oloyin (Honey) Beans", "Drum Beans". There is no price change.
- ✅ Image: `…/complete-ewa-agoyin-bundl-selar.com-6a705133326ff.png` (896×1195). Its caption reads "1 x Agoyin Sauce, 1 x 3kg Beans, 1 x Agoyin Oil".
- 🟡 The URL slug is `morningpeacebundle`, which suggests an earlier product name.
- **Matches the owner's confirmed contents** (3kg beans per the image and the owner).

### 4. Ewa Agoyin Sauce (Agoyin Sauce Special) – 800g: ₦12,530 (`/ewaagoyinsauce`)

- ✅ Description (summarised): rich, authentic Ewa Agoyin taste, "the perfect companion for beans, bread, yam, rice, plantain, and more"; "carefully prepared, hygienically packaged, and properly sealed".
- ✅ Key details:
  - "Net Weight: 800g";
  - "Serves approximately 20–25 standard portions (depending on appetite and portion size)";
  - "Packed and sealed for safe delivery";
  - "**Store in a cool place and refrigerate after opening**";
  - "Delivery fees are calculated separately based on location".
- ✅ Delivery: "Lagos: Doorstep delivery within 24–48 hours." "Other States: Sent via waybill and delivered within 3–5 working days for pickup at your chosen terminal."
- ✅ No options.
- ✅ Image: `…/ewa-agoyin-sauce-agoyin-s-selar.com-6a67c9a647191.jpeg` (1024×1024).

### 5. Ewa Agoyin Sauce Bundle (3 Jars): ₦35,618, shown with ₦37,590 struck through (`/bundleewaagoyin`)

- ✅ "A value bundle for consistent users who want more convenience and savings". "Better value per jar", "Less frequent reordering". "Best for: Families, weekly meal planning, regular users".
- ✅ A **previous/compare-at price of ₦37,590** is displayed. 3 × ₦12,530 = ₦37,590, so it is the price of three separate jars.
- ✅ No options.
- ✅ Image: `…/ewa-agoyin-sauce-bundle-3-selar.com-6a3ac441c3bd4.jpeg` (1024×1024).
- 🟡 The page says "3 Jars" but not the jar size. The owner confirmed 800g each.

### 6. 4 Liters Agoyin Sauce - Kitchen Power Bundle: ₦62,600 (`/customorder`)

- ✅ A "bulk production service for food businesses". "This is a made-to-order service, not pre-stocked inventory."
  - Production: "3–5 working days after payment confirmation".
  - "Delivery starts only after production is completed".
  - "Production time is separate from delivery time".
- ✅ "Designed for: Food business owners, Caterers & event planners, Restaurants & bukas, Food vendors, Bulk resellers."
- ✅ Delivery after production: "Lagos: doorstep delivery"; "Other states: dispatch via trusted logistics (waybill) to your chosen terminal".
- ✅ Sold on Selar as a **fixed ₦62,600 item** with a quantity stepper starting at 1. Increasing the stepper left the displayed price at ₦62,600 (the unit price), and there is no per-litre selector.
- ✅ Image: `…/4-liters-agoyin-sauce-kit-selar.com-6a3e5346b52ac.jpeg` (1080×719).
- **Handled per the owner's confirmation:** ₦62,600 = 4 × ₦15,650. On this site the offering is **one product sold by the litre** (minimum 4, whole litres), not a fixed 4-litre item. The Selar format is not copied.

### 7. Beans(Clean & Handpicked) – 3kg: ₦9,410 (`/oloyinbeans`)

- ✅ "Naturally sweet Nigerian honey beans with a soft, creamy texture when cooked. A popular choice for rich, flavorful Ewa Agoyin." "Pairs with: Ewa Agoyin Sauce + Agoyin Oil".
- ✅ **Required** option "Beans Type\*": "Oloyin(Honey) Beans" (written without a space), "Drum Beans". There is no price change.
- ✅ Image: `…/beans-clean-handpicked-3k-selar.com-6a67cd3f7c2a1.jpeg` (952×1079). Its label reads "Clean-Picked Honey Beans".
- ⚠️ **Not in the owner's instructions:** see Discrepancy 2.

### 8. Spicy Ewa Agoyin Oil – 1 Litre: ₦7,850 (`/spicyagoyinoil`)

- ✅ "The essential flavor base that gives Ewa Agoyin its signature deep, rich, and spicy aroma." "Improves sauce richness", "Adds depth of flavor".
- ✅ Stock indicator: "**2 left in stock**".
- ✅ No options.
- ✅ Image: `…/spicy-ewa-agoyin-oil-1-li-selar.com-6a7051566d06e.jpeg` (896×1195).

## Discrepancies with the owner's confirmations (reported, not silently applied)

1. **Kitchen Power format.** Selar sells it as a fixed ₦62,600 four-litre item. The owner confirmed that it is the same offering as custom sauce by the litre (minimum 4, whole litres). **This site follows the owner.**
2. **Bean type on standalone beans.** Selar requires a bean type on the 3kg beans product too. The owner's instruction names only the two bundles. The site does **not** ask for a bean type on standalone beans yet. This was item R10. **Resolved 2026-11-29:** the owner approved requiring it on standalone beans too, and the site now does.
3. **Storage wording.** Selar says "Store in a cool place and refrigerate after opening". The master plan records "freeze or refrigerate". **Resolved 2026-11-29 (R9):** the owner approved "Store in a cool place and refrigerate after opening" and a 3-month shelf life.
4. **Compare-at price on the 3-jar bundle.** Selar shows ₦37,590 struck through. **Resolved 2026-11-29 (R11):** the site now shows ₦37,590 crossed out and "Save ₦1,972".
5. **Bean quantity in bundles.** Selar's text says "Beans" / "1 Pack Beans". The owner confirmed 3kg, and the images agree. No conflict, just missing detail on Selar.
6. **Product names.** The site uses the owner's names. Selar's longer names ("Ewa Agoyin Sauce (Agoyin Sauce Special) – 800g", "Beans(Clean & Handpicked) – 3kg") were not copied.
7. **Image text.** Some supplied product photos show printed claims that this site does not make in text:
   - "50g EXTRA FREE" stickers on the 800g jar and the oil bottle;
   - a "Nutrition Facts" panel on the Kitchen Power tub;
   - "Drum Beans" on the bundle images, while the customer chooses the bean type;
   - "Honey Beans" on the standalone beans image.

   The owner has decided to use them for now and to replace or approve each one before launch (R12, in the launch checklist).

## What was used on this site

- **Short descriptions:** adapted from the owner's own Selar copy (above). Claims that could not be verified were left out:
  - "export-safe";
  - "long shelf life";
  - "hygienically packaged";
  - "reliable logistics partners";
  - international shipping.
- **Social links:** the four profiles linked from the Selar storefront are recorded in the site config but hidden until the owner confirms them (P6).
- **Delivery wording:** matches both Selar and the owner's confirmation. Lagos is doorstep delivery in 24–48 hours. Other states go by waybill to the customer's chosen terminal in 3–5 working days.
- **Bean option labels:** "Oloyin (Honey) Beans" and "Drum Beans", exactly as the owner specified.
- **Not used:** Selar screenshots, Selar-hosted images, the "Customer review" images, ratings, and the stock count.
