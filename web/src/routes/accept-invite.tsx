import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { acceptInvitation, AcceptFailed, getAuthState, isUsernameAvailable, verifyInvite } from '@/features/auth/api.ts'
import { AcceptInviteForm } from '@/features/auth/components/AcceptInviteForm.tsx'
import { EmailLinkStart } from '@/features/auth/components/EmailLinkStart.tsx'
import { useT } from '@/lib/i18n/index.ts'

type AcceptSearch = { token_hash?: string; type?: string }

export const Route = createFileRoute('/accept-invite')({
  validateSearch: (search: Record<string, unknown>): AcceptSearch => ({
    ...(typeof search.token_hash === 'string' ? { token_hash: search.token_hash } : {}),
    ...(typeof search.type === 'string' ? { type: search.type } : {}),
  }),
  component: AcceptInvitePage,
})

type Step = 'start' | 'form' | 'noLink'

function AcceptInvitePage() {
  const t = useT()
  const navigate = useNavigate()
  const { token_hash: tokenHash, type } = Route.useSearch()
  // With a link: step 1. Signed in without one (came back half-way): step 2. Otherwise: nothing to do.
  const [step, setStep] = useState<Step>(() =>
    tokenHash && type === 'invite' ? 'start' : getAuthState() === 'signed-in' ? 'form' : 'noLink',
  )

  return (
    <main className="flex min-h-dvh justify-center px-4 pt-16 pb-10 md:pt-24">
      <div className="flex w-full max-w-(--auth-width) flex-col gap-6">
        {step === 'start' && tokenHash ? (
          <EmailLinkStart
            title={t('invite.title')}
            intro={t('invite.intro')}
            button={t('invite.accept')}
            invalid={t('invite.linkInvalid')}
            onPress={async () => {
              const result = await verifyInvite(tokenHash)
              if (result === 'ok') {
                setStep('form')
                // The token is spent: take it out of the address.
                void navigate({ to: '/accept-invite', search: {}, replace: true })
              }
              return result
            }}
          />
        ) : null}

        {step === 'form' ? (
          <>
            <div className="flex flex-col items-center gap-3">
              <Wordmark />
              <h1 className="text-heading font-semibold">{t('invite.setupTitle')}</h1>
            </div>
            <AcceptInviteForm
              checkUsername={isUsernameAvailable}
              onSubmit={async (values) => {
                try {
                  await acceptInvitation(values)
                } catch (error) {
                  return error instanceof AcceptFailed ? error.kind : 'unknown'
                }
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
            <h1 className="sr-only">{t('page.acceptInvite')}</h1>
            <InlineAlert tone="neutral">{t('invite.noLink')}</InlineAlert>
            <Link to="/login" className="self-center text-small">
              {t('invite.goToLogin')}
            </Link>
          </>
        ) : null}
      </div>
    </main>
  )
}
