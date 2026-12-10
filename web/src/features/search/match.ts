// What a search matched, found again in the text as written (O5): the database folds accents and
// capitals away, so the browser folds each character the same way, keeping where it came from,
// and marks the original letters. Plain functions, tested on their own.

/** Lower case without accents, as the database's private.fold(). */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** The words of a query as search() reads them: folded, split on anything not a letter or digit. */
export function searchWords(query: string): string[] {
  return foldText(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** search() needs 2 letters at least. */
export function searchable(query: string): boolean {
  return searchWords(query).join('').length >= 2
}

export type Part = { text: string; match: boolean }

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

/**
 * The text cut into parts, the matched ones marked: for messages, each word where a word starts
 * with it (as search() matches); for file names, anywhere.
 */
export function markMatches(text: string, words: string[], where: 'start' | 'anywhere'): Part[] {
  // The folded text, and for each folded character the original one it came from.
  const chars = Array.from(text)
  let folded = ''
  const origin: number[] = []
  const starts: number[] = [] // offset in `text` of each original character
  let offset = 0
  chars.forEach((char, index) => {
    starts.push(offset)
    offset += char.length
    const piece = foldText(char)
    folded += piece
    for (let i = 0; i < piece.length; i++) origin.push(index)
  })
  starts.push(offset)

  const marked = new Array<boolean>(chars.length).fill(false)
  for (const word of words) {
    if (!word) continue
    let from = folded.indexOf(word)
    while (from !== -1) {
      if (where === 'anywhere' || !isWordChar(folded[from - 1])) {
        const first = origin[from]!
        const last = origin[from + word.length - 1]!
        for (let i = first; i <= last; i++) marked[i] = true
      }
      from = folded.indexOf(word, from + 1)
    }
  }

  const parts: Part[] = []
  chars.forEach((char, index) => {
    const match = marked[index]!
    const previous = parts.at(-1)
    if (previous && previous.match === match) previous.text += char
    else parts.push({ text: char, match })
  })
  return parts
}

/**
 * About `length` characters of a long text around its first match, cut at spaces, with "…" where
 * something was left out; a short text whole.
 */
export function snippet(text: string, words: string[], length = 220): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= length) return flat
  const parts = markMatches(flat, words, 'start')
  let at = 0
  for (const part of parts) {
    if (part.match) break
    at += part.text.length
  }
  if (at >= flat.length) at = 0
  let start = Math.max(0, at - Math.floor(length / 4))
  if (start > 0) {
    const space = flat.indexOf(' ', start)
    start = space !== -1 && space < at ? space + 1 : start
  }
  let end = Math.min(flat.length, start + length)
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end)
    end = space > at ? space : end
  }
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}
