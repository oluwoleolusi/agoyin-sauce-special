// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { imageSrcSet, imageUrl, siteImages, siteVideos } from '../../src/config/siteImages'

const publicPath = (url: string) => join(process.cwd(), 'public', url)

describe('storefront media', () => {
  it('every image variant named in the config exists in public/images', () => {
    for (const image of Object.values(siteImages)) {
      for (const w of image.widths) expect(existsSync(publicPath(imageUrl(image, w)))).toBe(true)
    }
  })

  it('every video and poster exists', () => {
    for (const video of Object.values(siteVideos)) {
      expect(existsSync(publicPath(video.src))).toBe(true)
      expect(existsSync(publicPath(video.poster))).toBe(true)
    }
  })

  it('ships only the web-ready Christmas gift images; originals stay local and Git-ignored', () => {
    // public/ is copied into the build as is, so anything here is deployed.
    const shipped = readdirSync(join(process.cwd(), 'public', 'images', 'christmas-gifts'), {
      recursive: true,
    }).map(String)
    expect(shipped.length).toBeGreaterThan(0)
    expect(shipped.filter((f) => !f.endsWith('.webp'))).toEqual([])
    const ignored = readFileSync(join(process.cwd(), '.gitignore'), 'utf8').split(/\r?\n/)
    expect(ignored).toContain('local-assets/')
  })

  it('builds a width-described srcset', () => {
    expect(imageSrcSet(siteImages.needEveryday)).toBe(
      '/images/need-everyday-cooking-480.webp 480w, /images/need-everyday-cooking-800.webp 800w',
    )
  })
})

describe('homepage hero preload (index.html)', () => {
  it('names the same hero files and widths as the config', async () => {
    const { readFileSync } = await import('node:fs')
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    // Christmas homepage hero; restore-points/homepage-pre-christmas has the regular one.
    for (const hero of [siteImages.giftsHeroMobile, siteImages.giftsHeroDesktop]) {
      // Same base and widths; Prettier may wrap the entry across lines.
      const entry = `'${hero.base}',\\s*\\[${hero.widths.join(', ')}\\]`
      expect(html).toMatch(new RegExp(entry))
    }
  })
})
