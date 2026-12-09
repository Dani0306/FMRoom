// Makes a VAPID key pair for Web Push (O4) with Node's WebCrypto, and writes it where each half
// belongs, both files git-ignored:
//   web/.env.local            VITE_VAPID_PUBLIC_KEY (public by design: the applicationServerKey)
//   supabase/functions/.env   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (the function's)
// It never overwrites a key already there, and never prints the private key.
// Run from web/: `node scripts/vapid-keys.ts`. The cloud's own pair is made in P1, as secrets.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const web = resolve(import.meta.dirname, '..')
const appEnv = resolve(web, '.env.local')
const functionsEnv = resolve(web, '../supabase/functions/.env')

const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) // 65 bytes, uncompressed
const publicKey = Buffer.from(raw).toString('base64url')
const privateKey = jwk.d! // 32 bytes, base64url

function has(file: string, name: string): boolean {
  return existsSync(file) && new RegExp(`^${name}=.+`, 'm').test(readFileSync(file, 'utf8'))
}
function append(file: string, lines: string[]) {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const separator = before === '' || before.endsWith('\n') ? '' : '\n'
  writeFileSync(file, `${before}${separator}${lines.join('\n')}\n`)
}

if (has(functionsEnv, 'VAPID_PRIVATE_KEY') || has(appEnv, 'VITE_VAPID_PUBLIC_KEY')) {
  console.log('A VAPID key is already set; nothing changed. Delete both lines to make a new pair.')
  process.exit(0)
}
append(functionsEnv, [
  '# Web Push (O4), local only: made by web/scripts/vapid-keys.ts',
  `VAPID_PUBLIC_KEY=${publicKey}`,
  `VAPID_PRIVATE_KEY=${privateKey}`,
  'VAPID_SUBJECT=mailto:push@fmroom.test',
])
append(appEnv, [`VITE_VAPID_PUBLIC_KEY=${publicKey}`])
console.log('Wrote a new VAPID pair: the public key to web/.env.local, the pair to supabase/functions/.env.')
console.log('Restart `npm run dev` and the local stack (`supabase stop && supabase start`) to read them.')
