import { afterEach, describe, expect, it } from 'vitest'
import { en } from './en.ts'
import { es } from './es.ts'
import { initI18n, setLocale, storedLocale, translate } from './index.ts'

afterEach(async () => {
  await setLocale('es')
  localStorage.clear()
})

describe('dictionaries', () => {
  it('have exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort())
  })

  it('have no empty text', () => {
    for (const dict of [es, en]) {
      for (const [key, text] of Object.entries(dict)) expect(text.trim(), key).not.toBe('')
    }
  })
})

describe('translate', () => {
  it('returns the text for a key', () => {
    expect(translate(es, 'page.settings')).toBe('Ajustes')
    expect(translate(en, 'page.settings')).toBe('Settings')
  })

  it('fills placeholders and leaves unknown ones as they are', () => {
    const dict = { ...es, 'page.settings': 'Hola {name}, {missing}' }
    expect(translate(dict, 'page.settings', { name: 'Ana' })).toBe('Hola Ana, {missing}')
  })

  it('shows the key itself when the text is missing, never a blank', () => {
    const dict = { ...es } as Record<string, string>
    delete dict['page.settings']
    expect(translate(dict as typeof es, 'page.settings')).toBe('page.settings')
  })
})

describe('language choice', () => {
  it('is Spanish when nothing is saved', () => {
    expect(storedLocale()).toBe('es')
  })

  it('remembers English and sets <html lang>', async () => {
    await setLocale('en')
    expect(storedLocale()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('loads a saved English choice before the first render', async () => {
    localStorage.setItem('fmroom:locale', 'en')
    await initI18n()
    expect(document.documentElement.lang).toBe('en')
  })

  it('ignores an unknown saved value', () => {
    localStorage.setItem('fmroom:locale', 'fr')
    expect(storedLocale()).toBe('es')
  })
})
