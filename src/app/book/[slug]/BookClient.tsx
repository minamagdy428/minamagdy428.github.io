'use client'
import { useMemo, useState } from 'react'
import { AppProvider, useApp } from '@/state/store'
import { availableSlots, dayHours, servicesDuration, servicesPrice, WEEK_DAYS } from '@/lib/booking'
import { dateKey, fmtDate, money } from '@/lib/utils'
import { Crown, Icon } from '@/components/icons'
import type { Product } from '@/lib/types'
import { useT } from '@/i18n/useT'

// 523: الصفحة دي بتحمّل الستور بنفسها (مش في الـlayout الجذري)
export default function PublicBookingPage() {
  return (
    <AppProvider>
      <PublicBookingPageInner />
    </AppProvider>
  )
}

function PublicBookingPageInner({ slug }: { slug: string }) {
  const { tx } = useT()
  const { data, ready, bookAppointment } = useApp()
  const business = data.businesses.find((b) => b.slug === slug)
  const branches = data.branches.filter((b) => b.businessId === business?.id && b.active)
  const [branchId, setBranchId] = useState(branches[0]?.id || '')
  const branch = branches.find((b) => b.id === branchId) || branches[0]
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const [staffId, setStaffId] = useState('')
  const [date, setDate] = useState(dateKey())
  const [start, setStart] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [done, setDone] = useState<string | null>(null)

  const services = data.products.filter((p) => p.businessId === business?.id && p.kind === 'service' && p.active)
  const staff = data.users.filter((u) => u.businessIds.includes(business?.id || '') && u.active)
  const cur = business?.currency || 'EGP'
  const duration = servicesDuration(data.products, serviceIds)
  const price = servicesPrice(data.products, serviceIds)
  const slots = useMemo(() => {
    if (!branch || !staffId || !duration) return []
    return availableSlots({ branch, date, durationMin: duration, appointments: data.appointments, staffIds: [staffId], stepMin: 15 })
  }, [branch, date, duration, staffId, data.appointments])
  const hours = branch ? dayHours(branch, date) : null

  const submit = () => {
    if (!branch) return
    if (!serviceIds.length || !staffId || !start || !name.trim()) {
      alert(tx('اختر الخدمة والموظف والميعاد واكتب اسمك'))
      return
    }
    const cleanPhone = (phone || '').replace(/\D/g, '')
    if (cleanPhone) {
      const dup = data.appointments.find(
        (a) =>
          a.businessId === business?.id &&
          (a.phone || '').replace(/\D/g, '') === cleanPhone &&
          a.date === date &&
          a.start === start &&
          a.status !== 'cancelled'
      )
      if (dup) {
        alert(tx('فيه حجز بنفس الرقم في نفس الوقت — اختار وقت تاني أو كلّم النشاط'))
        return
      }
    }
    const res = bookAppointment({
      branchId: branch.id,
      serviceIds,
      staffId,
      chairNo: slots.find((s) => s.time === start)?.chairNo || 1,
      date,
      start,
      customerName: name,
      phone,
      source: 'online'
    })
    if (!res.ok) return alert(res.error || 'تعذر الحجز')
    setDone(`${start} — ${res.appointment?.end}`)
  }

  if (!ready) return <div className="min-h-screen grid place-items-center text-slate-400">{tx('جاري التحميل…')}</div>
  if (!business) return <div className="min-h-screen grid place-items-center text-slate-400">{tx('الصفحة غير موجودة')}</div>
  if (!business.onlineOrdering) {
    return (
      <div className="min-h-screen grid place-items-center p-6 bg-ink-900">
        <div className="card card-pad max-w-md text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-coral/15 text-coral grid place-items-center mx-auto">
            <Icon name="clock" size={22} />
          </div>
          <div className="text-[17px] font-black">{tx('الطلب أونلاين غير مفعّل حالياً')}</div>
          <p className="text-[12.5px] text-slate-400">
            {tx('الحجز والطلب أونلاين لـ')} {business.name} {tx('مقفولين حاليًا. كلّم النشاط مباشرة للحجز.')}
          </p>
          {business.phone && <div className="text-[13px] font-bold text-gold-200" dir="ltr">{business.phone}</div>}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-ink-900">
      <header className="border-b border-white/5 bg-ink-950/80">
        <div className="max-w-xl mx-auto px-4 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-gold-200 to-gold-500 text-ink-950 grid place-items-center">
            <Crown size={20} />
          </div>
          <div>
            <div className="font-extrabold text-[15px]">{business.name}</div>
            <div className="text-[11px] text-slate-400">{tx('احجز موعدك أونلاين')}</div>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto p-4 space-y-4">
        {done ? (
          <div className="card card-pad text-center">
            <div className="w-12 h-12 rounded-full bg-mint/15 text-mint grid place-items-center mx-auto mb-3">
              <Icon name="check" size={22} />
            </div>
            <h2 className="text-[17px] font-extrabold">{tx('تم الحجز')}</h2>
            <p className="text-[13px] text-slate-300 mt-1">
              {name} — {done}
            </p>
            <p className="text-[11.5px] text-slate-500 mt-2">{tx('هيوصلك تأكيد على')} {phone || 'رقمك'}</p>
            <div className="flex flex-wrap gap-2 justify-center mt-3">
              <a
                className="btn-dark"
                href={`https://wa.me/${(business.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                  `${tx('تأكيد حجز')}: ${name} — ${done} — ${fmtDate(date)}`
                )}`}
                target="_blank"
                rel="noreferrer"
              >
                {tx('تأكيد على واتساب')}
              </a>
              <a
                className="btn-soft"
                href={`https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
                  `${business.name} — ${tx('موعد')}`
                )}&dates=${date.replace(/-/g, '')}T${(done.split(' — ')[0] || '10:00').replace(':', '')}00/${date.replace(/-/g, '')}T${(done.split(' — ')[1] || '11:00').replace(':', '')}00&details=${encodeURIComponent(name)}`}
                target="_blank"
                rel="noreferrer"
              >
                {tx('أضف للتقويم')}
              </a>
            </div>
          </div>
        ) : (
          <>
            {branches.length > 1 && (
              <div>
                <span className="label">{tx('الفرع')}</span>
                <select className="input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {branch && (
                  <div className="text-[11.5px] text-slate-500 mt-1">
                    {branch.address || tx('بدون عنوان')}
                    {business?.phone ? ` · ${business.phone}` : ''}
                  </div>
                )}
              </div>
            )}

            <div>
              <span className="label">{tx('اختر الخدمات')}</span>
              <div className="space-y-1.5">
                {services.map((s) => {
                  const on = serviceIds.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-[13px] ${on ? 'bg-gold-400/15 border-gold-400/40' : 'bg-ink-850 border-white/10'}`}
                      onClick={() => setServiceIds(on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id])}
                    >
                      <span className="font-bold">{s.name}</span>
                      <span className="text-slate-400">
                        {s.durationMin} {tx('د ·')} {money(s.price, cur)}
                      </span>
                    </button>
                  )
                })}
              </div>
              {serviceIds.length > 0 && (
                <div className="text-[12px] text-slate-300 mt-2">
                  {tx('المدة الإجمالية')} <b className="text-gold-200">{duration} {tx('دقيقة')}</b> · <b className="text-gold-200">{money(price, cur)}</b>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="label">{tx('الموظف')}</span>
                <select className="input" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                  <option value="">{tx('اختر')}</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="label">{tx('التاريخ')}</span>
                <input className="input" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>

            {hours ? (
              <div>
                <span className="label">{tx('المواعيد المتاحة')}</span>
                {!staffId || !duration ? (
                  <p className="text-[12px] text-slate-500">{tx('اختر الخدمة والموظف أول')}</p>
                ) : slots.length === 0 ? (
                  <p className="text-[12px] text-coral">{tx('مفيش مواعيد متاحة — جرّب يوم تاني')}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {slots.map((s) => (
                      <button key={s.time} className={`chip ${start === s.time ? 'chip-on' : ''}`} onClick={() => setStart(s.time)}>
                        {s.time}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[12px] text-coral">{tx('الفرع مقفول في اليوم ده — اختار يوم تاني')}</p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="label">{tx('اسمك')}</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <span className="label">{tx('موبايلك')}</span>
                <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
              </div>
            </div>

            <button className="btn-gold w-full py-3" onClick={submit}>
              {tx('تأكيد الحجز')}
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              {tx('المواعيد محسوبة على مواعيد عمل الفرع، ومفيش تعارض على الكرسي أو الموظف.')}
            </p>
          </>
        )}
      </main>
    </div>
  )
}
