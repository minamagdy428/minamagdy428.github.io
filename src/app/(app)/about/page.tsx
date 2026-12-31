'use client'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, SectionTitle } from '@/components/ui'
import { Icon } from '@/components/icons'
import { LOCALES } from '@/i18n'

const VERSION = '1.0.0'
const BUILD = '2026.12.28'

export default function AboutPage() {
  const { tx, locale } = useT()
  const { business, data, user } = useApp()
  const complete = LOCALES.filter((l) => l.complete)

  const rows: { k: string; v: string }[] = [
    { k: tx('النسخة'), v: VERSION },
    { k: tx('تاريخ البناء'), v: BUILD },
    { k: tx('الحساب'), v: business ? `${business.name} — ${business.accountNumber}` : '—' },
    { k: tx('المستخدم'), v: user ? `${user.name} (${user.email})` : '—' },
    { k: tx('اللغات المفعّلة'), v: complete.map((l) => l.label).join(' · ') },
    { k: tx('اللغة الحالية'), v: locale },
    { k: tx('التخزين'), v: tx('محلي على المتصفح (IndexedDB) — البيانات على جهازك') },
    { k: tx('الترخيص'), v: tx('استخدام شخصي/تجاري بدون رسوم — مفيش أي خدمة مدفوعة') },
    { k: tx('عدد السجلات'), v: `${data.sales.length} ${tx('فاتورة')} · ${data.products.length} ${tx('صنف')} · ${data.customers.length} ${tx('عميل')}` }
  ]

  return (
    <div className="space-y-3 max-w-[900px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('حول النظام')}</h1>
        <p className="text-[12.5px] text-slate-400">{tx('نقطة بيع وإدارة أعمال — نسخة احترافية')}</p>
      </div>

      <Card className="card-pad">
        <SectionTitle title={tx('بيانات النسخة')} />
        <div className="divide-y divide-white/5">
          {rows.map((r) => (
            <div key={r.k} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-[12px] text-slate-400">{r.k}</span>
              <span className="text-[12.5px] font-bold text-slate-200 text-end">{r.v}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid sm:grid-cols-2 gap-3">
        <Card className="card-pad">
          <SectionTitle title={tx('روابط سريعة')} />
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard" className="btn-dark"><Icon name="chart" size={15} /> {tx('لوحة التحكم')}</Link>
            <Link href="/qr" className="btn-dark"><Icon name="qr" size={15} /> {tx('منيو QR')}</Link>
            <Link href="/profile" className="btn-dark"><Icon name="users" size={15} /> {tx('حسابي')}</Link>
          </div>
        </Card>
        <Card className="card-pad">
          <SectionTitle title={tx('ملاحظات')} />
          <ul className="text-[12px] text-slate-400 space-y-1.5 list-disc ps-4">
            <li>{tx('البيانات محفوظة على جهازك — اعمل نسخة JSON من الإعدادات قبل أي مسح.')}</li>
            <li>{tx('النظام بيشتغل أوفلاين ويزامن لوحده لما النت يرجع.')}</li>
            <li>{tx('كل حساب له بيانات معزولة، ومالك المنصة بس بيشوف كل الحسابات.')}</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}
