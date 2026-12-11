import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { getAuthState, signOut } from '@/features/auth/api.ts'
import { finishSetup, NewPasswordFailed } from '@/features/auth/api-writes.ts'
import { signOutRevoked } from '@/features/auth/access.ts'
import { SetPasswordForm } from '@/features/auth/components/SetPasswordForm.tsx'
import { myProfileQuery, useMyProfile } from '@/features/members/queries.ts'
import { useT } from '@/lib/i18n/index.ts'

// 032: the first sign-in, and the first after an admin's reset. The person is `invited`, so the
// database gives them nothing but their own profile until finish_setup() makes them active; this
// page is where they get there. An active person never stays here.
export const Route = createFileRoute('/set-password')({
  beforeLoad: () => {
    if (getAuthState() === 'signed-out') throw redirect({ to: '/login', replace: true })
  },
  component: SetPasswordPage,
})

function SetPasswordPage() {
  const t = useT()
  const navigate = useNavigate()
  const client = useQueryClient()
  const { data: me } = useMyProfile()

  useEffect(() => {
    if (me?.status === 'active') void navigate({ to: '/', replace: true })
    // Nothing readable: removed while here.
    else if (me === null) void signOutRevoked()
  }, [me, navigate])

  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Wordmark />
          <h1 className="text-heading font-semibold">{t('setPassword.title')}</h1>
          <p className="text-muted">
            {me?.display_name ? t('setPassword.introNamed', { name: me.display_name }) : t('setPassword.intro')}
          </p>
        </div>
        <SetPasswordForm
          onSubmit={async (password) => {
            try {
              await finishSetup(password)
            } catch (error) {
              return error instanceof NewPasswordFailed ? error.kind : 'unknown'
            }
            // The shell reads my profile from the cache: it must say "active" before going in.
            await client.refetchQueries({ queryKey: myProfileQuery.queryKey })
            await navigate({ to: '/', replace: true })
            return null
          }}
        />
        <Button variant="ghost" className="self-center" onClick={() => void signOut()}>
          {t('setPassword.notMe')}
        </Button>
      </div>
    </main>
  )
}
