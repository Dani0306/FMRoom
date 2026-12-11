import { PageHeader } from '@/components/PageHeader.tsx'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/Button.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { changePassword, NewPasswordFailed } from '@/features/auth/api-writes.ts'
import { ChangePasswordForm } from '@/features/auth/components/ChangePasswordForm.tsx'
import { useSignedInUsername, useSignOut } from '@/features/auth/queries.ts'
import { AvatarPicker, type AvatarError } from '@/features/members/components/AvatarPicker.tsx'
import { ProfileForm } from '@/features/members/components/ProfileForm.tsx'
import {
  AvatarFailed,
  ProfileFailed,
  useChangeAvatar,
  useRemoveAvatar,
  useSaveLocale,
  useUpdateProfile,
} from '@/features/members/mutations.ts'
import { areaLine, avatarUrl, useDirectory, useMyProfile } from '@/features/members/queries.ts'
import { forgetThisDevice } from '@/features/notifications/device-push.ts'
import { NotificationsSection } from '@/features/notifications/settings-section.tsx'
import { type Locale, LOCALES, setLocale, useLocale, useT } from '@/lib/i18n/index.ts'
import { setThemeChoice, THEME_CHOICES, type ThemeChoice, useThemeChoice } from '@/lib/theme.ts'

export const Route = createFileRoute('/_app/settings')({ component: SettingsPage })

const themeKey = { device: 'theme.device', light: 'theme.light', dark: 'theme.dark' } as const

function avatarError(error: unknown): AvatarError | null {
  if (!error) return null
  if (error instanceof AvatarFailed) return error.kind === 'unreadable' ? 'unreadable' : error.kind === 'network' ? 'network' : 'failed'
  return 'failed'
}

function SettingsPage() {
  const t = useT()
  const locale = useLocale()
  const themeChoice = useThemeChoice()
  const username = useSignedInUsername()
  const signOut = useSignOut()
  const { data: me } = useMyProfile()
  const { data: directory } = useDirectory()
  // My areas (036) come with the directory; only an admin changes them.
  const myAreas = areaLine(directory?.find((person) => person.id === me?.id)?.areas ?? [])
  const updateProfile = useUpdateProfile()
  const saveLocale = useSaveLocale()
  const changeAvatar = useChangeAvatar()
  const removeAvatar = useRemoveAvatar()

  const name = me?.display_name ?? ''
  const avatarBusy = changeAvatar.isPending || removeAvatar.isPending

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={t('page.settings')} />

      {me ? (
        <section aria-labelledby="profile-heading" className="flex flex-col gap-5">
          <h2 id="profile-heading" className="text-title font-semibold">
            {t('settings.profile')}
          </h2>
          <AvatarPicker
            name={name}
            colorKey={me.id}
            src={avatarUrl(me.avatar_path)}
            busy={avatarBusy}
            error={avatarError(changeAvatar.error ?? removeAvatar.error)}
            onPick={(file) => {
              removeAvatar.reset()
              changeAvatar.mutate({ id: me.id, file, previousPath: me.avatar_path })
            }}
            onRemove={() => {
              changeAvatar.reset()
              if (me.avatar_path) removeAvatar.mutate({ id: me.id, path: me.avatar_path })
            }}
          />
          <ProfileForm
            displayName={name}
            username={me.username ?? ''}
            onSubmit={async (values) => {
              try {
                await updateProfile.mutateAsync({ id: me.id, ...values })
                return null
              } catch (error) {
                return error instanceof ProfileFailed ? error.kind : 'unknown'
              }
            }}
          />
          <div className="flex flex-col gap-1">
            <h3 className="text-small font-medium">{t('profile.areas')}</h3>
            <p className={myAreas ? 'text-body' : 'text-body text-muted'}>{myAreas || t('profile.areas.none')}</p>
            <p className="text-small text-muted">{t('profile.areas.hint')}</p>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="language-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
        <h2 id="language-heading" className="sr-only">
          {t('settings.language')}
        </h2>
        <RadioGroup
          label={t('settings.language')}
          value={locale}
          onValueChange={(next) => {
            void setLocale(next as Locale)
            if (me) {
              saveLocale.mutate(
                { id: me.id, locale: next as Locale },
                { onError: () => showToast({ title: t('settings.languageNotSaved'), tone: 'danger' }) },
              )
            }
          }}
          options={LOCALES.map((option) => ({
            value: option,
            label: t(option === 'es' ? 'language.es' : 'language.en'),
            lang: option,
          }))}
        />
      </section>

      <section aria-labelledby="theme-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
        <h2 id="theme-heading" className="sr-only">
          {t('settings.theme')}
        </h2>
        <RadioGroup
          label={t('settings.theme')}
          value={themeChoice}
          onValueChange={(next) => setThemeChoice(next as ThemeChoice)}
          options={THEME_CHOICES.map((option) => ({ value: option, label: t(themeKey[option]) }))}
        />
      </section>

      <NotificationsSection myId={me?.id ?? null} />

      <section aria-labelledby="password-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
        <h2 id="password-heading" className="text-title font-semibold">
          {t('changePassword.title')}
        </h2>
        <ChangePasswordForm
          onSubmit={async ({ current, next }) => {
            try {
              await changePassword(current, next)
              return null
            } catch (error) {
              return error instanceof NewPasswordFailed ? error.kind : 'unknown'
            }
          }}
        />
      </section>

      <section aria-labelledby="account-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
        <h2 id="account-heading" className="text-title font-semibold">
          {t('settings.account')}
        </h2>
        {username ? <p className="text-small text-muted">{t('settings.signedInAs', { username })}</p> : null}
        {/* For company admins; the sidebar (C2) has no admin button, so this is the way in. */}
        {me?.role === 'admin' && me.status === 'active' ? (
          <Link to="/admin" className="self-start text-small">
            {t('admin.openPage')}
          </Link>
        ) : null}
        <Button
          variant="secondary"
          className="self-start"
          loading={signOut.isPending}
          // Where to go next is decided in __root.tsx, when the session ends.
          // This device stops receiving this person's pushes first (O4), while the session can still say so.
          onClick={() => void forgetThisDevice().finally(() => signOut.mutate())}
        >
          {t('settings.signOut')}
        </Button>
      </section>
    </main>
  )
}
