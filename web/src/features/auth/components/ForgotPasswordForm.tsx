import { UserRound } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { RecoveryRequestResult } from '../api.ts'

type ForgotPasswordFormProps = {
  onSubmit: (email: string) => Promise<RecoveryRequestResult>
}

/**
 * One email field and one button. After any answer from the server the message is the same,
 * so the page never tells whether an email has an account.
 */
export function ForgotPasswordForm({ onSubmit }: ForgotPasswordFormProps) {
  const t = useT()
  const [email, setEmail] = useState('')
  const [missing, setMissing] = useState(false)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<RecoveryRequestResult | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const trimmed = email.trim()
    setMissing(trimmed === '')
    if (trimmed === '') {
      emailRef.current?.focus()
      return
    }
    setPending(true)
    setResult(null)
    setResult(await onSubmit(trimmed))
    setPending(false)
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="mb-4 flex flex-col items-center gap-3">
        <Vinyl size="lg" spinning={pending} label={t('common.loading')} />
        <Wordmark />
      </div>
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-heading font-semibold">{t('page.forgotPassword')}</h1>
        <p className="text-body text-muted">{t('recover.intro')}</p>
      </div>
      {result === 'sent' ? <InlineAlert tone="neutral">{t('recover.sent')}</InlineAlert> : null}
      {result === 'network' ? <InlineAlert>{t('auth.error.network')}</InlineAlert> : null}
      {result === 'rateLimit' ? <InlineAlert>{t('recover.error.rateLimit')}</InlineAlert> : null}
      <Field label={t('auth.email')} error={missing ? t('auth.emailMissing') : undefined}>
        <Input
          ref={emailRef}
          type="email"
          icon={UserRound}
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Button type="submit" disabled={pending} aria-busy={pending || undefined} className="mt-2 w-full">
        {t('recover.submit')}
      </Button>
    </form>
  )
}
