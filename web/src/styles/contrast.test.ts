import { readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast } from '@/lib/contrast.ts'

// Read from disk: Vitest replaces imported CSS (even `?raw`) with an empty string.
const css = readFileSync(resolvePath(process.cwd(), 'src/styles/globals.css'), 'utf8')

// Reads the real tokens from globals.css, resolves each theme's roles to hex values,
// and checks every pair a person reads (4.5:1) or must find (3:1) in both themes.

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  if (start < 0) throw new Error(`No block for ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const match of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[match[1]!] = match[2]!.trim()
  return out
}

const primitives = block(':root {\n  /* The owner')
const themes = {
  light: block("[data-theme='light'] {"),
  dark: block("[data-theme='dark'] {"),
}

function resolve(theme: Record<string, string>, name: string): string {
  let value = theme[name] ?? primitives[name]
  if (!value) throw new Error(`Unknown token --${name}`)
  for (let depth = 0; value.startsWith('var('); depth++) {
    if (depth > 5) throw new Error(`Too deep: --${name}`)
    const ref = value.slice(6, -1)
    value = theme[ref] ?? primitives[ref] ?? ''
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`--${name} is not a hex color: ${value}`)
  return value
}

const grounds = ['surface', 'surface-soft', 'surface-raised', 'surface-hover', 'surface-selected']

// [foreground, background, minimum]
const pairs: [string, string, number][] = [
  ...grounds.flatMap((g): [string, string, number][] => [
    ['text', g, 4.5],
    ['text-muted', g, 4.5],
    ['action', g, 4.5], // links
    ['danger', g, 4.5], // error text
    ['attention-text', g, 4.5],
    ['focus', g, 3],
  ]),
  ['border', 'surface', 3],
  ['border', 'surface-soft', 3],
  ['border', 'surface-raised', 3],
  ['on-action', 'action', 4.5],
  ['on-action', 'action-hover', 4.5],
  ['on-action', 'action-pressed', 4.5],
  ['on-attention', 'attention', 4.5],
  ['on-danger', 'danger', 4.5],
  ['on-danger', 'danger-hover', 4.5],
  ['danger', 'danger-soft', 4.5],
  ['text', 'danger-soft', 4.5],
]

for (const [name, theme] of Object.entries(themes)) {
  describe(`${name} theme contrast`, () => {
    it.each(pairs)('%s on %s is at least %s:1', (fg, bg, min) => {
      const ratio = contrast(resolve(theme, fg), resolve(theme, bg))
      expect(ratio, `${fg} ${resolve(theme, fg)} on ${bg} ${resolve(theme, bg)}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min)
    })
  })
}

describe('the owner palette is kept as given', () => {
  it.each([
    ['paper', '#ffffff'],
    ['paper-soft', '#f7f6f3'],
    ['purple', '#6a2fd6'],
    ['forge', '#0b0b0d'],
    ['iron', '#ece6da'],
    ['ember', '#ff5a11'],
    ['cherry', '#c21e0e'],
  ])('--%s is %s', (name, hex) => {
    expect(primitives[name]).toBe(hex)
  })
})

// The shell (the sidebar) is a dark island in both themes: only the dark theme's text ever
// sits on it, and it must be the same forge black whichever theme the page is in.
describe('the shell', () => {
  const textOnShell: [string, number][] = [
    ['text', 4.5],
    ['text-muted', 4.5],
    ['action', 4.5],
    ['danger', 4.5],
    ['attention-text', 4.5],
    ['focus', 3],
    ['border', 3],
  ]
  it.each(textOnShell)('dark %s on the shell is at least %s:1', (fg, min) => {
    const ratio = contrast(resolve(themes.dark, fg), resolve(themes.dark, 'shell'))
    expect(ratio).toBeGreaterThanOrEqual(min)
  })

  it('is forge black in both themes', () => {
    expect(resolve(themes.light, 'shell')).toBe('#0b0b0d')
    expect(resolve(themes.dark, 'shell')).toBe('#0b0b0d')
  })

  it('stands apart from every dark ground a panel can use', () => {
    for (const ground of ['surface', 'surface-soft', 'surface-raised']) {
      expect(resolve(themes.dark, ground), ground).not.toBe(resolve(themes.dark, 'shell'))
    }
  })
})
