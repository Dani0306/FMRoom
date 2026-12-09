import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { IconLink } from '@/components/ui/IconLink.tsx'
import { useT } from '@/lib/i18n/index.ts'

/** A page's title, with a way back to the list of channels on a phone (one pane at a time). */
export function PageHeader({ title, back = true }: { title: string; back?: boolean }) {
  const t = useT()
  return (
    <div className="flex items-center gap-1">
      {back ? <IconLink icon={ArrowLeft} label={t('nav.backToList')} link={<Link to="/channels" />} className="-ml-3 md:hidden" /> : null}
      <h1 className="text-heading font-semibold">{title}</h1>
    </div>
  )
}
