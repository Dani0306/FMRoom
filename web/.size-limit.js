// Budget 1: the JavaScript needed before the chat is usable. That is the entry script, the
// app shell's chunk (the `_app` layout: the socket, the directory) and the channel page's own
// chunk, plus every chunk any of them imports statically, read from
// Vite's build manifest (`npm run size` builds first). Other pages, the English dictionary
// and anything loaded on a press are not in it. 220 kB confirmed by the owner on 2026-12-08.
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'))
const FIRST_SCREEN = [
  'index.html',
  'src/routes/_app.tsx?tsr-split=component',
  'src/routes/_app.c.$channelId.tsx?tsr-split=component',
]

const files = new Set()
const visit = (key) => {
  const chunk = manifest[key]
  if (!chunk) throw new Error(`Not in the build manifest: ${key}`)
  if (files.has(chunk.file)) return
  files.add(chunk.file)
  for (const imported of chunk.imports ?? []) visit(imported)
}
FIRST_SCREEN.forEach(visit)

export default [
  {
    name: 'First screen JavaScript (budget 1)',
    path: [...files].map((file) => `dist/${file}`),
    limit: '220 kB',
    gzip: true,
  },
  { name: 'CSS (budget 2)', path: 'dist/assets/*.css', limit: '20 kB', gzip: true },
  // For the record only: every chunk, including the ones loaded on demand.
  { name: 'All JavaScript (not a budget)', path: 'dist/assets/*.js', gzip: true },
]
