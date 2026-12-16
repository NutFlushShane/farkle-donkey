// Farkle's service worker: turn alerts only. No caching, no offline: the page always comes from the network.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('push', e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data && e.data.text() } }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Farkle', {
      body: d.body || 'Your turn.',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: d.tag, // one notification per game: a newer one replaces it
      renotify: !!d.tag,
      data: { url: d.url || '/online/' },
    }),
  )
})

// Open the game: reuse a Farkle window if one is open.
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data && e.notification.data.url ? e.notification.data.url : '/online/', self.location.origin).href
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      const open = windows.find(w => new URL(w.url).origin === self.location.origin)
      if (open) return open.navigate(url).then(w => (w || open).focus()).catch(() => self.clients.openWindow(url))
      return self.clients.openWindow(url)
    }),
  )
})
