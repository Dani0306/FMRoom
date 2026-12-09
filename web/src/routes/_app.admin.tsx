import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/_app/admin')({ component: AdminPage })

// Empty until its feature is built.
function AdminPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.admin')} />
}
