import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase.ts', () => ({
  supabaseUrl: 'http://api.test',
  supabaseKey: 'publishable',
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
}))
const { CHUNK, uploadObject } = await import('./api-upload.ts')

type Sent = { method: string; url: string; headers: Record<string, string>; size: number }
let sent: Sent[] = []
// How each request is answered, in order: a status and headers, or a network error.
let answers: ({ status: number; headers?: Record<string, string> } | 'network')[] = []

class FakeXhr {
  method = ''
  url = ''
  headers: Record<string, string> = {}
  status = 0
  responseHeaders: Record<string, string> = {}
  upload = { onprogress: null as ((event: { loaded: number }) => void) | null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  getResponseHeader(name: string) {
    return this.responseHeaders[name] ?? null
  }
  abort() {
    this.onabort?.()
  }
  send(body: Blob | null) {
    sent.push({ method: this.method, url: this.url, headers: this.headers, size: body?.size ?? 0 })
    const answer = answers.shift() ?? { status: 500 }
    queueMicrotask(() => {
      if (answer === 'network') return this.onerror?.()
      this.upload.onprogress?.({ loaded: body?.size ?? 0 })
      this.status = answer.status
      this.responseHeaders = answer.headers ?? {}
      this.onload?.()
    })
  }
}

beforeEach(() => {
  sent = []
  answers = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
})
afterEach(() => vi.unstubAllGlobals())

describe('uploadObject', () => {
  it('a small file: one request, never overwriting, with progress to the end', async () => {
    answers = [{ status: 200 }]
    const progress: number[] = []
    await uploadObject('c/m/f.pdf', new Blob(['hola']), 'application/pdf', (share) => progress.push(share), new AbortController().signal)
    expect(sent).toEqual([
      expect.objectContaining({ method: 'POST', url: 'http://api.test/storage/v1/object/attachments/c/m/f.pdf', headers: expect.objectContaining({ 'x-upsert': 'false', Authorization: 'Bearer token' }) }),
    ])
    expect(progress.at(-1)).toBe(1)
  })

  it('a large one: resumable, in 6 MB chunks; a dropped chunk goes on from the offset the server has', async () => {
    const size = CHUNK * 2 + 1000
    answers = [
      { status: 201, headers: { Location: '/storage/v1/upload/resumable/abc' } },
      { status: 204, headers: { 'Upload-Offset': String(CHUNK) } },
      'network',
      { status: 200, headers: { 'Upload-Offset': String(CHUNK) } },
      { status: 204, headers: { 'Upload-Offset': String(CHUNK * 2) } },
      { status: 204, headers: { 'Upload-Offset': String(size) } },
    ]
    await uploadObject('c/m/big.mov', new Blob([new Uint8Array(size)]), 'video/quicktime', () => {}, new AbortController().signal)
    expect(sent.map((request) => `${request.method} ${request.headers['Upload-Offset'] ?? ''} ${request.size}`)).toEqual([
      'POST  0',
      `PATCH 0 ${CHUNK}`,
      `PATCH ${CHUNK} ${CHUNK}`,
      'HEAD  0',
      `PATCH ${CHUNK} ${CHUNK}`,
      `PATCH ${CHUNK * 2} 1000`,
    ])
    expect(sent[0]!.url).toBe('http://api.test/storage/v1/upload/resumable')
    expect(sent[0]!.headers['Upload-Metadata']).toContain(`objectName ${btoa('c/m/big.mov')}`)
    expect(sent[1]!.url).toBe('http://api.test/storage/v1/upload/resumable/abc')
  })

  it('once finished, a later abort (the message was sent) never ends the stored upload', async () => {
    const size = CHUNK + 10
    const fetched = vi.fn(async () => new Response(null))
    vi.stubGlobal('fetch', fetched)
    answers = [
      { status: 201, headers: { Location: '/storage/v1/upload/resumable/xyz' } },
      { status: 204, headers: { 'Upload-Offset': String(CHUNK) } },
      { status: 204, headers: { 'Upload-Offset': String(size) } },
    ]
    const controller = new AbortController()
    await uploadObject('c/m/done.mov', new Blob([new Uint8Array(size)]), 'video/quicktime', () => {}, controller.signal)
    controller.abort()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetched).not.toHaveBeenCalled()
  })

  it('a refused upload fails; a cancelled one says it was cancelled', async () => {
    answers = [{ status: 403 }]
    await expect(uploadObject('c/m/f.pdf', new Blob(['x']), 'application/pdf', () => {}, new AbortController().signal)).rejects.toMatchObject({ aborted: false })
    const controller = new AbortController()
    controller.abort()
    await expect(uploadObject('c/m/f.pdf', new Blob(['x']), 'application/pdf', () => {}, controller.signal)).rejects.toMatchObject({ aborted: true })
  })
})
