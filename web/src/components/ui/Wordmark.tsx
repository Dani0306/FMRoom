import { cx } from '@/lib/cx.ts'
import { useT } from '@/lib/i18n/index.ts'
import { WORDMARK_PATH, WORDMARK_VIEW_BOX } from './wordmark-path.ts'

/**
 * "FMROOM" in Saira Stencil, FMR's display face, drawn as outlines (scripts/wordmark/): about
 * 2 kB, no font to download, the same on every device. It takes the text colour, so it works
 * in both themes. Only for the name; all other text stays in the device's own font.
 */
export function Wordmark({ className }: { className?: string }) {
  const t = useT()
  return (
    <svg
      viewBox={WORDMARK_VIEW_BOX}
      role="img"
      aria-label={t('app.name')}
      fill="currentColor"
      className={cx('h-(--wordmark-height) w-auto shrink-0', className)}
    >
      <path d={WORDMARK_PATH} />
    </svg>
  )
}
