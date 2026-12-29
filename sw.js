/* Mina King POS service worker — app shell cache + offline navigation fallback */
const VERSION = 'mkp-v3'
const SHELL = ['/', '/dashboard', '/pos', '/orders', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Navigations: network first, fall back to cached shell so the app opens offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put(req, copy))
          return res
        })
        .catch(async () => {
          const cached = await caches.match(req)
          if (cached) return cached
          const shell = await caches.match('/')
          if (shell) return shell
          return new Response('أوفلاين — افتح التطبيق مرة وأنت متصل الأول', {
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          })
        })
    )
    return
  }

  // Static assets: network first so a new deploy shows up right away; the cache
  // is only the offline fallback (a stale bundle here hides fixes from people).
  if (/\.(js|css|woff2|png|svg|ico|webmanifest)$/.test(url.pathname) || url.pathname.startsWith('/_next/static')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put(req, copy))
          return res
        })
        .catch(() => caches.match(req).then((cached) => cached || Response.error()))
    )
  }
})
