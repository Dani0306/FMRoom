import { useState } from 'react'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { useChannelMembers, type MyChannel } from '@/features/channels/queries.ts'
import { avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'
import type { Task } from './api.ts'
import { TaskForm, type TaskValues } from './components/TaskForm.tsx'
import { TaskList, type Owner } from './components/TaskList.tsx'
import { titleFromMessage } from './group.ts'
import { useCreateTask, useDeleteTask, useUpdateTask } from './mutations.ts'
import { useChannelTasks } from './queries.ts'

/** A task from a message: its text (made into a title here) and its id. */
export type TaskDraft = { key: number; body: string; sourceMessageId: string }

type TaskPanelProps = {
  channel: MyChannel
  /** A task from a message (its actions' Crear tarea): the form, filled in. */
  draft: TaskDraft | null
  onOpenMessage: (messageId: string) => void
}

/**
 * A conversation's tasks (O6): a form to make one, then the list. Loaded with the channel panel's
 * Tareas tab, never in the first screen.
 */
export default function TaskPanel({ channel, draft, onOpenMessage }: TaskPanelProps) {
  const t = useT()
  const { data: me } = useMyProfile()
  const myId = me?.id ?? null
  const { data: tasks, isPending } = useChannelTasks(channel.id, true)
  const { data: members } = useChannelMembers(channel.id, true)
  const { data: directory } = useDirectory()
  const create = useCreateTask(myId)
  const update = useUpdateTask(myId)
  const remove = useDeleteTask()
  const [editing, setEditing] = useState<Task | null>(null)
  // A new form after each task made (it starts empty again).
  const [formKey, setFormKey] = useState(0)

  // Archived (O6), or a channel the first admin reads without being in it (A9).
  const readOnly = channel.archived_at !== null || channel.viewOnly === true
  const profile = (id: string) => directory?.find((person) => person.id === id)
  const ownerOf = (id: string): Owner => {
    const person = profile(id)
    return { id, name: person?.display_name || person?.username || t('messages.someone'), avatarUrl: avatarUrl(person?.avatar_path ?? null), former: person?.status === 'removed' }
  }
  const people = (members ?? [])
    .map((member) => profile(member.user_id))
    .filter((person) => person?.status === 'active')
    .map((person) => ({ id: person!.id, name: person!.display_name || person!.username || '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const companyAdmin = me?.role === 'admin' && me.status === 'active'
  const canDelete = (task: Task) => task.created_by === myId || (channel.kind !== 'dm' && (channel.role === 'admin' || companyAdmin))
  const failed = () => showToast({ title: t('task.failed'), tone: 'danger' })

  function make(values: TaskValues) {
    if (!myId) return
    create.mutate(
      {
        id: crypto.randomUUID(),
        channel_id: channel.id,
        title: values.title,
        owner_id: values.ownerId,
        due_date: values.due,
        // Only the form opened from a message links back to it; the next ones start empty.
        source_message_id: formKey === 0 ? (draft?.sourceMessageId ?? null) : null,
      },
      { onError: failed },
    )
    setFormKey((key) => key + 1)
  }

  return (
    <div className="flex flex-col gap-6">
      {readOnly ? (
        <InlineAlert tone="neutral">{t(channel.viewOnly ? 'task.viewOnly' : 'task.readOnly')}</InlineAlert>
      ) : editing ? (
        <section aria-label={t('task.editing')} className="flex flex-col gap-3">
          <h3 className="text-body font-semibold">{t('task.editing')}</h3>
          <TaskForm
            key={`edit-${editing.id}`}
            initial={{ title: editing.title, ownerId: editing.owner_id, due: editing.due_date }}
            people={people}
            submitLabel={t('task.save')}
            busy={update.isPending}
            autoFocusTitle
            onCancel={() => setEditing(null)}
            onSubmit={(values) => {
              update.mutate({ task: editing, changes: { title: values.title, owner_id: values.ownerId, due_date: values.due } }, { onError: failed })
              setEditing(null)
            }}
          />
        </section>
      ) : myId ? (
        <section aria-label={t('task.new')} className="flex flex-col gap-3">
          <h3 className="text-body font-semibold">{t('task.new')}</h3>
          <TaskForm
            key={`new-${draft?.key ?? 0}-${formKey}`}
            initial={{ title: formKey === 0 && draft ? titleFromMessage(draft.body) : '', ownerId: myId, due: null }}
            people={people.length > 0 ? people : [{ id: myId, name: ownerOf(myId).name }]}
            submitLabel={t('task.create')}
            busy={create.isPending}
            autoFocusTitle={draft !== null && formKey === 0}
            onSubmit={make}
          />
        </section>
      ) : null}
      <TaskList
        tasks={tasks ?? []}
        loading={tasks === undefined && isPending}
        ownerOf={ownerOf}
        readOnly={() => readOnly}
        canDelete={canDelete}
        onStatus={(task, status) => update.mutate({ task, changes: { status } }, { onError: failed })}
        onEdit={(task) => setEditing(task)}
        onDelete={(task) => remove.mutate(task, { onError: () => showToast({ title: t('task.deleteFailed'), tone: 'danger' }) })}
        onOpenMessage={(task) => task.source_message_id && onOpenMessage(task.source_message_id)}
      />
    </div>
  )
}
