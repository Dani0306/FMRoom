import { LockKeyhole } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { PASSWORD_MIN } from '@/lib/profile-rules.ts'
import type { NewPasswordErrorKind } from '../api-writes.ts'
import { NewPasswordField } from './NewPasswordField.tsx'

const errorMessage: Record<NewPasswordErrorKind, Key> = {
  same: 'changePassword.error.same',
  weak: 'setPassword.error.weak',
  wrongCurrent: 'changePassword.error.wrongCurrent',
  notInvited: 'setPassword.error.unknown',
  network: 'auth.error.network',
  unknown: 'setPassword.error.unknown',
}

type ChangePasswordFormProps = {
  /** Resolves with the kind of failure, or null when changed. */
  onSubmit: (values: { current: string; next: string }) => Promise<NewPasswordErrorKind | null>
}

/** Settings' "Change password" (032): the current one, then the new one. With no email, this is the only way. */
export function ChangePasswordForm({ onSubmit }: ChangePasswordFormProps) {
  const t = useT()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<NewPasswordErrorKind | null>(null)
  const [done, setDone] = useState(false)
  const currentRef = useRef<HTMLInputElement>(null)

  const currentMissing = submitted && current === ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    setDone(false)
    if (current === '') {
      currentRef.current?.focus()
      return
    }
    if (next.length < PASSWORD_MIN) return
    setPending(true)
    setError(null)
    const result = await onSubmit({ current, next })
    setPending(false)
    if (result) {
      setError(result)
      if (result === 'wrongCurrent') {
        setCurrent('')
        currentRef.current?.focus()
      }
    } else {
      setCurrent('')
      setNext('')
      setSubmitted(false)
      setDone(true)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <Field label={t('changePassword.current')} error={currentMissing ? t('auth.passwordMissing') : undefined}>
        <Input
          ref={currentRef}
          type="password"
          icon={LockKeyhole}
          name="current-password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </Field>
      <NewPasswordField value={next} onChange={setNext} showError={submitted} label={t('setPassword.new')} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" loading={pending}>
          {t('changePassword.submit')}
        </Button>
        <p role="status" className="text-small text-muted">
          {done ? t('changePassword.done') : null}
        </p>
      </div>
    </form>
  )
}
