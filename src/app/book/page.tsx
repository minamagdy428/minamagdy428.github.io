'use client'
import { useEffect, useState } from 'react'
import { AppProvider, useApp } from '@/state/store'
import { fetchPublicSite, type PublicSiteData } from '@/lib/public-site'
import { useT } from '@/i18n/useT'
import { money } from '@/lib/utils'

/**
 * Public booking link: /book?b=MK-1001 — same shape as /site and /menu, so the
 * QR a shop prints always opens a real page. A visitor's phone has none of the
 * owner's data, so the shop comes from the cloud.
 */
// 521: الصفحة دي بتحمّل الستور بنفسها (مش في الـlayout الجذري)
export default function BookPage() {
  return (
    <AppProvider>
      <BookInner />
    </AppProvider>
  )
}

function BookInner() {
  const { tx } = useT()
  const { data, ready } = useApp()
  const [key, setKey] = useState('')
  const [site, setSite] = useState<PublicSiteData | null>(null)
  const [pageErr, setPageErr] = useState('')
  const [fieldErr, setFieldErr] = useState<{ name?: string; phone?: string; date?: string; time?: string }>({})
  const [form, setForm] = useState({ name: '', phone: '', date: '', time: '', note: '', party: '2', kids: '0' })
  const [sent, setSent] = useState(false)

  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get('b') || ''
    setKey(b.trim())
  }, [])

  useEffect(() => {
    if (!key) return
    let alive = true
    const local = data.businesses.find(
      (x) => x.accountNumber?.toUpperCase() === key.toUpperCase() || x.slug === key
    )
    if (local && ready) {
      setSite({
        business: local,
        products: data.products.filter((p) => p.businessId === local.id && p.active),
        categories: data.categories.filter((c) => c.businessId === local.id),
        branches: data.branches.filter((b) => b.businessId === local.id)
      })
      return
    }
    fetchPublicSite(key)
      .then((s) => {
        if (!alive) return
        if (!s.business) return setPageErr('مش لاقيين النشاط ده')
        setSite(s)
      })
      .catch(() => alive && setPageErr('مش قادر أفتح صفحة الحجز دلوقتي'))
    return () => {
      alive = false
    }
  }, [key, ready, data])

  const business = site?.business
  const cur = business?.currency || 'EGP'
  const services = (site?.products || []).filter((p) => p.kind === 'service')
  const branch = site?.branches?.[0]
  const today = branch?.hours?.[String(new Date().getDay())]

  const send = () => {
    if (!business) return
    // a missing field never wipes the form: it is marked in place so the visitor
    // fixes that one field and keeps everything already typed
    const missing: { name?: string; phone?: string; date?: string; time?: string } = {}
    if (!form.name.trim()) missing.name = tx('اكتب اسمك')
    const digits = form.phone.replace(/\D/g, '')
    if (!form.phone.trim()) missing.phone = tx('اكتب رقم الموبايل')
    else if (digits.length < 8) missing.phone = tx('رقم الموبايل ناقص — اكتبه كامل')
    if (!form.date) missing.date = tx('اختار اليوم')
    if (!form.time) missing.time = tx('اختار الميعاد')
    setFieldErr(missing)
    if (Object.keys(missing).length) return
    const text = [
      tx('طلب حجز'),
      business.name,
      form.name.trim(),
      form.phone.trim(),
      form.date,
      form.time,
      `${tx('عدد الأفراد')}: ${form.party}`,
      Number(form.kids) > 0 ? `${tx('أطفال')}: ${form.kids}` : '',
      form.note.trim()
    ]
      .filter(Boolean)
      .join(' — ')
    // the request lands in the owner's app first, then WhatsApp is the backup
    const payload = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      date: form.date,
      time: form.time,
      party: Number(form.party) || 1,
      kids: Number(form.kids) || 0,
      note: form.note.trim(),
      at: new Date().toISOString()
    }
    void (async () => {
      try {
        const { postOnlineBooking } = await import('@/lib/public-site')
        await postOnlineBooking(business.accountNumber, payload)
      } catch {
        /* offline or the table is missing: WhatsApp still reaches the shop */
      }
    })()
    const phone = (business.phone || '').replace(/[^0-9]/g, '')
    if (phone) window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank')
    setSent(true)
  }

  if (pageErr) {
    return <main className="min-h-screen grid place-items-center bg-ink-950 text-slate-300 p-6">{pageErr}</main>
  }
  // 488: /book من غير رقم حساب كان بيفضل «جاري التحميل…» للأبد
  if (!key) {
    return (
      <main dir="rtl" className="min-h-screen grid place-items-center bg-ink-950 text-slate-300 p-6">
        <div className="text-center max-w-[380px]">
          <h1 className="text-[19px] font-black">حجز أونلاين</h1>
          <p className="mt-2 text-[13px] text-slate-400">
            اللينك ناقص رقم المطعم. افتح اللينك اللي المطعم باعته لك، أو امسح كود الحجز اللي على الفاتورة.
          </p>
          <p className="mt-1 text-[12px] text-slate-500" dir="ltr">
            /book?b=MK-1001
          </p>
        </div>
      </main>
    )
  }
  if (!business) {
    return (
      <main dir="rtl" className="min-h-screen grid place-items-center bg-ink-950 text-slate-300 p-6">
        <div className="text-center">
          <div className="text-[13px]">جاري التحميل…</div>
          <p className="mt-2 text-[11.5px] text-slate-500">لو فضلت واقفة أكتر من 10 ثواني، اللينك غالبًا مش صح.</p>
        </div>
      </main>
    )
  }

  return (
    <main dir="rtl" className="min-h-screen bg-ink-950 text-slate-200 p-4">
      <div className="max-w-md mx-auto space-y-3">
        <div className="card card-pad text-center space-y-1">
          <h1 className="text-[19px] font-black">{business.name}</h1>
          {business.phone ? <div dir="ltr" className="text-[12.5px] text-slate-400">☎ {business.phone}</div> : null}
          {today && !today.closed ? (
            <div className="text-[12px] text-slate-400">
              {tx('النهاردة')} {today.open} — {today.close}
            </div>
          ) : null}
        </div>

        {services.length > 0 && (
          <div className="card card-pad space-y-2">
            <div className="font-bold text-[13.5px]">{tx('الخدمات')}</div>
            {services.slice(0, 8).map((s) => (
              <div key={s.id} className="flex justify-between text-[12.5px]">
                <span>{s.name}</span>
                <span className="text-gold-200">{money(s.price, cur)}</span>
              </div>
            ))}
          </div>
        )}

        {sent ? (
          <div className="card card-pad text-center space-y-1">
            <div className="text-[15px] font-black text-mint">{tx('تم تجهيز طلب الحجز ✓')}</div>
            <p className="text-[12px] text-slate-400">
              {tx('بعتناه للنشاط على واتساب — هما هيأكدوا معاك على نفس الرقم.')}
            </p>
          </div>
        ) : (
          <div className="card card-pad space-y-2">
            <div className="font-bold text-[13.5px]">{tx('احجز')}</div>
            {Object.keys(fieldErr).length ? (
              <div className="text-[11.5px] text-coral">{tx('كمّل الحقول المعلّمة بالأحمر — باقي اللي كتبته زي ما هو')}</div>
            ) : null}
            <div>
              <input
                className={`input ${fieldErr.name ? 'border-coral' : ''}`}
                placeholder={tx('اسمك')}
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value })
                  if (fieldErr.name) setFieldErr((f) => ({ ...f, name: undefined }))
                }}
              />
              {fieldErr.name ? <div className="text-[11px] text-coral mt-1">{fieldErr.name}</div> : null}
            </div>
            <div>
              <input
                className={`input ${fieldErr.phone ? 'border-coral' : ''}`}
                dir="ltr"
                placeholder={tx('رقم الموبايل')}
                value={form.phone}
                onChange={(e) => {
                  setForm({ ...form, phone: e.target.value })
                  if (fieldErr.phone) setFieldErr((f) => ({ ...f, phone: undefined }))
                }}
              />
              {fieldErr.phone ? <div className="text-[11px] text-coral mt-1">{fieldErr.phone}</div> : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <input
                  className={`input ${fieldErr.date ? 'border-coral' : ''}`}
                  type="date"
                  value={form.date}
                  onChange={(e) => {
                    setForm({ ...form, date: e.target.value })
                    if (fieldErr.date) setFieldErr((f) => ({ ...f, date: undefined }))
                  }}
                />
                {fieldErr.date ? <div className="text-[11px] text-coral mt-1">{fieldErr.date}</div> : null}
              </div>
              <div>
                <input
                  className={`input ${fieldErr.time ? 'border-coral' : ''}`}
                  type="time"
                  value={form.time}
                  onChange={(e) => {
                    setForm({ ...form, time: e.target.value })
                    if (fieldErr.time) setFieldErr((f) => ({ ...f, time: undefined }))
                  }}
                />
                {fieldErr.time ? <div className="text-[11px] text-coral mt-1">{fieldErr.time}</div> : null}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11.5px] text-slate-400">
                {tx('عدد الأفراد')}
                <input className="input mt-1" type="number" min="1" value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} />
              </label>
              <label className="text-[11.5px] text-slate-400">
                {tx('أطفال (اختياري)')}
                <input className="input mt-1" type="number" min="0" value={form.kids} onChange={(e) => setForm({ ...form, kids: e.target.value })} />
              </label>
            </div>
            <input className="input" placeholder={tx('ملاحظة (اختياري) — كرسي أطفال مثلًا')} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <button className="btn-gold w-full justify-center" onClick={send}>
              {tx('ابعت طلب الحجز')}
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              {tx('الطلب بيتبعت للنشاط على واتساب، وهما بيأكدوا الميعاد.')}
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
