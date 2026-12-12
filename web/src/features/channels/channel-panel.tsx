import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode, type RefObject } from 'react'
import { Sheet } from '@/components/ui/Sheet.tsx'
import { Tabs } from '@/components/ui/Tabs.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { areaLine, avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { useLocale, useT, type Key } from '@/lib/i18n/index.ts'
import { clearLastChannel, getLastChannel } from '@/lib/last-channel.ts'
import { isChannelNameAvailable, type MyChannel } from './api.ts'
import { AddPeople, type Candidate } from './components/AddPeople.tsx'
import { ArchiveDialog } from './components/ArchiveDialog.tsx'
import { ChannelSettingsForm } from './components/ChannelSettingsForm.tsx'
import { MembersPanel } from './components/MembersPanel.tsx'
import { channelRights, countAdmins, sortMembers, type MemberRow } from './members.ts'
import { ChannelActionFailed, openDmError, useChannelActions, useOpenDm, type ChannelActionErrorKind } from './mutations.ts'
import { useChannelMembers } from './queries.ts'

export type PanelView = 'members' | 'tasks' | 'settings'

const actionError: Record<ChannelActionErrorKind, Key> = {
  last_admin: 'members.error.last_admin',
  taken: 'channel.create.nameTaken',
  refused: 'members.error.refused',
  network: 'auth.error.network',
  unknown: 'admin.error.unknown',
}
const errorKey = (error: unknown): Key => actionError[error instanceof ChannelActionFailed ? error.kind : 'unknown']

/**
 * The channel's side panel: Miembros, Tareas (O6), and Ajustes for those who may change it; a
 * direct message has only its Tareas. Loaded the first time a header button is pressed, so none of
 * it is in the first screen. The tasks come from the page (another feature's panel), as a slot.
 */
export default function ChannelPanel({
  channel,
  open,
  view,
  onOpenChange,
  onViewChange,
  returnFocus,
  title,
  tasks,
}: {
  channel: MyChannel
  /** The sheet's title: the channel's name, or the other person's for a direct message. */
  title: string
  tasks: ReactNode
  open: boolean
  view: PanelView
  onOpenChange: (open: boolean) => void
  onViewChange: (view: PanelView) => void
  /** Where the focus goes as it closes; false to leave it (the page moves it, as to a task's message). */
  returnFocus: RefObject<HTMLElement | null> | false
}) {
  const t = useT()
  const locale = useLocale()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const { data: members, isPending } = useChannelMembers(channel.id, open)
  const { data: directory } = useDirectory()
  const { data: me } = useMyProfile()
  const actions = useChannelActions(channel.id)
  const dm = useOpenDm()

  const kind = channel.kind
  const computed = channelRights({
    kind,
    archived: channel.archived_at !== null,
    myRole: channel.role,
    companyAdmin: me?.role === 'admin' && me.status === 'active',
    adminCount: countAdmins(members),
  })
  // Read without being in it (A9): nothing to leave.
  const rights = channel.viewOnly ? { ...computed, canLeave: false } : computed
  const person = (id: string) => directory?.find((profile) => profile.id === id)
  const rows: MemberRow[] = sortMembers(
    (members ?? []).map((member) => ({
      id: member.user_id,
      name: person(member.user_id)?.display_name ?? '',
      username: person(member.user_id)?.username ?? null,
      areas: areaLine(person(member.user_id)?.areas ?? []),
      avatarUrl: avatarUrl(person(member.user_id)?.avatar_path ?? null),
      role: member.role,
      isMe: member.user_id === me?.id,
      creator: member.creator,
    })),
    locale,
  )
  const inChannel = new Set((members ?? []).map((member) => member.user_id))
  const candidates: Candidate[] = (directory ?? [])
    .filter((profile) => profile.status === 'active' && !inChannel.has(profile.id))
    .map((profile) => ({ id: profile.id, name: profile.display_name ?? '', username: profile.username, avatarUrl: avatarUrl(profile.avatar_path) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
  const busy = actions.remove.isPending || actions.setRole.isPending
  const onError = (error: unknown) => showToast({ title: t(errorKey(error)), tone: 'danger' })

  const membersView = adding ? (
    <AddPeople
      candidates={candidates}
      addingId={actions.add.isPending ? (actions.add.variables ?? null) : null}
      onAdd={(candidate) =>
        actions.add.mutate(candidate.id, { onSuccess: () => showToast({ title: t('members.added', { name: candidate.name }) }), onError })
      }
      onDone={() => setAdding(false)}
    />
  ) : (
    <MembersPanel
      members={rows}
      loading={members === undefined && isPending}
      rights={rights}
      busy={busy}
      onAddPeople={() => setAdding(true)}
      onMessage={async (member) => {
        // The panel closes as the conversation opens; its heading takes the focus.
        const error = await dm.open(member.id, () => onOpenChange(false))
        if (error) showToast({ title: t(openDmError[error]), tone: 'danger' })
      }}
      onSetRole={(member, role) => actions.setRole.mutate({ userId: member.id, role }, { onError })}
      onRemove={(member) =>
        actions.remove.mutate(member.id, { onSuccess: () => showToast({ title: t('members.removed', { name: member.name }) }), onError })
      }
      onLeave={() => {
        if (!me) return
        actions.remove.mutate(me.id, {
          onSuccess: async () => {
            onOpenChange(false)
            if (getLastChannel() === channel.id) clearLastChannel()
            await navigate({ to: '/', replace: true })
          },
          onError,
        })
      }}
    />
  )

  const settingsView = (
    <ChannelSettingsForm
      name={channel.name ?? ''}
      topic={channel.topic}
      kind={kind === 'private' ? 'private' : 'public'}
      archived={channel.archived_at !== null}
      checkName={isChannelNameAvailable}
      onSave={async (values) => {
        try {
          await actions.update.mutateAsync(values)
          return null
        } catch (error) {
          return error instanceof ChannelActionFailed ? error.kind : 'unknown'
        }
      }}
      onArchive={() => setArchiving(true)}
    />
  )
  const views = [
    ...(kind === 'dm' ? [] : [{ value: 'members', label: t('members.title'), content: membersView }]),
    { value: 'tasks', label: t('page.tasks'), content: tasks },
    ...(rights.canEdit ? [{ value: 'settings', label: t('page.settings'), content: settingsView }] : []),
  ]

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title={title} finalFocus={returnFocus}>
        {views.length > 1 ? (
          <Tabs label={t('channel.settings')} value={view} onValueChange={(next) => onViewChange(next as PanelView)} items={views} />
        ) : (
          views[0]?.content
        )}
      </Sheet>
      <ArchiveDialog
        name={channel.name ?? ''}
        open={archiving}
        pending={actions.archive.isPending}
        onCancel={() => setArchiving(false)}
        onConfirm={() =>
          actions.archive.mutate(undefined, {
            onSuccess: () => {
              setArchiving(false)
              onOpenChange(false)
            },
            onError,
          })
        }
      />
    </>
  )
}
