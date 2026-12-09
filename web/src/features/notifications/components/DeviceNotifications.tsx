import { Share, SquarePlus } from 'lucide-react'
import { Icon } from '@/components/ui/Icon.tsx'
import { Switch } from '@/components/ui/Switch.tsx'
import { useT } from '@/lib/i18n/index.ts'
import type { DeviceState } from '../device.ts'

type DeviceNotificationsProps = {
  /** null while the browser is asked. */
  state: DeviceState | null
  busy: boolean
  /** Called inside the press, so permission can be asked there. */
  onChange: (on: boolean) => void
}

/** Settings' "Notificaciones en este dispositivo" (O4): exactly one way forward per state. */
export function DeviceNotifications({ state, busy, onChange }: DeviceNotificationsProps) {
  const t = useT()
  return (
    <section aria-labelledby="push-heading" className="flex flex-col gap-3 border-t border-divider pt-6">
      <h2 id="push-heading" className="text-title font-semibold">
        {t('push.heading')}
      </h2>
      {state === 'install' ? (
        <div className="flex flex-col gap-2">
          <p className="text-body">{t('push.installTitle')}</p>
          <ol className="flex flex-col gap-2">
            <li className="flex items-center gap-2 text-body">
              <Icon icon={Share} size="sm" className="text-muted" />
              {t('push.installShare')}
            </li>
            <li className="flex items-center gap-2 text-body">
              <Icon icon={SquarePlus} size="sm" className="text-muted" />
              {t('push.installAdd')}
            </li>
          </ol>
        </div>
      ) : state === 'unsupported' ? (
        <p className="text-small text-muted">{t('push.unsupported')}</p>
      ) : state === 'blocked' ? (
        <div className="flex flex-col gap-1">
          <p className="text-body">{t('push.blocked')}</p>
          <p className="text-small text-muted">{t('push.blockedChrome')}</p>
          <p className="text-small text-muted">{t('push.blockedSafari')}</p>
        </div>
      ) : state === 'off' || state === 'on' ? (
        <div className="flex flex-col gap-1">
          <Switch label={t('push.switch')} checked={state === 'on'} disabled={busy} onCheckedChange={onChange} />
          <p className="text-small text-muted">{t('push.line')}</p>
        </div>
      ) : null}
    </section>
  )
}
