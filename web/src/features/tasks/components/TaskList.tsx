import { AlarmClock, CalendarDays, Circle, CircleCheck, CircleDot, Ellipsis, Users, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Menu, type MenuItem } from '@/components/ui/Menu.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { cx } from '@/lib/cx.ts'
import { dueLabel, isOverdue, taskStatusLabel } from '@/lib/format.ts'
import { useLocale, useT, type Key } from '@/lib/i18n/index.ts'
import type { Task, TaskStatus } from '../api.ts'
import { groupTasks, STATUSES } from '../group.ts'

const statusIcon: Record<TaskStatus, LucideIcon> = { todo: Circle, doing: CircleDot, done: CircleCheck }
const groupLabel: Record<TaskStatus, Key> = { todo: 'task.group.todo', doing: 'task.group.doing', done: 'task.group.done' }

export type Owner = { id: string; name: string; avatarUrl: string | null; former: boolean }

type TaskListProps = {
  tasks: Task[]
  /** Nothing cached yet: the skeleton, only on the very first load. */
  loading: boolean
  ownerOf: (ownerId: string) => Owner
  /** On /tasks: which conversation each task is in (a link to it). */
  whereOf?: (channelId: string) => ReactNode
  /** An archived conversation's tasks are read only. */
  readOnly: (task: Task) => boolean
  canDelete: (task: Task) => boolean
  /** Called once the person confirmed (the list asks). */
  onStatus: (task: Task, status: TaskStatus) => void
  onEdit?: (task: Task) => void
  onDelete: (task: Task) => void
  onOpenMessage?: (task: Task) => void
  /** How many done tasks show before "Ver todas". */
  doneLimit?: number
}

/** Tasks in three groups (to do, in progress, done), each ordered by due date. */
export function TaskList({ tasks, loading, ownerOf, whereOf, readOnly, canDelete, onStatus, onEdit, onDelete, onOpenMessage, doneLimit = 20 }: TaskListProps) {
  const t = useT()
  const locale = useLocale()
  // Today as of when the list first showed (a list left open past midnight is refreshed on return).
  const [now] = useState(() => new Date())
  const [allDone, setAllDone] = useState(false)
  const [deleting, setDeleting] = useState<Task | null>(null)

  if (loading) {
    return (
      <div className="flex flex-col gap-3" aria-hidden="true">
        {['w-3/4', 'w-1/2', 'w-2/3'].map((width) => (
          <div key={width} className="flex items-center gap-3 py-2">
            <Skeleton className="size-6 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className={`h-4 ${width}`} />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </div>
    )
  }
  if (tasks.length === 0) return <p className="text-body text-muted">{t('task.empty')}</p>

  const groups = groupTasks(tasks)
  return (
    <div className="flex flex-col gap-6">
      {STATUSES.filter((status) => groups[status].length > 0).map((status) => {
        const shown = status === 'done' && !allDone ? groups.done.slice(0, doneLimit) : groups[status]
        return (
          <section key={status} aria-labelledby={`tasks-${status}`} className="flex flex-col gap-1">
            <h3 id={`tasks-${status}`} className="text-small font-semibold text-muted">
              {t(groupLabel[status])} <span className="tabular-nums">({groups[status].length})</span>
            </h3>
            <ul className="flex flex-col divide-y divide-divider">
              {shown.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  now={now}
                  locale={locale}
                  owner={task.owner_id ? ownerOf(task.owner_id) : null}
                  where={whereOf?.(task.channel_id)}
                  readOnly={readOnly(task)}
                  canDelete={canDelete(task)}
                  onStatus={onStatus}
                  onEdit={onEdit}
                  onDelete={setDeleting}
                  onOpenMessage={onOpenMessage}
                />
              ))}
            </ul>
            {status === 'done' && !allDone && groups.done.length > doneLimit ? (
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setAllDone(true)}>
                {t('task.showAll', { count: groups.done.length })}
              </Button>
            ) : null}
          </section>
        )
      })}
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={t('task.deleteTitle')}
        description={t('task.deleteBody')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) onDelete(deleting)
                setDeleting(null)
              }}
            >
              {t('messages.delete')}
            </Button>
          </>
        }
      />
    </div>
  )
}

function TaskRow({
  task,
  now,
  locale,
  owner,
  where,
  readOnly,
  canDelete,
  onStatus,
  onEdit,
  onDelete,
  onOpenMessage,
}: {
  task: Task
  now: Date
  locale: ReturnType<typeof useLocale>
  /** Null: given to everyone in the conversation (O8). */
  owner: Owner | null
  where?: ReactNode
  readOnly: boolean
  canDelete: boolean
  onStatus: TaskListProps['onStatus']
  onEdit?: TaskListProps['onEdit']
  onDelete: TaskListProps['onDelete']
  onOpenMessage?: TaskListProps['onOpenMessage']
}) {
  const t = useT()
  const overdue = isOverdue(task.due_date, task.status, now)
  const due = task.due_date ? dueLabel(task.due_date, now, locale) : null
  const dueText = due ? ('relative' in due ? t(due.relative === 'today' ? 'task.due.today' : 'task.due.tomorrow') : due.text) : null
  const statusName = t(taskStatusLabel(task.status))

  const items: MenuItem[] = []
  if (onEdit && !readOnly) items.push({ label: t('messages.edit'), onSelect: () => onEdit(task) })
  if (onOpenMessage && task.source_message_id) items.push({ label: t('task.openMessage'), onSelect: () => onOpenMessage(task) })
  if (canDelete && !readOnly) items.push({ label: t('messages.delete'), tone: 'danger', onSelect: () => onDelete(task) })

  return (
    <li className="flex items-start gap-2 py-2" data-task-id={task.id}>
      {readOnly ? (
        <Icon icon={statusIcon[task.status]} size="sm" label={statusName} className="mt-3 ml-3 shrink-0 text-muted" />
      ) : (
        <Menu
          align="start"
          trigger={<IconButton icon={statusIcon[task.status]} label={t('task.statusOf', { status: statusName })} size="sm" className="shrink-0" />}
          choices={{
            label: t('task.status'),
            value: task.status,
            options: STATUSES.map((status) => ({ value: status, label: t(taskStatusLabel(status)), icon: statusIcon[status] })),
            onChange: (next) => {
              if (next !== task.status) onStatus(task, next as TaskStatus)
            },
          }}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1.5">
        <p className={cx('text-body break-words', task.status === 'done' && 'text-muted line-through')}>{task.title}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
          {where ? <span className="break-words">{where}</span> : null}
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {owner ? (
              <>
                <Avatar name={owner.name} src={owner.avatarUrl} colorKey={owner.id} size="xs" decorative />
                <span className="break-words">{owner.name}</span>
                {owner.former ? <Badge>{t('messages.former')}</Badge> : null}
              </>
            ) : (
              <>
                <Icon icon={Users} size="sm" />
                <span>{t('task.everyone')}</span>
              </>
            )}
          </span>
          {overdue ? (
            <Badge tone="danger">
              <span className="inline-flex items-center gap-1">
                <Icon icon={AlarmClock} size="sm" />
                {t('task.overdue')} · {dueText}
              </span>
            </Badge>
          ) : dueText ? (
            <span className="inline-flex items-center gap-1">
              <Icon icon={CalendarDays} size="sm" />
              <span className="sr-only">{t('task.dueLabel')} </span>
              {dueText}
            </span>
          ) : null}
        </p>
      </div>
      {items.length > 0 ? <Menu trigger={<IconButton icon={Ellipsis} label={t('task.actions')} size="sm" className="shrink-0" />} items={items} /> : null}
    </li>
  )
}
