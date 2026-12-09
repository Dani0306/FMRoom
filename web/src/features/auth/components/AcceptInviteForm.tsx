import { UserRound } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import type { AcceptErrorKind } from '../api.ts'
import { NewPasswordField } from './NewPasswordField.tsx'
import { DISPLAY_NAME_MAX, PASSWORD_MIN } from '@/lib/profile-rules.ts'
import { useUsernameCheck } from '@/lib/use-username-check.ts'
import { UsernameField } from '@/components/UsernameField.tsx'

const errorMessage: Record<AcceptErrorKind, Key> = {
  taken: 'invite.usernameTaken',
  invalid: 'invite.error.invalid',
  weakPassword: 'invite.error.weakPassword',
  notInvited: 'invite.error.notInvited',
  network: 'auth.error.network',
  unknown: 'auth.error.unknown',
}

type AcceptInviteFormProps = {
  /** True when the username is free. Called after the person pauses typing. */
  checkUsername: (username: string) => Promise<boolean>
  /** Resolves with the kind of failure, or null when the account is ready. */
  onSubmit: (values: { displayName: string; username: string; password: string }) => Promise<AcceptErrorKind | null>
}

/** Step 2: name, username (checked as it is typed), password. */
export function AcceptInviteForm({ checkUsername, onSubmit }: AcceptInviteFormProps) {
  const t = useT()
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<AcceptErrorKind | null>(null)
  const [pending, setPending] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)

  const { state: usernameState, markTaken } = useUsernameCheck(username, checkUsername)

  const nameMissing = submitted && displayName.trim() === ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    if (displayName.trim() === '' || password.length < PASSWORD_MIN || usernameState !== 'available') {
      if (usernameState !== 'available') usernameRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const result = await onSubmit({ displayName: displayName.trim(), username, password })
    setPending(false)
    if (result === 'taken') {
      markTaken()
      usernameRef.current?.focus()
    } else if (result) {
      setError(result)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <Field
        label={t('invite.displayName')}
        hint={t('invite.displayNameHint')}
        error={nameMissing ? t('invite.displayNameMissing') : undefined}
      >
        <Input
          icon={UserRound}
          name="name"
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </Field>
      <UsernameField value={username} onChange={setUsername} state={usernameState} submitted={submitted} inputRef={usernameRef} />
      <NewPasswordField value={password} onChange={setPassword} showError={submitted} />
      <Button type="submit" loading={pending} className="mt-2 w-full">
        {t('invite.submit')}
      </Button>
    </form>
  )
}
