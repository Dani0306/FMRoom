import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { LOCALES, setLocale, useLocale, useT } from '@/lib/i18n/index.ts'

export const Route = createFileRoute('/settings')({ component: SettingsPage })

// Only the language for now; A5 adds the rest and D1 styles it.
function SettingsPage() {
  const t = useT()
  const locale = useLocale()

  return (
    <PagePlaceholder title={t('page.settings')}>
      <section aria-labelledby="language-heading" className="mt-4">
        <h2 id="language-heading" className="font-medium">
          {t('settings.language')}
        </h2>
        <div className="mt-2 flex gap-2">
          {LOCALES.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={locale === option}
              onClick={() => void setLocale(option)}
              className="min-h-11 rounded border px-4 aria-pressed:font-semibold"
            >
              {t(option === 'es' ? 'language.es' : 'language.en')}
            </button>
          ))}
        </div>
      </section>
    </PagePlaceholder>
  )
}
