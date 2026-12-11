describe('homepage hero preload (index.html)', () => {
  it('names the same hero files and widths as the config', async () => {
    const { readFileSync } = await import('node:fs')
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    for (const hero of [siteImages.heroMobile, siteImages.heroDesktop]) {
      expect(html).toContain(`'${hero.base}', [${hero.widths.join(', ')}]`)
    }
  })
})
