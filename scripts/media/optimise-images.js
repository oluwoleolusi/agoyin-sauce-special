// Builds the web-ready image variants in public/images/ from image-masters/.
// Masters are only read, never written. Variants are never upscaled.
// Usage: node scripts/media/optimise-images.js   (see docs/IMAGE_ASSET_MANIFEST.md)
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const MASTERS = 'image-masters'
const OUT = join('public', 'images')
const LIMIT = 300 * 1024 // Phase 1b ceiling per served file
const QUALITY = 84
const MIN_QUALITY = 76
// Christmas gift photographs: originals kept locally (Git-ignored), outside public/.
const GIFTS = join('..', 'local-assets', 'christmas-gifts', 'source')

// [master, output base, crop [left, top, width, height] or null, widths]
const jobs = [
  ['home-hero-ewa-agoyin-desktop-1280.jpg', 'home-hero-ewa-agoyin-desktop', null, [640, 960, 1280]],
  ['home-hero-ewa-agoyin-mobile-1536.jpg', 'home-hero-ewa-agoyin-mobile', null, [800, 1200, 1536]],
  ['about-lead-heritage.png', 'about-lead-heritage-desktop', [0, 210, 1448, 724], [1100, 1448]],
  ['about-lead-heritage.png', 'about-lead-heritage-mobile', null, [600, 900]],
  ['about-craft-slow-fry.png', 'about-craft-slow-fry', [0, 80, 1024, 1280], [600, 900]],
  ['about-street-food-culture.png', 'about-street-food-culture', null, [600, 1100]],
  ['ewa-agoyin-serving-topdown.png', 'ewa-agoyin-serving-topdown', null, [600, 1100]],
  [
    'ewa-agoyin-serving-topdown.png',
    'ewa-agoyin-serving-topdown-card',
    [0, 157, 1254, 940],
    [480, 800],
  ],
  ['ingredients-flatlay.png', 'ingredients-flatlay', null, [600, 1100]],
  ['need-everyday-cooking.png', 'need-everyday-cooking', [85, 0, 1365, 1024], [480, 800]],
  ['need-stock-up.png', 'need-stock-up', [85, 0, 1365, 1024], [480, 800]],
  ['prepare-step-01-mash-beans.png', 'prepare-step-01-mash-beans', null, [600, 1100]],
  ['prepare-step-02-heat-sauce.png', 'prepare-step-02-heat-sauce', null, [600, 1100]],
  ['prepare-step-03-serve-ewa-agoyin.png', 'prepare-step-03-serve-ewa-agoyin', null, [600, 1100]],
  ['sauce-texture.png', 'sauce-texture', [0, 256, 1536, 512], [1200, 1536]],
  ['catering-bulk-service.png', 'catering-bulk-service', null, [600, 1100]],
  ['catering-bulk-service.png', 'catering-bulk-service-square', [256, 0, 1024, 1024], [600, 1024]],
  ['catering-bulk-service.png', 'catering-bulk-service-card', [85, 0, 1365, 1024], [480, 800]],
  [
    join(GIFTS, 'christmas-gifts-hero-desktop.png'),
    'christmas-gifts/christmas-gift-baskets-hero-desktop',
    null,
    [800, 1200, 1672],
  ],
  [
    join(GIFTS, 'christmas-gifts-hero-mobile.png'),
    'christmas-gifts/christmas-gift-baskets-hero-mobile',
    null,
    [600, 800, 1086],
  ],
  [
    join(GIFTS, 'gift-set-taste-of-home.png'),
    'christmas-gifts/gift-set-taste-of-home',
    null,
    [480, 800, 1200],
  ],
  [
    join(GIFTS, 'gift-set-10-minute-survival.png'),
    'christmas-gifts/gift-set-10-minute-survival',
    null,
    [480, 800, 1200],
  ],
  [
    join(GIFTS, 'gift-set-complete-ewa-agoyin.png'),
    'christmas-gifts/gift-set-complete-ewa-agoyin',
    null,
    [480, 800, 1200],
  ],
]

