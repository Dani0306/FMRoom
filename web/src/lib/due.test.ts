import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dueLabel, isOverdue, localDate, taskStatusLabel } from './format.ts'
import { en } from './i18n/en.ts'
import { es } from './i18n/es.ts'

// Due dates (O6) are dates, not moments: in Medellín (UTC−5), at 23:30 on the 9th it is already
// the 10th in UTC, and a date read as midnight UTC would be the evening before.
let zone: string | undefined
beforeAll(() => {
  zone = process.env.TZ
  process.env.TZ = 'America/Bogota'
})
afterAll(() => {
  process.env.TZ = zone
})

const lateOn9th = new Date('2026-12-10T04:30:00.000Z') // 23:30 on the 9th in Medellín
const earlyOn10th = new Date('2026-12-10T05:30:00.000Z') // 00:30 on the 10th in Medellín

describe('due dates in the person own day', () => {
  it('today is the date where the person is, not in UTC', () => {
    expect(localDate(lateOn9th)).toBe('2026-12-09')
    expect(localDate(earlyOn10th)).toBe('2026-12-10')
  })
  it('a task due today reads as today late in the evening, and tomorrow as tomorrow', () => {
    expect(dueLabel('2026-12-09', lateOn9th, 'es')).toEqual({ relative: 'today' })
    expect(dueLabel('2026-12-10', lateOn9th, 'es')).toEqual({ relative: 'tomorrow' })
    expect(dueLabel('2026-12-10', earlyOn10th, 'es')).toEqual({ relative: 'today' })
  })
  it('another date reads as its own day, with its year when not this one', () => {
    expect(dueLabel('2026-12-24', lateOn9th, 'es')).toEqual({ text: '24 dic' })
    expect(dueLabel('2026-12-24', lateOn9th, 'en')).toEqual({ text: 'Dec 24' })
    expect(dueLabel('2027-01-02', lateOn9th, 'es')).toEqual({ text: '2 ene 2027' })
  })
  it('overdue: before today and not done', () => {
    expect(isOverdue('2026-12-08', 'todo', lateOn9th)).toBe(true)
    expect(isOverdue('2026-12-09', 'todo', lateOn9th)).toBe(false)
    expect(isOverdue('2026-12-08', 'done', lateOn9th)).toBe(false)
    expect(isOverdue(null, 'todo', lateOn9th)).toBe(false)
    expect(isOverdue('2026-12-09', 'doing', earlyOn10th)).toBe(true)
  })
  it('the status labels', () => {
    expect([es[taskStatusLabel('todo')], es[taskStatusLabel('doing')], es[taskStatusLabel('done')]]).toEqual(['Por hacer', 'En curso', 'Hecha'])
    expect([en[taskStatusLabel('todo')], en[taskStatusLabel('doing')], en[taskStatusLabel('done')]]).toEqual(['To do', 'In progress', 'Done'])
  })
})
