import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { initI18n } from '@/lib/i18n/index.ts'
import { afterRestore, persistOptions, queryClient, watchCacheOwner } from '@/lib/query.ts'
import { supabase } from '@/lib/supabase.ts'
import { watchDeviceTheme } from '@/lib/theme.ts'
import { trackVisualViewport } from '@/lib/viewport.ts'
import { routeTree } from '@/routeTree.gen.ts'

const router = createRouter({
  routeTree,
  // Load a page's code when its link is hovered or touched, before it is pressed.
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

watchCacheOwner(supabase)
watchDeviceTheme()
// P2: the app's height follows what is visible, so a phone's keyboard never covers the composer.
trackVisualViewport()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element in index.html')

// A saved English choice is loaded first, so the first paint is already in English.
void initI18n().then(() => {
  createRoot(root).render(
    <StrictMode>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={afterRestore}>
        <RouterProvider router={router} />
      </PersistQueryClientProvider>
    </StrictMode>,
  )
})
