// Which Supabase region answers fastest from here (P1)? A project's region cannot change later,
// so it is chosen by measurement: the TLS handshake to each Americas AWS region's public endpoint
// is the floor of every request the app will make. Sends nothing but the handshake.
// Run from web/: `node scripts/measure-regions.ts` (15 rounds; pass a number for more).
import { connect } from 'node:tls'

const regions: Record<string, string> = {
  'us-east-1': 'East US (North Virginia)',
  'us-east-2': 'East US (Ohio)',
  'us-west-1': 'West US (North California)',
  'us-west-2': 'West US (Oregon)',
  'ca-central-1': 'Canada (Central)',
  'sa-east-1': 'South America (São Paulo)',
}
const rounds = Number(process.argv[2] ?? 15)

function handshake(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now()
    const socket = connect({ host, port: 443, servername: host, timeout: 5000 }, () => {
      const took = performance.now() - startedAt
      socket.end()
      resolve(took)
    })
    socket.on('timeout', () => {
      socket.destroy()
      reject(new Error('timeout'))
    })
    socket.on('error', reject)
  })
}

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!

const results: { region: string; median: number; p90: number; failed: number }[] = []
for (const region of Object.keys(regions)) {
  const host = `dynamodb.${region}.amazonaws.com`
  const times: number[] = []
  let failed = 0
  // One warm-up, so DNS and the route are not counted.
  await handshake(host).catch(() => undefined)
  for (let round = 0; round < rounds; round++) {
    try {
      times.push(await handshake(host))
    } catch {
      failed += 1
    }
  }
  times.sort((a, b) => a - b)
  results.push({ region, median: times.length ? percentile(times, 50) : Infinity, p90: times.length ? percentile(times, 90) : Infinity, failed })
}

results.sort((a, b) => a.median - b.median)
console.log(`TLS handshake from here, ${rounds} rounds each (ms):`)
for (const { region, median, p90, failed } of results) {
  console.log(`  ${region.padEnd(13)} ${regions[region]!.padEnd(28)} median ${median.toFixed(0).padStart(4)}   p90 ${p90.toFixed(0).padStart(4)}${failed ? `   ${failed} failed` : ''}`)
}
console.log(`Fastest: ${results[0]?.region}`)
