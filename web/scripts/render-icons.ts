// Draws the app icons from scripts/monogram.png (FMR's monogram, cut from the center of the
// vinyl logo by brightness) on forge black, with the installed Chrome (Playwright), so no
// image tool is needed. Run after changing the source:  node scripts/render-icons.ts
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

const FORGE = '#0B0B0D'
const monogram = `data:image/png;base64,${readFileSync(new URL('./monogram.png', import.meta.url)).toString('base64')}`

// `mark` is the monogram's share of the icon's width.
const outputs = [
  { file: 'pwa-192x192.png', size: 192, mark: 0.84 },
  { file: 'pwa-512x512.png', size: 512, mark: 0.84 },
  { file: 'apple-touch-icon-180x180.png', size: 180, mark: 0.8 },
  // Maskable: launchers crop to a circle or squircle, so the mark sits inside the middle 60 %.
  { file: 'maskable-512x512.png', size: 512, mark: 0.62 },
  { file: 'favicon-64x64.png', size: 64, mark: 0.92 },
  // The Mark component's tile: the monogram on forge black, like the app icon, so it reads on
  // any ground (shown at up to 32 px, so 96 px for sharp screens).
  { file: 'brand/mark-96.png', size: 96, mark: 0.86 },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const { file, size, mark } of outputs) {
  await page.setViewportSize({ width: size, height: size })
  const markSize = Math.round(size * mark)
  await page.setContent(`
    <body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${FORGE}">
      <img src="${monogram}" width="${markSize}" height="${markSize}" style="display:block">
    </body>`)
  // Wait for the monogram to decode: a screenshot taken before that is a blank black square.
  await page.locator('img').evaluate((img) => (img as HTMLImageElement).decode())
  // …and for two frames, so the decoded image has been painted before the shot.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.screenshot({ path: `public/${file}` })
  console.log('wrote public/' + file)
}
await browser.close()
