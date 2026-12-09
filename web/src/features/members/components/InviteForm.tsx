import { Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { CompanyRole, InviteErrorKind, InviteResult } from '../api-writes.ts'

type Outcome = { sent: InviteResult; email: string } | { error: InviteErrorKind }

type InviteFormProps = {
  onInvite: (values: { email: string; role: CompanyRole }) => Promise<Outcome>
}

/** Email and role; one button. Sending to someone still invited sends the email again. */
export function InviteForm({ onInvite }: InviteFormProps) {
  const t = useT()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<CompanyRole>('member')
  const [missing, setMissing] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const trimmed = email.trim()
    setMissing(trimmed === '')
    if (trimmed === '') return
    setPending(true)
    setOutcome(null)
    const result = await onInvite({ email: trimmed, role })
    setPending(false)
    setOutcome(result)
    if ('sent' in result) setEmail('')
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {outcome && 'sent' in outcome ? (
        <InlineAlert tone="neutral">
          {t(outcome.sent === 'sent_again' ? 'admin.invite.sentAgain' : 'admin.invite.sent', { email: outcome.email })}
        </InlineAlert>
      ) : null}
      {outcome && 'error' in outcome ? (
        <InlineAlert>
          {t(outcome.error === 'network' ? 'auth.error.network' : `admin.invite.error.${outcome.error}`)}
        </InlineAlert>
      ) : null}
      <Field label={t('admin.invite.email')} error={missing ? t('admin.invite.emailMissing') : undefined}>
        <Input
          icon={Mail}
          type="email"
          name="invite-email"
          autoComplete="off"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <RadioGroup
        label={t('admin.invite.role')}
        orientation="horizontal"
        value={role}
        onValueChange={(next) => setRole(next as CompanyRole)}
        options={[
          { value: 'member', label: t('role.member') },
          { value: 'admin', label: t('role.admin') },
        ]}
      />
      <Button type="submit" loading={pending} className="self-start">
        {t('admin.invite.submit')}
      </Button>
    </form>
  )
}
