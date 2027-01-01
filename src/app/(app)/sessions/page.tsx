'use client'
import { safeConfirm } from '@/lib/confirm'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { inBranch } from '@/lib/sales-scope'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { csvDownload, elapsedLabel, fmtDate, fmtTime, money, uid } from '@/lib/utils'
import type { Device } from '@/lib/types'

export default function SessionsPage() {
  const { tx } = useT()
  const { data, business, branch, rows, insert, update, startSession, endSession } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [tick, setTick] = useState(Date.now())
  const [startFor, setStartFor] = useState<Device | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [devOpen, setDevOpen] = useState(false)
  const [devName, setDevName] = useState('')
  const [devRate, setDevRate] = useState(25)

  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const [q, setQ] = useState('')
  const [quick, setQuick] = useState(false)
  const [quickDev, setQuickDev] = useState('')
  const [quickName, setQuickName] = useState('')
  const [month, setMonth] = useState('')
  const [zoneSel, setZoneSel] = useState('all')
  // الأجهزة بقت مربوطة بفرع: شاشة الجلسات بتعرض أجهزة الفرع المختار
  const allDevices = rows<Device>('devices').filter((d) => inBranch(branch?.id, d.branchId))
  const zones = Array.from(new Set(allDevices.map((d) => d.zone || '').filter(Boolean)))
  const devices = allDevices
    .filter((d) => zoneSel === 'all' || (d.zone || '') === zoneSel)
    .filter((d) => !q || d.name.includes(q) || (d.zone || '').includes(q))
  // الجلسات بتحترم الفرع المختار (جلسة من غير فرع بتتحسب في كل الفروع)
  const allSessions = data.sessions.filter((s) => s.businessId === business?.id && inBranch(branch?.id, s.branchId))
  const sessions = allSessions
    .filter((s) => !q || s.deviceName.includes(q) || (s.customerName || '').includes(q))
    .filter((s) => !month || s.startedAt.slice(0, 7) === month)
  const running = sessions.filter((s) => s.status === 'running')

  const zone = (d: Device) => d.zone || tx('الصالة')

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('الجلسات بالوقت')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {running.length} {tx('جلسة شغالة ·')} {devices.length} {tx('جهاز')}
            {(() => {
              const closed = sessions.filter((x) => x.status === 'closed' && x.endedAt)
              if (!closed.length) return null
              const avg = Math.round(
                closed.reduce((a, x) => a + (+new Date(x.endedAt!) - +new Date(x.startedAt)) / 60000, 0) / closed.length
              )
              const revPerHour = Math.round((closed.reduce((a, x) => a + (x.total || 0), 0) / Math.max(1, closed.reduce((a, x) => a + (+new Date(x.endedAt!) - +new Date(x.startedAt)) / 3600000, 0))) * 100) / 100
              return ` · ${tx('متوسط الجلسة')} ${avg} ${tx('دقيقة')} · ${money(revPerHour, cur)}/${tx('ساعة')}`
            })()}
          </p>
          <div className="relative mt-2">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full sm:w-[240px]" placeholder={tx('بحث بالجهاز أو اسم العميل')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-1.5">
          {running.length > 0 && (
            <button
              className="btn-dark"
              onClick={async () => {
                if (!await safeConfirm(tx('تقفيل') + ' ' + running.length + ' ' + tx('جلسة شغالة وإصدار فواتيرها؟'))) return
                running.forEach((x) => endSession(x.id))
                toast.push(tx('تم تقفيل') + ' ' + running.length + ' ' + tx('جلسة'))
              }}
            >
              <Icon name="x" size={15} /> {tx('اقفل الكل')}
            </button>
          )}
          <button className="btn-gold" onClick={() => setQuick(true)}>
            <Icon name="clock" size={16} /> {tx('جلسة سريعة')}
          </button>
          <button
            className="btn-dark"
            onClick={async () => {
              if (!devices.length) return toast.push(tx('مفيش أجهزة'), 'err')
              csvDownload('devices.csv', [
                [tx('الجهاز'), tx('المنطقة'), tx('سعر الساعة')],
                ...devices.map((d) => [d.name, d.zone || '', d.hourlyRate])
              ])
            }}
          >
            <Icon name="download" size={15} /> CSV
          </button>
          <button className="btn-dark" onClick={() => setDevOpen(true)}>
            <Icon name="plus" size={16} /> {tx('جهاز')}
          </button>
        </div>
      </div>

      {zones.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-slate-500">{tx('المنطقة:')}</span>
          <button className={`chip ${zoneSel === 'all' ? 'chip-on' : ''}`} onClick={() => setZoneSel('all')}>
            {tx('كل المناطق')}
          </button>
          {zones.map((z) => (
            <button key={z} className={`chip ${zoneSel === z ? 'chip-on' : ''}`} onClick={() => setZoneSel(z)}>
              {z}
            </button>
          ))}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {devices.map((d) => {
          const session = sessions.find((s) => s.deviceId === d.id && s.status === 'running')
          const minutes = session ? Math.floor((tick - +new Date(session.startedAt)) / 60000) : 0
          const amount = session ? Math.round((minutes / 60) * session.hourlyRate * 100) / 100 : 0
          return (
            <Card key={d.id} className={`card-pad ${session ? 'border-mint/30' : ''}`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-extrabold text-[15px]">{d.name}</div>
                  <div className="text-[11.5px] text-slate-400">
                    {zone(d)} · {money(d.hourlyRate, cur)}/ساعة
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {!session && (() => {
                    const last = allSessions
                      .filter((x) => x.deviceId === d.id && x.endedAt)
                      .slice()
                      .sort((a, b) => +new Date(b.endedAt!) - +new Date(a.endedAt!))[0]
                    const idleMin = last ? Math.floor((tick - +new Date(last.endedAt!)) / 60000) : null
                    if (idleMin === null || idleMin < 60) return null
                    return (
                      <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-gold-400/15 text-gold-200" title={tx('فاضي من فترة')}>
                        {tx('فاضي')} {Math.floor(idleMin / 60)}{tx('س')}
                      </span>
                    )
                  })()}
                  <Badge tone={session ? 'mint' : 'slate'}>{tx(session ? 'شغال' : 'فاضي')}</Badge>
                </div>
              </div>
              {session ? (
                <>
                  <div className="mt-3 flex items-end justify-between">
                    <div>
                      <div className="text-[26px] font-black text-mint tabular-nums">{elapsedLabel(tick - +new Date(session.startedAt))}</div>
                      <div className="text-[11.5px] text-slate-400">
                        {session.customerName || 'بدون اسم'} · من {fmtTime(session.startedAt)}
                      </div>
                      {minutes >= 120 && (
                        <div className="mt-1 text-[10.5px] px-1.5 py-0.5 rounded bg-coral/20 text-coral inline-block">
                          {tx('عدّى ساعتين')}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {tx('تكلفة الساعة الجاية (لو قعد ساعة كمان):')} {money(Math.round((minutes + 60) / 60 * session.hourlyRate * 100) / 100, cur)}
                        {minutes >= 120 ? ' · ' + tx('جلسة طويلة') : ''}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="text-[13px] font-bold text-gold-200">{money(amount, cur)}</div>
                      <div className="text-[10.5px] text-slate-500">{tx('حتى الآن')}</div>
                    </div>
                  </div>
                  <button
                    className="btn-gold w-full mt-3"
                    onClick={async () => {
                      const sale = endSession(session.id)
                      toast.push(sale ? tx('تم إنهاء الجلسة') + '— ' + tx('فاتورة') + '#' + (sale.number) + ' ' + tx('بمبلغ') + (money(sale.total, cur)) : 'تعذر')
                    }}
                  >
                    <Icon name="cash" size={16} /> {tx('إنهاء وتحصيل')}
                  </button>
                </>
              ) : (
                <button
                  className="btn-soft w-full mt-4"
                  onClick={async () => {
                    setStartFor(d)
                    setCustomerName('')
                  }}
                >
                  <Icon name="clock" size={16} /> {tx('بدء جلسة')}
                </button>
              )}
            </Card>
          )
        })}
        {devices.length === 0 && (
          <Card className="card-pad lg:col-span-3">
            <Empty text={tx('مفيش أجهزة — أضف جهاز عشان تبدأ جلسات')} icon="clock" />
          </Card>
        )}
      </div>

      <Card>
        <div className="p-3 border-b border-white/10 flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold">{tx('الجلسات المغلقة')}</span>
          <input
            type="month"
            dir="ltr"
            className="input w-auto"
            aria-label={tx('شهر')}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          <button
            className="btn-dark px-2.5 py-1 text-[11.5px]"
            onClick={async () => {
              const closed = sessions.filter((s) => s.status === 'closed')
              if (!closed.length) return toast.push(tx('مفيش جلسات مغلقة'), 'err')
              csvDownload('sessions.csv', [
                [tx('الجهاز'), tx('العميل'), tx('التاريخ'), tx('من'), tx('إلى'), tx('المدة بالدقايق'), tx('الإجمالي')],
                ...closed.map((s) => [
                  s.deviceName,
                  s.customerName || '',
                  fmtDate(s.startedAt),
                  fmtTime(s.startedAt),
                  s.endedAt ? fmtTime(s.endedAt) : '',
                  s.endedAt ? Math.max(0, Math.round((+new Date(s.endedAt) - +new Date(s.startedAt)) / 60000)) : '',
                  s.total || 0
                ])
              ])
            }}
          >
            <Icon name="download" size={13} /> CSV
          </button>
        </div>
        {sessions.filter((s) => s.status === 'closed').length === 0 ? (
          <Empty text={tx('مفيش جلسات مغلقة')} icon="file" />
        ) : (
          <div className="divide-y divide-white/5">
            {sessions
              .filter((s) => s.status === 'closed')
              .slice(0, 20)
              .map((s) => (
                <div key={s.id} className="p-2.5 grid grid-cols-2 sm:grid-cols-5 gap-1 items-center text-[12.5px]">
                  <span className="font-bold">{s.deviceName}</span>
                  <span className="text-slate-400 truncate">{s.customerName || '—'}</span>
                  <span className="text-slate-500 whitespace-nowrap">{fmtDate(s.startedAt)}</span>
                  <span className="text-slate-500 whitespace-nowrap tabular-nums">
                    {fmtTime(s.startedAt)} — {s.endedAt ? fmtTime(s.endedAt) : ''}
                    {s.endedAt ? ` · ${Math.max(0, Math.round((+new Date(s.endedAt) - +new Date(s.startedAt)) / 60000))} ${tx('دقيقة')}` : ''}
                  </span>
                  <span className="font-bold text-gold-200 sm:text-end">{money(s.total || 0, cur)}</span>
                </div>
              ))}
          </div>
        )}
      </Card>

      <Modal
        open={!!startFor}
        onClose={() => setStartFor(null)}
        title={tx('بدء جلسة') + '— ' + (startFor?.name || '')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setStartFor(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!startFor) return
                startSession(startFor.id, customerName)
                setStartFor(null)
                toast.push(tx('بدأت الجلسة'))
              }}
            >
              {tx('بدء')}
            </button>
          </>
        }
      >
        <Field label={tx('اسم العميل (اختياري)')}>
          <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={quick}
        onClose={() => setQuick(false)}
        title={tx('جلسة سريعة')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setQuick(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                const dev = devices.find((d) => d.id === quickDev) || devices.find((d) => !sessions.some((s) => s.deviceId === d.id && s.status === 'running'))
                if (!dev) return toast.push(tx('مفيش جهاز فاضي'), 'err')
                startSession(dev.id, quickName)
                setQuick(false)
                setQuickName('')
                toast.push(tx('بدأت الجلسة') + ' — ' + dev.name)
              }}
            >
              {tx('بدء')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('الجهاز')}>
            <select className="input" value={quickDev} onChange={(e) => setQuickDev(e.target.value)}>
              <option value="">{tx('أول جهاز فاضي')}</option>
              {devices.map((d) => {
                const busy = sessions.some((s) => s.deviceId === d.id && s.status === 'running')
                return (
                  <option key={d.id} value={d.id} disabled={busy}>
                    {d.name}{busy ? ` (${tx('مشغول')})` : ''}
                  </option>
                )
              })}
            </select>
          </Field>
          <Field label={tx('اسم العميل (اختياري)')}>
            <input className="input" value={quickName} onChange={(e) => setQuickName(e.target.value)} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={devOpen}
        onClose={() => setDevOpen(false)}
        title={tx('جهاز جديد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setDevOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!business || !devName.trim()) return toast.push(tx('اكتب اسم الجهاز'), 'err')
                insert('devices', { id: uid('d'), businessId: business.id, branchId: branch?.id, name: devName, zone: 'الصالة', hourlyRate: devRate, status: 'free' })
                setDevOpen(false)
                setDevName('')
                toast.push(tx('تم'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('الاسم')}>
            <input className="input" value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="PC-01" />
          </Field>
          <Field label={tx('سعر الساعة')}>
            <input className="input" type="number" dir="ltr" value={devRate} onChange={(e) => setDevRate(Number(e.target.value))} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
