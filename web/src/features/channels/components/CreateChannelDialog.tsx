import { Hash } from 'lucide-react'
import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { Textarea } from '@/components/ui/Textarea.tsx'
import { channelKindLabel } from '@/lib/format.ts'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { useAvailability } from '@/lib/use-availability.ts'
import type { CreateChannelErrorKind } from '../api-writes.ts'

export const CHANNEL_NAME_MAX = 50
export const CHANNEL_TOPIC_MAX = 250

const errorMessage: Record<Exclude<CreateChannelErrorKind, 'taken'>, Key> = {
  invalid: 'channel.create.error.invalid',
  network: 'auth.error.network',
  unknown: 'channel.create.error.unknown',
}

type CreateChannelDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** True when a name is free for a public channel. Called after the person pauses typing. */
  checkName: (name: string) => Promise<boolean>
  /** Resolves with the kind of failure, or null once created (the caller opens it). */
  onCreate: (values: { name: string; topic: string | null; kind: 'public' | 'private' }) => Promise<CreateChannelErrorKind | null>
  /** Where focus returns on Cancel: the "+" that opened it. */
  returnFocus: RefObject<HTMLElement | null>
}

/**
 * Name, optional topic, public or private (public at the start). A public name already taken is
 * said before sending; private names may repeat, so a private one never reveals another.
 */
export function CreateChannelDialog({ open, onOpenChange, checkName, onCreate, returnFocus }: CreateChannelDialogProps) {
  const t = useT()
  const [name, setName] = useState('')
  const [topic, setTopic] = useState('')
  const [kind, setKind] = useState<'public' | 'private'>('public')
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Exclude<CreateChannelErrorKind, 'taken'> | null>(null)
  const [created, setCreated] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const trimmed = name.trim()
  const fits = trimmed.length >= 1 && trimmed.length <= CHANNEL_NAME_MAX
  const { result, markTaken } = useAvailability(trimmed, kind === 'public' && fits, checkName)
  const taken = kind === 'public' && fits && result === 'taken'
  const missing = submitted && trimmed === ''
  // Not known yet for a public name: wait. "unknown" (the check failed) lets the server decide.
  const waiting = kind === 'public' && fits && result === 'checking'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    if (!fits || taken || waiting) {
      nameRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const failure = await onCreate({ name: trimmed, topic: topic.trim() || null, kind })
    setPending(false)
    if (failure === 'taken') {
      markTaken()
      nameRef.current?.focus()
    } else if (failure) {
      setError(failure)
    } else {
      setCreated(true)
    }
  }

  const nameError = missing ? t('channel.create.nameMissing') : taken ? t('channel.create.nameTaken') : undefined
  const nameHint = waiting && trimmed ? t('invite.usernameChecking') : t('channel.create.nameHint', { max: CHANNEL_NAME_MAX })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      title={t('channel.create.title')}
      initialFocus={nameRef}
      // Created: the app opens the new channel and focuses its heading itself.
      finalFocus={created ? false : returnFocus}
    >
      <form id="create-channel" noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
        <Field label={t('channel.create.name')} hint={nameError ? undefined : nameHint} error={nameError}>
          <Input
            ref={nameRef}
            icon={Hash}
            name="channel-name"
            autoComplete="off"
            maxLength={CHANNEL_NAME_MAX}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={t('channel.create.topic')} hint={t('channel.create.topicHint')}>
          <Textarea name="channel-topic" rows={2} maxLength={CHANNEL_TOPIC_MAX} value={topic} onChange={(event) => setTopic(event.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <RadioGroup
            label={t('channel.create.kind')}
            value={kind}
            onValueChange={(next) => setKind(next as 'public' | 'private')}
            orientation="horizontal"
            options={(['public', 'private'] as const).map((option) => ({ value: option, label: t(channelKindLabel(option)) }))}
          />
          <p className="text-small text-muted">{t(kind === 'public' ? 'channel.create.publicHint' : 'channel.create.privateHint')}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          {/* Busy while a public name is being checked: a press then would do nothing. */}
          <Button type="submit" loading={pending || waiting}>
            {t('channel.create.submit')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
