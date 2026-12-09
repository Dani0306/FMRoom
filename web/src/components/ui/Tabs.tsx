import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import type { ReactNode } from 'react'

export type TabItem = { value: string; label: string; content: ReactNode }

type TabsProps = {
  items: TabItem[]
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  /** Names the tab list for screen readers. */
  label: string
}

export function Tabs({ items, defaultValue, value, onValueChange, label }: TabsProps) {
  return (
    <BaseTabs.Root
      defaultValue={defaultValue ?? items[0]?.value}
      value={value}
      onValueChange={onValueChange ? (next) => onValueChange(String(next)) : undefined}
    >
      <BaseTabs.List aria-label={label} className="relative flex gap-1 border-b border-divider">
        {items.map((item) => (
          <BaseTabs.Tab
            key={item.value}
            value={item.value}
            className={
              'relative h-(--control-height) px-3 text-small font-medium text-muted transition-colors duration-(--duration-fast) ' +
              'hover:text-text data-active:text-text'
            }
          >
            {item.label}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator
          className={
            // Slides with a transform (motion is transform and opacity only); its width just changes.
            'absolute bottom-0 left-0 h-0.5 w-(--active-tab-width) translate-x-(--active-tab-left) bg-action ' +
            'transition-transform duration-(--duration) ease-out'
          }
        />
      </BaseTabs.List>
      {items.map((item) => (
        <BaseTabs.Panel key={item.value} value={item.value} className="pt-4">
          {item.content}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  )
}
