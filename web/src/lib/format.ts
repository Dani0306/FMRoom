import type { Locale } from '@/lib/i18n/index.ts'

const pluralRules = new Map<Locale, Intl.PluralRules>()

/** 'one' or 'other' for a count in this language, from the browser's own rules. */
export function pluralForm(locale: Locale, count: number): 'one' | 'other' {
  let rules = pluralRules.get(locale)
  if (!rules) {
    rules = new Intl.PluralRules(locale)
    pluralRules.set(locale, rules)
  }
  return rules.select(count) === 'one' ? 'one' : 'other'
}
