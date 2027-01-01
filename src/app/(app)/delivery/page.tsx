'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, SectionTitle } from '@/components/ui'

/**
 * التوصيل بيتظبط من ملك الأونلاين (رسوم التوصيل، أقل قيمة للطلب، توصيل/استلام،
 * المواعيد). الصفحة دي موجودة عشان أي لينك قديم على /delivery ما يرجّعش 404.
 */
export default function DeliveryPage() {
  const { tx } = useT()
  const router = useRouter()
  const { business } = useApp()
  const site = business?.site

  useEffect(() => {
    const t = setTimeout(() => router.replace('/online'), 1200)
    return () => clearTimeout(t)
  }, [router])

  return (
    <div className="max-w-[640px] mx-auto space-y-3">
      <Card className="card-pad space-y-2">
        <SectionTitle title={tx('التوصيل')} hint={tx('إعدادات التوصيل والاستلام في مكان واحد')} />
        <p className="text-[12.5px] text-slate-300 leading-relaxed">
          {tx('التوصيل بيتظبط من ملك الأونلاين: رسوم التوصيل، أقل قيمة للطلب، توصيل أو استلام، ومواعيد العمل. بنفتحلك الصفحة دلوقتي…')}
        </p>
        {site ? (
          <div className="rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2 text-[12px] space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('التوصيل')}</span>
              <span className="font-bold">{tx(site.delivery ? 'متاح' : 'مقفول')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('الاستلام من الفرع')}</span>
              <span className="font-bold">{tx(site.pickup ? 'متاح' : 'مقفول')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('رسوم التوصيل')}</span>
              <span className="font-bold" dir="ltr">
                {site.deliveryFee} {business?.currency}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('أقل قيمة للطلب')}</span>
              <span className="font-bold" dir="ltr">
                {site.minOrder} {business?.currency}
              </span>
            </div>
          </div>
        ) : null}
        <Link href="/online" className="btn-gold inline-flex justify-center">
          {tx('افتح ملك الأونلاين')}
        </Link>
      </Card>
    </div>
  )
}
