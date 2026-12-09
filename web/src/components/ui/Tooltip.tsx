import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import type { ReactElement, ReactNode } from 'react'

/** Wrap the app once so tooltips that follow each other open without waiting again. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return <BaseTooltip.Provider delay={500}>{children}</BaseTooltip.Provider>
}

/**
 * A short name for a control, on hover or keyboard focus. Never the only place a word lives:
 * touch screens do not show it, so the control keeps its own label.
 */
export function Tooltip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner sideOffset={6}>
          <BaseTooltip.Popup
            className={
              'rounded-control bg-text px-2 py-1 text-small text-surface shadow-overlay ' +
              'origin-(--transform-origin) transition-[opacity,scale] duration-(--duration-fast) ease-out ' +
              'data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0'
            }
          >
            {label}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}
