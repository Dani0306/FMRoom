import { describe, expect, it } from 'vitest'
import { hasReacted, toggledReactions } from './reactions.ts'

describe('toggledReactions (M9)', () => {
  it('adds mine to an emoji in use, after those already there', () => {
    expect(toggledReactions([{ emoji: 'heart', users: ['beto'] }], 'heart', 'ana')).toEqual([{ emoji: 'heart', users: ['beto', 'ana'] }])
  })
  it('adds a new emoji in the fixed set\'s order', () => {
    expect(toggledReactions([{ emoji: 'fire', users: ['beto'] }], 'thumbs_up', 'ana').map((r) => r.emoji)).toEqual(['thumbs_up', 'fire'])
  })
  it('takes mine back, and drops a chip nobody is left in', () => {
    const list = [
      { emoji: 'thumbs_up' as const, users: ['ana', 'beto'] },
      { emoji: 'heart' as const, users: ['ana'] },
    ]
    expect(toggledReactions(list, 'thumbs_up', 'ana')).toEqual([{ emoji: 'thumbs_up', users: ['beto'] }, { emoji: 'heart', users: ['ana'] }])
    expect(toggledReactions(list, 'heart', 'ana')).toEqual([{ emoji: 'thumbs_up', users: ['ana', 'beto'] }])
  })
  it('reads none as an empty list, and knows when I reacted', () => {
    expect(toggledReactions(undefined, 'check', 'ana')).toEqual([{ emoji: 'check', users: ['ana'] }])
    expect(hasReacted([{ emoji: 'check', users: ['ana'] }], 'check', 'ana')).toBe(true)
    expect(hasReacted([{ emoji: 'check', users: ['ana'] }], 'check', null)).toBe(false)
  })
})
