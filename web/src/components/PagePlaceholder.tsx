import type { ReactNode } from 'react'

// A page that has only its heading so far. D1 restyles it; each feature replaces it.
export function PagePlaceholder({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="p-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  )
}
