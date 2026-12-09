// Web Push with no dependency (O4), on WebCrypto, which Deno has as browsers do.
//   RFC 8291: the payload is encrypted to the browser's key (aes128gcm), so the push service
//             (Google's, Mozilla's, Apple's, Microsoft's) carries text it cannot read.
//   RFC 8292: VAPID, a short ES256 token that tells the push service the sender is us.
// Nothing here logs: a payload is someone's message.

const encoder = new TextEncoder()

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** HKDF-SHA-256: extract with `salt`, expand with `info`, `length` bytes. */
async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

export type Subscription = { endpoint: string; p256dh: string; auth: string }
export type Vapid = { publicKey: string; privateKey: string; subject: string }

/** The record size written in the header; one record holds the whole payload. */
const RECORD_SIZE = 4096

/**
 * RFC 8291: a new ECDH key pair for this message; the secret it shares with the browser's key,
 * mixed with the subscription's auth secret, gives the content key and the nonce. One record:
 * the payload, then the last-record delimiter 0x02. The header carries the salt, the record
 * size and our public key.
 */
export async function encrypt(payload: Uint8Array, subscription: Subscription): Promise<Uint8Array<ArrayBuffer>> {
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  return encryptWith(payload, subscription, local, crypto.getRandomValues(new Uint8Array(16)))
}

/** The same with the key pair and the salt given: only RFC 8291's own example calls it so. */
export async function encryptWith(
  payload: Uint8Array,
  subscription: Subscription,
  local: CryptoKeyPair,
  salt: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const browserKey = fromBase64Url(subscription.p256dh)
  const authSecret = fromBase64Url(subscription.auth)
  if (payload.length + 1 + 16 > RECORD_SIZE) throw new Error('payload too large')

  const localPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const browser = await crypto.subtle.importKey('raw', browserKey, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: browser }, local.privateKey, 256))

  const ikm = await hkdf(authSecret, shared, concat(encoder.encode('WebPush: info\0'), browserKey, localPublic), 32)
  const contentKey = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12)

  const key = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, Uint8Array.of(2))))

  const header = new Uint8Array(16 + 4 + 1 + localPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = localPublic.length
  header.set(localPublic, 21)
  return concat(header, cipher)
}

/** The VAPID signing key, from the public key (65 bytes, uncompressed) and the private scalar. */
export function importVapidKey(vapid: Vapid): Promise<CryptoKey> {
  const publicKey = fromBase64Url(vapid.publicKey)
  if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error('VAPID public key is not an uncompressed P-256 point')
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(publicKey.slice(1, 33)),
    y: toBase64Url(publicKey.slice(33, 65)),
    d: vapid.privateKey,
    ext: false,
  }
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
}

/**
 * RFC 8292: a JWT for the push service's origin, valid 12 hours (the limit is 24), signed ES256.
 * WebCrypto's ECDSA signature is already JOSE's raw r || s.
 */
export async function vapidHeader(endpoint: string, vapid: Vapid, key: CryptoKey, now = Date.now()): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = toBase64Url(
    encoder.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })),
  )
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(`${header}.${claims}`)))
  return `vapid t=${header}.${claims}.${toBase64Url(signature)}, k=${vapid.publicKey}`
}

/**
 * Sends one push. Answers the push service's status: 201 delivered (or queued), 404 or 410 the
 * subscription is gone, anything else a failure not retried. Never throws for a status.
 */
export async function sendPush(
  subscription: Subscription,
  payload: unknown,
  vapid: Vapid,
  key: CryptoKey,
  options: { ttl: number; urgency: 'very-low' | 'low' | 'normal' | 'high' },
): Promise<number> {
  const body = await encrypt(encoder.encode(JSON.stringify(payload)), subscription)
  const response = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(subscription.endpoint, vapid, key),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(options.ttl),
      Urgency: options.urgency,
    },
    body,
    signal: AbortSignal.timeout(10_000),
  })
  await response.body?.cancel()
  return response.status
}
