import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { EmailLinkResult } from '../api.ts'

type EmailLinkStartProps = {
  title: string
  intro: string
  button: string
  /** Said when the link was used, expired or made up. */
  invalid: string
  /** Shown under the invalid-link message, such as a way to ask for a new link. */
  invalidAction?: ReactNode
  onPress: () => Promise<EmailLinkResult>
}

/**
 * The first step of an emailed link (invitation, password recovery): the link is verified
 * only when this button is pressed, so an email scanner that opens every link cannot use it up.
 */
export function EmailLinkStart({ title, intro, button, invalid, invalidAction, onPress }: EmailLinkStartProps) {
  const t = useT()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<'invalid' | 'network' | null>(null)

  async function press() {
    setPending(true)
    setError(null)
    const result = await onPress()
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
        <h1 className="text-heading font-semibold">{title}</h1>
        <p className="text-body text-muted">{intro}</p>
      </div>
      {error ? <InlineAlert>{error === 'network' ? t('auth.error.network') : invalid}</InlineAlert> : null}
      {error === 'invalid' && invalidAction ? <div className="self-center">{invalidAction}</div> : null}
      <Button className="w-full" onClick={() => void press()} disabled={pending} aria-busy={pending || undefined}>
        {button}
      </Button>
    </div>
  )
}
