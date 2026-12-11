// Budget 4 (P3): Lighthouse's mobile performance score on the live sign-in page, 90 or more.
// Lighthouse replays the load under its simulated slow 4G and a 4× slower CPU, on the installed
// Chrome, and scores what it predicts. Reads only the public sign-in page; sends nothing else.
// Run from web/: `npm run lighthouse` (a URL may follow; 3 runs, the median kept).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.argv[2] ?? 'https://room.forestmediarecords.com/login'
const RUNS = 3
const BUDGET = 90
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

type Report = { categories: { performance: { score: number } }; audits: Record<string, { numericValue?: number }> }

const dir = mkdtempSync(join(tmpdir(), 'fmroom-lighthouse-'))
const runs: { score: number; fcp: number; lcp: number; tbt: number; cls: number; si: number }[] = []
try {
  for (let run = 1; run <= RUNS; run++) {
    const out = join(dir, `run-${run}.json`)
    execFileSync(
      join(import.meta.dirname, '..', 'node_modules', '.bin', 'lighthouse'),
      [url, '--form-factor=mobile', '--only-categories=performance', '--output=json', `--output-path=${out}`, '--quiet', '--chrome-flags=--headless=new'],
      { env: { ...process.env, CHROME_PATH: CHROME }, stdio: 'inherit' },
    )
    const report = JSON.parse(readFileSync(out, 'utf8')) as Report
    const ms = (id: string) => Math.round(report.audits[id]?.numericValue ?? Number.NaN)
    runs.push({
      score: Math.round(report.categories.performance.score * 100),
      fcp: ms('first-contentful-paint'),
      lcp: ms('largest-contentful-paint'),
      tbt: ms('total-blocking-time'),
      si: ms('speed-index'),
      cls: Number((report.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4)),
    })
    console.log(`run ${run}: score ${runs.at(-1)!.score}`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

const median = runs.toSorted((a, b) => a.score - b.score)[Math.floor(RUNS / 2)]!
console.log(`\n${url}, mobile (simulated slow 4G, 4× CPU), median of ${RUNS}:`)
console.log(
  `  performance ${median.score} (budget ${BUDGET}); first contentful paint ${median.fcp} ms, largest ${median.lcp} ms, speed index ${median.si} ms, total blocking ${median.tbt} ms, layout shift ${median.cls}`,
)
if (median.score < BUDGET) {
  console.error(`Budget 4 fails: ${median.score} < ${BUDGET}`)
  process.exit(1)
}
