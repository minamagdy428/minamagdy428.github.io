'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { kvDel, kvGet, kvSet } from '@/lib/db'
import { useT } from '@/i18n/useT'
import { shortDayName, dayName } from '@/lib/utils'
import { printBooking, printReport } from '@/lib/print'
import { Badge, Card, Empty, Field, Modal, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { availableSlots, dayHours, isSlotFree, servicesDuration, servicesPrice, WEEK_DAYS } from '@/lib/booking'
import { addDays, csvDownload, dateKey, fmtDate, hhmmToMinutes, minutesToHHMM, money, uid } from '@/lib/utils'
import type { Appointment, Product } from '@/lib/types'

export default function AppointmentsPage() {
  const { tx } = useT()
  const { data, business, branch, branches, switchBranch, rows, bookAppointment, update, insert, user } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [date, setDate] = useState(dateKey())
  const [open, setOpen] = useState(false)
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const [staffId, setStaffId] = useState('')
  const [chairNo, setChairNo] = useState(1)
  const [errs, setErrs] = useState<{ service?: boolean; staff?: boolean; start?: boolean; name?: boolean; branch?: boolean }>({})
  const [start, setStart] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [reA, setReA] = useState<Appointment | null>(null)
  const [reDate, setReDate] = useState('')
  const [reStart, setReStart] = useState('')
  const [reChair, setReChair] = useState(1)
  const [weekOpen, setWeekOpen] = useState(false)
  // 428: مسودة الحجز بتتحفظ في sessionStorage — لو النافذة اتقفلت أو الصفحة
  // اتعملها remount (تغيير فرع/إعادة تحميل) البيانات ترجع زي ما هي
  const DRAFT_KEY = 'mkp-appt-draft'
  useEffect(() => {
    type Draft = { serviceIds?: string[]; staffId?: string; chairNo?: number; start?: string; name?: string; phone?: string; note?: string }
    const apply = (d: Draft | null) => {
      if (!d) return
      if (d.serviceIds?.length) setServiceIds(d.serviceIds)
      if (d.staffId) setStaffId(d.staffId)
      if (d.chairNo) setChairNo(d.chairNo)
      if (d.start) setStart(d.start)
      if (d.name) setName(d.name)
      if (d.phone) setPhone(d.phone)
      if (d.note) setNote(d.note)
    }
    let local: Draft | null = null
    try {
      const raw = localStorage.getItem(DRAFT_KEY) || sessionStorage.getItem(DRAFT_KEY)
      if (raw) local = JSON.parse(raw) as Draft
    } catch {
      local = null
    }
    if (local) {
      apply(local)
      return
    }
    void kvGet<Draft>(DRAFT_KEY).then((d) => apply(d || null))
  }, [])
  useEffect(() => {
    const draft = { serviceIds, staffId, chairNo, start, name, phone, note }
    const empty = !serviceIds.length && !name && !phone && !start
    // 428: بنكتب في التلاتة (IndexedDB + localStorage + sessionStorage) —
    // لو واحدة اتقفلت أو امتلت، المسودة بتفضل موجودة في اللي بعدها
    if (empty) {
      try {
        localStorage.removeItem(DRAFT_KEY)
        sessionStorage.removeItem(DRAFT_KEY)
      } catch {
        /* ignore */
      }
      void kvDel(DRAFT_KEY)
      return
    }
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      /* ignore */
    }
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      /* ignore */
    }
    void kvSet(DRAFT_KEY, draft)
  }, [serviceIds, staffId, chairNo, start, name, phone, note])

  // 428: الخدمات بتتشال من الأصناف اللي نوعها «خدمة» — والصفوف القديمة اللي
  // مفيهاش `kind` أو `active` ماينفعش تختفي من غير ما حد يعرف
  const services = rows<Product>('products').filter(
    (p) => (p.kind === 'service' || (p as unknown as { type?: string }).type === 'service') && p.active !== false && p.bookable !== false
  )
  const staff = data.users.filter((u) => u.businessIds.includes(business?.id || '') && u.active)
  const [q, setQ] = useState('')
  // 428/437: الفرع المحلي جوه النافذة — لازم يتعرّف **قبل** أي استخدام
  // (كان معرّف تحت فالكود بيقع بـ«Cannot access before initialization»)
  const [formBranchId, setFormBranchId] = useState('')
  const formBranch = branches.find((b) => b.id === (formBranchId || branch?.id || '')) || branch
  const appts = useMemo(
    () => data.appointments
      .filter((a) => a.businessId === business?.id && a.date === date && a.status !== 'cancelled')
      .filter((a) => !q || a.customerName.includes(q) || (a.phone || '').includes(q) || (a.serviceNames || '').includes(q))
      .sort((a, b) => hhmmToMinutes(a.start) - hhmmToMinutes(b.start)),
    [data.appointments, business, date, q]
  )
  const hours = formBranch ? dayHours(formBranch, date) : null
  const duration = servicesDuration(data.products, serviceIds)
  const price = servicesPrice(data.products, serviceIds)
  const slots = useMemo(() => {
    if (!formBranch || !duration || !staffId) return []
    return availableSlots({
      branch: formBranch,
      date,
      durationMin: duration,
      appointments: data.appointments,
      staffIds: [staffId],
      stepMin: 15
    })
  }, [formBranch, date, duration, staffId, data.appointments])

  // 428: لو عدد الكراسي مش متظبط للفرع، الحجز كان بيتقفل على «كرسي 1» — بقى
  // فيه خانة تظبطه من هنا على طول
  const chairsSet = Number(formBranch?.chairs || 0) > 0
  const chairs = chairsSet ? Number(formBranch?.chairs) : 1
  const [chairsDraft, setChairsDraft] = useState('')
  // 428: تغيير الفرع جوّه النافذة بقى محلي (فوق) فمفيش reload ولا فقد بيانات

  const resetForm = () => {
    try {
      localStorage.removeItem('mkp-appt-draft')
      sessionStorage.removeItem('mkp-appt-draft')
    } catch {
      /* ignore */
    }
    setServiceIds([])
    setStaffId('')
    setChairNo(1)
    setStart('')
    setName('')
    setPhone('')
    setNote('')
  }

  const submit = () => {
    // never return silently: mark the empty fields red and say what is missing on top
    const bad: { service?: boolean; staff?: boolean; start?: boolean; name?: boolean; branch?: boolean } = {}
    if (!formBranch) bad.branch = true
    if (!serviceIds.length) bad.service = true
    if (!staffId) bad.staff = true
    if (!start) bad.start = true
    if (!name.trim()) bad.name = true
    setErrs(bad)
    if (Object.keys(bad).length) {
      const missing: string[] = []
      if (bad.service) missing.push(tx('الخدمة'))
      if (bad.staff) missing.push(tx('الموظف'))
      if (bad.start) missing.push(tx('الوقت'))
      if (bad.name) missing.push(tx('اسم العميل'))
      const msg = bad.branch
        ? tx('اختار الفرع الأول')
        : tx('ناقص:') + ' ' + missing.join(' · ') + ' — ' + tx('الحقول المعلّمة بالأحمر لازم تتكمل قبل الحجز.')
      return toast.push(msg, 'err')
    }
    const res = bookAppointment({
      branchId: formBranch!.id,
      serviceIds,
      staffId,
      chairNo,
      date,
      start,
      customerName: name,
      phone,
      note
    })
    if (!res.ok) return toast.push(res.error || 'تعذر الحجز', 'err')
    const cleanPhone = (phone || '').replace(/\D/g, '')
    if (cleanPhone && business && !data.customers.some((c) => c.businessId === business.id && (c.phone || '').replace(/\D/g, '') === cleanPhone)) {
      insert('customers', {
        id: uid('cu'),
        businessId: business.id,
        name: name.trim(),
        phone,
        points: 0,
        balance: 0,
        visits: 0,
        totalSpent: 0,
        createdAt: new Date().toISOString()
      })
    }
    toast.push(tx('تم الحجز') + (start) + ' — ' + (res.appointment?.end))
    setOpen(false)
    setErrs({})
    resetForm()
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('المواعيد')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {branch?.name} · {chairs} {tx('كرسي')} · {appts.length} {tx('موعد')} · {fmtDate(date)}
            {branch && !chairsSet ? (
              <span className="ms-2 inline-flex items-center gap-1">
                <span className="text-coral font-bold">{tx('عدد الكراسي مش متظبط')}</span>
                <input
                  className="input input-sm w-16"
                  type="number"
                  min={1}
                  dir="ltr"
                  value={chairsDraft}
                  placeholder="4"
                  onChange={(e) => setChairsDraft(e.target.value)}
                  onBlur={() => {
                    const n = Number(chairsDraft)
                    if (Number.isFinite(n) && n > 0) {
                      update('branches', branch.id, { chairs: n } as never)
                      toast.push(tx('تم ظبط عدد الكراسي') + ': ' + n)
                    }
                  }}
                />
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="input input-sm w-auto"
            value={formBranch?.id || branch?.id}
            onChange={(e) => {
              // 428: والنافذة مفتوحة، تغيير الفرع **مايستدعيش** switchBranch
              // (اللي بيعمل reload ويقفل النافذة ويضيّع اللي المستخدم كتبه).
              // بنغيّره محليًا، وبعد ما النافذة تتقفل بنبدّل الفرع فعليًا.
              if (open) {
                // 428: نغيّر الفرع بس — ممنوع نلمس أي حقل كتبه المستخدم
                setFormBranchId(e.target.value)
                return
              }
              switchBranch(e.target.value)
            }}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input className="input input-sm w-auto" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="relative">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full sm:w-[210px]" placeholder={tx('بحث بالعميل أو الخدمة')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn-dark" onClick={() => window.print()} title={tx('طباعة أجندة اليوم')}>
            <Icon name="download" size={15} /> {tx('طباعة')}
          </button>
          <button className="btn-dark" onClick={() => setWeekOpen(true)} title={tx('أجندة الأسبوع')}>
            <Icon name="calendar" size={15} /> {tx('الأسبوع')}
          </button>
          <button
            className="btn-dark"
            title={tx('تصدير أجندة اليوم CSV')}
            onClick={() => {
              if (!appts.length) return toast.push(tx('مفيش مواعيد في اليوم ده'), 'err')
              csvDownload('agenda.csv', [
                [tx('الوقت'), tx('العميل'), tx('التليفون'), tx('الخدمة'), tx('الموظف'), tx('الكرسي'), tx('السعر'), tx('الحالة')],
                ...appts.map((a) => [a.start, a.customerName, a.phone || '', a.serviceNames, a.staffName, a.chairNo, a.price, a.status])
              ])
            }}
          >
            CSV
          </button>
          <button className="btn-gold" onClick={() => setOpen(true)}>
            <Icon name="plus" size={16} /> {tx('حجز جديد')}
          </button>
        </div>
      </div>

      <Card className="card-pad">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {Array.from({ length: 7 }).map((_, i) => {
            const d = new Date()
            d.setDate(d.getDate() + i)
            const key = dateKey(d)
            const count = data.appointments.filter((a) => a.businessId === business?.id && a.date === key && a.status !== 'cancelled').length
            const on = key === date
            return (
              <button
                key={key}
                className={`chip shrink-0 ${on ? 'chip-on' : ''}`}
                onClick={() => setDate(key)}
              >
                {shortDayName(d)} {d.getDate()}
                {count > 0 && <span className="ms-1 text-[10px] text-gold-300">({count})</span>}
              </button>
            )
          })}
        </div>
      </Card>

      {!hours ? (
        <Card className="card-pad">
          <Empty text={tx('الفرع مقفول في اليوم ده — عدّل مواعيد العمل من الإعدادات')} icon="clock" />
        </Card>
      ) : (
        <Card className="card-pad overflow-x-auto">
          {(() => {
            const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
            const late = appts.filter((a) => a.status === 'booked' && date === dateKey() && hhmmToMinutes(a.start) < nowMin - 10)
            if (!late.length) return null
            return (
              <div className="mb-2 rounded-xl border border-gold-400/40 bg-gold-400/10 p-2.5 flex flex-wrap items-center gap-2 text-[12px]">
                <Icon name="clock" size={15} className="text-gold-200" />
                <span className="font-bold text-gold-100">{late.length} {tx('موعد فات وقته ولسه محجوز')}</span>
                <span className="text-slate-300">{late.slice(0, 3).map((a) => `${a.start} ${a.customerName}`).join(' · ')}</span>
              </div>
            )
          })()}
          <SectionTitle title={tx('أجندة') + ' ' + dayName(new Date(date + 'T12:00:00')) + ' ' + new Date(date + 'T12:00:00').getDate()} hint={(minutesToHHMM(hours.open)) + ' — ' + (minutesToHHMM(hours.close)) + ' · ' + tx('اضغط موعد لتغيير حالته')} />
          <div className="min-w-[640px] space-y-2">
            {Array.from({ length: chairs }).map((_, idx) => {
              const chair = idx + 1
              const list = appts.filter((a) => a.chairNo === chair)
              return (
                <div key={chair} className="flex items-center gap-2">
                  <div className="w-16 text-[11.5px] text-slate-400 shrink-0">{tx('كرسي')} {chair}</div>
                  <div className="relative flex-1 h-11 rounded-xl bg-ink-800/60 border border-white/5">
                    {list.map((a) => {
                      const s = hhmmToMinutes(a.start)
                      const e = hhmmToMinutes(a.end)
                      const left = ((s - hours.open) / (hours.close - hours.open)) * 100
                      const width = ((e - s) / (hours.close - hours.open)) * 100
                      const tone =
                        a.status === 'done' ? 'bg-mint/25 border-mint/50 text-mint' : a.status === 'noshow' ? 'bg-coral/20 border-coral/40 text-coral' : 'bg-gold-400/20 border-gold-400/50 text-gold-100'
                      return (
                        <button
                          key={a.id}
                          className={`absolute top-1 bottom-1 rounded-lg border text-[10.5px] px-1.5 text-start overflow-hidden ${tone}`}
                          style={{ left: `${left}%`, width: `calc(${width}% - 2px)` }}
                          title={`${a.start}-${a.end} · ${a.customerName} · ${a.serviceNames}`}
                          onClick={() => {
                            setReA(a)
                            setReDate(a.date)
                            setReStart(a.start)
                            setReChair(a.chairNo)
                          }}
                        >
                          <span className="font-bold">{a.start}</span> {a.customerName}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Card>
        {appts.length === 0 ? (
          <Empty text={tx('مفيش مواعيد في اليوم ده')} icon="calendar" action={<button className="btn-gold" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> {tx('حجز جديد')}</button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">{tx('الوقت')}</th>
                  <th className="th">{tx('العميل')}</th>
                  <th className="th">{tx('الخدمات')}</th>
                  <th className="th">{tx('الموظف')}</th>
                  <th className="th">{tx('الكرسي')}</th>
                  <th className="th">{tx('المدة')}</th>
                  <th className="th">{tx('السعر')}</th>
                  <th className="th">{tx('الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {appts.map((a) => (
                  <tr key={a.id} className="border-b border-white/5 row-hover">
                    <td className="td font-bold text-gold-300 whitespace-nowrap">
                      {a.start} — {a.end}
                    </td>
                    <td className="td">
                      <div className="font-bold">{a.customerName}</div>
                      <div className="text-[11px] text-slate-500" dir="ltr">
                        {a.phone}
                      </div>
                    </td>
                    <td className="td text-slate-300">{a.serviceNames}</td>
                    <td className="td text-slate-400">{a.staffName}</td>
                    <td className="td">{a.chairNo}</td>
                    <td className="td text-slate-400">{a.durationMin} {tx('د')}</td>
                    <td className="td font-bold">{money(a.price, cur)}</td>
                    <td className="td">
                      <Badge tone={a.status === 'done' ? 'mint' : a.status === 'noshow' ? 'coral' : 'gold'}>
                        {tx(a.status === 'done' ? 'تم' : a.status === 'noshow' ? 'لم يحضر' : a.status === 'cancelled' ? 'ملغي' : 'محجوز')}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => {
          // 428: القايمة في الهيدر برّه النافذة — الضغط عليها «كليك بره» فالنافذة
          // كانت بتتقفل والبيانات تضيع. مابقيناش نمسح الفورم عند الإغلاق؛
          // بيتصفّر بعد الحجز بس، فأي إغلاق بالغلط = اضغط «حجز موعد جديد» وتلاقي كل حاجة.
          setOpen(false)
          if (formBranchId && formBranchId !== branch?.id) switchBranch(formBranchId)
        }}
        title={tx('حجز موعد جديد')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setOpen(false)}>
              {tx('إغلاق')}
            </button>
            <button className="btn-gold" onClick={submit}>
              {tx('تأكيد الحجز')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {/* 428: الفرع بيتغيّر جوه النافذة من غير reload — النافذة تفضل مفتوحة
              وكل اللي المستخدم كتبه يفضل مكانه */}
          <Field label={tx('الفرع')}>
            <select
              className="input"
              value={formBranch?.id || ''}
              onChange={(e) => {
                setFormBranchId(e.target.value)
                setStart('')
              }}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {Number(b.chairs || 0) > 0 ? `${b.chairs} ${tx('كرسي')}` : tx('عدد الكراسي مش متظبط')}
                </option>
              ))}
            </select>
          </Field>
          {Object.keys(errs).length > 0 && (
            <div className="rounded-xl bg-coral/15 border border-coral/40 px-3 py-2 text-[12px] font-bold text-coral">
              {tx('مش قادر أحجز — كمّل الحقول المعلّمة بالأحمر:')}{' '}
              {[errs.service && tx('الخدمة'), errs.staff && tx('الموظف'), errs.start && tx('الوقت'), errs.name && tx('اسم العميل')]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <div>
            <span className="label">{tx('الخدمات (المدة بتتجمع تلقائيًا)')}</span>
            <div className="flex flex-wrap gap-1.5">
              {services.map((s) => {
                const on = serviceIds.includes(s.id)
                return (
                  <button
                    key={s.id}
                    className={`chip ${on ? 'chip-on' : ''} ${errs.service && !on ? 'ring-2 ring-coral' : ''}`}
                    onClick={() => { setServiceIds(on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id]); if (errs.service) setErrs({ ...errs, service: false }) }}
                  >
                    {s.name} <span className="text-[10.5px] text-slate-400">{s.durationMin}{tx('د')}</span>
                  </button>
                )
              })}
              {services.length === 0 && (
                <span className="text-[12px] text-slate-500">
                  {tx('مفيش خدمات — أضف صنف من نوع «خدمة»')}{' '}
                  <Link href="/products" className="text-gold-200 underline">
                    {tx('أضف خدمة')}
                  </Link>
                </span>
              )}
            </div>
            {serviceIds.length > 0 && (
              <div className="mt-2 text-[12.5px] text-slate-300">
                {tx('الإجمالي:')} <b className="text-gold-200">{duration} {tx('دقيقة')}</b> · <b className="text-gold-200">{money(price, cur)}</b>
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <Field label={tx('الموظف')}>
              <select className={`input ${errs.staff ? 'ring-2 ring-coral' : ''}`} value={staffId} onChange={(e) => { setStaffId(e.target.value); if (errs.staff) setErrs({ ...errs, staff: false }) }}>
                <option value="">{tx('اختر')}</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('الكرسي')}>
              <select className="input" value={chairNo} onChange={(e) => setChairNo(Number(e.target.value))}>
                {Array.from({ length: chairs }).map((_, i) => (
                  <option key={i} value={i + 1}>
                    {tx('كرسي')} {i + 1}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('التاريخ')}>
              <input className="input" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={tx('الوقت')} hint={tx('اكتبه يدوي أو اختاره من المواعيد المتاحة تحت')}>
              <input className={`input ${errs.start ? 'ring-2 ring-coral' : ''}`} type="time" dir="ltr" value={start} onChange={(e) => { setStart(e.target.value); if (errs.start) setErrs({ ...errs, start: false }) }} />
            </Field>
          </div>

          {hours && hours.open <= 0 && hours.close >= 23 * 60 + 59 && (
            <div className="rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[11.5px] text-gold-200">
              {tx('مواعيد عمل الفرع لسه 00:00 — 23:59 (افتراضي)، فالمواعيد المتاحة مش مظبوطة.')}{' '}
              <Link href="/settings?tab=branches" className="underline font-bold">
                {tx('اظبط مواعيد العمل')}
              </Link>{' '}
              {tx('أو اكتب الوقت يدوي فوق.')}
            </div>
          )}

          <div>
            <span className="label">{tx('المواعيد المتاحة (بعد منع التعارض)')}</span>
            {!staffId || !duration ? (
              <p className="text-[12px] text-slate-500">{tx('اختار خدمة وموظف لعرض المواعيد المتاحة — أو اكتب الوقت يدوي فوق')}</p>
            ) : slots.length === 0 ? (
              <p className="text-[12px] text-coral">{tx('مفيش مواعيد متاحة في اليوم ده — جرّب يوم تاني أو موظف تاني')}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {slots.map((s) => (
                  <button key={s.time} className={`chip ${start === s.time ? 'chip-on' : ''}`} onClick={() => { setStart(s.time); setChairNo(s.chairNo) }}>
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('اسم العميل')}>
              <input className={`input ${errs.name ? 'ring-2 ring-coral' : ''}`} value={name} onChange={(e) => { setName(e.target.value); if (errs.name) setErrs({ ...errs, name: false }) }} />
            </Field>
            <Field label={tx('التليفون')}>
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
            </Field>
          </div>
          <Field label={tx('ملاحظة')}>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
      <Modal
        open={!!reA}
        onClose={() => setReA(null)}
        title={reA ? tx('موعد') + ' — ' + reA.customerName : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setReA(null)}>
              {tx('إغلاق')}
            </button>
            <button
              className="btn-soft"
              onClick={() => {
                if (!reA || !business) return
                printBooking({
                  business: business.name,
                  code: 'BK-' + (reDate || reA.date).slice(5).replace('-', '') + '-' + (reStart || reA.start).replace(':', ''),
                  customer: reA.customerName,
                  phone: reA.phone,
                  date: reDate || reA.date,
                  time: reStart || reA.start,
                  service: reA.serviceNames,
                  staff: reA.staffName,
                  branch: branch?.name,
                  note: reA.note
                })
              }}
            >
              <Icon name="printer" size={15} /> {tx('تأكيد الحجز')}
            </button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!reA || !branch) return
                const free = isSlotFree({
                  branch,
                  date: reDate,
                  start: reStart,
                  durationMin: reA.durationMin,
                  appointments: data.appointments.filter((x) => x.id !== reA.id),
                  staffId: reA.staffId,
                  chairNo: reChair
                })
                if (!free) return toast.push(tx('الوقت ده مش فاضي — جرّب وقت أو كرسي تاني'), 'err')
                update('appointments', reA.id, {
                  date: reDate,
                  start: reStart,
                  end: minutesToHHMM(hhmmToMinutes(reStart) + reA.durationMin),
                  chairNo: reChair
                })
                setReA(null)
                toast.push(tx('تم نقل الموعد'))
              }}
            >
              {tx('حفظ الموعد')}
            </button>
          </>
        }
      >
        {reA && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 text-[12.5px] space-y-1">
              <div className="font-bold">{reA.serviceNames}</div>
              <div className="text-slate-400">
                {fmtDate(reA.date)} · {reA.start} — {reA.end} · {tx('كرسي')} {reA.chairNo} · {reA.staffName}
              </div>
              <div className="text-gold-200 font-bold">{money(reA.price, cur)}</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { k: 'booked', l: 'محجوز' },
                { k: 'done', l: 'تم' },
                { k: 'noshow', l: 'لم يحضر' },
                { k: 'cancelled', l: 'ملغي' }
              ].map((st) => (
                <button
                  key={st.k}
                  className={`chip ${reA.status === st.k ? 'chip-on' : ''}`}
                  onClick={() => {
                    update('appointments', reA.id, { status: st.k as Appointment['status'] })
                    setReA({ ...reA, status: st.k as Appointment['status'] })
                    toast.push(tx('تم تحديث حالة الموعد'))
                  }}
                >
                  {tx(st.l)}
                </button>
              ))}
            </div>
            <div className="pt-2 border-t border-white/10 space-y-3">
              <div className="text-[12px] font-bold text-slate-300">{tx('نقل الموعد')}</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tx('التاريخ')}>
                  <input type="date" dir="ltr" className="input" value={reDate} onChange={(e) => setReDate(e.target.value)} />
                </Field>
                <Field label={tx('الوقت')}>
                  <input type="time" dir="ltr" className="input" value={reStart} onChange={(e) => setReStart(e.target.value)} />
                </Field>
              </div>
              <Field label={tx('الكرسي')}>
                <select className="input" value={reChair} onChange={(e) => setReChair(Number(e.target.value))}>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <option key={i + 1} value={i + 1}>{tx('كرسي')} {i + 1}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={weekOpen}
        onClose={() => setWeekOpen(false)}
        title={tx('أجندة الأسبوع')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setWeekOpen(false)}>{tx('إغلاق')}</button>
            <button className="btn-gold" onClick={printReport}>
              <Icon name="printer" size={15} /> {tx('طباعة')}
            </button>
          </>
        }
      >
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => {
            const d = addDays(dateKey(), i)
            const list = data.appointments
              .filter((a) => a.businessId === business?.id && a.date === d && a.status !== 'cancelled')
              .sort((a, b) => hhmmToMinutes(a.start) - hhmmToMinutes(b.start))
            return (
              <div key={d} className="rounded-xl border border-white/10 bg-ink-850/60 p-2.5">
                <div className="flex items-center justify-between text-[12.5px] font-bold">
                  <span>{fmtDate(d)}</span>
                  <span className="text-slate-400">{list.length} {tx('موعد')}</span>
                </div>
                {list.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {list.map((a) => (
                      <div key={a.id} className="flex items-center gap-2 text-[11.5px] text-slate-300">
                        <span className="tabular-nums text-gold-200">{a.start}</span>
                        <span className="truncate">{a.customerName}</span>
                        <span className="text-slate-500 truncate">{a.serviceNames}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Modal>

    </div>
  )
}
