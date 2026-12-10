import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { Task } from './api.ts'

vi.mock('@/lib/supabase.ts', () => ({ supabase: {} }))
const { applyTask, removeTask } = await import('./queries.ts')

const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', channel_id: 'c', title: 'Revisar', owner_id: 'beto', due_date: null, status: 'todo', source_message_id: null,
  created_by: 'ana', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', completed_at: null, ...over,
})

describe('live task changes', () => {
  it('a task goes into its conversation and, while it is mine, into mine', () => {
    const client = new QueryClient()
    client.setQueryData(['tasks', 'c'], [])
    client.setQueryData(['tasks', 'mine'], [])
    applyTask(client, task(), 'beto')
    expect(client.getQueryData<Task[]>(['tasks', 'c'])).toHaveLength(1)
    expect(client.getQueryData<Task[]>(['tasks', 'mine'])).toHaveLength(1)
    applyTask(client, task({ status: 'done' }), 'beto')
    expect(client.getQueryData<Task[]>(['tasks', 'c'])?.[0]?.status).toBe('done')
    // Given to someone else: no longer mine.
    applyTask(client, task({ owner_id: 'caro' }), 'beto')
    expect(client.getQueryData<Task[]>(['tasks', 'mine'])).toEqual([])
    expect(client.getQueryData<Task[]>(['tasks', 'c'])).toHaveLength(1)
  })
  it('a list not loaded stays unloaded; a delete leaves both', () => {
    const client = new QueryClient()
    applyTask(client, task(), 'beto')
    expect(client.getQueryData(['tasks', 'c'])).toBeUndefined()
    client.setQueryData(['tasks', 'c'], [task()])
    client.setQueryData(['tasks', 'mine'], [task()])
    removeTask(client, 't1', 'c')
    expect(client.getQueryData(['tasks', 'c'])).toEqual([])
    expect(client.getQueryData(['tasks', 'mine'])).toEqual([])
  })
})
