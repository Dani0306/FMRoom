import { Archive, Hash } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { Textarea } from '@/components/ui/Textarea.tsx'
import { channelKindLabel } from '@/lib/format.ts'
import { useT, type Key } from '@/lib/i18n/index.ts'
import { useAvailability } from '@/lib/use-availability.ts'
import type { ChannelActionErrorKind } from '../api-writes.ts'
import { CHANNEL_NAME_MAX, CHANNEL_TOPIC_MAX } from './CreateChannelDialog.tsx'

const errorMessage: Record<Exclude<ChannelActionErrorKind, 'taken'>, Key> = {
  last_admin: 'members.error.last_admin',
  refused: 'members.error.refused',
  network: 'auth.error.network',
  unknown: 'admin.error.unknown',
}

type ChannelSettingsFormProps = {
  name: string
  topic: string | null
  kind: 'public' | 'private'
  archived: boolean
  /** True when a name is free for a public channel. */
  checkName: (name: string) => Promise<boolean>
  onSave: (values: { name: string; topic: string | null; kind: 'public' | 'private' }) => Promise<ChannelActionErrorKind | null>
  onArchive: () => void
}

/** Its admins rename it, change its topic, switch it public or private, and archive it. */
export function ChannelSettingsForm({ name, topic, kind, archived, checkName, onSave, onArchive }: ChannelSettingsFormProps) {
  const t = useT()
  const [draft, setDraft] = useState<{ name?: string; topic?: string; kind?: 'public' | 'private' }>({})
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Exclude<ChannelActionErrorKind, 'taken'> | null>(null)
  const [saved, setSaved] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const nextName = draft.name ?? name
  const nextTopic = draft.topic ?? topic ?? ''
  const nextKind = draft.kind ?? kind
  const trimmed = nextName.trim()
  const fits = trimmed.length >= 1 && trimmed.length <= CHANNEL_NAME_MAX
  // A public name must be free, unless it is this channel's own (already public under it).
  const keepsOwnName = trimmed.toLowerCase() === name.toLowerCase() && kind === 'public'
  const { result, markTaken } = useAvailability(trimmed, nextKind === 'public' && fits && !keepsOwnName, checkName)
  const taken = nextKind === 'public' && fits && !keepsOwnName && result === 'taken'
  const waiting = nextKind === 'public' && fits && !keepsOwnName && result === 'checking'
  const changed = trimmed !== name || (nextTopic.trim() || null) !== (topic ?? null) || nextKind !== kind

  function edit(next: typeof draft) {
    setDraft((current) => ({ ...current, ...next }))
    setSaved(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !changed) return
    setSubmitted(true)
    if (!fits || taken || waiting) {
      nameRef.current?.focus()
      return
    }
    setPending(true)
    setError(null)
    const failure = await onSave({ name: trimmed, topic: nextTopic.trim() || null, kind: nextKind })
    setPending(false)
    if (failure === 'taken') {
      markTaken()
      nameRef.current?.focus()
    } else if (failure) {
      setError(failure)
    } else {
      setDraft({})
      setSubmitted(false)
      setSaved(true)
    }
  }

  const nameError = submitted && trimmed === '' ? t('channel.create.nameMissing') : taken ? t('channel.create.nameTaken') : undefined

  return (
    <div className="flex flex-col gap-6">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        {error ? <InlineAlert>{t(errorMessage[error])}</InlineAlert> : null}
        <Field label={t('channel.create.name')} hint={nameError ? undefined : t('channel.create.nameHint', { max: CHANNEL_NAME_MAX })} error={nameError}>
          <Input ref={nameRef} icon={Hash} name="channel-name" autoComplete="off" maxLength={CHANNEL_NAME_MAX} value={nextName} onChange={(event) => edit({ name: event.target.value })} />
        </Field>
        <Field label={t('channel.create.topic')} hint={t('channel.create.topicHint')}>
          <Textarea name="channel-topic" rows={2} maxLength={CHANNEL_TOPIC_MAX} value={nextTopic} onChange={(event) => edit({ topic: event.target.value })} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <RadioGroup
            label={t('channel.create.kind')}
            value={nextKind}
            onValueChange={(next) => edit({ kind: next as 'public' | 'private' })}
            orientation="horizontal"
            options={(['public', 'private'] as const).map((option) => ({ value: option, label: t(channelKindLabel(option)) }))}
          />
          <p className="text-small text-muted">{t(nextKind === 'public' ? 'channel.create.publicHint' : 'channel.create.privateHint')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Busy while a public name is being checked: a press then would do nothing. */}
          <Button type="submit" loading={pending || waiting} disabled={!changed}>
            {t('settings.save')}
          </Button>
          <p role="status" className="text-small text-muted">
            {saved ? t('settings.saved') : null}
          </p>
        </div>
      </form>
      {archived ? null : (
        <div className="border-t border-divider pt-4">
          <Button variant="secondary" icon={Archive} onClick={onArchive}>
            {t('channel.archive')}
          </Button>
        </div>
      )}
    </div>
  )
}
