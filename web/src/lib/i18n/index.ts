import { useMemo, useSyncExternalStore } from 'react'
import { es, type Dictionary, type Key } from './es.ts'

export type { Key } from './es.ts'
export type Locale = 'es' | 'en'
export const LOCALES: readonly Locale[] = ['es', 'en']

const STORAGE_KEY = 'fmroom:locale'

type State = { locale: Locale; dict: Dictionary }

let state: State = { locale: 'es', dict: es }
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getState() {
  return state
}

async function loadDictionary(locale: Locale): Promise<Dictionary> {
  if (locale === 'en') return (await import('./en.ts')).en
  return es
}

/** The language saved on this device; Spanish when none is saved. */
export function storedLocale(): Locale {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'es'
  } catch {
    return 'es'
  }
}

/** Switches the language, remembers it on this device and updates `<html lang>`. */
export async function setLocale(locale: Locale): Promise<void> {
  const dict = await loadDictionary(locale)
  state = { locale, dict }
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts for this visit.
  }
  document.documentElement.lang = locale
  for (const listener of listeners) listener()
}

/** Runs before the first render, so a saved English choice never shows a flash of Spanish. */
export async function initI18n(): Promise<void> {
  const locale = storedLocale()
  if (locale === 'es') {
    document.documentElement.lang = 'es'
    return
  }
  await setLocale(locale)
}

export type TranslateValues = Record<string, string | number>

/** Looks a key up and fills `{name}` placeholders. A missing key shows itself, never a blank. */
export function translate(dict: Dictionary, key: Key, values?: TranslateValues): string {
  const text = dict[key] ?? key
  if (!values) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  )
}

/** The language on screen now, outside React. */
export function currentLocale(): Locale {
  return state.locale
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getState).locale
}

export function useT() {
  const current = useSyncExternalStore(subscribe, getState)
  return useMemo(
    () => (key: Key, values?: TranslateValues) => translate(current.dict, key, values),
    [current],
  )
}
