import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import type { NewPasswordErrorKind } from '../api.ts'
import { PASSWORD_MIN } from '@/lib/profile-rules.ts'
import { NewPasswordField } from './NewPasswordField.tsx'

const errorMessage: Record<NewPasswordErrorKind, Key> = {
  same: 'reset.error.same',
  weak: 'reset.error.weak',
  network: 'auth.error.network',
  unknown: 'reset.error.unknown',
}

type ResetPasswordFormProps = {
  /** Resolves with the kind of failure, or null when the password is saved. */
  onSubmit: (password: string) => Promise<NewPasswordErrorKind | null>
}

/** Step 2 of a recovery link: the new password. */
export function ResetPasswordForm({ onSubmit }: ResetPasswordFormProps) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<NewPasswordErrorKind | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    if (password.length < PASSWORD_MIN) return
    setPending(true)
    setError(null)
    const result = await onSubmit(password)
    setPending(false)
    setError(result)
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <NewPasswordField label={t('reset.newPassword')} value={password} onChange={setPassword} showError={submitted} />
      <p className="text-small text-muted">{t('reset.othersNote')}</p>
      <Button type="submit" disabled={pending} aria-busy={pending || undefined} className="mt-2 w-full">
        {t('reset.submit')}
      </Button>
    </form>
  )
}
