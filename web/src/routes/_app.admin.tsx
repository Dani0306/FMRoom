import { PageHeader } from '@/components/PageHeader.tsx'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { showToast } from '@/components/ui/toast-manager.ts'
import { InviteForm } from '@/features/members/components/InviteForm.tsx'
import { PeopleList } from '@/features/members/components/PeopleList.tsx'
import { personName, type PersonAction, type PersonRow } from '@/features/members/people.ts'
import { RemoveDialog } from '@/features/members/components/RemoveDialog.tsx'
import {
  AdminActionFailed,
  InviteFailed,
  useInviteMember,
  useRemoveMember,
  useSetCompanyRole,
  type AdminErrorKind,
  type InviteErrorKind,
} from '@/features/members/mutations.ts'
import { avatarUrl, myProfileQuery, useMyProfile, usePeople } from '@/features/members/queries.ts'
import { companyRoleLabel, pluralForm } from '@/lib/format.ts'
import { useLocale, useT, type Key } from '@/lib/i18n/index.ts'
import { queryClient } from '@/lib/query.ts'

// For company admins only. Hiding the page is a courtesy: the database functions and the
// Edge Functions refuse anyone else on their own.
export const Route = createFileRoute('/_app/admin')({
  beforeLoad: async () => {
    const me = await queryClient.ensureQueryData(myProfileQuery).catch(() => null)
    if (me?.role !== 'admin' || me.status !== 'active') throw redirect({ to: '/', replace: true })
  },
  component: AdminPage,
})

const adminError: Record<AdminErrorKind, Key> = {
  last_admin: 'admin.error.last_admin',
  self: 'admin.error.self',
  not_admin: 'admin.error.not_admin',
  not_found: 'admin.error.not_found',
  network: 'auth.error.network',
  unknown: 'admin.error.unknown',
}

const inviteError: Record<InviteErrorKind, Key> = {
  already_member: 'admin.invite.error.already_member',
  removed: 'admin.invite.error.removed',
  not_admin: 'admin.invite.error.not_admin',
  invalid: 'admin.invite.error.invalid',
  network: 'auth.error.network',
  unknown: 'admin.invite.error.unknown',
}

const errorKey = (error: unknown): Key => adminError[error instanceof AdminActionFailed ? error.kind : 'unknown']

function AdminPage() {
  const t = useT()
  const locale = useLocale()
  const navigate = useNavigate()
  const { data: me } = useMyProfile()
  const { data: people } = usePeople()
  const invite = useInviteMember()
  const setRole = useSetCompanyRole()
  const remove = useRemoveMember()
  const [removing, setRemoving] = useState<PersonRow | null>(null)
  const peopleHeading = useRef<HTMLHeadingElement>(null)

  // Demoted or removed while here (the `directory` topic updates my profile live): leave.
  useEffect(() => {
    if (me && (me.role !== 'admin' || me.status !== 'active')) void navigate({ to: '/', replace: true })
  }, [me, navigate])

  const rows: PersonRow[] = (people ?? []).map((person) => ({ ...person, avatarUrl: avatarUrl(person.avatar_path) }))

  function act(person: PersonRow, action: PersonAction) {
    const name = personName(person)
    if (action === 'remove') {
      remove.reset()
      setRemoving(person)
    } else if (action === 'sendAgain') {
      invite.mutate(
        { email: person.email, role: person.role },
        {
          onSuccess: () => showToast({ title: t('admin.invite.sentAgain', { email: person.email }) }),
          onError: (error) =>
            showToast({
              title: t(inviteError[error instanceof InviteFailed ? error.kind : 'unknown']),
              tone: 'danger',
            }),
        },
      )
    } else {
      const role = action === 'makeAdmin' ? 'admin' : 'member'
      setRole.mutate(
        { id: person.id, role },
        {
          onSuccess: () => showToast({ title: t('admin.roleChanged', { name, role: t(companyRoleLabel(role)) }) }),
          onError: (error) => showToast({ title: t(errorKey(error)), tone: 'danger' }),
        },
      )
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={t('page.admin')} />

      <section aria-labelledby="invite-heading" className="flex flex-col gap-4">
        <h2 id="invite-heading" className="text-title font-semibold">
          {t('admin.invite.title')}
        </h2>
        <InviteForm
          onInvite={async ({ email, role }) => {
            try {
              const sent = await invite.mutateAsync({ email, role })
              return { sent, email }
            } catch (error) {
              return { error: error instanceof InviteFailed ? error.kind : 'unknown' }
            }
          }}
        />
      </section>

      <section aria-labelledby="people-heading" className="flex flex-col gap-2 border-t border-divider pt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="people-heading" ref={peopleHeading} tabIndex={-1} className="text-title font-semibold outline-none">
            {t('admin.people.title')}
          </h2>
          {people ? (
            <span className="text-small text-muted">
              {t(`admin.people.count.${pluralForm(locale, people.length)}`, { count: people.length })}
            </span>
          ) : null}
        </div>
        {me ? <PeopleList people={rows} meId={me.id} onAction={act} /> : null}
      </section>

      <RemoveDialog
        name={removing ? personName(removing) : null}
        pending={remove.isPending}
        error={remove.error ? t(errorKey(remove.error)) : null}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return
          const name = personName(removing)
          remove.mutate(
            { id: removing.id },
            {
              onSuccess: () => {
                setRemoving(null)
                showToast({ title: t('admin.remove.done', { name }) })
                // The row's menu is gone: keep the focus on the page, not on <body>.
                setTimeout(() => peopleHeading.current?.focus(), 250)
              },
            },
          )
        }}
      />
    </main>
  )
}
