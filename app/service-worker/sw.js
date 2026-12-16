/**
 * Service worker de la app.
 *
 * 1. Guarda toda la app en el celular, para que abra sin señal (los datos no pasan por acá:
 *    viven en IndexedDB, ver app/sync).
 * 2. Muestra el aviso de las 20hs y abre la pantalla que corresponde.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from '@vite-pwa/workbox-swkit/precaching'
import { NavigationRoute, registerRoute } from '@vite-pwa/workbox-swkit/routing'

// Una versión nueva entra sola, sin esperar a que se cierre la app.
self.skipWaiting()
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/')))

self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    /* aviso sin contenido */
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Viaje Taglit', {
      body: data.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag: data.tag || 'viaje',
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of open) {
        try {
          await client.focus()
          await client.navigate(url.href)
          return
        } catch {
          /* esa ventana no se dejó: se prueba con otra o se abre una nueva */
        }
      }
      await self.clients.openWindow(url.href)
    })(),
  )
})
