import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/reset-password')({ component: ResetPasswordPage })

// Empty until its feature is built.
function ResetPasswordPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.resetPassword')} />
}
