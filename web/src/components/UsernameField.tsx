import { AtSign } from 'lucide-react'
import type { Ref } from 'react'
import { Field } from '@/components/ui/Field.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { USERNAME_MAX } from '@/lib/profile-rules.ts'
import type { UsernameState } from '@/lib/use-username-check.ts'

const message: Record<UsernameState, Key> = {
  empty: 'username.rule',
  rule: 'username.rule',
  checking: 'username.checking',
  available: 'username.available',
  taken: 'username.taken',
  unknown: 'username.rule',
  unchanged: 'username.rule',
}

/** A username being chosen, with what its state says under it: an admin creating or renaming someone (032). */
export function UsernameField({
  value,
  onChange,
  state,
  submitted,
  inputRef,
  autoComplete = 'off',
}: {
  value: string
  onChange: (value: string) => void
  state: UsernameState
  /** After a send attempt an empty username is an error, not a hint. */
  submitted: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Off by default: it is someone else's username, never the browser's saved one. */
  autoComplete?: string
}) {
  const t = useT()
  const bad = state === 'rule' || state === 'taken' || (submitted && state === 'empty')
  return (
    <Field
      label={t('username.label')}
      hint={bad ? undefined : t(message[state])}
      error={bad ? t(message[state]) : undefined}
    >
      <Input
        ref={inputRef}
        icon={AtSign}
        name="username"
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        maxLength={USERNAME_MAX}
        value={value}
        onChange={(event) => onChange(event.target.value.toLowerCase())}
      />
    </Field>
  )
}
