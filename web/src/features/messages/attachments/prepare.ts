import { withoutLocation } from '@/lib/exif.ts'
import { canvasEncoder, drawTo, encodeBest, fitWithin, readBitmap, type Encoded } from '@/lib/image.ts'
import { readVideo } from './video.ts'

// Pictures drawn again before upload (M6): a full copy at most 2,560 px on its longest side and a
// small copy at most 640 px, WebP or JPEG. Only pixels leave the device: the location and every
// other metadata stay behind, and the rotation flag is applied. Anything else (a GIF, whose frames
// a canvas would lose, a PDF, a song) is sent as it is, as a file.
//
// 037: in "original quality" a picture is sent as it is (a JPEG with its location zeroed in
// place), with a small copy made here so it shows in the conversation. A video, in either mode,
// is sent as it is, with its size, length and a poster read here.

export const FULL_SIDE = 2560
export const THUMB_SIDE = 640
export const VIDEO_MAX_MS = 60 * 60 * 1000
const DRAWN = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])

/** "Foto o video" (smaller, no metadata) or "Archivo · calidad original" (byte for byte). */
export type AttachMode = 'media' | 'original'

export type Prepared =
  | { kind: 'image'; full: Encoded; thumb: Encoded; width: number; height: number; original: boolean }
  | { kind: 'video'; blob: Blob; extension: string; type: string; poster: Encoded | null; width: number; height: number; durationMs: number }
  | { kind: 'file'; blob: Blob; extension: string; type: string }

/** The extension a stored file gets: its own, lowercased, if it is a plain one; else `bin`. */
export function extensionOf(name: string): string {
  return /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? 'bin'
}

export async function prepare(file: File, mode: AttachMode = 'media'): Promise<Prepared> {
  const extension = extensionOf(file.name)
  const type = file.type || 'application/octet-stream'
  const asFile: Prepared = { kind: 'file', blob: file, extension, type }
  if (type.startsWith('video/')) {
    const facts = await readVideo(file, THUMB_SIDE)
    // Longer than the database allows a video (an hour): it still goes, as a file.
    return facts && facts.durationMs <= VIDEO_MAX_MS
      ? { kind: 'video', blob: file, extension, type, poster: facts.poster, width: facts.width, height: facts.height, durationMs: facts.durationMs }
      : asFile
  }
  if (!DRAWN.has(type)) return asFile
  let bitmap: ImageBitmap
  try {
    bitmap = await readBitmap(file)
  } catch {
    // A picture this browser cannot read (HEIC in Chrome) still goes, as a file.
    return asFile
  }
  const small = fitWithin(bitmap.width, bitmap.height, THUMB_SIDE)
  const thumb = await encodeBest(canvasEncoder(drawTo(bitmap, small.width, small.height)), 0.8)
  if (mode === 'original') {
    const { width, height } = bitmap
    bitmap.close()
    const cleaned = type === 'image/jpeg' ? withoutLocation(new Uint8Array(await file.arrayBuffer())) : null
    const blob = cleaned ? new Blob([cleaned.buffer as ArrayBuffer], { type }) : file
    return { kind: 'image', full: { blob, extension, type }, thumb, width, height, original: true }
  }
  const size = fitWithin(bitmap.width, bitmap.height, FULL_SIDE)
  const full = await encodeBest(canvasEncoder(drawTo(bitmap, size.width, size.height)), 0.85)
  bitmap.close()
  return { kind: 'image', full, thumb, width: size.width, height: size.height, original: false }
}
