import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/_app/search')({ component: SearchPage })

// Empty until its feature is built.
function SearchPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.search')} />
}
