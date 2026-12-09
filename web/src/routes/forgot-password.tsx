import { createFileRoute, Link } from '@tanstack/react-router'
import { requestPasswordReset } from '@/features/auth/api.ts'
import { ForgotPasswordForm } from '@/features/auth/components/ForgotPasswordForm.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/forgot-password')({ component: ForgotPasswordPage })

function ForgotPasswordPage() {
  const t = useT()
  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        <ForgotPasswordForm onSubmit={requestPasswordReset} />
        <Link to="/login" className="self-center text-small">
          {t('recover.backToLogin')}
        </Link>
      </div>
    </main>
  )
}
