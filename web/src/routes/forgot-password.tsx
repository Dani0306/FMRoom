import { createFileRoute, Link } from '@tanstack/react-router'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { useT } from '@/lib/i18n/index.ts'

// 032: FMRoom sends no email. An admin resets a forgotten password from /admin.
export const Route = createFileRoute('/forgot-password')({ component: ForgotPasswordPage })

function ForgotPasswordPage() {
  const t = useT()
  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        <div className="flex flex-col items-center gap-3">
          <Vinyl size="lg" />
          <Wordmark />
        </div>
        <h1 className="sr-only">{t('page.forgotPassword')}</h1>
        <InlineAlert tone="neutral">{t('recover.askAdmin')}</InlineAlert>
        <Link to="/login" className="self-center text-small">
          {t('recover.backToLogin')}
        </Link>
      </div>
    </main>
  )
}
