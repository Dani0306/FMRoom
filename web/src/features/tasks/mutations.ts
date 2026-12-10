import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createTask, deleteTask, TaskFailed, updateTask, type NewTask, type TaskChanges } from './api-writes.ts'
import type { Task } from './api.ts'
import { applyTask, removeTask } from './queries.ts'

export { TaskFailed }
export type { NewTask, TaskChanges }

// The tasks mutations (O6): shown at once, put back on a refusal. Run now or fail: a change kept
// offline and made later could undo a newer one from someone else.

type Snapshot = { channel?: Task[]; mine?: Task[] }

function useSnapshot() {
  const client = useQueryClient()
  return {
    client,
    take: (channelId: string): Snapshot => ({
      channel: client.getQueryData<Task[]>(['tasks', channelId]),
      mine: client.getQueryData<Task[]>(['tasks', 'mine']),
    }),
    restore: (channelId: string, snapshot: Snapshot | undefined) => {
      if (!snapshot) return
      client.setQueryData(['tasks', channelId], snapshot.channel)
      client.setQueryData(['tasks', 'mine'], snapshot.mine)
    },
  }
}

export function useCreateTask(myId: string | null) {
  const { client, take, restore } = useSnapshot()
  return useMutation({
    mutationFn: (task: NewTask) => createTask(task),
    networkMode: 'always',
    onMutate: (task) => {
      const snapshot = take(task.channel_id)
      const now = new Date().toISOString()
      applyTask(
        client,
        { ...task, status: 'todo', created_by: myId, created_at: now, updated_at: now, completed_at: null },
        myId,
      )
      return snapshot
    },
    onError: (_error, task, snapshot) => restore(task.channel_id, snapshot),
  })
}

export function useUpdateTask(myId: string | null) {
  const { client, take, restore } = useSnapshot()
  return useMutation({
    mutationFn: ({ task, changes }: { task: Task; changes: TaskChanges }) => updateTask(task.id, changes),
    networkMode: 'always',
    onMutate: ({ task, changes }) => {
      const snapshot = take(task.channel_id)
      const status = changes.status ?? task.status
      const completed = status === 'done' ? (task.completed_at ?? new Date().toISOString()) : null
      applyTask(client, { ...task, ...changes, completed_at: completed }, myId)
      return snapshot
    },
    onError: (_error, { task }, snapshot) => restore(task.channel_id, snapshot),
  })
}

export function useDeleteTask() {
  const { client, take, restore } = useSnapshot()
  return useMutation({
    mutationFn: (task: Task) => deleteTask(task.id),
    networkMode: 'always',
    onMutate: (task) => {
      const snapshot = take(task.channel_id)
      removeTask(client, task.id, task.channel_id)
      return snapshot
    },
    onError: (_error, task, snapshot) => restore(task.channel_id, snapshot),
  })
}
