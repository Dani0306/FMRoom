import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'device' | 'light' | 'dark'
export type Theme = 'light' | 'dark'
export const THEME_CHOICES: readonly ThemeChoice[] = ['device', 'light', 'dark']

// The same key the inline script in index.html reads before the first paint. Keep them in step.
export const THEME_STORAGE_KEY = 'fmroom:theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

let choice: ThemeChoice = readChoice()
const listeners = new Set<() => void>()

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'device'
  } catch {
    return 'device'
  }
}

function deviceTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

/** The theme a choice resolves to on this device right now. */
export function resolveTheme(value: ThemeChoice): Theme {
  return value === 'device' ? deviceTheme() : value
}

function apply() {
  document.documentElement.dataset.theme = resolveTheme(choice)
  for (const listener of listeners) listener()
}

/** Saves the choice on this device and applies it at once. */
export function setThemeChoice(next: ThemeChoice): void {
  choice = next
  try {
    if (next === 'device') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Without storage the choice lasts for this visit.
  }
  apply()
}

/** Follows the device's setting while the choice is "device". Call once, at start. */
export function watchDeviceTheme(): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const query = matchMedia(DARK_QUERY)
  const onChange = () => {
    if (choice === 'device') apply()
  }
  query.addEventListener('change', onChange)
  apply()
  return () => query.removeEventListener('change', onChange)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice)
}
