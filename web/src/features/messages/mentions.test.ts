import { describe, expect, it } from 'vitest'
import { insertMention, isEveryoneWord, matchMentionables, mentionAt, splitMentions } from './mentions.ts'

describe('mentionAt', () => {
  it('the @ being typed, at the start or after a space or punctuation', () => {
    expect(mentionAt('@be', 3)).toEqual({ start: 0, query: 'be' })
    expect(mentionAt('hola @be', 8)).toEqual({ start: 5, query: 'be' })
    expect(mentionAt('(@', 2)).toEqual({ start: 1, query: '' })
    expect(mentionAt('hola @be.ta', 11)).toEqual({ start: 5, query: 'be.ta' })
  })
  it('never inside an email address, nor after the name ended', () => {
    expect(mentionAt('ana@fmroom', 10)).toBeNull()
    expect(mentionAt('hola @beto ', 11)).toBeNull()
    expect(mentionAt('sin arroba', 10)).toBeNull()
  })
})

describe('choosing', () => {
  it('puts @username and a space in place of what was typed', () => {
    expect(insertMention('hola @be y más', { start: 5, query: 'be' }, 8, 'beto')).toEqual({ text: 'hola @beto y más', caret: 11 })
  })
  it('matches the start of the username or of a word of the name, ignoring accents and capitals', () => {
    const people = [
      { id: '1', name: 'Beto Gómez', username: 'beto', avatarUrl: null },
      { id: '2', name: 'Ana', username: 'ana_g', avatarUrl: null },
      { id: '3', name: 'Caro', username: 'carolina', avatarUrl: null },
    ]
    expect(matchMentionables(people, 'GOM').map((p) => p.id)).toEqual(['1'])
    expect(matchMentionables(people, 'car').map((p) => p.id)).toEqual(['3'])
    expect(matchMentionables(people, '').map((p) => p.id)).toEqual(['1', '2', '3'])
    expect(matchMentionables(people, 'eto')).toEqual([])
  })
})

describe('splitMentions', () => {
  const kind = (username: string) => (username === 'ana' ? ('self' as const) : username === 'beto' ? ('other' as const) : null)
  it('mentions the message really has become parts; everything else stays text', () => {
    expect(splitMentions('Hola @beto y @ana, no @caro ni ana@x.com.', kind)).toEqual([
      { kind: 'text', text: 'Hola ' },
      { kind: 'mention', username: 'beto', self: false },
      { kind: 'text', text: ' y ' },
      { kind: 'mention', username: 'ana', self: true },
      { kind: 'text', text: ', no @caro ni ana@x.com.' },
    ])
  })
  it('a trailing period is punctuation; capitals are the same person', () => {
    expect(splitMentions('Listo, @Beto.', kind)).toEqual([
      { kind: 'text', text: 'Listo, ' },
      { kind: 'mention', username: 'beto', self: false },
      { kind: 'text', text: '.' },
    ])
  })
})

describe('mentioning everyone (O9)', () => {
  const people = [{ id: 'b', name: 'Beto Marín', username: 'beto', avatarUrl: null }, { id: 't', name: 'Tomás', username: 'tomas', avatarUrl: null }]
  it('offers everyone first when what is typed starts "todos" or "all", inserting that word', () => {
    expect(matchMentionables(people, 'to', 8, 'Todos en este canal').map((p) => p.username)).toEqual(['todos', 'tomas'])
    expect(matchMentionables(people, 'al', 8, 'Todos en este canal').map((p) => p.username)).toEqual(['all'])
    expect(matchMentionables(people, 'be', 8, 'Todos en este canal').map((p) => p.username)).toEqual(['beto'])
    expect(matchMentionables(people, 'to').map((p) => p.username)).toEqual(['tomas'])
  })
  it('draws @todos and @all as chips when the reader says so', () => {
    const parts = splitMentions('@todos reunión, y @all.', (username) => (isEveryoneWord(username) ? 'self' : null))
    expect(parts.filter((part) => part.kind === 'mention').map((part) => (part.kind === 'mention' ? part.username : ''))).toEqual(['todos', 'all'])
    expect(isEveryoneWord('allison')).toBe(false)
  })
})
