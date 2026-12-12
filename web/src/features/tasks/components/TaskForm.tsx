import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { Select } from '@/components/ui/Select.tsx'
import { useT } from '@/lib/i18n/index.ts'

/** `ownerId` null: everyone in the conversation (O8). */
export type TaskValues = { title: string; ownerId: string | null; due: string | null }

/** The select's value for everyone: never a person's id (those are uuids). */
const EVERYONE = 'everyone'

type TaskFormProps = {
  initial: TaskValues
  /** Who may own it: the conversation's active members. */
  people: { id: string; name: string }[]
  submitLabel: string
  busy: boolean
  onSubmit: (values: TaskValues) => void
  onCancel?: () => void
  /** Focus the title on opening (a task from a message, or Editar). */
  autoFocusTitle?: boolean
}

/** A task's title, owner and due date; the title is checked before anything is sent. */
export function TaskForm({ initial, people, submitLabel, busy, onSubmit, onCancel, autoFocusTitle = false }: TaskFormProps) {
  const t = useT()
  const [title, setTitle] = useState(initial.title)
  const [ownerId, setOwnerId] = useState(initial.ownerId ?? EVERYONE)
  const [due, setDue] = useState(initial.due ?? '')
  const [problem, setProblem] = useState<'missing' | 'long' | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const focused = useRef(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    const clean = title.trim()
    const found = clean.length === 0 ? 'missing' : clean.length > 200 ? 'long' : null
    setProblem(found)
    if (found) {
      titleRef.current?.focus()
      return
    }
    onSubmit({ title: clean, ownerId: ownerId === EVERYONE ? null : ownerId, due: due || null })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <Field
        label={t('task.title')}
        hint={t('task.titleHint')}
        error={problem === 'missing' ? t('task.titleMissing') : problem === 'long' ? t('task.titleTooLong') : undefined}
      >
        <Input
          ref={(element) => {
            titleRef.current = element
            if (element && autoFocusTitle && !focused.current) {
              focused.current = true
              element.focus()
            }
          }}
          value={title}
          maxLength={400}
          autoComplete="off"
          onChange={(event) => {
            setTitle(event.target.value)
            if (problem) setProblem(null)
          }}
        />
      </Field>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="min-w-0 flex-1">
          <Field label={t('task.owner')}>
            <Select
              options={[{ value: EVERYONE, label: t('task.everyone') }, ...people.map((person) => ({ value: person.id, label: person.name }))]}
              value={ownerId}
              onValueChange={setOwnerId}
            />
          </Field>
        </div>
        <div className="min-w-0 flex-1">
          <Field label={t('task.due')} hint={t('task.dueHint')}>
            <Input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
