import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { AuthFailed, getAuthState } from '@/features/auth/api.ts'
import { LoginForm } from '@/features/auth/components/LoginForm.tsx'
import { useSignIn } from '@/features/auth/queries.ts'
import { safeRedirect } from '@/features/auth/redirect.ts'
import { useT } from '@/lib/i18n/index.ts'

type LoginSearch = { redirect?: string; reason?: 'removed' | 'reset' }

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    ...(typeof search.redirect === 'string' ? { redirect: search.redirect } : {}),
    // Set when an admin removed this person (A6) or reset their password (032), and their open tab
    // signed itself out.
    ...(search.reason === 'removed' || search.reason === 'reset' ? { reason: search.reason } : {}),
  }),
  // A signed-in person never sees this page.
  beforeLoad: ({ search }) => {
    if (getAuthState() === 'signed-in') throw redirect({ href: safeRedirect(search.redirect), replace: true })
  },
  component: LoginPage,
})

function LoginPage() {
  const t = useT()
  const { redirect: target, reason } = Route.useSearch()
  const navigate = useNavigate()
  const signIn = useSignIn()

  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        {/* The page's name for screen readers; the record and FMRoom are what people see. */}
        <h1 className="sr-only">{t('page.login')}</h1>
        <LoginForm
          initialError={reason ?? null}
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
        <Link to="/forgot-password" className="self-center text-small">
          {t('auth.forgot')}
        </Link>
      </div>
    </main>
  )
}
