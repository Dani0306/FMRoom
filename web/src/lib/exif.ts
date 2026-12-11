// 037: a JPEG sent in original quality keeps every byte of its picture, its rotation and its
// camera details, but not where it was taken. The location lives in the EXIF block's GPS
// directory (and sometimes in an XMP block): both are overwritten in place, so nothing is
// re-encoded and the file keeps its length. Formats other than JPEG are returned untouched.

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 }
const GPS_POINTER = 0x8825
const XMP_ID = 'http://ns.adobe.com/xap/1.0/\0'

const latin1 = new TextDecoder('latin1')
const ascii = (bytes: Uint8Array, at: number, length: number) => latin1.decode(bytes.subarray(at, Math.min(at + length, bytes.length)))

/** A copy of the JPEG's bytes with its GPS data zeroed; null when the bytes are not a JPEG. */
export function withoutLocation(input: Uint8Array): Uint8Array | null {
  if (input[0] !== 0xff || input[1] !== 0xd8) return null
  const bytes = input.slice()
  let at = 2
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!
    // Start of scan: the picture itself follows, and no metadata after it.
    if (marker === 0xda || marker === 0xd9) break
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!
    const start = at + 4
    const end = at + 2 + length
    if (length < 2 || end > bytes.length) break
    if (marker === 0xe1) {
      if (ascii(bytes, start, 6) === 'Exif\0\0') clearGps(bytes, start + 6, end)
      else if (ascii(bytes, start, XMP_ID.length) === XMP_ID) clearXmpGps(bytes, start + XMP_ID.length, end)
    }
    at = end
  }
  return bytes
}

/** Zeroes the GPS directory of the TIFF structure at `tiff`, and every value it points to. */
function clearGps(bytes: Uint8Array, tiff: number, end: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const order = ascii(bytes, tiff, 2)
  if (order !== 'II' && order !== 'MM') return
  const little = order === 'II'
  const u16 = (offset: number) => view.getUint16(offset, little)
  const u32 = (offset: number) => view.getUint32(offset, little)
  const inside = (offset: number, size: number) => offset >= tiff && offset + size <= end

  const ifd0 = tiff + u32(tiff + 4)
  if (!inside(ifd0, 2)) return
  let gps: number | null = null
  const count0 = u16(ifd0)
  for (let i = 0; i < count0; i++) {
    const entry = ifd0 + 2 + i * 12
    if (!inside(entry, 12)) return
    if (u16(entry) === GPS_POINTER) gps = tiff + u32(entry + 8)
  }
  if (gps === null || !inside(gps, 2)) return
  const count = u16(gps)
  for (let i = 0; i < count; i++) {
    const entry = gps + 2 + i * 12
    if (!inside(entry, 12)) break
    const size = (TYPE_SIZE[u16(entry + 2)] ?? 1) * u32(entry + 4)
    // A value over 4 bytes lives elsewhere in the block: zero it where it is.
    if (size > 4) {
      const value = tiff + u32(entry + 8)
      if (inside(value, size)) bytes.fill(0, value, value + size)
    }
    bytes.fill(0, entry, entry + 12)
  }
  // No entries left: a reader finds an empty GPS directory.
  view.setUint16(gps, 0, little)
}

/** An XMP block that mentions a location is blanked (spaces keep its length); others are kept. */
function clearXmpGps(bytes: Uint8Array, start: number, end: number) {
  if (!ascii(bytes, start, end - start).includes('GPS')) return
  bytes.fill(0x20, start, end)
}
