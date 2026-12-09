import type { ReactNode } from 'react'
import { PageHeader } from './PageHeader.tsx'

// A page that has only its heading so far. Each feature replaces it with its real screen.
export function PagePlaceholder({ title, back = true, children }: { title: string; back?: boolean; children?: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
      <PageHeader title={title} back={back} />
      {children}
    </main>
  )
}
