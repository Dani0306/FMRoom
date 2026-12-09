// The box a picture is drawn in, in the list (M6): reserved from its stored size, so nothing moves
// when it loads (budget 7). Shared by the rows and their tests.

/** The longest side a picture is drawn at in the list. */
export const PICTURE_SIDE = 320

/** Its own shape, at most 320 × 320, never larger than it is. */
export function pictureBox(width: number, height: number) {
  const scale = Math.min(1, PICTURE_SIDE / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}
