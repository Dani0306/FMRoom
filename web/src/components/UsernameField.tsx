import { AtSign } from 'lucide-react'
import type { Ref } from 'react'
import { Field } from '@/components/ui/Field.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { USERNAME_MAX } from '@/lib/profile-rules.ts'
import type { UsernameState } from '@/lib/use-username-check.ts'

const message: Record<UsernameState, Key> = {
  empty: 'invite.usernameRule',
  rule: 'invite.usernameRule',
  checking: 'invite.usernameChecking',
  available: 'invite.usernameAvailable',
  taken: 'invite.usernameTaken',
  unknown: 'invite.usernameRule',
  unchanged: 'invite.usernameRule',
}

/** The username, with what its state says under it. Shared by the invitation and Settings. */
export function UsernameField({
  value,
  onChange,
  state,
  submitted,
  inputRef,
}: {
  value: string
  onChange: (value: string) => void
  state: UsernameState
  /** After a send attempt an empty username is an error, not a hint. */
  submitted: boolean
  inputRef?: Ref<HTMLInputElement>
}) {
  const t = useT()
  const bad = state === 'rule' || state === 'taken' || (submitted && state === 'empty')
  return (
    <Field
      label={t('invite.username')}
      hint={bad ? undefined : t(message[state])}
      error={bad ? t(message[state]) : undefined}
    >
      <Input
        ref={inputRef}
        icon={AtSign}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={USERNAME_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value.toLowerCase())}
      />
    </Field>
  )
}
