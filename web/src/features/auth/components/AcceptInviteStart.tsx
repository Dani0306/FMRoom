import { useState } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { InviteLinkResult } from '../api.ts'

/**
 * Step 1: the link is verified only when this button is pressed, so an email scanner that
 * opens every link cannot use the invitation up.
 */
export function AcceptInviteStart({ onAccept }: { onAccept: () => Promise<InviteLinkResult> }) {
  const t = useT()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<'invalid' | 'network' | null>(null)

  async function accept() {
    setPending(true)
    setError(null)
    const result = await onAccept()
    setPending(false)
    if (result !== 'ok') setError(result)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-3">
        <Vinyl size="lg" spinning={pending} label={t('common.loading')} />
        <Wordmark />
      </div>
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-heading font-semibold">{t('invite.title')}</h1>
        <p className="text-body text-muted">{t('invite.intro')}</p>
      </div>
      {error ? <InlineAlert>{t(error === 'network' ? 'auth.error.network' : 'invite.linkInvalid')}</InlineAlert> : null}
      <Button className="w-full" onClick={() => void accept()} disabled={pending} aria-busy={pending || undefined}>
        {t('invite.accept')}
      </Button>
    </div>
  )
}
