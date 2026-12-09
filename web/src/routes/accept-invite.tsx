import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/accept-invite')({ component: AcceptInvitePage })

// Empty until its feature is built.
function AcceptInvitePage() {
  const t = useT()
  return <PagePlaceholder title={t('page.acceptInvite')} />
}
