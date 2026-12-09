// A message is plain text: the only thing ever turned into markup is an http(s) address, which
// becomes a link. Nothing in a body is HTML.

export type TextPart = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string }

const ADDRESS = /\bhttps?:\/\/[^\s<>"]+/gi
// Punctuation that usually ends a sentence, not an address.
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', "'", '"', ')', ']', '}'])

/** Strips sentence punctuation from the end; a ")" stays while it closes a "(" in the address. */
function trimAddress(address: string): string {
  let end = address.length
  while (end > 0 && TRAILING.has(address[end - 1]!)) {
    if (address[end - 1] === ')') {
      const kept = address.slice(0, end)
      if ((kept.match(/\(/g) ?? []).length >= (kept.match(/\)/g) ?? []).length) break
    }
    end -= 1
  }
  return address.slice(0, end)
}

export function linkify(body: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of body.matchAll(ADDRESS)) {
    const start = match.index ?? 0
    const address = trimAddress(match[0])
    if (start > last) parts.push({ kind: 'text', text: body.slice(last, start) })
    parts.push({ kind: 'link', text: address, href: address })
    last = start + address.length
  }
  if (last < body.length) parts.push({ kind: 'text', text: body.slice(last) })
  return parts
}
