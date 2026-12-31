'use client'
import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, SectionTitle, Field, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { downloadFile } from '@/lib/utils'

export default function QRPage() {
  const { tx } = useT()
  const { business, data, branch, rows, update } = useApp()
  const toast = useToast()
  const [menuQr, setMenuQr] = useState('')
  const [bookQr, setBookQr] = useState('')
  const [tableQrs, setTableQrs] = useState<{ name: string; url: string; img: string }[]>([])
  const [origin, setOrigin] = useState('')
  const [qrBranch, setQrBranch] = useState<string>('')

  const tables = useMemo(() => rows('tables'), [data.tables, business])
  const branches = rows('branches')
  const activeBranch = branches.find((b: any) => b.id === qrBranch) || null
  const menuUrl =
    business && origin ? `${origin}/menu?b=${business.accountNumber}${activeBranch ? `&branch=${activeBranch.id}` : ''}` : ''

  useEffect(() => {
    if (typeof window === 'undefined') return
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!menuUrl) return
    QRCode.toDataURL(menuUrl, { width: 420, margin: 1, color: { dark: '#0b1220', light: '#ffffff' } })
      .then(setMenuQr)
      .catch(() => undefined)
    if (origin) {
      QRCode.toDataURL(`${origin}/book?b=${business?.accountNumber}`, { width: 420, margin: 1, color: { dark: '#0b1220', light: '#ffffff' } })
        .then(setBookQr)
        .catch(() => undefined)
    }
    Promise.all(
      tables.map(async (t: any) => {
        const url = `${origin}/menu?b=${business!.accountNumber}&table=${t.id}${activeBranch ? `&branch=${activeBranch.id}` : ''}`
        const img = await QRCode.toDataURL(url, { width: 300, margin: 1 })
        return { name: t.name, url, img }
      })
    ).then(setTableQrs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuUrl, tables.length, qrBranch])

  if (!business) return null

  return (
    <div className="space-y-3 max-w-[1000px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('منيو QR')}</h1>
        <p className="text-[12.5px] text-slate-400">{tx('امسح الكود يفتح منيو النشاط على موبايل العميل')}</p>
      </div>

      {branches.length > 1 && (
        <Card className="card-pad">
          <SectionTitle title={tx('كود لكل فرع')} hint={tx('اختار الفرع لعمل QR خاص بيه — يفتح المنيو ويحجز على نفس الفرع')} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button className={`chip ${qrBranch === '' ? 'chip-on' : ''}`} onClick={() => setQrBranch('')}>
              {tx('كل الفروع')}
            </button>
            {branches.map((b: any) => (
              <button key={b.id} className={`chip ${qrBranch === b.id ? 'chip-on' : ''}`} onClick={() => setQrBranch(b.id)}>
                {b.name}
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-3">
        <Card className="card-pad text-center">
          <SectionTitle title={activeBranch ? tx('كود منيو') + ' ' + activeBranch.name : tx('كود المنيو')} hint={menuUrl || '—'} />
          {menuQr ? (
            <>
              <img src={menuQr} alt="QR" className="w-52 h-52 mx-auto rounded-xl bg-white p-2" />
              <div className="flex gap-2 justify-center mt-3">
                <button
                  className="btn-dark"
                  onClick={async () => {
                    const res = await fetch(menuQr)
                    const blob = await res.blob()
                    downloadFile(`menu-qr-${business.slug}.png`, blob, 'image/png')
                  }}
                >
                  <Icon name="download" size={16} /> {tx('تحميل')}
                </button>
                <a className="btn-soft" href={menuUrl} target="_blank" rel="noreferrer">
                  {tx('فتح المنيو')}
                </a>
                <button
                  className="btn-soft"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(menuUrl)
                      toast.push(tx('تم نسخ اللينك ✓'))
                    } catch {
                      toast.push(tx('مش قادر أنسخ — انسخ اللينك من فوق'), 'err')
                    }
                  }}
                >
                  <Icon name="file" size={15} /> {tx('نسخ اللينك')}
                </button>
              </div>
            </>
          ) : (
            <Empty text={tx('جاري توليد الكود…')} icon="qr" />
          )}
        </Card>

        <Card className="card-pad text-center">
          <SectionTitle title={tx('كود الحجز الأونلاين')} hint={`${origin}/book?b=${business.accountNumber}`} />
          {bookQr ? (
            <>
              <img src={bookQr} alt="booking QR" className="w-40 h-40 mx-auto rounded-xl bg-white p-2" />
              <div className="flex gap-2 justify-center mt-3">
                <button
                  className="btn-dark"
                  onClick={async () => {
                    const res = await fetch(bookQr)
                    const blob = await res.blob()
                    downloadFile(`booking-qr-${business.slug}.png`, blob, 'image/png')
                  }}
                >
                  <Icon name="download" size={16} /> {tx('تحميل')}
                </button>
                <a className="btn-soft" href={`${origin}/book?b=${business.accountNumber}`} target="_blank" rel="noreferrer">
                  {tx('فتح الحجز')}
                </a>
                <button
                  className="btn-soft"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`${origin}/book?b=${business.accountNumber}`)
                      toast.push(tx('تم نسخ اللينك ✓'))
                    } catch {
                      toast.push(tx('مش قادر أنسخ — انسخ اللينك من فوق'), 'err')
                    }
                  }}
                >
                  <Icon name="file" size={15} /> {tx('نسخ اللينك')}
                </button>
              </div>
            </>
          ) : (
            <Empty text={tx('جاري توليد الكود…')} icon="qr" />
          )}
        </Card>

        <Card className="card-pad">
          <SectionTitle title={tx('معاينة المنيو')} hint={tx('دي اللي العميل بيشوفها لما يمسح الكود')} action={<a className="text-[11.5px] text-gold-300" href={menuUrl} target="_blank" rel="noreferrer">{tx('فتح في تاب جديد')}</a>} />
          {menuUrl ? (
            <iframe src={menuUrl} title="menu-preview" className="w-full h-[420px] rounded-xl border border-white/10 bg-white" />
          ) : (
            <Empty text={tx('جاري التحضير…')} icon="qr" />
          )}
        </Card>

        <Card className="card-pad">
          <SectionTitle title={tx('إعدادات المنيو')} />
          <div className="space-y-3">
            <Field label={tx('رابط المنيو (slug)')}>
              <input className="input" value={business.slug} onChange={(e) => update('businesses', business.id, { slug: e.target.value })} dir="ltr" />
            </Field>
            <Field label={tx('واتساب استقبال الطلبات')}>
              <input className="input" value={business.whatsapp || ''} onChange={(e) => update('businesses', business.id, { whatsapp: e.target.value })} dir="ltr" />
            </Field>
            <div className="grid sm:grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/10 p-3 flex items-center justify-between">
                <span className="text-[12.5px] text-slate-400">{tx('المنيو أونلاين')}</span>
                <Badge tone={business.menuEnabled ? 'mint' : 'coral'}>{tx(business.menuEnabled ? 'مفتوح' : 'مقفول')}</Badge>
              </div>
              <div className="rounded-xl border border-white/10 p-3 flex items-center justify-between">
                <span className="text-[12.5px] text-slate-400">{tx('الطلب أونلاين')}</span>
                <Badge tone={business.onlineOrdering ? 'mint' : 'coral'}>{tx(business.onlineOrdering ? 'مفتوح' : 'مقفول')}</Badge>
              </div>
            </div>
            <p className="text-[11.5px] text-slate-500">
              {tx('فتح/قفل المنيو والطلب أونلاين صلاحية مالك المنصة — من لوحة المنصة → الحسابات.')}
            </p>
            <div className="text-[11.5px] text-slate-500 flex flex-wrap items-center gap-2">
              <span>{tx('رابط الحجز الأونلاين:')} {origin}/book?b={business.accountNumber}</span>
              <button
                className="btn-dark px-2 py-0.5 text-[11px]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`${origin}/book?b=${business.accountNumber}`)
                    toast.push(tx('تم نسخ اللينك ✓'))
                  } catch {
                    toast.push(tx('مش قادر أنسخ — انسخ اللينك من فوق'), 'err')
                  }
                }}
              >
                {tx('نسخ')}
              </button>
            </div>
            {activeBranch && (
              <div className="text-[11.5px] text-slate-500">
                {tx('رابط حجز فرع')} {activeBranch.name}: <span dir="ltr">{origin}/book?b={business.accountNumber}</span>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card className="card-pad">
        <SectionTitle
          title={tx('أكواد الطاولات')}
          hint={tx('كل طاولة بكود يفتح المنيو عليها')}
          action={
            <button
              className="btn-dark py-1 px-2 text-[11.5px]"
              onClick={() => window.open(`/print/qr${qrBranch ? `?branch=${qrBranch}` : ''}`, '_blank')}
              disabled={tableQrs.length === 0}
            >
              <Icon name="download" size={14} /> {tx('طباعة الكل')}
            </button>
          }
        />
        {tableQrs.length === 0 ? (
          <Empty text={tx('مفيش طاولات')} icon="table" />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {tableQrs.map((t) => (
              <div key={t.name} className="text-center bg-ink-800/60 rounded-xl p-2">
                <img src={t.img} alt={t.name} className="w-full rounded-lg bg-white p-1" />
                <div className="text-[12px] font-bold mt-1.5">{t.name}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="print-area" dir="rtl">
        <div className="r-center">
          <h1>{business.name}</h1>
          <div>{tx('امسح الكود تشوف المنيو وتطلب')}</div>
          {activeBranch ? <div>{activeBranch.name}</div> : null}
          <div>{new Date().toLocaleDateString('en-GB')}</div>
        </div>
        <hr />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '5mm' }}>
          {tableQrs.map((t) => (
            <div key={t.name} style={{ textAlign: 'center', breakInside: 'avoid' }}>
              <img src={t.img} alt={t.name} style={{ width: '100%', maxWidth: '45mm' }} />
              <div style={{ fontWeight: 800, marginTop: 2 }}>{t.name}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
