import { describe, expect, it } from 'vitest'
import { companyRoleLabel, notifyLabel, pluralForm, profileStatusLabel } from './format.ts'
import { es } from './i18n/es.ts'
import { en } from './i18n/en.ts'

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

describe('labels for fixed values', () => {
  it.each([
    ['all', 'Todos los mensajes', 'All messages'],
    ['mentions', 'Solo menciones', 'Mentions only'],
    ['none', 'Silenciado', 'Muted'],
  ] as const)('notification level %s', (level, spanish, english) => {
    expect(es[notifyLabel(level)]).toBe(spanish)
    expect(en[notifyLabel(level)]).toBe(english)
  })
  it.each([
    ['admin', 'Administrador', 'Admin'],
    ['member', 'Miembro', 'Member'],
  ] as const)('company role %s', (role, spanish, english) => {
    expect(es[companyRoleLabel(role)]).toBe(spanish)
    expect(en[companyRoleLabel(role)]).toBe(english)
  })
  it.each([
    ['invited', 'Esperando primer ingreso', 'Waiting for first sign-in'],
    ['removed', 'Eliminado', 'Removed'],
  ] as const)('profile status %s', (status, spanish, english) => {
    expect(es[profileStatusLabel(status)]).toBe(spanish)
    expect(en[profileStatusLabel(status)]).toBe(english)
  })
})
