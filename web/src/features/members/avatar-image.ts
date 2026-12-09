// A profile picture made on the device: the middle square, 384 px, WebP where the browser can
// encode it and JPEG where it cannot (Safari returns a PNG when asked for WebP), stepped down in
// quality until it is under 100 kB. Only pixels are drawn, so a photo's location and other
// metadata never leave the device. Loaded only when a picture is chosen.

import { canvasEncoder, drawTo, IMAGE_FORMATS, ImageUnreadable, readBitmap } from '@/lib/image.ts'

export const AVATAR_SIZE = 384
export const AVATAR_MAX_BYTES = 100 * 1024

export { ImageUnreadable }

const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45]

/** The largest centred square of a width × height picture. */
export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height)
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side }
}

type Encode = (type: string, quality: number) => Promise<Blob>

/**
 * Tries each format from the best quality down. A browser that does not make a format returns
 * another type (always PNG): then the next format is tried.
 */
export async function encodeUnderLimit(encode: Encode, maxBytes = AVATAR_MAX_BYTES) {
  for (const format of IMAGE_FORMATS) {
    for (const quality of QUALITIES) {
      const blob = await encode(format.type, quality)
      if (blob.type !== format.type) break
      if (blob.size <= maxBytes) return { blob, extension: format.extension }
    }
  }
  throw new ImageUnreadable()
}

export async function makeAvatar(file: Blob) {
  if (!file.type.startsWith('image/')) throw new ImageUnreadable()
  // Applies the photo's rotation flag (imageOrientation 'from-image' is the default).
  const bitmap = await readBitmap(file)
  const { x, y, side } = centerSquare(bitmap.width, bitmap.height)
  const canvas = drawTo(bitmap, AVATAR_SIZE, AVATAR_SIZE, { x, y, side })
  bitmap.close()
  return encodeUnderLimit(canvasEncoder(canvas))
}
