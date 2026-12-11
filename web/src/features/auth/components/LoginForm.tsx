import { AtSign, LockKeyhole } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import type { AuthErrorKind } from '../api.ts'

const errorMessage: Record<AuthErrorKind, Key> = {
  invalid: 'auth.error.invalid',
  network: 'auth.error.network',
  rateLimit: 'auth.error.rateLimit',
  removed: 'auth.error.removed',
  reset: 'auth.error.reset',
  unknown: 'auth.error.unknown',
}

type LoginFormProps = {
  /** Resolves with the kind of failure, or null when signed in. */
  onSubmit: (values: { username: string; password: string }) => Promise<AuthErrorKind | null>
  /** A message to show on arrival, such as an access that was removed or a password an admin reset. */
  initialError?: AuthErrorKind | null
}

/**
 * FMR's record and the stencil wordmark, username, password, one button. The record turns while signing in
 * (the one loading sign). A wrong pair gets one message that never says which field.
 */
export function LoginForm({ onSubmit, initialError = null }: LoginFormProps) {
  const t = useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState<{ username: boolean; password: boolean }>({ username: false, password: false })
  const [error, setError] = useState<AuthErrorKind | null>(initialError)
  const [pending, setPending] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const usernameRef = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const trimmed = username.trim()
    const nextMissing = { username: trimmed === '', password: password === '' }
    setMissing(nextMissing)
    if (nextMissing.username || nextMissing.password) {
      ;(nextMissing.username ? usernameRef : passwordRef).current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const result = await onSubmit({ username: trimmed, password })
    setPending(false)
    if (result) {
      setError(result)
      if (result === 'invalid') {
        setPassword('')
        passwordRef.current?.focus()
      }
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="mb-4 flex flex-col items-center gap-3">
        <Vinyl size="lg" spinning={pending} label={t('common.loading')} />
        <Wordmark />
      </div>
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <Field label={t('auth.username')} error={missing.username ? t('auth.usernameMissing') : undefined}>
        <Input
          ref={usernameRef}
          icon={AtSign}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </Field>
      <Field label={t('auth.password')} error={missing.password ? t('auth.passwordMissing') : undefined}>
        <Input
          ref={passwordRef}
          type="password"
          icon={LockKeyhole}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      {/* Busy without a spinner of its own: the turning record above is the loading sign. */}
      <Button type="submit" disabled={pending} aria-busy={pending || undefined} className="mt-2 w-full">
        {t('auth.submit')}
      </Button>
    </form>
  )
}
