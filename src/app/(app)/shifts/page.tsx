'use client'
/**
 * 465: شاشة الورديات — كانت مفقودة تمامًا (/shifts كان 404) والورديات بتتزامن
 * من غير أي واجهة. الوردية = عهدة نقدية: مين فتح، بكام، إيه المتوقع، إيه المعدود،
 * والفرق. كل فتح/إغلاق بيتسجل في سجل العمليات من الستور.
 */
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { Badge, Card, Empty, Field, useToast } from '@/components/ui'
import { fmtDateTime, money } from '@/lib/utils'
import { expectedCashOf } from '@/lib/metrics'
import { useT } from '@/i18n/useT'
import type { Shift } from '@/lib/types'

export default function ShiftsPage() {
  const { tx } = useT()
  const { data, business, branch, can, user, openShift, closeShift, currentShift } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const live = currentShift()
  const [openCash, setOpenCash] = useState('')
  const [closeCash, setCloseCash] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const shifts = useMemo(() => {
    const list = (data.shifts || []).filter((s) => !business || s.businessId === business.id)
    const scoped = branch ? list.filter((s) => !s.branchId || s.branchId === branch.id) : list
    return scoped.slice().sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1))
  }, [data.shifts, business, branch])

  const expected = live ? expectedCashOf(live, data.sales) : 0
  const diff = live && closeCash !== '' ? Math.round((Number(closeCash) - expected) * 100) / 100 : 0

  const open = () => {
    if (!can('pos')) return toast.push(tx('مش مسموح لك بفتح وردية'), 'err')
    const cash = Number(openCash)
    if (!Number.isFinite(cash) || cash < 0) return toast.push(tx('اكتب نقدية بداية صحيحة'), 'err')
    setBusy(true)
    try {
      openShift(cash, note.trim() || undefined)
      setOpenCash('')
      setNote('')
      toast.push(tx('الوردية اتفتحت') + ' — ' + money(cash, cur))
    } finally {
      setBusy(false)
    }
  }

  // 470: وردية مش بتاعة اللي واقف = للقراءة بس. الكاشير ميقفلهاش.
  const mine =
    !!live &&
    (!live.staffId || live.staffId === user?.id || !!user?.isPlatformOwner || user?.role === 'owner' || user?.role === 'manager')

  const close = () => {
    if (!live) return
    if (!mine) return toast.push(tx('الوردية دي مفتوحة على اسم موظف تاني — مالهاش تقفيل من حسابك'), 'err')
    // 502: `Number('')` = 0، فالشرط القديم كان بيعدّي حقل فاضي كأنه «صفر كاش»
    // والتقرير يطلع بفرق درج بالسالب. الحقل الفاضي = مفيش تقفيل.
    if (String(closeCash).trim() === '') return toast.push(tx('اكتب النقدية المعدودة — مفيش تقفيل من غير عدد كاش'), 'err')
    const cash = Number(closeCash)
    if (!Number.isFinite(cash) || cash < 0) return toast.push(tx('اكتب النقدية المعدودة'), 'err')
    setBusy(true)
    try {
      closeShift(cash, note.trim() || undefined)
      setCloseCash('')
      setNote('')
      toast.push(tx('الوردية اتقفلت') + ' — ' + tx('الفرق') + ' ' + money(diff, cur))
    } catch (e) {
      // 476: الرفض بيتقال — قبل كده كان استثناء بيضيع في السكوت
      toast.push(String((e as Error)?.message || tx('مش قادر أقفل الوردية')), 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-[20px] font-black">{tx('الورديات')}</h1>
        {live ? <Badge tone="gold">{tx('وردية مفتوحة')}</Badge> : <Badge tone="slate">{tx('مفيش وردية مفتوحة')}</Badge>}
      </div>

      <Card className="p-4 space-y-3">
        {live ? (
          <>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <div className="text-[11.5px] text-slate-400">{tx('فتحها')}</div>
                <div className="font-bold text-[13px]">{live.staffName}</div>
                <div className="text-[11.5px] text-slate-500">{fmtDateTime(live.openedAt)}</div>
              </div>
              <div>
                <div className="text-[11.5px] text-slate-400">{tx('نقدية البداية')}</div>
                <div className="font-bold tabular-nums">{money(Number(live.openingCash) || 0, cur)}</div>
              </div>
              <div>
                <div className="text-[11.5px] text-slate-400">{tx('المتوقع في الدرج')}</div>
                <div className="font-bold tabular-nums">{money(expected, cur)}</div>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <Field label={tx('النقدية المعدودة')}>
                <input
                  className="input tabular-nums"
                  dir="ltr"
                  inputMode="decimal"
                  value={closeCash}
                  onChange={(e) => setCloseCash(e.target.value.replace(/[^0-9.-]/g, ''))}
                />
              </Field>
              <Field label={tx('ملاحظة (اختياري)')}>
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <div className="text-[13px] font-bold">
                {closeCash !== '' ? (
                  <span className={diff === 0 ? 'text-emerald-400' : diff > 0 ? 'text-amber-400' : 'text-coral'}>
                    {tx('الفرق')} {money(diff, cur)}
                  </span>
                ) : null}
              </div>
            </div>
            {mine ? (
              <button className="btn-dark" onClick={close} disabled={busy}>
                {tx('إغلاق الوردية')}
              </button>
            ) : (
              <div className="text-[12px] text-amber-300">
                {tx('الوردية دي مفتوحة على اسم')} {live.staffName || live.staffId} — {tx('للقراءة بس، مالهاش تقفيل من حسابك')}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="text-[12.5px] text-slate-400">
              {tx('مفيش وردية مفتوحة — افتح وردية عشان العهدة النقدية تتسجل على اسمك.')}
            </div>
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <Field label={tx('نقدية البداية')}>
                <input
                  className="input tabular-nums"
                  dir="ltr"
                  inputMode="decimal"
                  value={openCash}
                  onChange={(e) => setOpenCash(e.target.value.replace(/[^0-9.-]/g, ''))}
                />
              </Field>
              <Field label={tx('ملاحظة (اختياري)')}>
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <button className="btn-gold" onClick={open} disabled={busy || openCash.trim() === ''}>
                {tx('فتح وردية')}
              </button>
            </div>
          </>
        )}
      </Card>

      <Card className="p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/5 font-bold text-[13px]">{tx('الورديات السابقة')}</div>
        {shifts.length === 0 ? (
          <Empty text={tx('مفيش ورديات')} icon="clock" />
        ) : (
          <div className="divide-y divide-white/5">
            {shifts.map((s: Shift) => (
              <div key={s.id} className="px-4 py-3 flex items-center gap-3 flex-wrap text-[12.5px]">
                <Badge tone={s.status === 'open' ? 'gold' : 'slate'}>{s.status === 'open' ? tx('مفتوحة') : tx('مقفولة')}</Badge>
                <div className="font-bold">{s.staffName}</div>
                <div className="text-slate-400">{fmtDateTime(s.openedAt)}</div>
                {s.closedAt ? <div className="text-slate-400">→ {fmtDateTime(s.closedAt)}</div> : null}
                <div className="text-slate-300">
                  {tx('بداية')} {money(Number(s.openingCash) || 0, cur)}
                </div>
                {s.status === 'closed' ? (
                  <>
                    <div className="text-slate-300">
                      {tx('متوقع')} {money(Number(s.expectedCash) || 0, cur)}
                    </div>
                    <div className="text-slate-300">
                      {tx('معدود')} {money(Number(s.closingCash) || 0, cur)}
                    </div>
                    <div className={(Number(s.difference) || 0) === 0 ? 'text-emerald-400' : 'text-coral'}>
                      {tx('فرق')} {money(Number(s.difference) || 0, cur)}
                    </div>
                  </>
                ) : null}
                {s.note ? <div className="text-slate-500">· {s.note}</div> : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
