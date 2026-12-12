import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { listen, onResync } from '@/lib/realtime.ts'
import { getChannelTasks, getMyTasks, type Task, type TaskStatus } from './api.ts'

export type { Task, TaskStatus }

// A conversation's tasks and mine, painted from the device, asked once when shown, kept current
// by task_changed on the conversations' topics (O6).

export const channelTasksQuery = (channelId: string) =>
  queryOptions({ queryKey: ['tasks', channelId], queryFn: () => getChannelTasks(channelId), staleTime: 30_000 })

export const myTasksQuery = (myId: string) => queryOptions({ queryKey: ['tasks', 'mine'], queryFn: () => getMyTasks(myId), staleTime: 30_000 })

export function useChannelTasks(channelId: string, enabled: boolean) {
  return useQuery({ ...channelTasksQuery(channelId), enabled })
}

export function useMyTasks(myId: string | null) {
  return useQuery({ ...myTasksQuery(myId ?? ''), enabled: myId !== null })
}

const upsert = (list: Task[] | undefined, task: Task) =>
  list ? (list.some((item) => item.id === task.id) ? list.map((item) => (item.id === task.id ? task : item)) : [...list, task]) : list

/** A task as it now is, here or from another browser: into its conversation's list and, if it is mine, into mine. */
export function applyTask(client: QueryClient, task: Task, myId: string | null): void {
  client.setQueryData<Task[]>(['tasks', task.channel_id], (list) => upsert(list, task))
  client.setQueryData<Task[]>(['tasks', 'mine'], (list) => {
    if (!list) return list
    // Mine, or everyone's (O8).
    if (task.owner_id === myId || task.owner_id === null) return upsert(list, task)
    return list.filter((item) => item.id !== task.id)
  })
}

export function removeTask(client: QueryClient, id: string, channelId: string): void {
  client.setQueryData<Task[]>(['tasks', channelId], (list) => list?.filter((item) => item.id !== id))
  client.setQueryData<Task[]>(['tasks', 'mine'], (list) => list?.filter((item) => item.id !== id))
}

const STATUSES = new Set(['todo', 'doing', 'done'])
function isTask(value: unknown): value is Task {
  const task = value as Partial<Task> | null
  return typeof task?.id === 'string' && typeof task.channel_id === 'string' && typeof task.title === 'string' && STATUSES.has(task.status ?? '')
}

/**
 * task_changed on each conversation's topic (the same joins as messages, M2): the task patched
 * in by id, or taken out when deleted. A reconnect asks every task list again.
 */
export function useTaskTopics(client: QueryClient, channelIds: string[], enabled: boolean, myId: string | null) {
  const joined = useRef(new Map<string, () => void>())
  const me = useRef(myId)
  useEffect(() => {
    me.current = myId
  }, [myId])
  const key = enabled ? channelIds.slice().sort().join(',') : ''
  useEffect(() => {
    const wanted = new Set(key ? key.split(',') : [])
    for (const [id, stop] of joined.current) {
      if (!wanted.has(id)) {
        stop()
        joined.current.delete(id)
      }
    }
    for (const id of wanted) {
      if (joined.current.has(id)) continue
      joined.current.set(
        id,
        listen(`channel:${id}`, 'task_changed', (payload) => {
          const deleted = payload as { id?: unknown; channel_id?: unknown; deleted?: unknown }
          if (deleted.deleted === true && typeof deleted.id === 'string' && typeof deleted.channel_id === 'string') removeTask(client, deleted.id, deleted.channel_id)
          else if (isTask(payload)) applyTask(client, payload, me.current)
        }),
      )
    }
  }, [client, key])
  // A reconnect may have missed changes: every task list asks again (painted meanwhile from the cache).
  useEffect(() => (enabled ? onResync(() => void client.invalidateQueries({ queryKey: ['tasks'] })) : undefined), [client, enabled])
  useEffect(() => {
    const current = joined.current
    return () => {
      for (const stop of current.values()) stop()
      current.clear()
    }
  }, [])
}
