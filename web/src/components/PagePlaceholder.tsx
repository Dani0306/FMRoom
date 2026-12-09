import type { ReactNode } from 'react'

// A page that has only its heading so far. Each feature replaces it with its real screen.
export function PagePlaceholder({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
      <h1 className="text-heading font-semibold">{title}</h1>
      {children}
    </main>
  )
}
