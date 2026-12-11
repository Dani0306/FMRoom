import type { LucideIcon } from 'lucide-react'
import { BellOff } from 'lucide-react'
import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'
import { pluralForm } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import { Badge } from './Badge.tsx'
import { Icon } from './Icon.tsx'

type NavItemProps = {
  label: string
  /** What leads the row: an icon (a channel), or `leading`, such as a small picture (a person). */
  icon?: LucideIcon
  leading?: ReactNode
  /** The link to render, such as a router `<Link to="…" />`. A plain `<a href>` when absent. */
  link?: ReactElement<{ className?: string; children?: ReactNode; 'aria-current'?: 'page' }>
  href?: string
  /** The channel on screen. */
  current?: boolean
  unread?: number
  mentions?: number
  /** Muted: no count and quieter text; mentions still leave a quiet dot. */
  muted?: boolean
  /** Read aloud after the name, such as "Privado" for a private channel. */
  description?: string
}

/**
 * A row in the sidebar: always inside the forge-black shell (data-theme="dark").
 * Purple marks where you are; an ember count asks for you (mentions); a neutral count is
 * news (unread). Every state also carries words for screen readers.
 */
export function NavItem({ icon, leading, label, link, href, current = false, unread = 0, mentions = 0, muted = false, description }: NavItemProps) {
  const t = useT()
  const locale = useLocale()
  const loud = !muted && (unread > 0 || mentions > 0)

  const children = (
    <>
      {leading ?? (icon ? <Icon icon={icon} size="sm" /> : null)}
      {/* relative: the hidden description (absolutely placed) is clipped with the name, not left
          at the end of an untruncated 60-character name, past the screen (P3's worst case). */}
      <span className="relative min-w-0 flex-1 truncate">
        {label}
        {description ? <span className="sr-only">, {description}</span> : null}
      </span>
      {muted ? (
        <>
          {mentions > 0 ? <Badge kind="dot" tone="neutral" label={t('nav.mutedMentions')} /> : null}
          <Icon icon={BellOff} size="sm" label={t('nav.muted')} />
        </>
      ) : mentions > 0 ? (
        <Badge
          kind="count"
          tone="attention"
          count={mentions}
          label={t(`nav.mentions.${pluralForm(locale, mentions)}`, { count: mentions })}
        />
      ) : unread > 0 ? (
        <Badge kind="count" count={unread} label={t(`nav.unread.${pluralForm(locale, unread)}`, { count: unread })} />
      ) : null}
    </>
  )

  const className = cx(
    'flex min-h-11 items-center gap-2 rounded-control px-2 text-small no-underline transition-colors duration-(--duration-fast)',
    'hover:bg-surface-hover hover:text-text',
    current ? 'bg-surface-selected text-text' : loud ? 'text-text' : 'text-muted',
    loud && 'font-semibold',
  )
  const ariaCurrent = current ? ('page' as const) : undefined

  return link ? (
    cloneElement(link, { className, 'aria-current': ariaCurrent, children })
  ) : (
    <a href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </a>
  )
}
