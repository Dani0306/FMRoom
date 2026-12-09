/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { notificationFor, openFromNotification, readPush } from './sw-push.ts'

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

// Push (O4): the server decided who is told and wrote the text; the worker always shows it.
self.addEventListener('push', (event) => {
  const { title, options } = notificationFor(readPush(event))
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openFromNotification(self.clients, event.notification.data))
})
