import { describe, expect, it } from 'vitest'
import { companyRoleLabel, formatDueDate, memberNoticeKey, notifyLabel, pluralForm, profileStatusLabel, taskNoticeKey } from './format.ts'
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

describe('task notices (O7)', () => {
  const event = (over: Partial<Parameters<typeof taskNoticeKey>[0]>) => ({ action: 'status' as const, status: 'done' as const, due_date: null, ...over })
  it('reads by what changed, a status by its new value, a date by whether it is still there', () => {
    expect(taskNoticeKey(event({ action: 'created' }))).toBe('taskNotice.created')
    expect(taskNoticeKey(event({ status: 'todo' }))).toBe('taskNotice.status.todo')
    expect(taskNoticeKey(event({ status: 'doing' }))).toBe('taskNotice.status.doing')
    expect(taskNoticeKey(event({ status: 'done' }))).toBe('taskNotice.status.done')
    expect(taskNoticeKey(event({ action: 'owner' }))).toBe('taskNotice.owner')
    expect(taskNoticeKey(event({ action: 'due', due_date: '2026-12-20' }))).toBe('taskNotice.due')
    expect(taskNoticeKey(event({ action: 'due', due_date: null }))).toBe('taskNotice.dueRemoved')
    expect(taskNoticeKey(event({ action: 'deleted' }))).toBe('taskNotice.deleted')
  })
  it('gives a date as a date, never "today", with the year only when it is another year', () => {
    const now = new Date(2026, 11, 20, 23, 30)
    expect(formatDueDate('2026-12-20', now, 'es')).toBe('20 dic')
    expect(formatDueDate('2027-01-05', now, 'en')).toBe('Jan 5, 2027')
  })
})

describe('task notices for everyone (O8)', () => {
  it('names everyone when the task has no owner', () => {
    expect(taskNoticeKey({ action: 'created', status: 'todo', due_date: null, owner_id: null })).toBe('taskNotice.createdEveryone')
    expect(taskNoticeKey({ action: 'owner', status: 'todo', due_date: null, owner_id: null })).toBe('taskNotice.ownerEveryone')
    expect(taskNoticeKey({ action: 'created', status: 'todo', due_date: null, owner_id: 'beto' })).toBe('taskNotice.created')
  })
})

describe('membership notices (C6)', () => {
  it('reads by what happened; a removal with nobody behind it is a removal from FMRoom', () => {
    expect(memberNoticeKey({ action: 'joined', actor_id: null })).toBe('memberNotice.joined')
    expect(memberNoticeKey({ action: 'added', actor_id: 'ana' })).toBe('memberNotice.added')
    expect(memberNoticeKey({ action: 'removed', actor_id: 'ana' })).toBe('memberNotice.removed')
    expect(memberNoticeKey({ action: 'removed', actor_id: null })).toBe('memberNotice.gone')
    expect(memberNoticeKey({ action: 'left', actor_id: null })).toBe('memberNotice.left')
  })
})
