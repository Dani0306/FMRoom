/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// The app's own built files, listed by vite-plugin-pwa at build time. Nothing else is
// cached here: Supabase responses live in the query cache, never in the worker.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Every address of the app is the same single page, so offline navigations get index.html.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// "Prompt for update": a new worker waits until the page asks, after the person
// presses Reload.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})
