'use client'
import { useEffect } from 'react'

/**
 * حارس النشر: أي حد فاتح الموقع لحظة النشر بياخد chunks من نسختين،
 * وده بيطلع شاشة «Application error». هنا بنعمل reload تلقائي مرة واحدة
 * (بعَلم في sessionStorage عشان مايدخلش حلقة)، ولو فشل تاني بنقول للشخص يحدّث.
 */
const KEY = 'mkp-chunk-reload'

export default function ChunkGuard() {
  useEffect(() => {
    const looksLikeChunk = (msg: string) =>
      /ChunkLoadError|Loading chunk|Importing a module script failed|Failed to fetch dynamically imported module|Loading CSS chunk/i.test(msg)

    const recover = () => {
      try {
        if (sessionStorage.getItem(KEY)) {
          document.documentElement.setAttribute('data-chunk-failed', '1')
          const bar = document.createElement('div')
          bar.setAttribute('dir', 'rtl')
          bar.textContent = 'فيه نسخة جديدة من الموقع — حدّث الصفحة (Ctrl+R) عشان تكمّل.'
          bar.style.cssText =
            'position:fixed;z-index:99999;inset-inline:0;top:0;background:#c0392b;color:#fff;font:600 13px/1.6 system-ui;padding:10px 14px;text-align:center'
          if (!document.querySelector('[data-chunk-banner]')) {
            bar.setAttribute('data-chunk-banner', '1')
            document.body.appendChild(bar)
          }
          return
        }
        sessionStorage.setItem(KEY, '1')
        window.location.reload()
      } catch {
        window.location.reload()
      }
    }

    const onError = (e: Event) => {
      const err = e as ErrorEvent
      const target = e.target as HTMLElement | null
      const scriptFailed = !!target && (target as HTMLElement).tagName === 'SCRIPT'
      if (scriptFailed || looksLikeChunk(String(err?.message || ''))) recover()
    }
    const onReject = (e: PromiseRejectionEvent) => {
      const r = e?.reason as { name?: string; message?: string } | undefined
      if (looksLikeChunk(String(r?.message || r?.name || ''))) recover()
    }

    window.addEventListener('error', onError, true)
    window.addEventListener('unhandledrejection', onReject)
    // النسخة الحالية اشتغلت: نشيل العَلم بعد شوية عشان النشرة الجاية تقدر تعمل reload
    const clear = window.setTimeout(() => {
      try {
        sessionStorage.removeItem(KEY)
      } catch {
        /* ignore */
      }
    }, 15000)
    return () => {
      window.removeEventListener('error', onError, true)
      window.removeEventListener('unhandledrejection', onReject)
      window.clearTimeout(clear)
    }
  }, [])
  return null
}
