import { supabase } from '@/lib/supabase.ts'
import type { TaskStatus } from './api.ts'

// Tasks' writes (O6), made after a press. The policies and triggers decide; these only ask.

export type TaskErrorKind = 'owner' | 'refused' | 'network' | 'unknown'

export class TaskFailed extends Error {
  readonly kind: TaskErrorKind
  constructor(kind: TaskErrorKind) {
    super(`Task change failed: ${kind}`)
    this.kind = kind
  }
}

function fail(error: { code?: string; hint?: string | null; message: string }): never {
  if (error.hint === 'owner_not_member') throw new TaskFailed('owner')
  if (error.code === '42501' || error.code === '23514') throw new TaskFailed('refused')
  if (error.message.includes('Failed to fetch')) throw new TaskFailed('network')
  throw new TaskFailed('unknown')
}

export type NewTask = {
  id: string
  channel_id: string
  title: string
  /** Null: everyone in the conversation (O8). */
  owner_id: string | null
  due_date: string | null
  source_message_id: string | null
}

/** Created with an id made here, so a repeated press stores it once (a duplicate key is success). */
export async function createTask(task: NewTask): Promise<void> {
  const { error } = await supabase.from('tasks').insert(task)
  if (error && error.code !== '23505') fail(error)
}

export type TaskChanges = Partial<{ title: string; owner_id: string | null; due_date: string | null; status: TaskStatus }>

/** A change the policies let through changes one row; none means it was refused (left, archived). */
export async function updateTask(id: string, changes: TaskChanges): Promise<void> {
  const { data, error } = await supabase.from('tasks').update(changes).eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new TaskFailed('refused')
}

export async function deleteTask(id: string): Promise<void> {
  const { data, error } = await supabase.from('tasks').delete().eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new TaskFailed('refused')
}
