// What the eye counts as one character (an emoji, a letter with its accent): never half of one.
const graphemes = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
const startsWithLetter = (word: string) => /^\p{L}/u.test(word)

/**
 * Up to two letters: the first of the first two words that start with a letter, or the first two
 * of a single word. Words that start with an emoji or a symbol are skipped ("🦊 Fox Ólafsson" is
 * "FÓ", P3: `"🦊"[0]` was half an emoji); a name of nothing but those keeps its first character.
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const lettered = words.filter(startsWithLetter)
  if (lettered.length === 0) return graphemes(words[0]!)[0]!
  const letters = lettered.length === 1 ? graphemes(lettered[0]!).slice(0, 2).join('') : graphemes(lettered[0]!)[0]! + graphemes(lettered[1]!)[0]!
  return letters.toLocaleUpperCase()
}
