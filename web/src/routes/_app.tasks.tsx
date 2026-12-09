import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/_app/tasks')({ component: TasksPage })

// Empty until its feature is built.
function TasksPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.tasks')} />
}
