import type { LucideIcon } from 'lucide-react'
import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { cx } from '@/lib/cx.ts'
import { Icon } from './Icon.tsx'

type IconLinkProps = {
  icon: LucideIcon
  /** Required: a link with only an icon must still say where it goes. */
  label: string
  /** The link to render, such as a router `<Link to="…" />`. */
  link: ReactElement<{ className?: string; children?: ReactNode; 'aria-label'?: string }>
  className?: string
}

/** An IconButton that navigates: the same 44 px square, as a link (a back arrow, for one). */
export function IconLink({ icon, label, link, className }: IconLinkProps) {
  return cloneElement(link, {
    'aria-label': label,
    className: cx(
      'relative inline-flex size-(--control-height) shrink-0 items-center justify-center rounded-control text-text',
      'transition-colors duration-(--duration-fast) ease-out hover:bg-surface-hover active:bg-surface-pressed',
      className,
    ),
    children: <Icon icon={icon} />,
  })
}
