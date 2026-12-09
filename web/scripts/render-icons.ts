// Draws the app icons from scripts/monogram.png (FMR's monogram, cut from the center of the
// vinyl logo by brightness) on forge black, with the installed Chrome (Playwright), so no
// image tool is needed. Run after changing the source:  node scripts/render-icons.ts
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

const FORGE = '#0B0B0D'
const source = (name: string) => `data:image/png;base64,${readFileSync(new URL(name, import.meta.url)).toString('base64')}`
const monogram = source('./monogram.png')
// For 24 px: the same cut with its contrast stretched (scripts/monogram-small.png, made with
// ffmpeg's colorlevels from monogram.png), so the chrome still reads at that size.
const monogramSmall = source('./monogram-small.png')

// `mark` is the monogram's share of the icon's width.
const outputs: { file: string; size: number; mark: number; small?: boolean }[] = [
  { file: 'pwa-192x192.png', size: 192, mark: 0.84 },
  { file: 'pwa-512x512.png', size: 512, mark: 0.84 },
  { file: 'apple-touch-icon-180x180.png', size: 180, mark: 0.8 },
  // Maskable: launchers crop to a circle or squircle, so the mark sits inside the middle 60 %.
  { file: 'maskable-512x512.png', size: 512, mark: 0.62 },
  { file: 'favicon-64x64.png', size: 64, mark: 0.92 },
  // The Mark component's tile: the monogram on forge black, like the app icon, so it reads on
  // any ground (shown at up to 32 px, so 96 px for sharp screens).
  { file: 'brand/mark-96.png', size: 96, mark: 0.86 },
  { file: 'brand/mark-48.png', size: 48, mark: 0.98, small: true },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const { file, size, mark, small } of outputs) {
  await page.setViewportSize({ width: size, height: size })
  const markSize = Math.round(size * mark)
  await page.setContent(`
    <body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${FORGE}">
      <img src="${small ? monogramSmall : monogram}" width="${markSize}" height="${markSize}" style="display:block">
    </body>`)
  // Wait for the monogram to decode: a screenshot taken before that is a blank black square.
  await page.locator('img').evaluate((img) => (img as HTMLImageElement).decode())
  // …and for two frames, so the decoded image has been painted before the shot.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.screenshot({ path: `public/${file}` })
  console.log('wrote public/' + file)
}
await browser.close()
