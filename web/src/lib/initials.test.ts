import { describe, expect, it } from 'vitest'
import { initials } from './initials.ts'

describe('initials', () => {
  it.each([
    ['Ana López', 'AL'],
    ['dana', 'DA'],
    ['J', 'J'],
    ['Aleksandra Wiśniewska-Kowalczyk de la Cruz y Montgomery III', 'AW'],
    ['Ólafur Darri Ólafsson', 'ÓD'],
    ['王秀英', '王秀'],
    ['  Sam   Lee ', 'SL'],
    ['', '?'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })

  it('never cuts an emoji in half: a word starting with one is skipped', () => {
    expect(initials('🦊 Fox Ólafsson')).toBe('FÓ')
    expect(initials('👩🏽‍💻 Priya')).toBe('PR')
    expect(initials('🦊')).toBe('🦊')
    expect(initials('🦊 Fox')).not.toMatch(/�|[\uD800-\uDFFF]/)
  })

  it('keeps a letter with its accent together', () => {
    expect(initials('Đặng Thị Ngọc Hân')).toBe('ĐT')
    expect(initials('émile Zola')).toBe('ÉZ'.normalize('NFD'))
  })
})
