import { describe, expect, it, vi } from 'vitest'
import { AVATAR_MAX_BYTES, centerSquare, encodeUnderLimit, ImageUnreadable, makeAvatar } from './avatar-image.ts'

describe('centerSquare', () => {
  it('cuts the middle of a wide picture', () => {
    expect(centerSquare(4000, 3000)).toEqual({ x: 500, y: 0, side: 3000 })
  })
  it('cuts the middle of a tall picture', () => {
    expect(centerSquare(1080, 1920)).toEqual({ x: 0, y: 420, side: 1080 })
  })
  it('keeps a square as it is', () => {
    expect(centerSquare(500, 500)).toEqual({ x: 0, y: 0, side: 500 })
  })
})

const blobOf = (type: string, size: number) => new Blob([new Uint8Array(size)], { type })

describe('encodeUnderLimit', () => {
  it('uses WebP at the best quality when it fits', async () => {
    const encode = vi.fn(async (type: string) => blobOf(type, 40_000))
    const result = await encodeUnderLimit(encode)
    expect(result.extension).toBe('webp')
    expect(encode).toHaveBeenCalledOnce()
    expect(encode).toHaveBeenCalledWith('image/webp', 0.85)
  })

  it('steps the quality down until the picture is under the limit', async () => {
    const encode = vi.fn(async (type: string, quality: number) => blobOf(type, quality > 0.6 ? AVATAR_MAX_BYTES + 1 : 90_000))
    const result = await encodeUnderLimit(encode)
    expect(result).toMatchObject({ extension: 'webp' })
    expect(encode.mock.calls.map(([, quality]) => quality)).toEqual([0.85, 0.75, 0.65, 0.55])
  })

  it('falls back to JPEG when the browser returns a PNG for WebP (Safari)', async () => {
    const encode = vi.fn(async (type: string) => (type === 'image/webp' ? blobOf('image/png', 500_000) : blobOf(type, 30_000)))
    const result = await encodeUnderLimit(encode)
    expect(result.extension).toBe('jpg')
    expect(result.blob.type).toBe('image/jpeg')
    expect(encode).toHaveBeenCalledTimes(2)
  })

  it('gives up when nothing fits', async () => {
    await expect(encodeUnderLimit(async (type) => blobOf(type, AVATAR_MAX_BYTES * 10))).rejects.toBeInstanceOf(ImageUnreadable)
  })
})

describe('makeAvatar', () => {
  it('refuses a file that is not a picture before reading it', async () => {
    await expect(makeAvatar(new Blob(['%PDF'], { type: 'application/pdf' }))).rejects.toBeInstanceOf(ImageUnreadable)
  })
})
