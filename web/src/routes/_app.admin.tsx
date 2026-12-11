import { PageHeader } from '@/components/PageHeader.tsx'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { showToast } from '@/components/ui/toast-manager.ts'
import { CreatePersonForm } from '@/features/members/components/CreatePersonForm.tsx'
import { PeopleList } from '@/features/members/components/PeopleList.tsx'
import { RemoveDialog } from '@/features/members/components/RemoveDialog.tsx'
import { RenameDialog } from '@/features/members/components/RenameDialog.tsx'
import { ResetDialog } from '@/features/members/components/ResetDialog.tsx'
import {
  AccountActionFailed,
  AdminActionFailed,
  isUsernameAvailable,
  useCreateMember,
  useRemoveMember,
  useRenameMember,
  useResetPassword,
  useSetCompanyRole,
  type AccountErrorKind,
  type AdminErrorKind,
} from '@/features/members/mutations.ts'
import { personName, type PersonAction, type PersonRow } from '@/features/members/people.ts'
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

const accountError: Record<AccountErrorKind, Key> = {
  taken: 'username.taken',
  removed: 'admin.error.removed',
  self: 'admin.error.selfReset',
  last_admin: 'admin.error.last_admin',
  not_admin: 'admin.error.not_admin',
  not_found: 'admin.error.not_found',
  invalid: 'admin.create.error.invalid',
  network: 'auth.error.network',
  unknown: 'admin.error.unknown',
}

const errorKey = (error: unknown): Key =>
  error instanceof AccountActionFailed ? accountError[error.kind] : adminError[error instanceof AdminActionFailed ? error.kind : 'unknown']

function AdminPage() {
  const t = useT()
  const locale = useLocale()
  const navigate = useNavigate()
  const { data: me } = useMyProfile()
  const { data: people } = usePeople()
  const create = useCreateMember()
  const setRole = useSetCompanyRole()
  const remove = useRemoveMember()
  const reset = useResetPassword()
  const rename = useRenameMember()
  const [removing, setRemoving] = useState<PersonRow | null>(null)
  const [resetting, setResetting] = useState<PersonRow | null>(null)
  const [renaming, setRenaming] = useState<PersonRow | null>(null)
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
    } else if (action === 'resetPassword') {
      reset.reset()
      setResetting(person)
    } else if (action === 'rename') {
      rename.reset()
      setRenaming(person)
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

      <section aria-labelledby="create-heading" className="flex flex-col gap-4">
        <h2 id="create-heading" className="text-title font-semibold">
          {t('admin.create.title')}
        </h2>
        <CreatePersonForm
          checkUsername={isUsernameAvailable}
          onCreate={async (values) => {
            try {
              await create.mutateAsync(values)
              return null
            } catch (error) {
              return error instanceof AccountActionFailed ? error.kind : 'unknown'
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

      <ResetDialog
        name={resetting ? personName(resetting) : null}
        pending={reset.isPending}
        error={reset.error ? t(errorKey(reset.error)) : null}
        onCancel={() => setResetting(null)}
        onConfirm={() => {
          if (!resetting) return
          const name = personName(resetting)
          reset.mutate(
            { id: resetting.id },
            {
              onSuccess: () => {
                setResetting(null)
                showToast({ title: t('admin.reset.done', { name }) })
              },
            },
          )
        }}
      />

      <RenameDialog
        person={renaming ? { name: personName(renaming), username: renaming.username ?? '' } : null}
        pending={rename.isPending}
        error={rename.error && !(rename.error instanceof AccountActionFailed && rename.error.kind === 'taken') ? t(errorKey(rename.error)) : null}
        checkUsername={isUsernameAvailable}
        onCancel={() => setRenaming(null)}
        onConfirm={async (username) => {
          if (!renaming) return true
          const name = personName(renaming)
          try {
            await rename.mutateAsync({ id: renaming.id, username })
          } catch (error) {
            return !(error instanceof AccountActionFailed && error.kind === 'taken')
          }
          setRenaming(null)
          showToast({ title: t('admin.rename.done', { name, username }) })
          return true
        }}
      />
    </main>
  )
}
