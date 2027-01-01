'use client'
import { safeConfirm } from '@/lib/confirm'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { dateKey, elapsedLabel, fmtTime, money, uid } from '@/lib/utils'
import type { DiningTable, Reservation, TableSection } from '@/lib/types'
import { fetchOnlineBookings, markBookingTaken, type CloudBooking } from '@/lib/public-site'
import { reservationConflict } from '@/lib/booking'
import { kvDel, kvGet, kvSet } from '@/lib/db'

export default function TablesPage() {
  const { tx } = useT()
  const { data, business, branch, rows, insert, update, remove } = useApp()
  const toast = useToast()
  const [tab, setTab] = useState('floor')
  const [cloudBookings, setCloudBookings] = useState<CloudBooking[]>([])
  const [sel, setSel] = useState<DiningTable | null>(null)
  const [tableEdit, setTableEdit] = useState<DiningTable | null>(null)
  const [secEdit, setSecEdit] = useState<TableSection | null>(null)
  const [resOpen, setResOpen] = useState(false)
  const [waitOpen, setWaitOpen] = useState(false)
  const [waitName, setWaitName] = useState('')
  const [waitPhone, setWaitPhone] = useState('')
  const [waitSize, setWaitSize] = useState(2)
  const [resName, setResName] = useState('')
  // تعارض الحجز: بنمنع الحفظ الأول ونطلب تأكيد صريح
  const [resConflict, setResConflict] = useState('')
  const [resAck, setResAck] = useState(false)
  const [resPhone, setResPhone] = useState('')
  const [resTime, setResTime] = useState('20:00')
  const [resSize, setResSize] = useState(2)
  const [resTable, setResTable] = useState('')
  // 435: صفوف الطاولات القديمة ممكن تكون من غير `seats` — الرقم كان بيطلع
  // undefined في القايمة وفي نص التحذير. الهيلبر ده بيمنع الرقم المكسور.
  // 436: بيانات الطاولات بتحفظ السعة في `chairs` (مش `seats`) — بنقرا الاتنين
  // 463: جلسة الطاولة — وقت بس، وفلوس بس لو الطاولة ليها سعر ساعة
  const tableSession = (t?: DiningTable | null) =>
    t ? data.sessions.find((s) => s.businessId === business?.id && s.tableId === t.id && s.status === 'running') : undefined
  const sessionMinutes = (s?: { startedAt?: string }) => (s?.startedAt ? Math.max(0, Math.round((Date.now() - +new Date(s.startedAt)) / 60000)) : 0)
  const sessionAmount = (t: DiningTable, s?: { startedAt?: string }) => {
    const rate = Number(t.hourlyRate || 0)
    if (!rate || !s?.startedAt) return 0
    return Math.round((sessionMinutes(s) / 60) * rate * 100) / 100
  }
  const openTableSession = (t: DiningTable) => {
    if (!business) return
    insert('sessions', {
      id: uid('ss'),
      businessId: business.id,
      branchId: t.branchId || branch?.id,
      tableId: t.id,
      deviceId: 'table:' + t.id,
      deviceName: t.name,
      startedAt: new Date().toISOString(),
      hourlyRate: Number(t.hourlyRate || 0),
      status: 'running'
    })
    update('tables', t.id, { status: 'occupied', seatedAt: new Date().toISOString() })
    toast.push(Number(t.hourlyRate || 0) > 0 ? tx('فتحت جلسة بسعر الساعة') : tx('فتحت جلسة وقت'))
  }
  const closeTableSession = (t: DiningTable, s: { id: string; startedAt?: string }) => {
    const mins = sessionMinutes(s)
    const amount = sessionAmount(t, s)
    update('sessions', s.id, { status: 'closed', endedAt: new Date().toISOString(), total: amount })
    update('tables', t.id, { status: 'free', seatedAt: undefined, saleId: undefined })
    toast.push(
      amount > 0
        ? tx('اتقفلت الجلسة') + ' · ' + mins + ' ' + tx('دقيقة') + ' · ' + money(amount, business?.currency)
        : tx('اتقفلت الجلسة') + ' · ' + mins + ' ' + tx('دقيقة') + ' · ' + tx('من غير احتساب فلوس')
    )
  }

  // 447: the table-booking form kept nothing on a refresh — same three-store draft
  // the appointment form uses, so a reload never loses what the guest already said.
  const TABLE_DRAFT = 'mkp-table-draft'
  useEffect(() => {
    type TDraft = { name?: string; phone?: string; time?: string; size?: number; tableId?: string }
    const apply = (d: TDraft | null) => {
      if (!d) return
      if (d.name) setResName(d.name)
      if (d.phone) setResPhone(d.phone)
      if (d.time) setResTime(d.time)
      if (d.size) setResSize(d.size)
      if (d.tableId) setResTable(d.tableId)
    }
    let local: TDraft | null = null
    try {
      const raw = localStorage.getItem(TABLE_DRAFT) || sessionStorage.getItem(TABLE_DRAFT)
      if (raw) local = JSON.parse(raw) as TDraft
    } catch {
      local = null
    }
    if (local) {
      apply(local)
      return
    }
    void kvGet<TDraft>(TABLE_DRAFT).then((d) => apply(d || null))
  }, [])
  useEffect(() => {
    const draft = { name: resName, phone: resPhone, time: resTime, size: resSize, tableId: resTable }
    if (!resName && !resPhone && !resTable) {
      try {
        localStorage.removeItem(TABLE_DRAFT)
        sessionStorage.removeItem(TABLE_DRAFT)
      } catch {
        /* ignore */
      }
      void kvDel(TABLE_DRAFT)
      return
    }
    try {
      localStorage.setItem(TABLE_DRAFT, JSON.stringify(draft))
    } catch {
      /* ignore */
    }
    try {
      sessionStorage.setItem(TABLE_DRAFT, JSON.stringify(draft))
    } catch {
      /* ignore */
    }
    void kvSet(TABLE_DRAFT, draft)
  }, [resName, resPhone, resTime, resSize, resTable])

  const tableSeats = (t?: { seats?: number; chairs?: number; capacity?: number } | null) => {
    const n = Number(t?.chairs ?? t?.seats ?? t?.capacity ?? 0)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  const seatsLabel = (t?: { seats?: number; chairs?: number; capacity?: number } | null) => {
    const n = tableSeats(t)
    return n > 0 ? `${n} ${tx('أفراد')}` : tx('السعة مش محددة')
  }
  const [now, setNow] = useState(Date.now())

  useMemo(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const tables = useMemo(() => rows<DiningTable>('tables'), [data.tables, business])
  const sections = useMemo(() => (rows('tableSections') as unknown as TableSection[]).slice().sort((a, b) => a.sort - b.sort), [data.tableSections, business])
  const sectionName = (t: DiningTable) => sections.find((x) => x.id === t.sectionId)?.name || t.zone || 'بدون قسم'
  const zones = useMemo(() => Array.from(new Set(tables.map((t) => t.zone))), [tables])
  const reservations = useMemo(
    () => data.reservations.filter((r) => r.businessId === business?.id && r.status === 'booked').sort((a, b) => a.time.localeCompare(b.time)),
    [data.reservations, business]
  )
  const waitlist = data.waitlist.filter((w) => w.businessId === business?.id && w.status === 'waiting')

  const statusColor = (s: string) =>
    s === 'occupied' ? 'bg-mint/15 border-mint/40 text-mint' : s === 'reserved' ? 'bg-violet-400/15 border-violet-400/40 text-violet-200' : 'bg-white/5 border-white/10 text-slate-300'

  useEffect(() => {
    if (!business || tab !== 'res') return
    let alive = true
    fetchOnlineBookings(business.accountNumber)
      .then((rows) => alive && setCloudBookings(rows))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [business, tab])

  const addReservation = () => {
    if (!business || !resName.trim()) return toast.push(tx('اكتب اسم العميل'), 'err')
    // 427: طاولة أصغر من عدد الأفراد = تحذير صريح، مش حجز صامت
    const capTable = resTable ? tables.find((t) => t.id === resTable) : undefined
    if (capTable && tableSeats(capTable) > 0 && Number(resSize) > tableSeats(capTable) && !resAck) {
      setResConflict(
        tx('الطاولة') +
          ' ' +
          capTable.name +
          ' ' +
          tx('سعتها') +
          ' ' +
          tableSeats(capTable) +
          ' ' +
          tx('أفراد وانت طالب') +
          ' ' +
          resSize +
          ' — ' +
          tx('اختار طاولة أكبر، أو اضغط تاني لو موافق')
      )
      toast.push(tx('الطاولة أصغر من عدد الأفراد'), 'err')
      return
    }
    // نفس الطاولة + نفس الوقت = تعارض: ممنوع يعدي في صمت
    if (resTable && !resAck) {
      const clash = reservationConflict(data.reservations.filter((x) => x.businessId === business.id), {
        tableId: resTable,
        date: dateKey(),
        time: resTime
      })
      if (clash) {
        const tableName = tables.find((t) => t.id === resTable)?.name || ''
        setResConflict(
          tx('الطاولة محجوزة في نفس الوقت') +
            ` — ${tableName} ${clash.time} · ${clash.customerName}` +
            ' · ' +
            tx('لو عايز تحجز برغم كده اضغط تاني')
        )
        toast.push(tx('تعارض في الحجز — محتاج تأكيد'), 'err')
        return
      }
    }
    setResConflict('')
    setResAck(false)
    const r: Reservation = {
      id: uid('rsv'),
      businessId: business.id,
      branchId: branch?.id,
      tableId: resTable || undefined,
      customerName: resName,
      phone: resPhone,
      date: dateKey(),
      time: resTime,
      partySize: resSize,
      status: 'booked'
    }
    insert('reservations', r)
    if (resTable) update('tables', resTable, { status: 'reserved' })
    const phone = resPhone.trim()
    if (phone && !data.customers.some((c) => c.businessId === business.id && (c.phone || '').replace(/\s/g, '') === phone.replace(/\s/g, ''))) {
      insert('customers', {
        id: uid('cu'),
        businessId: business.id,
        name: resName.trim(),
        phone,
        points: 0,
        balance: 0,
        visits: 0,
        totalSpent: 0,
        createdAt: new Date().toISOString()
      })
      toast.push(tx('تم الحجز + إضافة العميل للعملاء'))
    } else {
      toast.push(tx('تم الحجز'))
    }
    setResOpen(false)
    setResName('')
    setResPhone('')
    // a saved booking is not a draft any more — clear it in all three stores
    try {
      localStorage.removeItem(TABLE_DRAFT)
      sessionStorage.removeItem(TABLE_DRAFT)
    } catch {
      /* ignore */
    }
    void kvDel(TABLE_DRAFT)
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('الطاولات والحجوزات')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {tables.filter((t) => t.status === 'occupied').length} {tx('مشغولة ·')} {tables.filter((t) => t.status === 'reserved').length} {tx('محجوزة ·')} {reservations.length} {tx('حجز')}
          </p>
        </div>
        <button className="btn-gold" onClick={() => setResOpen(true)}>
          <Icon name="plus" size={16} /> {tx('حجز طاولة')}
        </button>
      </div>

      <Tabs
        tabs={[
          { key: 'floor', label: 'الصالة', badge: tables.length },
          { key: 'res', label: 'الحجوزات', badge: reservations.length },
          { key: 'wait', label: 'الانتظار', badge: waitlist.length },
          { key: 'manage', label: 'إدارة الطاولات', badge: tables.length }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'floor' && (
        <div className="space-y-4">
          {zones.map((zone) => (
            <div key={zone}>
              <div className="text-[12.5px] font-bold text-slate-400 mb-2">{zone}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {tables
                  .filter((t) => t.zone === zone)
                  .map((t) => (
                    <button key={t.id} onClick={() => setSel(t)} className={`rounded-2xl border p-3 text-start h-[104px] flex flex-col justify-between ${statusColor(t.status)}`}>
                      <div className="flex items-center justify-between w-full">
                        <span className="font-extrabold text-[14px]">{t.name}</span>
                        <Icon name="table" size={16} className="opacity-60" />
                      </div>
                      <div className="text-[11.5px] opacity-80">{seatsLabel(t)}</div>
                      <div className="text-[11px] opacity-70">
                        {t.status === 'occupied' ? (t.seatedAt ? elapsedLabel(now - +new Date(t.seatedAt)) : 'مشغولة') : t.status === 'reserved' ? 'محجوزة' : 'فاضية'}
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          ))}
          {tables.length === 0 && (
            <Card className="card-pad">
              <Empty
                text={tx('مفيش طاولات لسه — ضيفها من تبويب «إدارة الطاولات»')}
                icon="table"
                action={
                  <button className="btn-gold" onClick={() => setTab('manage')}>
                    <Icon name="plus" size={16} /> {tx('إدارة الطاولات')}
                  </button>
                }
              />
            </Card>
          )}
        </div>
      )}

      {tab === 'res' && cloudBookings.length > 0 && (
        <Card className="card-pad border-gold-400/40 space-y-2">
          <SectionTitle
            title={tx('حجوزات جاية من الموقع')}
            hint={tx('العميل حجز من /book — اضغط «حوّل لحجز» يتسجل في التطبيق')}
            action={<Badge tone="gold">{String(cloudBookings.length)}</Badge>}
          />
          {cloudBookings.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[12.5px]">
              <b>{String(b.payload.name || '')}</b>
              <span className="text-slate-400" dir="ltr">{String(b.payload.phone || '')}</span>
              <span className="text-slate-400">{String(b.payload.date || '')} · {String(b.payload.time || '')}</span>
              <span className="text-slate-400">
                {tx('أفراد')}: {String(b.payload.party || '')}
                {Number(b.payload.kids) > 0 ? ` · ${tx('أطفال')}: ${String(b.payload.kids)}` : ''}
              </span>
              <button
                className="btn-gold px-2 py-1 text-[11.5px] ms-auto"
                onClick={async () => {
                  if (!business) return
                  const r: Reservation = {
                    id: uid('rsv'),
                    businessId: business.id,
                    branchId: branch?.id,
                    customerName: String(b.payload.name || ''),
                    phone: String(b.payload.phone || ''),
                    date: String(b.payload.date || dateKey()),
                    time: String(b.payload.time || '20:00'),
                    partySize: Number(b.payload.party) || 2,
                    kids: Number(b.payload.kids) || 0,
                    note: [Number(b.payload.kids) > 0 ? `${tx('أطفال')}: ${String(b.payload.kids)}` : '', String(b.payload.note || '')].filter(Boolean).join(' · ') || undefined,
                    status: 'booked'
                  }
                  insert('reservations', r)
                  const phone = String(b.payload.phone || '').trim()
                  if (phone && !data.customers.some((c) => c.businessId === business.id && (c.phone || '').replace(/\s/g, '') === phone.replace(/\s/g, ''))) {
                    insert('customers', {
                      id: uid('cu'),
                      businessId: business.id,
                      name: String(b.payload.name || ''),
                      phone,
                      points: 0,
                      balance: 0,
                      visits: 0,
                      totalSpent: 0,
                      tags: ['أونلاين'],
                      createdAt: new Date().toISOString()
                    })
                  }
                  try {
                    await markBookingTaken(b.id)
                  } catch {
                    /* keep the local booking even if the flag fails */
                  }
                  setCloudBookings((list) => list.filter((x) => x.id !== b.id))
                  toast.push(tx('اتسجل الحجز ✓'))
                }}
              >
                {tx('حوّل لحجز')}
              </button>
            </div>
          ))}
        </Card>
      )}

      {tab === 'res' && (
        <Card>
          {reservations.length === 0 ? (
            <Empty text={tx('مفيش حجوزات')} icon="calendar" action={<button className="btn-gold" onClick={() => setResOpen(true)}><Icon name="plus" size={16} /> {tx('حجز')}</button>} />
          ) : (
            <div className="divide-y divide-white/5">
              {reservations.map((r) => (
                <div key={r.id} className="p-3 flex items-center gap-3 flex-wrap">
                  <Badge tone="gold">{r.time}</Badge>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[13px]">{r.customerName}</div>
                    <div className="text-[11.5px] text-slate-400">
                      {r.partySize} {tx('أفراد')}
                      {r.kids ? ` · ${tx('أطفال')}: ${r.kids}` : ''}
                      {' · '}
                      {tables.find((t) => t.id === r.tableId)?.name || tx('بدون طاولة')} · {r.phone || ''}
                    </div>
                  </div>
                  <select
                    className="input input-sm w-auto"
                    aria-label={tx('نقل لطاولة')}
                    value={r.tableId || ''}
                    onChange={(e) => {
                      const next = e.target.value
                      if (r.tableId && r.tableId !== next) update('tables', r.tableId, { status: 'free' })
                      if (next) update('tables', next, { status: 'reserved' })
                      update('reservations', r.id, { tableId: next || undefined })
                      toast.push(tx('تم نقل الحجز'))
                    }}
                  >
                    <option value="">{tx('بدون طاولة')}</option>
                    {tables
                      .filter((t) => t.id === r.tableId || t.status === 'free')
                      .map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </select>
                  <button
                    className="btn-soft px-3 py-1.5"
                    onClick={async () => {
                      if (r.tableId) update('tables', r.tableId, { status: 'occupied', seatedAt: new Date().toISOString() })
                      update('reservations', r.id, { status: 'seated' })
                      toast.push(tx('تم جلوس العميل'))
                    }}
                  >
                    {tx('جلوس')}
                  </button>
                  <button className="btn-dark px-3 py-1.5" onClick={() => update('reservations', r.id, { status: 'cancelled' })}>
                    {tx('إلغاء')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'manage' && (
        <div className="space-y-3">
          <Card className="card-pad space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionTitle title={tx('الأقسام / المناطق')} hint={tx('رتّب الطاولات جوه أقسام — داخلي، خارجي، دور أول، تراس…')} />
              <button
                className="btn-gold shrink-0"
                onClick={() => setSecEdit({ id: uid('sec'), businessId: business!.id, name: '', sort: sections.length + 1, active: true })}
              >
                <Icon name="plus" size={15} /> {tx('قسم')}
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {sections.map((sec) => (
                <div key={sec.id} className="rounded-xl border border-white/10 p-2.5 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: sec.color || '#94a3b8' }} />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[12.5px] truncate">{sec.name}</div>
                    <div className="text-[10.5px] text-slate-500">{tables.filter((t) => t.sectionId === sec.id).length} {tx('طاولة')}</div>
                  </div>
                  <button className="p-1 rounded hover:bg-white/10" onClick={() => setSecEdit({ ...sec })}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    className="p-1 rounded hover:bg-white/10 text-coral"
                    onClick={async () => {
                      if (tables.some((t) => t.sectionId === sec.id)) return toast.push(tx('القسم فيه طاولات — انقلها الأول'), 'err')
                      if (!await safeConfirm(tx('حذف') + ' «' + sec.name + '» ' + tx('؟'))) return
                      remove('tableSections', sec.id)
                      toast.push(tx('تم حذف القسم'))
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              ))}
              {sections.length === 0 && <div className="text-[11.5px] text-slate-500">{tx('مفيش أقسام — ضيف «+ قسم»')}</div>}
            </div>
          </Card>

          <Card className="card-pad space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionTitle title={tx('الطاولات')} hint={(tables.length) + ' ' + tx('طاولة') + '— ' + tx('كل طاولة ليها كود') + 'QR ' + tx('خاص بيها')} />
              <button
                className="btn-gold shrink-0"
                onClick={() =>
                  setTableEdit({
                    id: uid('t'),
                    businessId: business!.id,
                    branchId: branch?.id,
                    name: '',
                    zone: sections[0]?.name || 'الصالة',
                    sectionId: sections[0]?.id,
                    code: 'T' + (tables.length + 1),
                    seats: 4,
                    status: 'free',
                    active: true
                  })
                }
              >
                <Icon name="plus" size={15} /> {tx('طاولة')}
              </button>
            </div>
            <div className="md:hidden space-y-2">
              {tables.length === 0 ? (
                <Empty text={tx('مفيش طاولات')} icon="table" />
              ) : (
                tables.map((t) => (
                  <div key={t.id} className="rounded-xl border border-white/10 bg-ink-850/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-[14px] truncate">{t.name}</div>
                        <div className="text-[11.5px] text-slate-400">
                          {sectionName(t)} · {seatsLabel(t)} · <span dir="ltr">{t.code || '—'}</span>
                        </div>
                      </div>
                      {t.active === false ? <Badge tone="coral">{tx('موقوفة')}</Badge> : <Badge tone="mint">{tx('نشطة')}</Badge>}
                    </div>
                    <div className="flex gap-1 justify-end mt-2">
                      <button className="btn-dark px-2.5 py-1" onClick={() => setTableEdit({ ...t, seats: tableSeats(t) })}>
                        <Icon name="edit" size={14} /> {tx('تعديل')}
                      </button>
                      <button
                        className="btn-dark px-2.5 py-1"
                        onClick={() => update('tables', t.id, { active: t.active === false })}
                      >
                        {tx(t.active === false ? 'تفعيل' : 'إيقاف')}
                      </button>
                      <button
                        className="btn-dark px-2.5 py-1 text-coral"
                        onClick={async () => {
                          if (t.status === 'occupied') return toast.push(tx('الطاولة مشغولة — اقفل الفاتورة الأول'), 'err')
                          if (!await safeConfirm(tx('حذف') + (t.name) + tx('؟'))) return
                          remove('tables', t.id)
                          toast.push(tx('تم حذف الطاولة'))
                        }}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="overflow-x-auto hidden md:block">
              <table className="w-full min-w-[620px]">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="th">{tx('الطاولة')}</th>
                    <th className="th">{tx('القسم')}</th>
                    <th className="th">{tx('المقاعد')}</th>
                    <th className="th">{tx('الكود')}</th>
                    <th className="th">{tx('الحالة')}</th>
                    <th className="th"></th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((t) => (
                    <tr key={t.id} className="border-b border-white/5 row-hover">
                      <td className="td font-bold">{t.name}</td>
                      <td className="td text-slate-400">{sectionName(t)}</td>
                      <td className="td tabular-nums">{tableSeats(t) || '—'}</td>
                      <td className="td text-slate-400" dir="ltr">{t.code || '—'}</td>
                      <td className="td">
                        {t.active === false ? <Badge tone="coral">{tx('موقوفة')}</Badge> : <Badge tone="mint">{tx('نشطة')}</Badge>}
                      </td>
                      <td className="td">
                        <div className="flex gap-1 justify-end">
                          <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setTableEdit({ ...t, seats: tableSeats(t) })}>
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            className="p-1.5 rounded-lg hover:bg-white/10"
                            aria-label={tx(t.active === false ? 'تفعيل' : 'إيقاف')} title={tx(t.active === false ? 'تفعيل' : 'إيقاف')}
                            onClick={() => update('tables', t.id, { active: t.active === false })}
                          >
                            <Icon name={t.active === false ? 'check' : 'x'} size={15} />
                          </button>
                          <button
                            className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                            onClick={async () => {
                              if (t.status === 'occupied') return toast.push(tx('الطاولة مشغولة — اقفل الفاتورة الأول'), 'err')
                              if (!await safeConfirm(tx('حذف') + (t.name) + tx('؟'))) return
                              remove('tables', t.id)
                              toast.push(tx('تم حذف الطاولة'))
                            }}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'wait' && (
        <Card>
          <div className="p-3 border-b border-white/5">
            {!waitOpen ? (
              <button className="btn-gold" onClick={() => setWaitOpen(true)}>
                <Icon name="plus" size={16} /> {tx('ضيف للانتظار')}
              </button>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[160px]">
                  <div className="label">{tx('الاسم')}</div>
                  <input className="input" value={waitName} onChange={(e) => setWaitName(e.target.value)} placeholder={tx('اسم العميل')} />
                </div>
                <div className="w-[130px]">
                  <div className="label">{tx('عدد الأفراد')}</div>
                  <input className="input" type="number" dir="ltr" min={1} value={waitSize} onChange={(e) => setWaitSize(Number(e.target.value))} />
                </div>
                <div className="w-[160px]">
                  <div className="label">{tx('التليفون')}</div>
                  <input className="input" dir="ltr" value={waitPhone} onChange={(e) => setWaitPhone(e.target.value)} placeholder="+20 1XX XXX XXXX" />
                </div>
                <button
                  className="btn-gold"
                  onClick={async () => {
                    if (!waitName.trim() || !business) return toast.push(tx('اكتب اسم العميل'), 'err')
                    insert('waitlist', { id: uid('w'), businessId: business.id, name: waitName.trim(), phone: waitPhone.trim() || undefined, partySize: Math.max(1, waitSize), at: new Date().toISOString(), status: 'waiting' })
                    setWaitName(''); setWaitPhone(''); setWaitSize(2); setWaitOpen(false)
                    toast.push(tx('تمت الإضافة لقائمة الانتظار'))
                  }}
                >
                  {tx('حفظ')}
                </button>
                <button className="btn-dark" onClick={() => setWaitOpen(false)}>{tx('إلغاء')}</button>
              </div>
            )}
          </div>
          {waitlist.length === 0 ? (
            <Empty text={tx('مفيش حد في الانتظار')} icon="users" action={<button className="btn-dark" onClick={() => setWaitOpen(true)}><Icon name="plus" size={16} /> {tx('ضيف للانتظار')}</button>} />
          ) : (
            <div className="divide-y divide-white/5">
              {waitlist.map((w) => (
                <div key={w.id} className="p-3 flex items-center gap-3">
                  <div className="flex-1">
                    <div className="font-bold text-[13px]">{w.name}</div>
                    <div className="text-[11.5px] text-slate-400">
                      {w.partySize} {tx('أفراد · انتظار من')} {fmtTime(w.at)}
                    </div>
                  </div>
                  <button className="btn-soft px-3 py-1.5" onClick={() => update('waitlist', w.id, { status: 'seated' })}>
                    {tx('جلوس')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={!!sel}
        onClose={() => setSel(null)}
        title={sel?.name || ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setSel(null)}>
              {tx('إغلاق')}
            </button>
            {sel && (() => {
              const run = tableSession(sel)
              return run ? (
                <button
                  className="btn-gold"
                  onClick={async () => {
                    closeTableSession(sel, run)
                    setSel(null)
                  }}
                >
                  {tx('إغلاق الجلسة')}
                </button>
              ) : (
                <button
                  className="btn-gold"
                  onClick={async () => {
                    openTableSession(sel)
                    setSel(null)
                  }}
                >
                  {tx('فتح جلسة')}
                </button>
              )
            })()}
          </>
        }
      >
        {sel && (
          <div className="space-y-2 text-[12.5px]">
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('الحالة')}</span>
              <span>{tx(sel.status === 'occupied' ? 'مشغولة' : sel.status === 'reserved' ? 'محجوزة' : 'فاضية')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('عدد الأفراد')}</span>
              <span>{seatsLabel(sel)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">{tx('المنطقة')}</span>
              <span>{sel.zone}</span>
            </div>
            {sel.seatedAt && (
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('مدة الجلوس')}</span>
                <span>{elapsedLabel(now - +new Date(sel.seatedAt))}</span>
              </div>
            )}
            {(() => {
              const run = tableSession(sel)
              if (!run) return null
              const mins = sessionMinutes(run)
              const amount = sessionAmount(sel, run)
              return (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tx('الجلسة شغالة')}</span>
                    <span className="tabular-nums">{mins} {tx('دقيقة')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{tx('المتوقع')}</span>
                    <span className="tabular-nums">{Number(sel.hourlyRate || 0) > 0 ? money(amount, business?.currency) : tx('بدون احتساب فلوس')}</span>
                  </div>
                </>
              )
            })()}
          </div>
        )}
      </Modal>

      <Modal
        open={resOpen}
        onClose={() => setResOpen(false)}
        title={tx('حجز طاولة')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setResOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (resConflict) {
                  // الضغطة التانية = تأكيد صريح على الحجز برغم التعارض
                  setResAck(true)
                  setTimeout(() => addReservation(), 0)
                  return
                }
                addReservation()
              }}
            >
              {resConflict ? tx('احجز برغم التعارض') : tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx('الاسم')}>
              <input className="input" value={resName} onChange={(e) => setResName(e.target.value)} />
            </Field>
            <Field label={tx('التليفون')}>
              <input className="input" value={resPhone} onChange={(e) => setResPhone(e.target.value)} dir="ltr" />
            </Field>
            <Field label={tx('الوقت')}>
              <input
                className="input"
                type="time"
                value={resTime}
                onChange={(e) => {
                  setResTime(e.target.value)
                  setResConflict('')
                  setResAck(false)
                }}
              />
            </Field>
            <Field label={tx('عدد الأفراد')}>
              <input className="input" type="number" dir="ltr" value={resSize} onChange={(e) => setResSize(Number(e.target.value))} />
            </Field>
          </div>
          {resConflict ? (
            <div className="rounded-xl border border-coral/40 bg-coral/10 px-3 py-2 text-[12px] font-bold text-coral">{resConflict}</div>
          ) : null}
          <Field label={tx('الطاولة (اختياري)')}>
            <select
              className="input"
              value={resTable}
              onChange={(e) => {
                setResTable(e.target.value)
                setResConflict('')
                setResAck(false)
              }}
            >
              <option value="">{tx('بدون')}</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {seatsLabel(t)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!secEdit}
        onClose={() => setSecEdit(null)}
        title={tx('قسم / منطقة')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setSecEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!secEdit) return
                if (!secEdit.name.trim()) return toast.push(tx('اسم القسم مطلوب'), 'err')
                const exists = sections.some((x) => x.id === secEdit.id)
                if (exists) update('tableSections', secEdit.id, secEdit)
                else insert('tableSections', secEdit)
                setSecEdit(null)
                toast.push(tx('تم حفظ القسم ✓'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {secEdit && (
          <div className="space-y-3">
            <Field label={tx('اسم القسم')} required>
              <input className="input" value={secEdit.name} onChange={(e) => setSecEdit({ ...secEdit, name: e.target.value })} placeholder={tx('داخلي / خارجي / تراس…')} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx('الترتيب')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={secEdit.sort} onChange={(e) => setSecEdit({ ...secEdit, sort: Number(e.target.value) })} />
              </Field>
              <Field label={tx('اللون')}>
                <input className="input h-11 p-1" type="color" value={secEdit.color || '#dcaa45'} onChange={(e) => setSecEdit({ ...secEdit, color: e.target.value })} />
              </Field>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!tableEdit}
        onClose={() => setTableEdit(null)}
        title={tables.some((t) => t.id === tableEdit?.id) ? 'تعديل طاولة' : 'طاولة جديدة'}
        footer={
          <>
            <button className="btn-dark" onClick={() => setTableEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!tableEdit) return
                if (!tableEdit.name.trim()) return toast.push(tx('اسم/رقم الطاولة مطلوب'), 'err')
                const sec = sections.find((x) => x.id === tableEdit.sectionId)
                // 436: السعة بتتحفظ في `chairs` و`seats` مع بعض — الداتا القديمة
                // والجديدة بيقراها نفس الهيلبر
                // 449/450: الفورم كان بيفتح بخانة مقاعد فاضية (الصف بيحفظ `chairs`)
                // والحفظ بيكتب `chairs: undefined` — يعني يمسح السعة. الرقم بيتقرا
                // من الاتنين، ولو الصف القديم مالوش سعة بنرفض الحفظ برسالة.
                const existing = tables.find((t) => t.id === tableEdit.id)
                const seats = Number(tableEdit.seats) || tableSeats(existing) || 0
                if (!seats || seats < 1) return toast.push(tx('عدد المقاعد مطلوب'), 'err')
                const payload = { ...tableEdit, seats, chairs: seats, zone: sec?.name || tableEdit.zone }
                const exists = tables.some((t) => t.id === tableEdit.id)
                if (exists) update('tables', tableEdit.id, payload)
                else insert('tables', payload)
                setTableEdit(null)
                toast.push(tx('تم حفظ الطاولة ✓'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {tableEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('اسم / رقم الطاولة')} required>
                <input className="input" value={tableEdit.name} onChange={(e) => setTableEdit({ ...tableEdit, name: e.target.value })} placeholder={tx('طاولة 7')} />
              </Field>
              <Field label={tx('القسم / المنطقة')}>
                <select
                  className="input"
                  value={tableEdit.sectionId || ''}
                  onChange={(e) => {
                    const sec = sections.find((x) => x.id === e.target.value)
                    setTableEdit({ ...tableEdit, sectionId: e.target.value || undefined, zone: sec?.name || tableEdit.zone })
                  }}
                >
                  <option value="">{tx('بدون قسم')}</option>
                  {sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
                </select>
              </Field>
              <Field label={tx('عدد المقاعد')}>
                <input className="input tabular-nums" type="number" dir="ltr" min={1} value={tableEdit.seats} onChange={(e) => setTableEdit({ ...tableEdit, seats: Number(e.target.value) })} />
              </Field>
              <Field label={tx('كود QR')} hint={tx('بيتغير تلقائي مع الاسم لو سايبه فاضي')}>
                <input className="input" dir="ltr" value={tableEdit.code || ''} onChange={(e) => setTableEdit({ ...tableEdit, code: e.target.value })} />
              </Field>
              <Field label={tx('الفرع')}>
                <select className="input" value={tableEdit.branchId || ''} onChange={(e) => setTableEdit({ ...tableEdit, branchId: e.target.value || undefined })}>
                  {data.branches.filter((b) => b.businessId === business?.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label={tx('الحالة')}>
                <select className="input" value={tableEdit.active === false ? '0' : '1'} onChange={(e) => setTableEdit({ ...tableEdit, active: e.target.value === '1' })}>
                  <option value="1">{tx('نشطة')}</option>
                  <option value="0">{tx('موقوفة')}</option>
                </select>
              </Field>
              <Field label={tx('سعر الساعة (اختياري)')} hint={tx('فاضي = جلسة وقت بس من غير احتساب فلوس')}>
                <input
                  className="input tabular-nums"
                  type="number"
                  dir="ltr"
                  min={0}
                  value={tableEdit.hourlyRate ?? ''}
                  onChange={(e) => setTableEdit({ ...tableEdit, hourlyRate: e.target.value === '' ? undefined : Number(e.target.value) })}
                />
              </Field>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
