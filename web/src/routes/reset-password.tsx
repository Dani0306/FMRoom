import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { getAuthState, NewPasswordFailed, setNewPassword, verifyRecovery } from '@/features/auth/api.ts'
import { EmailLinkStart } from '@/features/auth/components/EmailLinkStart.tsx'
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm.tsx'
import { useT } from '@/lib/i18n/index.ts'

type ResetSearch = { token_hash?: string; type?: string }

// Set once the link is verified, so a reload between the two steps still shows the form.
// Session storage: it ends with the tab and never outlives the recovery.
const RECOVERING = 'fmroom-recovering'

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search: Record<string, unknown>): ResetSearch => ({
    ...(typeof search.token_hash === 'string' ? { token_hash: search.token_hash } : {}),
    ...(typeof search.type === 'string' ? { type: search.type } : {}),
  }),
  component: ResetPasswordPage,
})

type Step = 'start' | 'form' | 'noLink'

function ResetPasswordPage() {
  const t = useT()
  const navigate = useNavigate()
  const { token_hash: tokenHash, type } = Route.useSearch()
  const [step, setStep] = useState<Step>(() =>
    tokenHash && type === 'recovery'
      ? 'start'
      : sessionStorage.getItem(RECOVERING) && getAuthState() === 'signed-in'
        ? 'form'
        : 'noLink',
  )

  const askAgain = (
    <Link to="/forgot-password" className="text-small">
      {t('reset.askAgain')}
    </Link>
  )

  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        {step === 'start' && tokenHash ? (
          <EmailLinkStart
            title={t('reset.title')}
            intro={t('reset.intro')}
            button={t('reset.continue')}
            invalid={t('reset.linkInvalid')}
            invalidAction={askAgain}
            onPress={async () => {
              const result = await verifyRecovery(tokenHash)
              if (result === 'ok') {
                sessionStorage.setItem(RECOVERING, '1')
                setStep('form')
                // The token is spent: take it out of the address.
                void navigate({ to: '/reset-password', search: {}, replace: true })
              }
              return result
            }}
          />
        ) : null}

        {step === 'form' ? (
          <>
            <div className="flex flex-col items-center gap-3">
              <Wordmark />
              <h1 className="text-heading font-semibold">{t('reset.formTitle')}</h1>
            </div>
            <ResetPasswordForm
              onSubmit={async (password) => {
                try {
                  await setNewPassword(password)
                } catch (error) {
                  return error instanceof NewPasswordFailed ? error.kind : 'unknown'
                }
                sessionStorage.removeItem(RECOVERING)
                await navigate({ to: '/', replace: true })
                return null
              }}
            />
          </>
        ) : null}

        {step === 'noLink' ? (
          <>
            <div className="flex flex-col items-center gap-3">
              <Vinyl size="lg" />
              <Wordmark />
            </div>
            <h1 className="sr-only">{t('page.resetPassword')}</h1>
            <InlineAlert tone="neutral">{t('reset.noLink')}</InlineAlert>
            <div className="self-center">{askAgain}</div>
          </>
        ) : null}
      </div>
    </main>
  )
}
