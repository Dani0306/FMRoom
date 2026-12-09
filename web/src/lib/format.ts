import type { Key, Locale } from '@/lib/i18n/index.ts'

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

// Labels for fixed values: the one place they are chosen. Each returns a dictionary key.

export function companyRoleLabel(role: 'admin' | 'member'): Key {
  return role === 'admin' ? 'role.admin' : 'role.member'
}

export function profileStatusLabel(status: 'invited' | 'active' | 'removed'): Key {
  return status === 'invited' ? 'status.invited' : status === 'removed' ? 'status.removed' : 'status.active'
}

export function channelKindLabel(kind: 'public' | 'private'): Key {
  return kind === 'public' ? 'channel.kind.public' : 'channel.kind.private'
}
