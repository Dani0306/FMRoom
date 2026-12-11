import { MoreHorizontal, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Menu } from '@/components/ui/Menu.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { pluralForm } from '@/lib/format.ts'
import { useLocale, useT } from '@/lib/i18n/index.ts'
import type { Area } from '../api.ts'

type AreasListProps = {
  /** Undefined while the first load is on its way. */
  areas: Area[] | undefined
  counts: Map<string, number>
  onNew: () => void
  onRename: (area: Area) => void
  onDelete: (area: Area) => void
}

/** 036: FMR's areas, how many people each has, and what an admin can do with them. */
export function AreasList({ areas, counts, onNew, onRename, onDelete }: AreasListProps) {
  const t = useT()
  const locale = useLocale()
  return (
    <div className="flex flex-col gap-2">
      {areas === undefined ? (
        <div className="flex flex-col gap-3 py-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      ) : areas.length === 0 ? (
        <p className="py-2 text-body text-muted">{t('admin.areas.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-divider">
          {areas.map((area) => {
            const count = counts.get(area.id) ?? 0
            return (
              <li key={area.id} className="flex min-h-12 items-center gap-3 py-1">
                <span className="min-w-0 flex-1 truncate font-medium">{area.name}</span>
                <span className="shrink-0 text-small text-muted tabular-nums">
                  {t(`admin.areas.people.${pluralForm(locale, count)}`, { count })}
                </span>
                <Menu
                  trigger={<IconButton icon={MoreHorizontal} label={t('admin.areas.actions', { name: area.name })} />}
                  items={[
                    { label: t('admin.areas.rename'), onSelect: () => onRename(area) },
                    'separator',
                    { label: t('admin.areas.delete'), tone: 'danger', onSelect: () => onDelete(area) },
                  ]}
                />
              </li>
            )
          })}
        </ul>
      )}
      <Button variant="secondary" icon={Plus} onClick={onNew} className="self-start">
        {t('admin.areas.new')}
      </Button>
    </div>
  )
}
