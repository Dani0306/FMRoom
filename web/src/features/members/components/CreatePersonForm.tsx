import { UserRound } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { UsernameField } from '@/components/UsernameField.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { DISPLAY_NAME_MAX } from '@/lib/profile-rules.ts'
import { useUsernameCheck } from '@/lib/use-username-check.ts'
import type { Area } from '../api.ts'
import type { AccountErrorKind, CompanyRole } from '../api-writes.ts'
import { AreaChecklist } from './AreaChecklist.tsx'

const errorMessage: Partial<Record<AccountErrorKind, Key>> = {
  not_admin: 'admin.error.not_admin',
  invalid: 'admin.create.error.invalid',
  network: 'auth.error.network',
}

type Created = { username: string; displayName: string }

type CreatePersonFormProps = {
  /** True when the username is free. Called after the admin pauses typing. */
  checkUsername: (username: string) => Promise<boolean>
  /** FMR's areas to choose from (036); none drawn until they arrive. */
  areas: Area[] | undefined
  /** Resolves with the kind of failure, or null once the person exists. */
  onCreate: (values: { username: string; displayName: string; role: CompanyRole; areaIds: string[] }) => Promise<AccountErrorKind | null>
}

/**
 * 032: username (checked as typed), name and role; one button. The person signs in with that
 * username and the shared default password, and chooses their own at once. No email is sent.
 */
export function CreatePersonForm({ checkUsername, areas, onCreate }: CreatePersonFormProps) {
  const t = useT()
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<CompanyRole>('member')
  const [areaIds, setAreaIds] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AccountErrorKind | null>(null)
  const [created, setCreated] = useState<Created | null>(null)
  const usernameRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const { state: usernameState, markTaken } = useUsernameCheck(username, checkUsername)

  const nameMissing = submitted && displayName.trim() === ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    setCreated(null)
    if (usernameState !== 'available') {
      usernameRef.current?.focus()
      return
    }
    if (displayName.trim() === '') {
      nameRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const values = { username, displayName: displayName.trim(), role, areaIds }
    const result = await onCreate(values)
    setPending(false)
    if (result === 'taken') {
      markTaken()
      usernameRef.current?.focus()
    } else if (result) {
      setError(result)
    } else {
      setCreated({ username: values.username, displayName: values.displayName })
      setUsername('')
      setDisplayName('')
      setRole('member')
      setAreaIds([])
      setSubmitted(false)
      usernameRef.current?.focus()
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {created ? (
        <InlineAlert tone="neutral">{t('admin.create.done', { name: created.displayName, username: created.username })}</InlineAlert>
      ) : null}
      {error ? <InlineAlert>{t(errorMessage[error] ?? 'admin.create.error.unknown')}</InlineAlert> : null}
      <UsernameField value={username} onChange={setUsername} state={usernameState} submitted={submitted} inputRef={usernameRef} />
      <Field label={t('admin.create.displayName')} error={nameMissing ? t('profile.displayNameMissing') : undefined}>
        <Input
          ref={nameRef}
          icon={UserRound}
          name="person-name"
          autoComplete="off"
          maxLength={DISPLAY_NAME_MAX}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </Field>
      <RadioGroup
        label={t('admin.create.role')}
        orientation="horizontal"
        value={role}
        onValueChange={(next) => setRole(next as CompanyRole)}
        options={[
          { value: 'member', label: t('role.member') },
          { value: 'admin', label: t('role.admin') },
        ]}
      />
      {areas && areas.length > 0 ? (
        <AreaChecklist label={t('admin.create.areas')} areas={areas} checked={areaIds} onChange={setAreaIds} disabled={pending} />
      ) : null}
      <p className="text-small text-muted">{t('admin.create.hint')}</p>
      {/* Busy while the username is checked (C5's rule): a press then waits instead of doing nothing. */}
      <Button type="submit" loading={pending || usernameState === 'checking'} className="self-start">
        {t('admin.create.submit')}
      </Button>
    </form>
  )
}
