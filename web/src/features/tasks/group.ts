import type { Task, TaskStatus } from './api.ts'

// How tasks are grouped and ordered (O6). Plain functions, tested on their own.

export const STATUSES: TaskStatus[] = ['todo', 'doing', 'done']

/** By due date (none last), then by when it was made; done ones by when they were done, newest first. */
function order(a: Task, b: Task): number {
  if (a.status === 'done' && b.status === 'done') return (b.completed_at ?? '').localeCompare(a.completed_at ?? '')
  if (a.due_date !== b.due_date) {
    if (a.due_date === null) return 1
    if (b.due_date === null) return -1
    return a.due_date.localeCompare(b.due_date)
  }
  return a.created_at.localeCompare(b.created_at)
}

export function groupTasks(tasks: Task[]): Record<TaskStatus, Task[]> {
  const groups: Record<TaskStatus, Task[]> = { todo: [], doing: [], done: [] }
  for (const task of tasks) groups[task.status].push(task)
  for (const status of STATUSES) groups[status].sort(order)
  return groups
}

/** A task's title from a message's text: its first line with text, up to 200 characters. */
export function titleFromMessage(body: string): string {
  const line = body.split('\n').map((part) => part.trim()).find(Boolean) ?? ''
  return line.length > 200 ? `${line.slice(0, 199).trimEnd()}…` : line
}
