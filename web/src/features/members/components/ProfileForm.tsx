import { UserRound } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { UsernameField } from '@/components/UsernameField.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { DISPLAY_NAME_MAX } from '@/lib/profile-rules.ts'
import { useUsernameCheck } from '@/lib/use-username-check.ts'
import type { ProfileErrorKind } from '../api-writes.ts'

const errorMessage: Record<Exclude<ProfileErrorKind, 'taken'>, Key> = {
  invalid: 'invite.error.invalid',
  network: 'auth.error.network',
  unknown: 'settings.error.unknown',
}

type ProfileFormProps = {
  displayName: string
  username: string
  /** True when the username is free. Called after the person pauses typing. */
  checkUsername: (username: string) => Promise<boolean>
  /** Resolves with the kind of failure, or null when saved. */
  onSubmit: (values: { displayName: string; username: string }) => Promise<ProfileErrorKind | null>
}

/**
 * Name and username, saved together. What the person has not touched follows the profile, so a
 * change made on another device shows here too; what they typed stays until it is saved.
 */
export function ProfileForm({ displayName, username, checkUsername, onSubmit }: ProfileFormProps) {
  const t = useT()
  const [draft, setDraft] = useState<{ displayName?: string; username?: string }>({})
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Exclude<ProfileErrorKind, 'taken'> | null>(null)
  const [saved, setSaved] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)

  const name = draft.displayName ?? displayName
  const handle = draft.username ?? username
  const { state: usernameState, markTaken } = useUsernameCheck(handle, checkUsername, username)
  const changed = name.trim() !== displayName || handle !== username
  const nameMissing = submitted && name.trim() === ''

  function edit(next: { displayName?: string; username?: string }) {
    setDraft((current) => ({ ...current, ...next }))
    setSaved(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !changed) return
    setSubmitted(true)
    const usernameOk = usernameState === 'available' || usernameState === 'unchanged'
    if (name.trim() === '' || !usernameOk) {
      if (!usernameOk) usernameRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const result = await onSubmit({ displayName: name.trim(), username: handle })
    setPending(false)
    if (result === 'taken') {
      markTaken()
      usernameRef.current?.focus()
    } else if (result) {
      setError(result)
    } else {
      setDraft({})
      setSubmitted(false)
      setSaved(true)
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
          value={name}
          onChange={(event) => edit({ displayName: event.target.value })}
        />
      </Field>
      <UsernameField
        value={handle}
        onChange={(value) => edit({ username: value })}
        state={usernameState}
        submitted={submitted}
        inputRef={usernameRef}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} disabled={!changed}>
          {t('settings.save')}
        </Button>
        <p role="status" className="text-small text-muted">
          {saved ? t('settings.saved') : null}
        </p>
      </div>
    </form>
  )
}
