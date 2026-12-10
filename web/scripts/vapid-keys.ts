// Makes a VAPID key pair for Web Push (O4) with Node's WebCrypto, and writes it where each half
// belongs, both files git-ignored:
//   web/.env.local            VITE_VAPID_PUBLIC_KEY (public by design: the applicationServerKey)
//   supabase/functions/.env   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (the function's)
// It never overwrites a key already there, and never prints the private key.
// Run from web/: `node scripts/vapid-keys.ts`.
// `--cloud` (P1) makes the cloud's own pair instead, into two other git-ignored files:
//   web/.env.cloud.local                      VITE_VAPID_PUBLIC_KEY (read by `npm run build:cloud`)
//   supabase/functions/.env.cloud.local       the pair and the subject, for `supabase secrets set`
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const web = resolve(import.meta.dirname, '..')
const cloud = process.argv.includes('--cloud')
const appEnv = resolve(web, cloud ? '.env.cloud.local' : '.env.local')
const functionsEnv = resolve(web, cloud ? '../supabase/functions/.env.cloud.local' : '../supabase/functions/.env')
const subject = cloud ? 'https://room.forestmediarecords.com' : 'mailto:push@fmroom.test'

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
  `# Web Push (O4), ${cloud ? 'the cloud project' : 'local only'}: made by web/scripts/vapid-keys.ts`,
  `VAPID_PUBLIC_KEY=${publicKey}`,
  `VAPID_PRIVATE_KEY=${privateKey}`,
  `VAPID_SUBJECT=${subject}`,
])
append(appEnv, [`VITE_VAPID_PUBLIC_KEY=${publicKey}`])
if (cloud) {
  console.log('Wrote the cloud VAPID pair: the public key to web/.env.cloud.local, the pair to supabase/functions/.env.cloud.local.')
  console.log('Next (README): supabase secrets set --env-file supabase/functions/.env.cloud.local, then delete that file.')
} else {
  console.log('Wrote a new VAPID pair: the public key to web/.env.local, the pair to supabase/functions/.env.')
  console.log('Restart `npm run dev` and the local stack (`supabase stop && supabase start`) to read them.')
}
