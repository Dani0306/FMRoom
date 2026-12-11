import { UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { DISPLAY_NAME_MAX } from '@/lib/profile-rules.ts'
import type { ProfileErrorKind } from '../api-writes.ts'

const errorMessage: Record<ProfileErrorKind, Key> = {
  taken: 'settings.error.unknown',
  invalid: 'settings.error.name',
  network: 'auth.error.network',
  unknown: 'settings.error.unknown',
}

type ProfileFormProps = {
  displayName: string
  username: string
  /** Resolves with the kind of failure, or null when saved. */
  onSubmit: (values: { displayName: string }) => Promise<ProfileErrorKind | null>
}

/**
 * The name, and the username shown but not editable: an admin sets it, and it is what the person
 * signs in with (032). What they have not touched follows the profile, so a change made on another
 * device shows here too; what they typed stays until it is saved.
 */
export function ProfileForm({ displayName, username, onSubmit }: ProfileFormProps) {
  const t = useT()
  const [draft, setDraft] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ProfileErrorKind | null>(null)
  const [saved, setSaved] = useState(false)

  const name = draft ?? displayName
  const changed = name.trim() !== displayName
  const nameMissing = submitted && name.trim() === ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !changed) return
    setSubmitted(true)
    if (name.trim() === '') return
    setPending(true)
    setError(null)
    const result = await onSubmit({ displayName: name.trim() })
    setPending(false)
    if (result) {
      setError(result)
    } else {
      setDraft(null)
      setSubmitted(false)
      setSaved(true)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
      <Field label={t('profile.displayName')} hint={t('profile.displayNameHint')} error={nameMissing ? t('profile.displayNameMissing') : undefined}>
        <Input
          icon={UserRound}
          name="name"
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX}
          value={name}
          onChange={(event) => {
            setDraft(event.target.value)
            setSaved(false)
          }}
        />
      </Field>
      <div className="flex flex-col gap-1">
        <span className="text-small font-medium">{t('profile.username')}</span>
        <span className="break-all">@{username}</span>
        <span className="text-small text-muted">{t('profile.usernameFixed')}</span>
      </div>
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
