// Budget 1 measures exactly what the browser downloads before the first screen: the
// entry script and every chunk it preloads, read from the built index.html (`npm run size`
// builds first). Lazy route chunks and the English dictionary are not in it.
import { readFileSync } from 'node:fs'

const html = readFileSync('dist/index.html', 'utf8')
const entry = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map(
  (match) => `dist/${match[1]}`,
)
if (entry.length === 0) throw new Error('No entry script found in dist/index.html')

export default [
  { name: 'Entry JavaScript (budget 1)', path: entry, limit: '180 kB', gzip: true },
  { name: 'CSS (budget 2)', path: 'dist/assets/*.css', limit: '20 kB', gzip: true },
  // For the record only: every chunk, including the ones loaded on demand.
  { name: 'All JavaScript (not a budget)', path: 'dist/assets/*.js', gzip: true },
]
