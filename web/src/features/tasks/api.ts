import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only tasks file that reads from Supabase (O6).

export type Task = Database['public']['Tables']['tasks']['Row']
export type TaskStatus = Database['public']['Enums']['task_status']

const COLUMNS = 'id, channel_id, title, owner_id, due_date, status, source_message_id, created_by, created_at, updated_at, completed_at'

/** A conversation's tasks: one request when its Tareas tab opens. */
export async function getChannelTasks(channelId: string): Promise<Task[]> {
  const { data, error } = await supabase.from('tasks').select(COLUMNS).eq('channel_id', channelId)
  if (error) throw error
  return data
}

/** My tasks, and everyone's (O8), in every conversation I am in: one request for /tasks. */
export async function getMyTasks(myId: string): Promise<Task[]> {
  const { data, error } = await supabase.from('tasks').select(COLUMNS).or(`owner_id.eq.${myId},owner_id.is.null`)
  if (error) throw error
  return data
}
