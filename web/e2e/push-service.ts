// A push service of the tests' own (O4), so no test needs the internet: it listens on this Mac,
// send-push reaches it from the containers at host.docker.internal (allowed by the local seed
// only), and the test decrypts what arrives as a browser would and checks the VAPID token.
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify, type ECDH } from 'node:crypto'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'

export type Received = { path: string; headers: IncomingHttpHeaders; body: Buffer; at: number }

export async function startPushService() {
  const received: Received[] = []
  /** A status to answer for a path (201 otherwise): 410 says the subscription is gone. */
  const answers = new Map<string, number>()
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const path = request.url ?? '/'
      received.push({ path, headers: request.headers, body: Buffer.concat(chunks), at: Date.now() })
      response.writeHead(answers.get(path) ?? 201).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve))
  const port = (server.address() as AddressInfo).port
  const origin = `http://host.docker.internal:${port}`
  return {
    origin,
    received,
    answers,
    /** What reached a path, in order. */
    at: (path: string) => received.filter((push) => push.path === path),
    /** Waits for the nth push to a path (counting from 1). */
    async next(path: string, count: number, timeout = 8000): Promise<Received> {
      const until = Date.now() + timeout
      while (Date.now() < until) {
        const pushes = received.filter((push) => push.path === path)
        if (pushes.length >= count) return pushes[count - 1]!
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`no push #${count} within ${timeout} ms`)
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

export type BrowserKeys = { ecdh: ECDH; publicKey: Buffer; auth: Buffer; p256dh: string; authText: string }

/** A browser's subscription keys: a P-256 pair and a 16-byte auth secret. */
export function browserKeys(): BrowserKeys {
  const ecdh = createECDH('prime256v1')
  const publicKey = ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, publicKey, auth, p256dh: publicKey.toString('base64url'), authText: auth.toString('base64url') }
}

const hkdf = (ikm: Buffer, salt: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', ikm, salt, info, length))

/** RFC 8291, as the browser does it: the header, the shared secret, the keys, AES-128-GCM. */
export function decryptPush(body: Buffer, keys: BrowserKeys): unknown {
  const salt = body.subarray(0, 16)
  const idLength = body[20]!
  const serverPublic = body.subarray(21, 21 + idLength)
  const cipher = body.subarray(21 + idLength)
  const shared = keys.ecdh.computeSecret(serverPublic)
  const ikm = hkdf(shared, keys.auth, Buffer.concat([Buffer.from('WebPush: info\0'), keys.publicKey, serverPublic]), 32)
  const cek = hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16)
  const nonce = hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12)
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
  decipher.setAuthTag(cipher.subarray(-16))
  const plain = Buffer.concat([decipher.update(cipher.subarray(0, -16)), decipher.final()])
  const end = plain.lastIndexOf(2)
  return JSON.parse(plain.subarray(0, end).toString('utf8'))
}

/** RFC 8292: the token's claims, after checking its ES256 signature with the key it names. */
export function verifyVapid(authorization: string | undefined): { aud: string; sub: string; exp: number; k: string } {
  const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(authorization ?? '')
  if (!match) throw new Error('not a VAPID header')
  const [, header, claims, signature, k] = match as unknown as [string, string, string, string, string]
  const raw = Buffer.from(k, 'base64url')
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33, 65).toString('base64url') } })
  const valid = verify('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))
  if (!valid) throw new Error('VAPID signature does not verify')
  return { ...JSON.parse(Buffer.from(claims, 'base64url').toString('utf8')), k }
}
