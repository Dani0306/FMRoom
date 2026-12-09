import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/forgot-password')({ component: ForgotPasswordPage })

// Empty until its feature is built.
function ForgotPasswordPage() {
  const t = useT()
  return <PagePlaceholder title={t('page.forgotPassword')} />
}
