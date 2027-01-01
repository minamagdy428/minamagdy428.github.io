/* Mina King POS service worker — app shell cache + offline navigation fallback */
// the build stamp changes on every deploy, so the browser always installs the new worker
const BUILD = '1798827379998'
const VERSION = 'mkp-' + BUILD
// 515: الـprecache كان بينزّل **/dashboard و/pos و/orders** مع أول زيارة لأي صفحة
// (حتى /login) — يعني ~680 كيلو شانكات مسارات ماحدش فتحها. القشرة بقت الصفحة
// الرئيسية والأيقونات بس، وأي صفحة تانية بتتخزن **لما تتفتح** (الشبكة الأول
// والكاش بديل)، فالموقع يفتح أوفلاين للصفحات اللي اتزور قبل كده.
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => undefined)
  )
})

// 446: التفعيل بيحصل لما الصفحة تطلب (رسالة SKIP_WAITING) — مش تلقائي،
// عشان أي نشر جديد مايعملش ريفريش لكل تاب مفتوح.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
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
      fetch(req, { cache: 'no-store' })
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
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put(req, copy))
          return res
        })
        .catch(() => caches.match(req).then((cached) => cached || Response.error()))
    )
  }
})


// the page asks which build this worker belongs to, so it can tell the person
// when a newer deploy is waiting
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'mkp-build') return
  const reply = { type: 'mkp-build', build: BUILD }
  if (event.source && event.source.postMessage) event.source.postMessage(reply)
  else if (event.ports && event.ports[0]) event.ports[0].postMessage(reply)
})
