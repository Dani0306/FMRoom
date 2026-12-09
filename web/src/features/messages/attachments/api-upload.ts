import { supabase, supabaseKey, supabaseUrl } from '@/lib/supabase.ts'

// Uploads to the attachments bucket (M6), the one file of this folder that talks to Storage. XHR,
// not supabase-js, for its upload progress events. Up to 6 MB in one request; beyond, resumable
// (TUS: create, then PATCH chunks of exactly 6 MB, HEAD to learn the offset after a dropped
// connection). A fresh token for each request: access tokens last 5 minutes (A6).

export const CHUNK = 6 * 1024 * 1024
const BUCKET = 'attachments'
const RETRIES = 3

export class UploadFailed extends Error {
  readonly aborted: boolean
  constructor(aborted = false) {
    super(aborted ? 'Upload cancelled' : 'Upload failed')
    this.aborted = aborted
  }
}

async function headers(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new UploadFailed()
  return { Authorization: `Bearer ${data.session.access_token}`, apikey: supabaseKey }
}

/** One XHR: resolves with its status and response headers; rejects on a network error or abort. */
function send(
  method: string,
  url: string,
  head: Record<string, string>,
  body: Blob | null,
  signal: AbortSignal,
  onProgress?: (sent: number) => void,
): Promise<{ status: number; header: (name: string) => string | null }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new UploadFailed(true))
    const xhr = new XMLHttpRequest()
    xhr.open(method, url)
    for (const [name, value] of Object.entries(head)) xhr.setRequestHeader(name, value)
    if (onProgress) xhr.upload.onprogress = (event) => onProgress(event.loaded)
    xhr.onload = () => resolve({ status: xhr.status, header: (name) => xhr.getResponseHeader(name) })
    xhr.onerror = () => reject(new UploadFailed())
    xhr.onabort = () => reject(new UploadFailed(true))
    signal.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(body)
  })
}

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))

/** Stores a file at `path`, reporting the share sent (0 to 1). Never overwrites. */
export async function uploadObject(path: string, blob: Blob, contentType: string, onProgress: (share: number) => void, signal: AbortSignal) {
  if (blob.size <= CHUNK) {
    const response = await send(
      'POST',
      `${supabaseUrl}/storage/v1/object/${BUCKET}/${path}`,
      { ...(await headers()), 'Content-Type': contentType, 'x-upsert': 'false' },
      blob,
      signal,
      (sent) => onProgress(sent / Math.max(blob.size, 1)),
    )
    if (response.status !== 200) throw new UploadFailed()
    onProgress(1)
    return
  }
  await resumable(path, blob, contentType, onProgress, signal)
}

async function resumable(path: string, blob: Blob, contentType: string, onProgress: (share: number) => void, signal: AbortSignal) {
  const tus = { 'Tus-Resumable': '1.0.0' }
  const created = await send(
    'POST',
    `${supabaseUrl}/storage/v1/upload/resumable`,
    {
      ...(await headers()),
      ...tus,
      'Upload-Length': String(blob.size),
      'Upload-Metadata': [
        `bucketName ${base64(BUCKET)}`,
        `objectName ${base64(path)}`,
        `contentType ${base64(contentType)}`,
        `cacheControl ${base64('3600')}`,
      ].join(','),
      'x-upsert': 'false',
    },
    null,
    signal,
  )
  const location = created.header('Location')
  if (created.status !== 201 || !location) throw new UploadFailed()
  const at = new URL(location, supabaseUrl).toString()
  // Cancelled while under way: the half-stored upload is ended too (best effort; the daily sweep
  // takes the rest). Never once it has finished: that file is the message's.
  const end = () => void headers().then((head) => fetch(at, { method: 'DELETE', headers: { ...head, ...tus } })).catch(() => {})
  signal.addEventListener('abort', end, { once: true })

  let offset = 0
  let failures = 0
  while (offset < blob.size) {
    const chunk = blob.slice(offset, offset + CHUNK)
    try {
      const response = await send(
        'PATCH',
        at,
        { ...(await headers()), ...tus, 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' },
        chunk,
        signal,
        (sent) => onProgress((offset + sent) / blob.size),
      )
      if (response.status !== 204) throw new UploadFailed()
      offset = Number(response.header('Upload-Offset') ?? offset + chunk.size)
      failures = 0
    } catch (error) {
      if (error instanceof UploadFailed && error.aborted) throw error
      // A dropped connection: ask where the server is, and go on from there.
      if (++failures > RETRIES) throw new UploadFailed()
      const asked = await send('HEAD', at, { ...(await headers()), ...tus }, null, signal)
      offset = Number(asked.header('Upload-Offset') ?? offset)
    }
  }
  signal.removeEventListener('abort', end)
  onProgress(1)
}

/** Removes my own uploads of a message not sent (a cancelled file). */
export async function removeUploads(paths: string[]) {
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
}
