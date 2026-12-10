import { describe, expect, it } from 'vitest'
import { markMatches, searchable, searchWords, snippet } from './match.ts'

const marked = (parts: { text: string; match: boolean }[]) => parts.filter((part) => part.match).map((part) => part.text)

describe('the words of a search, as search() reads them', () => {
  it('folds accents and capitals, and splits on anything not a letter or digit', () => {
    expect(searchWords('  CANCIÓN  nueva!! "año"')).toEqual(['cancion', 'nueva', 'ano'])
    expect(searchWords("it's & :* (x)")).toEqual(['it', 's', 'x'])
  })
  it('needs 2 letters in all', () => {
    expect(searchable('c')).toBe(false)
    expect(searchable(' ! ')).toBe(false)
    expect(searchable('ca')).toBe(true)
    expect(searchable('a b')).toBe(true)
  })
})

describe('marking what matched, in the text as written', () => {
  it('marks the start of a word, whatever its accents and capitals', () => {
    expect(marked(markMatches('La CANCIÓN nueva y otra canción', ['canc'], 'start'))).toEqual(['CANC', 'canc'])
    expect(marked(markMatches('La canción', ['cancion'], 'start'))).toEqual(['canción'])
  })
  it('never inside a word for messages, anywhere for file names', () => {
    expect(marked(markMatches('cancionero y encanción', ['canc'], 'start'))).toEqual(['canc'])
    expect(marked(markMatches('Contrato-Final_2026.pdf', ['trato', 'final'], 'anywhere'))).toEqual(['trato', 'Final'])
  })
  it('keeps every character, marked or not', () => {
    const text = 'Ñandú, ¿cómo estás? 🎵 canción'
    expect(markMatches(text, ['como', 'cancion'], 'start').map((part) => part.text).join('')).toBe(text)
    expect(marked(markMatches(text, ['como', 'cancion'], 'start'))).toEqual(['cómo', 'canción'])
  })
})

describe('a snippet of a long message', () => {
  it('a short text whole, and a long one around its first match', () => {
    expect(snippet('Hola  a\ntodos', ['hola'])).toBe('Hola a todos')
    const long = `${'relleno '.repeat(60)}la canción está aquí ${'después '.repeat(60)}`
    const cut = snippet(long, ['cancion'], 120)
    expect(cut.startsWith('…')).toBe(true)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut).toContain('la canción está aquí')
    expect(cut.length).toBeLessThanOrEqual(124)
  })
})
