import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'
import { PageHeader } from '@/components/PageHeader.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { useMyChannels } from '@/features/channels/queries.ts'
import { avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import type { Task } from '@/features/tasks/api.ts'
import { TaskList } from '@/features/tasks/components/TaskList.tsx'
import { useDeleteTask, useUpdateTask } from '@/features/tasks/mutations.ts'
import { useMyTasks } from '@/features/tasks/queries.ts'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/_app/tasks')({ component: TasksPage })

/** My tasks in every conversation I am in (O6), grouped by status, moved from here. */
function TasksPage() {
  const t = useT()
  const navigate = useNavigate()
  const { data: me } = useMyProfile()
  const myId = me?.id ?? null
  const { data: tasks, isPending } = useMyTasks(myId)
  const { data: channels } = useMyChannels()
  const { data: directory } = useDirectory()
  const update = useUpdateTask(myId)
  const remove = useDeleteTask()

  const conversations = useMemo(() => new Map((channels ?? []).map((channel) => [channel.id, channel])), [channels])
  const nameOf = (id: string | null) => {
    const person = directory?.find((profile) => profile.id === id)
    return person?.display_name || person?.username || t('messages.someone')
  }
  const myProfile = directory?.find((profile) => profile.id === myId)
  const companyAdmin = me?.role === 'admin' && me.status === 'active'
  const channelOf = (task: Task) => conversations.get(task.channel_id)
  // Only tasks of conversations I am still in: my_channels() is the list of those.
  const shown = (tasks ?? []).filter((task) => conversations.has(task.channel_id))

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={t('task.mine')} />
      <TaskList
        tasks={shown}
        loading={tasks === undefined && isPending}
        ownerOf={(ownerId) => ({ id: ownerId, name: myProfile?.display_name || myProfile?.username || '', avatarUrl: avatarUrl(myProfile?.avatar_path ?? null), former: false })}
        whereOf={(channelId) => {
          const channel = conversations.get(channelId)
          if (!channel) return null
          return (
            <Link to="/c/$channelId" params={{ channelId }} className="text-caption">
              {channel.kind === 'dm' ? nameOf(channel.dm_user_id) : `#${channel.name ?? ''}`}
            </Link>
          )
        }}
        readOnly={(task) => channelOf(task)?.archived_at != null}
        canDelete={(task) => {
          const channel = channelOf(task)
          return task.created_by === myId || (channel !== undefined && channel.kind !== 'dm' && (channel.role === 'admin' || companyAdmin))
        }}
        onStatus={(task, status) => update.mutate({ task, changes: { status } }, { onError: () => showToast({ title: t('task.failed'), tone: 'danger' }) })}
        onDelete={(task) => remove.mutate(task, { onError: () => showToast({ title: t('task.deleteFailed'), tone: 'danger' }) })}
        onOpenMessage={(task) => {
          if (task.source_message_id) void navigate({ to: '/c/$channelId', params: { channelId: task.channel_id }, search: { at: task.source_message_id } })
        }}
      />
    </main>
  )
}
