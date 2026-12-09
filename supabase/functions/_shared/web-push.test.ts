// `deno test supabase/functions/_shared/web-push.test.ts`: what the function encrypts, a browser
// decrypts (RFC 8291, done here from the RFC's steps as a browser would), and the VAPID token
// verifies with the key it names (RFC 8292).
import { encrypt, encryptWith, fromBase64Url, importVapidKey, toBase64Url, vapidHeader } from './web-push.ts'

const decoder = new TextDecoder()
const encoder = new TextEncoder()

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** A browser's subscription keys. */
async function browser() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { pair, publicKey, auth, subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/test', p256dh: toBase64Url(publicKey), auth: toBase64Url(auth) } }
}

async function decrypt(body: Uint8Array<ArrayBuffer>, keys: Awaited<ReturnType<typeof browser>>): Promise<string> {
  const salt = body.slice(0, 16)
  const recordSize = new DataView(body.buffer).getUint32(16)
  const idLength = body[20]!
  const serverPublic = body.slice(21, 21 + idLength)
  const cipher = body.slice(21 + idLength)
  assert(recordSize === 4096, 'record size')
  const server = await crypto.subtle.importKey('raw', serverPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: server }, keys.pair.privateKey, 256))
  const info = new Uint8Array([...encoder.encode('WebPush: info\0'), ...keys.publicKey, ...serverPublic])
  const ikm = await hkdf(keys.auth, shared, info, 32)
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher))
  assert(plain.at(-1) === 2, 'last record delimiter')
  return decoder.decode(plain.slice(0, -1))
}

Deno.test('a payload encrypted for a subscription decrypts with its keys', async () => {
  const keys = await browser()
  const text = JSON.stringify({ title: 'Ana en #general', body: 'Canción lista ✓' })
  const body = await encrypt(encoder.encode(text), keys.subscription)
  assert((await decrypt(body, keys)) === text, 'round trip')
})

Deno.test('two pushes of the same text never look the same', async () => {
  const keys = await browser()
  const a = await encrypt(encoder.encode('hola'), keys.subscription)
  const b = await encrypt(encoder.encode('hola'), keys.subscription)
  assert(toBase64Url(a) !== toBase64Url(b), 'a new salt and key each time')
})

Deno.test('the VAPID token names the push service and verifies with the key it carries', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const publicKey = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  const vapid = { publicKey, privateKey: jwk.d!, subject: 'mailto:push@fmroom.test' }
  const header = await vapidHeader('https://fcm.googleapis.com/fcm/send/abc', vapid, await importVapidKey(vapid), 1_000_000_000)
  const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)
  assert(match, 'shape')
  const [, head, claims, signature, k] = match
  assert(k === publicKey, 'k is our public key')
  const body = JSON.parse(decoder.decode(fromBase64Url(claims!)))
  assert(body.aud === 'https://fcm.googleapis.com' && body.sub === 'mailto:push@fmroom.test' && body.exp === 1_000_000 + 12 * 3600, 'claims')
  const verifier = await crypto.subtle.importKey('raw', fromBase64Url(k!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, fromBase64Url(signature!), encoder.encode(`${head}.${claims}`))
  assert(valid, 'signature')
})

// RFC 8291, section 5 and Appendix A: the standard's own example, byte for byte. Independent of
// the decrypt above, which follows our own reading of the steps.
Deno.test("RFC 8291's example encrypts to exactly the RFC's message body", async () => {
  const join = (text: string) => text.replace(/\s+/g, '')
  const asPublic = fromBase64Url(join('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'))
  const asPrivate = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
  const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(asPublic.slice(1, 33)), y: toBase64Url(asPublic.slice(33, 65)), d: asPrivate, ext: true }
  const local = {
    privateKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
  } as CryptoKeyPair
  const subscription = {
    endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
    p256dh: join('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV- JvLexhqUzORcx aOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }
  const plaintext = fromBase64Url('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24')
  const body = await encryptWith(plaintext, subscription, local, fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'))
  // The RFC shows the header and the ciphertext apart (86 octets do not end on a base64 boundary).
  const header = fromBase64Url(join(`DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z 9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml
    mlMoZIIgDll6e3vCYLocInmYWAmS6Tlz AC8wEqKK6PBru3jl7A8`))
  const cipher = fromBase64Url(join(`8pfeW0KbunFT06SuDKoJH9Ql87S1QUrd irN6GcG7sFz1y1sqLgVi1VhjVkHsUoEs
    bI_0LpXMuGvnzQ`))
  assert(header.length === 86, 'an 86-octet header')
  assert(toBase64Url(body.slice(0, 86)) === toBase64Url(header), 'the header: salt, record size, our key')
  assert(toBase64Url(body.slice(86)) === toBase64Url(cipher), 'the ciphertext')
})
