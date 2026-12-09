import { LockKeyhole } from 'lucide-react'
import { Field } from '@/components/ui/Field.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { PASSWORD_MIN } from '@/lib/profile-rules.ts'

/** A new password with its rule: the hint, or the error once the form was sent too short. */
export function NewPasswordField({
  value,
  onChange,
  showError,
  label,
}: {
  value: string
  onChange: (value: string) => void
  showError: boolean
  label?: string
}) {
  const t = useT()
  const tooShort = showError && value.length < PASSWORD_MIN
  return (
    <Field
      label={label ?? t('invite.password')}
      hint={tooShort ? undefined : t('invite.passwordHint', { min: PASSWORD_MIN })}
      error={tooShort ? t('invite.passwordShort', { min: PASSWORD_MIN }) : undefined}
    >
      <Input
        icon={LockKeyhole}
        type="password"
        name="new-password"
        autoComplete="new-password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}
