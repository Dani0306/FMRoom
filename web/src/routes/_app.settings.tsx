import { createFileRoute } from '@tanstack/react-router'
import { PagePlaceholder } from '@/components/PagePlaceholder.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { useSignedInEmail, useSignOut } from '@/features/auth/queries.ts'
import { type Locale, LOCALES, setLocale, useLocale, useT } from '@/lib/i18n/index.ts'
import { setThemeChoice, THEME_CHOICES, type ThemeChoice, useThemeChoice } from '@/lib/theme.ts'

export const Route = createFileRoute('/_app/settings')({ component: SettingsPage })

const themeKey = { device: 'theme.device', light: 'theme.light', dark: 'theme.dark' } as const

// Language, theme and the account for now; A5 builds the rest of Settings.
function SettingsPage() {
  const t = useT()
  const locale = useLocale()
  const themeChoice = useThemeChoice()
  const email = useSignedInEmail()
  const signOut = useSignOut()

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
      <section aria-labelledby="account-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
        <h2 id="account-heading" className="text-title font-semibold">
          {t('settings.account')}
        </h2>
        {email ? <p className="text-small text-muted">{t('settings.signedInAs', { email })}</p> : null}
        <Button
          variant="secondary"
          className="self-start"
          loading={signOut.isPending}
          // Where to go next is decided in __root.tsx, when the session ends.
          onClick={() => signOut.mutate()}
        >
          {t('settings.signOut')}
        </Button>
      </section>
    </PagePlaceholder>
  )
}
