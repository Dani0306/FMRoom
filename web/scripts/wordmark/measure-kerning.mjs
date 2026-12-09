// Reads each letter's kerned x position (font units) for render-wordmark.py.
// node scripts/wordmark/measure-kerning.mjs <font fixed at wght 800, wdth 80> <out.json>
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
const font = readFileSync(process.argv[2]).toString('base64')
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.setContent(`<style>@font-face{font-family:W;src:url(data:font/ttf;base64,${font})}
  span{font-family:W;font-size:1000px;line-height:1;white-space:pre;font-kerning:normal}</style><span id=w>FMROOM</span>`)
await page.evaluate(() => document.fonts.ready)
const xs = await page.evaluate(() => {
  const span = document.getElementById('w'); const node = span.firstChild; const left = span.getBoundingClientRect().left
  const range = document.createRange(); const out = []
  for (let i = 0; i < node.length; i++) { range.setStart(node, i); range.setEnd(node, i + 1); out.push(range.getBoundingClientRect().left - left) }
  return out
})
writeFileSync(process.argv[3], JSON.stringify(xs))
console.log('x offsets (font units):', xs.map((x) => x.toFixed(1)).join(' '))
await browser.close()
