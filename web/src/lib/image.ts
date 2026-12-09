// Pictures drawn on the device: a canvas, encoded as WebP where the browser can and JPEG where it
// cannot (Safari hands back a PNG when asked for WebP, silently). Only pixels are drawn, so a
// photo's location and every other metadata never leave the device, and its rotation flag is
// applied by createImageBitmap. Used by the profile picture (A5) and by pictures in messages (M6).

export const IMAGE_FORMATS = [
  { type: 'image/webp', extension: 'webp' },
  { type: 'image/jpeg', extension: 'jpg' },
] as const

export class ImageUnreadable extends Error {
  constructor() {
    super('The picture could not be read')
  }
}

export type Encoded = { blob: Blob; extension: string; type: string }

/** The picture, read and turned upright; ImageUnreadable if the browser cannot read it. */
export async function readBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    throw new ImageUnreadable()
  }
}

/** Fits width × height within a longest side, never enlarging. */
export function fitWithin(width: number, height: number, longest: number) {
  const scale = Math.min(1, longest / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** A canvas holding the picture at the given size. */
export function drawTo(bitmap: ImageBitmap, width: number, height: number, source?: { x: number; y: number; side: number }) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new ImageUnreadable()
  context.imageSmoothingQuality = 'high'
  if (source) context.drawImage(bitmap, source.x, source.y, source.side, source.side, 0, 0, width, height)
  else context.drawImage(bitmap, 0, 0, width, height)
  return canvas
}

export function canvasEncoder(canvas: HTMLCanvasElement) {
  return (type: string, quality: number) =>
    new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ImageUnreadable())), type, quality))
}

/** The first format the browser really makes (WebP, then JPEG), at one quality. */
export async function encodeBest(encode: (type: string, quality: number) => Promise<Blob>, quality: number): Promise<Encoded> {
  for (const format of IMAGE_FORMATS) {
    const blob = await encode(format.type, quality)
    if (blob.type === format.type) return { blob, extension: format.extension, type: format.type }
  }
  throw new ImageUnreadable()
}
