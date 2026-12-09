import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { type Locale, LOCALES, setLocale, useLocale, useT } from '@/lib/i18n/index.ts'
import { setThemeChoice, THEME_CHOICES, type ThemeChoice, useThemeChoice } from '@/lib/theme.ts'

export const Route = createFileRoute('/settings')({ component: SettingsPage })

const themeKey = { device: 'theme.device', light: 'theme.light', dark: 'theme.dark' } as const

// Only language and theme for now; A5 builds the rest of Settings.
function SettingsPage() {
  const t = useT()
  const locale = useLocale()
  const themeChoice = useThemeChoice()

  return (
    <PagePlaceholder title={t('page.settings')}>
      <RadioGroup
        label={t('settings.language')}
        value={locale}
        onValueChange={(next) => void setLocale(next as Locale)}
        options={LOCALES.map((option) => ({
          value: option,
          label: t(option === 'es' ? 'language.es' : 'language.en'),
          lang: option,
        }))}
      />
      <RadioGroup
        label={t('settings.theme')}
        value={themeChoice}
        onValueChange={(next) => setThemeChoice(next as ThemeChoice)}
        options={THEME_CHOICES.map((option) => ({ value: option, label: t(themeKey[option]) }))}
      />
    </PagePlaceholder>
  )
}
