'use client'
import { useEffect, useState } from 'react'
import { BUILD_ID } from '@/lib/build-id'
import { useT } from '@/i18n/useT'

export function PWARegister() {
  const { tx } = useT()
  // a deploy that landed while this tab was open: the page is running an older
  // build than the one on the server, so say it out loud instead of drifting
  const [stale, setStale] = useState(false)
  useEffect(() => {
    let alive = true
    const check = async () => {
      try {
        const res = await fetch('/sw.js', { cache: 'no-store' })
        if (!res.ok) return
        const text = await res.text()
        const m = text.match(/const BUILD = '([^']+)'/)
        if (!alive || !m) return
        if (BUILD_ID !== 'dev' && m[1] && m[1] !== BUILD_ID) setStale(true)
      } catch {
        /* offline */
      }
    }
    void check()
    const t = setInterval(check, 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const refresh = async () => {
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister()))
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
    } catch {
      /* ignore */
    }
    window.location.reload()
  }

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onLoad = () => {
      navigator.serviceWorker
        // updateViaCache:'none' keeps the browser from serving a stale worker,
        // which is what made fixed screens keep showing the old bundle
        .register('/sw.js?v=5', { updateViaCache: 'none' })
        .then((reg) => {
          // pull a new deploy as soon as it exists, and again every 15 minutes
          reg.update().catch(() => undefined)
          setInterval(() => reg.update().catch(() => undefined), 15 * 60 * 1000)
        })
        .catch(() => undefined)
    }
    // a new deploy can leave a tab asking for a chunk that no longer exists
    // ("Loading chunk N failed"): reload once, then leave it alone
    const onChunkError = (e: ErrorEvent | PromiseRejectionEvent) => {
      const text = String((e as ErrorEvent).message || (e as PromiseRejectionEvent).reason || '')
      if (!/Loading chunk|ChunkLoadError|Failed to fetch dynamically imported module/i.test(text)) return
      try {
        if (sessionStorage.getItem('mkp-chunk-reload') === '1') return
        sessionStorage.setItem('mkp-chunk-reload', '1')
      } catch {
        return
      }
      window.location.reload()
    }
    window.addEventListener('error', onChunkError)
    window.addEventListener('unhandledrejection', onChunkError)
    // 446: العلم يتمسح **بعد تحميل ناجح** (٣ ثواني من غير أخطاء) — مش عند
    // التحميل. مسحه فورًا كان بيحوّل أي خطأ شانك مستمر إلى ريفريش لا نهائي.
    const clearTimer = window.setTimeout(() => {
      try {
        sessionStorage.removeItem('mkp-chunk-reload')
      } catch {
        /* private mode */
      }
    }, 3000)
    // 446: مفيش ريفريش تلقائي عند تغيير الـSW — بيضيّع شغل جاري (سلة/فورم).
    // بنعرض توست والتحديث بيحصل لما الشخص يختار.
    const onControllerChange = () => {
      try {
        if (sessionStorage.getItem('mkp-sw-updated')) return
        sessionStorage.setItem('mkp-sw-updated', '1')
      } catch {
        /* ignore */
      }
      const bar = document.createElement('div')
      bar.setAttribute('dir', 'rtl')
      bar.setAttribute('data-sw-banner', '1')
      bar.style.cssText =
        'position:fixed;z-index:99999;inset-inline:0;bottom:0;background:#0f172a;color:#fff;font:600 13px/1.7 system-ui;padding:10px 14px;text-align:center;display:flex;gap:10px;justify-content:center;align-items:center'
      bar.innerHTML = '<span>فيه نسخة أحدث من الموقع</span>'
      const btn = document.createElement('button')
      btn.textContent = 'حدّث دلوقتي'
      btn.style.cssText = 'background:#f5c451;color:#111;border:0;border-radius:8px;padding:4px 12px;font:700 12px system-ui;cursor:pointer'
      btn.onclick = () => window.location.reload()
      bar.appendChild(btn)
      if (!document.querySelector('[data-sw-banner]')) document.body.appendChild(bar)
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    if (document.readyState === 'complete') onLoad()
    else window.addEventListener('load', onLoad)
    return () => {
      window.clearTimeout(clearTimer)
      window.removeEventListener('load', onLoad)
      window.removeEventListener('error', onChunkError)
      window.removeEventListener('unhandledrejection', onChunkError)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])
  if (!stale) return null
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[80] w-[min(92vw,420px)] rounded-xl border border-gold-400/40 bg-ink-850 px-4 py-3 shadow-2xl">
      <div className="text-[13px] font-bold text-slate-100">{tx('فيه تحديث جديد للتطبيق')}</div>
      <div className="text-[11.5px] text-slate-400 mt-0.5">{tx('انت شغال على نسخة قديمة — حدّث الصفحة تشوف آخر إصلاحات.')}</div>
      <button className="btn-gold w-full justify-center mt-2 py-1.5 text-[12px]" onClick={() => void refresh()}>
        {tx('حدّث الصفحة')}
      </button>
    </div>
  )
}
