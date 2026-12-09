import { canvasEncoder, drawTo, encodeBest, fitWithin, readBitmap, type Encoded } from '@/lib/image.ts'

// Pictures drawn again before upload (M6): a full copy at most 2,560 px on its longest side and a
// small copy at most 640 px, WebP or JPEG. Only pixels leave the device: the location and every
// other metadata stay behind, and the rotation flag is applied. Anything else (a GIF, whose frames
// a canvas would lose, a PDF, a song) is sent as it is, as a file.

export const FULL_SIDE = 2560
export const THUMB_SIDE = 640
const DRAWN = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])

export type Prepared =
  | { kind: 'image'; full: Encoded; thumb: Encoded; width: number; height: number }
  | { kind: 'file'; blob: Blob; extension: string; type: string }

/** The extension a stored file gets: its own, lowercased, if it is a plain one; else `bin`. */
export function extensionOf(name: string): string {
  return /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? 'bin'
}

export async function prepare(file: File): Promise<Prepared> {
  const asFile: Prepared = { kind: 'file', blob: file, extension: extensionOf(file.name), type: file.type || 'application/octet-stream' }
  if (!DRAWN.has(file.type)) return asFile
  let bitmap: ImageBitmap
  try {
    bitmap = await readBitmap(file)
  } catch {
    // A picture this browser cannot read (HEIC in Chrome) still goes, as a file.
    return asFile
  }
  const size = fitWithin(bitmap.width, bitmap.height, FULL_SIDE)
  const small = fitWithin(bitmap.width, bitmap.height, THUMB_SIDE)
  const full = await encodeBest(canvasEncoder(drawTo(bitmap, size.width, size.height)), 0.85)
  const thumb = await encodeBest(canvasEncoder(drawTo(bitmap, small.width, small.height)), 0.8)
  bitmap.close()
  return { kind: 'image', full, thumb, width: size.width, height: size.height }
}
