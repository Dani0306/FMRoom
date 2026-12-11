import { Checkbox } from '@/components/ui/Checkbox.tsx'
import type { Area } from '../api.ts'

type AreaChecklistProps = {
  /** Read aloud as the group's name. */
  label: string
  areas: Area[]
  checked: string[]
  onChange: (checked: string[]) => void
  disabled?: boolean
}

/** A checkbox per area, in two columns from 480 px (036). */
export function AreaChecklist({ label, areas, checked, onChange, disabled }: AreaChecklistProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1" disabled={disabled}>
      <legend className="mb-1 text-small font-medium">{label}</legend>
      <div className="grid grid-cols-1 gap-x-4 min-[30rem]:grid-cols-2">
        {areas.map((area) => (
          <Checkbox
            key={area.id}
            label={area.name}
            checked={checked.includes(area.id)}
            disabled={disabled}
            onCheckedChange={(on) => onChange(on ? [...checked, area.id] : checked.filter((id) => id !== area.id))}
          />
        ))}
      </div>
    </fieldset>
  )
}
