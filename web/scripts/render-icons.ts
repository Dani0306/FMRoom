// Draws the app icons from scripts/icon.svg with the installed Chrome (Playwright), so no
// image tool is needed. Run after changing the SVG:  node scripts/render-icons.ts
import { chromium } from '@playwright/test'
import { copyFileSync, readFileSync } from 'node:fs'

const svg = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8')
const outputs = [
  { file: 'pwa-192x192.png', size: 192, inset: 0 },
  { file: 'pwa-512x512.png', size: 512, inset: 0 },
  { file: 'apple-touch-icon-180x180.png', size: 180, inset: 0 },
  // Maskable: launchers crop to a circle, so the mark sits inside the middle 80 %.
  { file: 'maskable-512x512.png', size: 512, inset: 0.1 },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const { file, size, inset } of outputs) {
  await page.setViewportSize({ width: size, height: size })
  const pad = Math.round(size * inset)
  await page.setContent(
    `<body style="margin:0;background:#111111"><div style="padding:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px">${svg.replace('<svg ', `<svg width="${size - 2 * pad}" height="${size - 2 * pad}" `)}</div></body>`,
  )
  await page.screenshot({ path: `public/${file}`, omitBackground: false })
  console.log('wrote public/' + file)
}
await browser.close()
copyFileSync(new URL('./icon.svg', import.meta.url), 'public/favicon.svg')
console.log('wrote public/favicon.svg')
