import { describe, expect, it } from 'vitest'
import { areaCounts, areaLine, cleanAreaName } from './areas.ts'

describe('cleanAreaName', () => {
  it('trims and folds runs of spaces', () => {
    expect(cleanAreaName('  Eventos   y  shows ')).toBe('Eventos y shows')
  })
  it('refuses an empty name and one over 40 characters', () => {
    expect(cleanAreaName('   ')).toBeNull()
    expect(cleanAreaName('a'.repeat(41))).toBeNull()
    expect(cleanAreaName('a'.repeat(40))).toBe('a'.repeat(40))
  })
})

describe('areaCounts', () => {
  it('counts the people in each area', () => {
    const counts = areaCounts([{ areas: [{ id: 'a' }, { id: 'b' }] }, { areas: [{ id: 'a' }] }, { areas: [] }])
    expect(counts.get('a')).toBe(2)
    expect(counts.get('b')).toBe(1)
    expect(counts.get('c')).toBeUndefined()
  })
})

describe('areaLine', () => {
  it('joins the names', () => {
    expect(areaLine([{ name: 'Marketing' }, { name: 'Diseño' }])).toBe('Marketing · Diseño')
    expect(areaLine([])).toBe('')
  })
})
