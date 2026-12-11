import type { Key } from '@/lib/i18n/index.ts'
import type { AreaErrorKind } from './api-writes.ts'

/** An area's name: 1 to 40 characters, no spaces at either end (the database's own check). */
export const AREA_NAME_MAX = 40

export const areaErrorKey: Record<AreaErrorKind, Key> = {
  taken: 'admin.areas.error.taken',
  invalid: 'admin.areas.error.invalid',
  not_admin: 'admin.error.not_admin',
  network: 'auth.error.network',
  unknown: 'admin.areas.error.unknown',
}

/** The name as it will be stored, or null when it cannot be one. */
export function cleanAreaName(name: string): string | null {
  const clean = name.trim().replace(/\s+/g, ' ')
  return clean.length >= 1 && clean.length <= AREA_NAME_MAX ? clean : null
}

/** How many people are in each area, from the admin's people list. */
export function areaCounts(people: { areas: { id: string }[] }[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const person of people) for (const area of person.areas) counts.set(area.id, (counts.get(area.id) ?? 0) + 1)
  return counts
}

/** A person's areas as one line: "Marketing · Diseño". */
export const areaLine = (areas: { name: string }[]) => areas.map((area) => area.name).join(' · ')