mkdirSync(join(OUT, 'christmas-gifts'), { recursive: true })

for (const [master, base, crop, widths] of jobs) {
  let source = sharp(join(MASTERS, master))
  if (crop) {
    const [left, top, width, height] = crop
    source = source.extract({ left, top, width, height })
  }
  const { data, info } = await source.toBuffer({ resolveWithObject: true })
  for (const width of widths) {
    if (width > info.width) throw new Error(`${base}-${width}: would upscale ${master}`)
    let quality = QUALITY
    let out
    // Step quality down only when a file would exceed the size ceiling.
    for (;;) {
      out = await sharp(data).resize({ width }).webp({ quality, effort: 6 }).toBuffer()
      if (out.length <= LIMIT || quality <= MIN_QUALITY) break
      quality -= 2
    }
    if (out.length > LIMIT) throw new Error(`${base}-${width}: over 300 KB at q${quality}`)
    const file = `${base}-${width}.webp`
    writeFileSync(join(OUT, file), out)
    console.log(file.padEnd(46), `${Math.round(out.length / 1024)} KB`.padStart(7), `q${quality}`)
  }
}

// Link previews: JPEG, because WebP is not reliably shown by WhatsApp and Facebook.
const og = await sharp(join(MASTERS, 'social-share.png'))
  .resize({ width: 1200, height: 630, fit: 'cover' })
  .jpeg({ quality: 84, mozjpeg: true })
  .toBuffer()
writeFileSync(join(OUT, 'social-share-1200x630.jpg'), og)
console.log(
  'social-share-1200x630.jpg'.padEnd(46),
  `${Math.round(og.length / 1024)} KB`.padStart(7),
)

// Logo derivatives from the approved transparent logo (public/brand/logo.png, unchanged):
// header sizes, favicons, and an Apple touch icon on Warm Ivory (iOS ignores transparency).
const LOGO = join('public', 'brand', 'logo.png')
const brand = [
  ['logo-96.png', 96],
  ['logo-144.png', 144],
  ['favicon-32.png', 32],
  ['favicon-16.png', 16],
]
for (const [file, size] of brand) {
  const out = await sharp(LOGO)
    .resize(size, size)
    .png({ compressionLevel: 9, palette: size > 32, quality: 90 })
    .toBuffer()
  writeFileSync(join('public', 'brand', file), out)
  console.log(`brand/${file}`.padEnd(46), `${String(Math.round(out.length / 1024))} KB`.padStart(7))
}
// Christmas logo (owner-supplied, Santa hat; public/brand/logo-christmas.webp, unchanged):
// transparent margins trimmed, sized for the header (Logo.tsx renders it ~59 px tall).
for (const height of [120, 180]) {
  const out = await sharp(
    await sharp(join('public', 'brand', 'logo-christmas.webp'))
      .trim()
      .toBuffer(),
  )
    .resize({ height })
    .webp({ quality: 90, alphaQuality: 100, effort: 6 })
    .toBuffer()
  writeFileSync(join('public', 'brand', `logo-christmas-${String(height)}.webp`), out)
  console.log(
    `brand/logo-christmas-${String(height)}.webp`.padEnd(46),
    `${String(Math.round(out.length / 1024))} KB`.padStart(7),
  )
}
const touch = await sharp(LOGO)
  .resize(156, 156)
  .extend({ top: 12, bottom: 12, left: 12, right: 12, background: '#FAF6F0' })
  .flatten({ background: '#FAF6F0' })
  .png({ compressionLevel: 9 })
  .toBuffer()
writeFileSync(join('public', 'brand', 'apple-touch-icon.png'), touch)
console.log(
  'brand/apple-touch-icon.png'.padEnd(46),
  `${String(Math.round(touch.length / 1024))} KB`.padStart(7),
)
