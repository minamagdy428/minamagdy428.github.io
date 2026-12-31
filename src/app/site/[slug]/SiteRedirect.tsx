'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** /site/<slug> — the pretty menu link; the menu itself is rendered at /site?b= */
export default function SiteRedirect({ slug }: { slug: string }) {
  const router = useRouter()
  useEffect(() => {
    if (!slug) return
    router.replace(`/site?b=${encodeURIComponent(slug)}`)
  }, [slug, router])
  return (
    <main dir="rtl" className="min-h-screen grid place-items-center bg-[#0b1220] text-[#d7e0ee] p-6">
      <div className="text-center text-[13px]">بنفتح المنيو…</div>
    </main>
  )
}
