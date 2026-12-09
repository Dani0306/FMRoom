import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

type SearchParams = { q?: string }

// Empty until O5. It already takes `q`, which the sidebar's search row sends.
export const Route = createFileRoute('/_app/search')({
  validateSearch: (search: Record<string, unknown>): SearchParams =>
    typeof search.q === 'string' && search.q.trim() ? { q: search.q.trim() } : {},
  component: SearchPage,
})

function SearchPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.search')} />
}
