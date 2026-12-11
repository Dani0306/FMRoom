/** How many colors a person's initials can sit on (`[data-avatar]` in globals.css). */
export const AVATAR_HUES = 12

/**
 * A person's color, 1 to 12, from their id (035): the same on every device and in every list,
 * with nothing stored. FNV-1a over the UTF-16 code units, then the remainder.
 */
export function avatarHue(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return ((hash >>> 0) % AVATAR_HUES) + 1
}
