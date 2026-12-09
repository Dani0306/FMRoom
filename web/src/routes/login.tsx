import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { Mark } from '@/components/ui/Mark.tsx'
import { AuthFailed, getAuthState } from '@/features/auth/api.ts'
import { LoginForm } from '@/features/auth/components/LoginForm.tsx'
import { useSignIn } from '@/features/auth/queries.ts'
import { safeRedirect } from '@/features/auth/redirect.ts'
import { useT } from '@/lib/i18n/index.ts'

type LoginSearch = { redirect?: string }

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  // A signed-in person never sees this page.
  beforeLoad: ({ search }) => {
    if (getAuthState() === 'signed-in') throw redirect({ href: safeRedirect(search.redirect), replace: true })
  },
  component: LoginPage,
})

function LoginPage() {
  const t = useT()
  const { redirect: target } = Route.useSearch()
  const navigate = useNavigate()
  const signIn = useSignIn()

  return (
    <main className="flex min-h-dvh justify-center px-4 py-12 md:items-center">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Mark />
        <h1 className="text-heading font-semibold">{t('page.login')}</h1>
        <LoginForm
          onSubmit={async (values) => {
            try {
              await signIn.mutateAsync(values)
            } catch (error) {
              return error instanceof AuthFailed ? error.kind : 'unknown'
            }
            await navigate({ href: safeRedirect(target), replace: true })
            return null
          }}
        />
        <Link to="/forgot-password" className="self-start text-small">
          {t('auth.forgot')}
        </Link>
      </div>
    </main>
  )
}
