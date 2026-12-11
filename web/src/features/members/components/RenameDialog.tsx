import { useRef, useState } from 'react'
import { UsernameField } from '@/components/UsernameField.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { useT } from '@/lib/i18n/index.ts'
import { useUsernameCheck } from '@/lib/use-username-check.ts'

type RenameDialogProps = {
  /** The person being renamed; null when the dialog is closed. */
  person: { name: string; username: string } | null
  pending: boolean
  /** A message to show inside, already in the person's language. */
  error: string | null
  checkUsername: (username: string) => Promise<boolean>
  /** Resolves true when renamed; false when the name turned out to be taken. */
  onConfirm: (username: string) => Promise<boolean>
  onCancel: () => void
}

/** 032: a new username, checked as typed. It is what the person signs in with, so the admin tells them. */
export function RenameDialog({ person, ...rest }: RenameDialogProps) {
  // A new key per person: each opening starts from their current username.
  return <RenameDialogBody key={person?.username ?? ''} person={person} {...rest} />
}

function RenameDialogBody({ person, pending, error, checkUsername, onConfirm, onCancel }: RenameDialogProps) {
  const t = useT()
  const [username, setUsername] = useState(person?.username ?? '')
  const [submitted, setSubmitted] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { state, markTaken } = useUsernameCheck(username, checkUsername, person?.username ?? null)

  async function confirm() {
    setSubmitted(true)
    if (state !== 'available') {
      inputRef.current?.focus()
      return
    }
    if (!(await onConfirm(username))) {
      markTaken()
      inputRef.current?.focus()
    }
  }

  return (
    <Dialog
      open={person !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onCancel()
      }}
      title={person ? t('admin.rename.title', { name: person.name }) : ''}
      description={t('admin.rename.body')}
      initialFocus={inputRef}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="rename-person" loading={pending || state === 'checking'} disabled={state === 'unchanged'}>
            {t('admin.rename.submit')}
          </Button>
        </>
      }
    >
      <form
        id="rename-person"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!pending) void confirm()
        }}
      >
        {error ? <InlineAlert>{error}</InlineAlert> : null}
        <UsernameField value={username} onChange={setUsername} state={state} submitted={submitted} inputRef={inputRef} />
      </form>
    </Dialog>
  )
}
