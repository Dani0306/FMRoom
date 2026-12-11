import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { PASSWORD_MIN } from '@/lib/profile-rules.ts'
import type { NewPasswordErrorKind } from '../api-writes.ts'
import { NewPasswordField } from './NewPasswordField.tsx'

const errorMessage: Record<NewPasswordErrorKind, Key> = {
  same: 'setPassword.error.same',
  weak: 'setPassword.error.weak',
  wrongCurrent: 'auth.error.unknown',
  notInvited: 'setPassword.error.notInvited',
  network: 'auth.error.network',
  unknown: 'setPassword.error.unknown',
}

type SetPasswordFormProps = {
  /** Resolves with the kind of failure, or null when the person is in. */
  onSubmit: (password: string) => Promise<NewPasswordErrorKind | null>
}

/** One field, the new password, and one button. The one the admin gave is refused. */
export function SetPasswordForm({ onSubmit }: SetPasswordFormProps) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<NewPasswordErrorKind | null>(null)
  const [pending, setPending] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    if (password.length < PASSWORD_MIN) {
      formRef.current?.querySelector('input')?.focus()
      return
    }
    setPending(true)
    setError(null)
    const result = await onSubmit(password)
    setPending(false)
    if (result) {
      setError(result)
      setPassword('')
      setSubmitted(false)
      formRef.current?.querySelector('input')?.focus()
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <NewPasswordField value={password} onChange={setPassword} showError={submitted} label={t('setPassword.new')} />
      <Button type="submit" loading={pending} className="mt-2 w-full">
        {t('setPassword.submit')}
      </Button>
    </form>
  )
}
