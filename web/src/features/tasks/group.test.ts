import { describe, expect, it } from 'vitest'
import type { Task } from './api.ts'
import { groupTasks, titleFromMessage } from './group.ts'

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  channel_id: 'c',
  title: id,
  owner_id: 'ana',
  due_date: null,
  status: 'todo',
  source_message_id: null,
  created_by: 'ana',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  completed_at: null,
  ...over,
})

describe('grouping tasks', () => {
  it('by status; by due date with no date last, then by when made; done ones newest first', () => {
    const groups = groupTasks([
      task('no-date'),
      task('later', { due_date: '2026-12-20' }),
      task('sooner', { due_date: '2026-12-10' }),
      task('no-date-older', { created_at: '2026-11-01T10:00:00Z' }),
      task('doing', { status: 'doing' }),
      task('done-old', { status: 'done', completed_at: '2026-12-01T10:00:00Z' }),
      task('done-new', { status: 'done', completed_at: '2026-12-05T10:00:00Z' }),
    ])
    expect(groups.todo.map((item) => item.id)).toEqual(['sooner', 'later', 'no-date-older', 'no-date'])
    expect(groups.doing.map((item) => item.id)).toEqual(['doing'])
    expect(groups.done.map((item) => item.id)).toEqual(['done-new', 'done-old'])
  })
})

describe('a title from a message', () => {
  it('its first line with text, up to 200 characters', () => {
    expect(titleFromMessage('\n  Revisar la mezcla  \nsegunda')).toBe('Revisar la mezcla')
    expect(titleFromMessage('')).toBe('')
    const long = titleFromMessage('x'.repeat(250))
    expect(long).toHaveLength(200)
    expect(long.endsWith('…')).toBe(true)
  })
})
