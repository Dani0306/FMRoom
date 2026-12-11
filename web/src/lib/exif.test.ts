import { describe, expect, it } from 'vitest'
import { withoutLocation } from './exif.ts'

/**
 * A small JPEG-shaped file: an EXIF block with a rotation and a GPS directory (latitude reference
 * inline, latitude as three rationals stored elsewhere in the block), then a scan.
 */
function jpegWithGps(order: 'II' | 'MM' = 'II') {
  const tiff = new Uint8Array(100)
  const view = new DataView(tiff.buffer)
  const little = order === 'II'
  tiff.set([order.charCodeAt(0), order.charCodeAt(1)], 0)
  view.setUint16(2, 42, little)
  view.setUint32(4, 8, little) // IFD0 at 8
  view.setUint16(8, 2, little) // two entries
  // Orientation (0x0112), SHORT, 1, value 6 (rotated).
  view.setUint16(10, 0x0112, little); view.setUint16(12, 3, little); view.setUint32(14, 1, little); view.setUint16(18, 6, little)
  // GPS pointer (0x8825), LONG, 1, offset 38.
  view.setUint16(22, 0x8825, little); view.setUint16(24, 4, little); view.setUint32(26, 1, little); view.setUint32(30, 38, little)
  view.setUint32(34, 0, little) // no next IFD
  view.setUint16(38, 2, little) // GPS: two entries
  // GPSLatitudeRef (1), ASCII, 2, "N\0" inline.
  view.setUint16(40, 1, little); view.setUint16(42, 2, little); view.setUint32(44, 2, little); tiff.set([78, 0], 48)
  // GPSLatitude (2), RATIONAL, 3, at offset 70 (24 bytes).
  view.setUint16(52, 2, little); view.setUint16(54, 5, little); view.setUint32(56, 3, little); view.setUint32(60, 70, little)
  for (let i = 0; i < 24; i++) tiff[70 + i] = 0x11 + i
  const exif = [...'Exif\0\0'].map((c) => c.charCodeAt(0))
  const length = 2 + exif.length + tiff.length
  const scan = [0xff, 0xda, 0x00, 0x04, 0xaa, 0xbb, 0x12, 0x34, 0x56, 0xff, 0xd9]
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...exif, ...tiff, ...scan])
}

const TIFF = 2 + 4 + 6

describe('withoutLocation', () => {
  for (const order of ['II', 'MM'] as const) {
    it(`zeroes the GPS directory and its values, and nothing else (${order})`, () => {
      const input = jpegWithGps(order)
      const output = withoutLocation(input)!
      expect(output.length).toBe(input.length)
      // The latitude and its reference are gone.
      expect([...output.subarray(TIFF + 70, TIFF + 94)].every((b) => b === 0)).toBe(true)
      expect(output.subarray(TIFF + 40, TIFF + 64).every((b) => b === 0)).toBe(true)
      expect(output[TIFF + 38]).toBe(0)
      expect(output[TIFF + 39]).toBe(0)
      // Every other byte is the same: the rotation, the header, the picture itself.
      const changed = [...output].flatMap((byte, at) => (byte === input[at] ? [] : [at]))
      expect(changed.every((at) => at >= TIFF + 38 && at < TIFF + 94)).toBe(true)
      expect(output.subarray(TIFF + 8, TIFF + 38)).toEqual(input.subarray(TIFF + 8, TIFF + 38))
      expect(output.subarray(input.length - 11)).toEqual(input.subarray(input.length - 11))
    })
  }

  it('leaves the input itself alone', () => {
    const input = jpegWithGps()
    const before = input.slice()
    withoutLocation(input)
    expect(input).toEqual(before)
  })

  it('blanks an XMP block that mentions a location, keeping its length', () => {
    const id = 'http://ns.adobe.com/xap/1.0/\0'
    const body = `${id}<x:xmpmeta><exif:GPSLatitude>6,15N</exif:GPSLatitude></x:xmpmeta>`
    const bytes = [...body].map((c) => c.charCodeAt(0))
    const length = bytes.length + 2
    const input = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...bytes, 0xff, 0xd9])
    const output = withoutLocation(input)!
    expect(output.length).toBe(input.length)
    expect(new TextDecoder().decode(output)).not.toContain('6,15N')
  })

  it('returns a JPEG with no location as it was', () => {
    const input = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 1, 2, 0xff, 0xd9])
    expect(withoutLocation(input)).toEqual(input)
  })

  it('is null for anything that is not a JPEG', () => {
    expect(withoutLocation(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull()
  })
})
