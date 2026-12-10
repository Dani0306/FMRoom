import type { Message } from './api.ts'

// What may be done to a message, decided in one place. A courtesy only: the database decides
// (M1's guard, M4's policy).

export type MessageAction = 'reply' | 'task' | 'copy' | 'edit' | 'delete'

export type ActionContext = {
  myId: string | null
  /** I may delete others' messages here: its admin, or an active company admin; never in a direct message. */
  canModerate: boolean
  /** An archived channel: read-only. */
  readOnly: boolean
  /** I may write here (M5's Responder): not read-only, and not a direct message with someone removed. */
  canWrite: boolean
}

/** The actions on a message, in menu order. None while it is sending, not sent, or deleted. */
export function messageActions(message: Message & { state?: 'sending' | 'failed' }, context: ActionContext): MessageAction[] {
  if (message.state || message.deleted_at) return []
  const mine = message.author_id !== null && message.author_id === context.myId
  // Crear tarea (O6) beside Responder, where I may write.
  const actions: MessageAction[] = context.canWrite && !context.readOnly ? ['reply', 'task', 'copy'] : ['copy']
  if (context.readOnly) return actions
  if (mine) actions.push('edit')
  if (mine || context.canModerate) actions.push('delete')
  return actions
}

/** Whether a row offers actions at all (its "…" and long press). */
export function hasActions(message: Message & { state?: 'sending' | 'failed' }): boolean {
  return !message.state && !message.deleted_at
}
