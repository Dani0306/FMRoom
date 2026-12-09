import { describe, expect, it } from 'vitest'
import { pluralForm } from './format.ts'

describe('pluralForm', () => {
  it.each([
    ['es', 1, 'one'],
    ['es', 0, 'other'],
    ['es', 3, 'other'],
    ['en', 1, 'one'],
    ['en', 2, 'other'],
  ] as const)('%s %d is %s', (locale, count, form) => {
    expect(pluralForm(locale, count)).toBe(form)
  })
})
