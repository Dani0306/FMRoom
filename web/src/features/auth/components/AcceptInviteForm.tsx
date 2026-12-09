import { AtSign, LockKeyhole, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import type { AcceptErrorKind } from '../api.ts'
import { DISPLAY_NAME_MAX, PASSWORD_MIN, USERNAME_RULE } from '../rules.ts'

export type UsernameState = 'empty' | 'rule' | 'checking' | 'available' | 'taken' | 'unknown'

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
  // The answer from the server, kept with the username it is about: a stale answer never shows.
  const [availability, setAvailability] = useState<{ username: string; result: 'available' | 'taken' | 'unknown' } | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<AcceptErrorKind | null>(null)
  const [pending, setPending] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)

  const followsRule = USERNAME_RULE.test(username)
  // Checked as it is typed: the rule at once (derived here), availability after a short pause.
  const usernameState: UsernameState =
    username === '' ? 'empty' : !followsRule ? 'rule' : availability?.username === username ? availability.result : 'checking'

  useEffect(() => {
    if (!followsRule) return
    let current = true
    const timer = setTimeout(() => {
      checkUsername(username).then(
        (free) => current && setAvailability({ username, result: free ? 'available' : 'taken' }),
        () => current && setAvailability({ username, result: 'unknown' }),
      )
    }, 350)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [username, followsRule, checkUsername])

  const nameMissing = submitted && displayName.trim() === ''
  const passwordShort = submitted && password.length < PASSWORD_MIN
  const usernameBad = usernameState === 'rule' || usernameState === 'taken' || (submitted && usernameState === 'empty')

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
      setAvailability({ username, result: 'taken' })
      usernameRef.current?.focus()
    } else if (result) {
      setError(result)
    }
  }

  const usernameMessage: Record<UsernameState, { text: Key; error: boolean }> = {
    empty: { text: 'invite.usernameRule', error: submitted },
    rule: { text: 'invite.usernameRule', error: true },
    checking: { text: 'invite.usernameChecking', error: false },
    available: { text: 'invite.usernameAvailable', error: false },
    taken: { text: 'invite.usernameTaken', error: true },
    unknown: { text: 'invite.usernameRule', error: false },
  }
  const usernameInfo = usernameMessage[usernameState]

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
      <Field
        label={t('invite.username')}
        hint={usernameBad ? undefined : t(usernameInfo.text)}
        error={usernameBad ? t(usernameInfo.text) : undefined}
      >
        <Input
          ref={usernameRef}
          icon={AtSign}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          value={username}
          onChange={(event) => setUsername(event.target.value.toLowerCase())}
        />
      </Field>
      <Field
        label={t('invite.password')}
        hint={passwordShort ? undefined : t('invite.passwordHint', { min: PASSWORD_MIN })}
        error={passwordShort ? t('invite.passwordShort', { min: PASSWORD_MIN }) : undefined}
      >
        <Input
          icon={LockKeyhole}
          type="password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <Button type="submit" loading={pending} className="mt-2 w-full">
        {t('invite.submit')}
      </Button>
    </form>
  )
}
