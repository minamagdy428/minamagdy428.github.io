'use client'
import { useEffect, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, Empty, SectionTitle } from '@/components/ui'
import { Icon } from '@/components/icons'
import { csvDownload, dateKeyIn } from '@/lib/utils'
import { fetchAuditRows, fetchAuditWho, getCloudCfg } from '@/lib/sync'
import { printReport } from '@/lib/print'

type Entry = { at: string; who: string; action: string; target: string; extra?: string }
// 417: التاريخ بيتعرض يوم/شهر/سنة مهما كان لوكيل المتصفح
const fmtDate = (v: string) => v.split('-').reverse().join('/')

export default function AuditPage() {
  const { tx } = useT()
  const { user, can, data, business } = useApp()
  // 429: «النهاردة» بتوقيت النشاط — الجهاز ممكن يكون UTC والسجل مختوم بتوقيت المحل
  const tz = (business as { timezone?: string } | undefined)?.timezone
  const todayKey = dateKeyIn(new Date(), tz)
  const [list, setList] = useState<Entry[]>([])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [who, setWho] = useState('all')
  // 410: السجل من السيرفر (الجهاز مالوش غير آخر 300 سطر)
  const [serverRows, setServerRows] = useState<Entry[]>([])
  const [offset, setOffset] = useState(0)
  const [more, setMore] = useState(false)
  const [source, setSource] = useState<'server' | 'local'>('local')
  const [loading, setLoading] = useState(false)
  const [whoList, setWhoList] = useState<string[]>([])

  // 384: السجل إداري — نفس منطق /settings: الصلاحية بتتفحص على الشاشة نفسها،
  // مش على ظهور اللينك في القائمة
  if (!can('settings')) {
    return (
      <div className="max-w-[560px] mx-auto card card-pad text-center space-y-2">
        <div className="text-[15px] font-black">{tx('سجل العمليات مش من صلاحياتك')}</div>
        <p className="text-[12.5px] text-slate-400">{tx('كلّم صاحب النشاط لو محتاج تشوف السجل.')}</p>
        <a className="btn-dark justify-center" href="/dashboard">
          {tx('رجوع للوحة التحكم')}
        </a>
      </div>
    )
  }

  const loadServer = async (reset = false) => {
    const key = business?.accountNumber || ''
    if (!getCloudCfg() || !key) return
    setLoading(true)
    try {
      const r = await fetchAuditRows(key, {
        limit: 50,
        offset: reset ? 0 : offset,
        from: from ? new Date(from + 'T00:00:00').toISOString() : undefined,
        to: to ? new Date(to + 'T23:59:59').toISOString() : undefined,
        who
      })
      setServerRows((prev) => (reset ? r.rows : [...prev, ...r.rows]))
      setOffset((reset ? 0 : offset) + r.rows.length)
      setMore(r.more)
      setSource('server')
    } catch {
      setSource('local')
    }
    setLoading(false)
  }

  useEffect(() => {
    const key = business?.accountNumber || ''
    if (key) fetchAuditWho(key).then(setWhoList).catch(() => setWhoList([]))
  }, [business?.accountNumber])

  useEffect(() => {
    loadServer(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.accountNumber, from, to, who])

  useEffect(() => {
    const read = () => {
      let local: Entry[] = []
      try {
        const raw = localStorage.getItem('mkp-audit')
        local = raw ? (JSON.parse(raw) as Entry[]) : []
      } catch {
        local = []
      }
      // 349: السجل المتزامن (من كل الأجهزة) + أي صفوف محلية قديمة
      const synced: Entry[] = (data.auditLog || [])
        .filter((r) => !business || r.businessId === business.id)
        .map((r) => ({ at: r.at, who: r.who, action: r.action, target: r.target, extra: r.extra }))
      const seen = new Set(synced.map((e) => e.at + '|' + e.action + '|' + e.target))
      const base = serverRows.length ? serverRows : synced
      const merged = [...base, ...local.filter((e) => !seen.has(e.at + '|' + e.action + '|' + e.target))]
      merged.sort((a, b) => (a.at < b.at ? 1 : -1))
      setList(merged)
    }
    read()
    const t = setInterval(read, 3000)
    return () => clearInterval(t)
  }, [data.auditLog, business, serverRows])

  if (!user?.isPlatformOwner && !can('staff' as never)) {
    return (
      <Card className="card-pad max-w-[600px]">
        <div className="text-[16px] font-black text-coral">{tx('مش مسموح بالدخول')}</div>
        <p className="text-[12.5px] text-slate-400 mt-2">{tx('سجل العمليات متاح للمالك والمدير بس.')}</p>
      </Card>
    )
  }

  const kinds = Array.from(new Set(list.map((e) => e.action)))
  const filtered = list
    .filter((e) => !q || e.action.includes(q) || e.target.includes(q) || e.who.includes(q))
    .filter((e) => kind === 'all' || e.action === kind)
    .filter((e) => who === 'all' || e.who === who)
    .filter((e) => {
      // 415: اليوم بيتقارن بالتوقيت المحلي — الصف 31/12 22:47 UTC هو 01/01 محليًا
      const day = dateKeyIn(new Date(e.at), tz)
      if (from && day < from) return false
      if (to && day > to) return false
      return true
    })

  return (
    <div className="space-y-3 max-w-[1000px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('سجل العمليات')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {source === 'server'
              ? tx('السجل من السيرفر — كل الأجهزة')
              : tx('السجل محلي (أوفلاين) — آخر 300 عملية')}
            {' · '}
            {from || to
              ? `${tx('في الفترة:')} ${filtered.length}`
              : `${tx('النهاردة:')} ${list.filter((e) => dateKeyIn(new Date(e.at), tz) === todayKey).length}`}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-stretch lg:items-center gap-2">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full lg:w-[220px]" placeholder={tx('بحث في السجل')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button
            className={`chip ${from && from === to && from === todayKey ? 'chip-on' : ''}`}
            onClick={() => {
              const today = todayKey
              if (from === today && to === today) {
                setFrom('')
                setTo('')
              } else {
                setFrom(today)
                setTo(today)
              }
            }}
          >
            {tx('النهاردة')}
          </button>
          <label className="min-w-0">
            <span className="text-[10.5px] text-slate-500">{tx('من تاريخ')}</span>
            <input type="date" dir="ltr" lang="en-GB" className="input w-full" aria-label={tx('من تاريخ')} value={from} onChange={(e) => setFrom(e.target.value)} />
            {from ? <span className="text-[10.5px] text-slate-400" dir="ltr">{fmtDate(from)}</span> : null}
          </label>
          <label className="min-w-0">
            <span className="text-[10.5px] text-slate-500">{tx('إلى تاريخ')}</span>
            <input type="date" dir="ltr" lang="en-GB" className="input w-full" aria-label={tx('إلى تاريخ')} value={to} onChange={(e) => setTo(e.target.value)} />
            {to ? <span className="text-[10.5px] text-slate-400" dir="ltr">{fmtDate(to)}</span> : null}
          </label>
          <select className="input w-full lg:w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label={tx('المستخدم')}>
            <option value="all">{tx('كل المستخدمين')}</option>
            {(whoList.length ? whoList : Array.from(new Set(list.map((e) => e.who))).filter(Boolean)).map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
          <select className="input w-full lg:w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">{tx('كل العمليات')}</option>
            {kinds.map((k) => (
              <option key={k} value={k}>{tx(k)}</option>
            ))}
          </select>
          <button className="btn-dark justify-center" onClick={printReport} title={tx('طباعة')}>
            <Icon name="printer" size={15} /> {tx('طباعة')}
          </button>
          <button
            className="btn-dark"
            onClick={() => {
              if (!filtered.length) return
              csvDownload('audit.csv', [
                [tx('الوقت'), tx('العملية'), tx('التفاصيل'), tx('ملاحظة'), tx('المستخدم')],
                ...filtered.map((e) => [new Date(e.at).toISOString(), e.action, e.target, e.extra || '', e.who])
              ])
            }}
          >
            <Icon name="download" size={15} /> CSV
          </button>
        </div>
      </div>

      {filtered.length > 0 && (
        <Card className="card-pad">
          <SectionTitle title={tx('إجمالي حسب النوع')} hint={`${filtered.length} ${tx('عملية')}`} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {Object.entries(
              filtered.reduce((acc: Record<string, number>, e) => {
                acc[e.action] = (acc[e.action] || 0) + 1
                return acc
              }, {})
            )
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => (
                <button
                  key={k}
                  className={`chip ${kind === k ? 'chip-on' : ''}`}
                  onClick={() => setKind(kind === k ? 'all' : k)}
                  title={tx('دوس للفلترة على النوع ده')}
                >
                  {tx(k)} <b className="text-gold-200">{n}</b>
                </button>
              ))}
          </div>
        </Card>
      )}

      {source === 'server' && more && (
        <div className="flex justify-center">
          <button className="btn-dark" disabled={loading} onClick={() => loadServer(false)}>
            {loading ? tx('بيجيب...') : tx('المزيد من السجل')}
          </button>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(
            filtered.reduce((acc: Record<string, number>, e) => {
              const day = e.at.slice(0, 10)
              acc[day] = (acc[day] || 0) + 1
              return acc
            }, {})
          )
            .sort((a, b) => (a[0] < b[0] ? 1 : -1))
            .slice(0, 7)
            .map(([day, n]) => (
              <span key={day} className="chip">
                {day} <b className="text-gold-200">{n}</b>
              </span>
            ))}
        </div>
      )}

      <Card>
        <div className="p-3">
          <SectionTitle title={tx('آخر العمليات')} hint={`${filtered.length}`} />
        </div>
        {filtered.length === 0 ? (
          <Empty text={tx('مفيش عمليات مسجلة')} icon="file" />
        ) : (
          <div className="divide-y divide-white/5">
            {filtered.map((e, i) => (
              <div key={`${e.at}-${i}`} className="p-3 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="text-slate-500" dir="ltr">{new Date(e.at).toLocaleString('en-GB')}</span>
                <span className="font-bold text-slate-200">{tx(e.action)}</span>
                <span className="text-slate-400" dir="auto">{e.target}</span>
                {e.extra && <span className="text-slate-500">— {e.extra}</span>}
                <span className="ms-auto text-[11px] text-slate-500">{e.who}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
