import { createFileRoute, redirect } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { InviteFailed, useInviteMember } from '@/features/members/mutations.ts'
import { InviteForm } from '@/features/members/components/InviteForm.tsx'
import { myProfileQuery } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'
import { queryClient } from '@/lib/query.ts'

// For company admins only. Hiding the page is a courtesy: the invite-member function and the
// database refuse anyone else on their own.
export const Route = createFileRoute('/_app/admin')({
  beforeLoad: async () => {
    const me = await queryClient.ensureQueryData(myProfileQuery).catch(() => null)
    if (me?.role !== 'admin' || me.status !== 'active') throw redirect({ to: '/', replace: true })
  },
  component: AdminPage,
})

// A6 adds the people list, roles and removal.
function AdminPage() {
  const t = useT()
  const invite = useInviteMember()
  return (
    <PagePlaceholder title={t('page.admin')}>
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
    </PagePlaceholder>
  )
}
