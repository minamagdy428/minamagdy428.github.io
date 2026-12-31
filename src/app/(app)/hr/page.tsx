'use client'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, SectionTitle, Stat, Field, Badge, useToast } from '@/components/ui'
import { money } from '@/lib/utils'
import { uid } from '@/lib/utils'

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

export default function HRPage() {
  const { tx } = useT()
  const { data, business, insert, update, can } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [month, setMonth] = useState(monthKey())
  const [advForm, setAdvForm] = useState({ userId: '', amount: '', note: '' })
  const [advErr, setAdvErr] = useState('')
  const [extra, setExtra] = useState<Record<string, { allowances: string; deductions: string }>>({})

  const staff = useMemo(
    () => data.users.filter((u) => u.businessIds?.includes(business?.id || '') && !u.isPlatformOwner && u.active),
    [data.users, business]
  )
  const payroll = useMemo(
    () => (data.payroll || []).filter((p) => p.businessId === business?.id && p.month === month),
    [data.payroll, business, month]
  )
  const advances = useMemo(() => (data.advances || []).filter((a) => a.businessId === business?.id), [data.advances, business])
  const attendance = useMemo(
    () => (data.attendance || []).filter((a) => a.businessId === business?.id && a.date.startsWith(month)),
    [data.attendance, business, month]
  )

  if (!business || !can('reports')) return null

  const openAdvance = (userId: string) =>
    Math.round(
      advances.filter((a) => a.userId === userId).reduce((s, a) => s + Math.max(0, a.amount - a.deducted), 0) * 100
    ) / 100
  const overtimeHours = (userId: string) =>
    Math.round(attendance.filter((a) => a.userId === userId).reduce((s, a) => s + (a.overtimeMinutes || 0), 0) / 60 * 10) / 10

  const lineFor = (userId: string) => payroll.find((p) => p.userId === userId)
  const draft = (userId: string) => {
    const u = staff.find((x) => x.id === userId)
    const basic = Number(u?.salary || 0)
    const ot = overtimeHours(userId)
    const overtime = Math.round((basic / 240) * ot * 100) / 100
    const e = extra[userId] || { allowances: '', deductions: '' }
    const allowances = Number(e.allowances || 0)
    const deductions = Number(e.deductions || 0)
    const advanceDeduction = Math.min(openAdvance(userId), Math.max(0, basic + allowances + overtime - deductions))
    const net = Math.round((basic + allowances + overtime - deductions - advanceDeduction) * 100) / 100
    return { basic, overtime, ot, allowances, deductions, advanceDeduction, net }
  }

  const saveLine = (userId: string, paid: boolean) => {
    const d = draft(userId)
    const existing = lineFor(userId)
    const branchId = data.branches.find((b) => b.businessId === business.id)?.id || ''
    const row = {
      id: existing?.id || uid('pay'),
      businessId: business.id,
      branchId: existing?.branchId || branchId,
      userId,
      month,
      basic: d.basic,
      allowances: d.allowances,
      overtime: d.overtime,
      deductions: d.deductions,
      advanceDeduction: d.advanceDeduction,
      net: d.net,
      status: (paid ? 'paid' : 'draft') as 'paid' | 'draft',
      createdAt: existing?.createdAt || new Date().toISOString()
    }
    if (existing) update('payroll', existing.id, row)
    else insert('payroll', row)
  }

  const addAdvance = () => {
    const amount = Number(advForm.amount)
    if (!advForm.userId) {
      setAdvErr(tx('اختار الموظف'))
      toast.push(tx('اختار الموظف'), 'err')
      return
    }
    if (!(amount > 0)) {
      setAdvErr(tx('المبلغ لازم يكون أكبر من صفر'))
      toast.push(tx('المبلغ لازم يكون أكبر من صفر'), 'err')
      return
    }
    setAdvErr('')
    insert('advances', {
      id: uid('adv'),
      businessId: business.id,
      userId: advForm.userId,
      amount,
      date: new Date().toISOString().slice(0, 10),
      deducted: 0,
      note: advForm.note
    } as never)
    setAdvForm({ userId: '', amount: '', note: '' })
  }

  const totals = staff.reduce(
    (a, u) => {
      const d = draft(u.id)
      a.basic += d.basic
      a.net += d.net
      return a
    },
    { basic: 0, net: 0 }
  )

  return (
    <div className="space-y-3 max-w-[1100px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('الموارد البشرية')}</h1>
        <p className="text-[12.5px] text-slate-400">
          {tx('مرتبات الشهر بتتحسب من الراتب الأساسي + الإضافي من الحضور − الخصومات والسلف، وبتروح للمحاسبي كقيد مرتبات.')}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={tx('الموظفين')} value={String(staff.length)} sub={tx('نشطين')} icon="users" tone="sky" />
        <Stat label={tx('إجمالي الأساسي')} value={money(totals.basic, cur)} sub={tx('شهري')} icon="cash" tone="gold" />
        <Stat label={tx('صافي المستحق')} value={money(totals.net, cur)} sub={month} icon="file" tone="mint" />
        <Stat label={tx('سلف مفتوحة')} value={money(staff.reduce((a, u) => a + openAdvance(u.id), 0), cur)} sub={tx('لسه ما اتخصمتش')} icon="tag" tone="coral" />
      </div>

      <Card className="card-pad">
        <SectionTitle
          title={tx('كشف المرتبات')}
          hint={tx('حدد الشهر واكتب الأساسي لكل موظف')}
          action={
            <input type="month" className="input !w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
          }
        />
        <div className="mt-2 space-y-2">
          {staff.map((u) => {
            const d = draft(u.id)
            const line = lineFor(u.id)
            return (
              <div key={u.id} className="rounded-xl border border-white/10 bg-ink-850/60 p-2.5 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <b className="text-[13px]">{u.name}</b>
                  <span className="text-[11px] text-slate-500">{u.role}</span>
                  {line && <Badge tone={line.status === 'paid' ? 'mint' : 'gold'}>{line.status === 'paid' ? tx('مدفوع') : tx('مسودة')}</Badge>}
                  <span className="ms-auto text-[12.5px] font-bold tabular-nums">{money(d.net, cur)}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <Field label={tx('الأساسي')}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={String(u.salary ?? '')}
                      onChange={(e) => update('users', u.id, { salary: Math.max(0, Number(e.target.value) || 0) } as never)}
                    />
                  </Field>
                  <Field label={tx('بدلات')}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={extra[u.id]?.allowances ?? String(line?.allowances || '')}
                      onChange={(e) => setExtra({ ...extra, [u.id]: { allowances: e.target.value, deductions: extra[u.id]?.deductions || '' } })}
                    />
                  </Field>
                  <Field label={tx('خصومات')}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={extra[u.id]?.deductions ?? String(line?.deductions || '')}
                      onChange={(e) => setExtra({ ...extra, [u.id]: { allowances: extra[u.id]?.allowances || '', deductions: e.target.value } })}
                    />
                  </Field>
                  <Field label={tx('إضافي')} hint={`${d.ot} ${tx('ساعة')}`}>
                    <input className="input" value={d.overtime.toFixed(2)} readOnly />
                  </Field>
                  <Field label={tx('خصم سلف')} hint={money(openAdvance(u.id), cur)}>
                    <input className="input" value={d.advanceDeduction.toFixed(2)} readOnly />
                  </Field>
                </div>
                <div className="flex gap-1.5">
                  <button className="btn-dark" onClick={() => saveLine(u.id, false)}>
                    {tx('احفظ مسودة')}
                  </button>
                  <button className="btn-gold" onClick={() => saveLine(u.id, true)}>
                    {tx('احفظ كمدفوع')}
                  </button>
                </div>
              </div>
            )
          })}
          {!staff.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('مفيش موظفين')}</div>}
        </div>
      </Card>

      <Card className="card-pad">
        <SectionTitle title={tx('السلف')} hint={tx('بتتخصم أوتوماتيك من المرتب')} />
        <div className="grid sm:grid-cols-4 gap-2 mt-2 items-end">
          <Field label={tx('الموظف')}>
            <select
              className={`input ${advErr && !advForm.userId ? 'border-coral/60' : ''}`}
              value={advForm.userId}
              onChange={(e) => {
                setAdvForm({ ...advForm, userId: e.target.value })
                if (!e.target.value) return
                setAdvErr('')
              }}
            >
              <option value="">—</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('المبلغ')}>
            <input
              className={`input ${advErr ? 'border-coral/60' : ''}`}
              inputMode="decimal"
              value={advForm.amount}
              onChange={(e) => {
                setAdvForm({ ...advForm, amount: e.target.value })
                if (advErr) setAdvErr('')
              }}
            />
            {advErr ? <div className="text-[11.5px] text-coral font-bold mt-1">{advErr}</div> : null}
          </Field>
          <Field label={tx('ملاحظة')}>
            <input className="input" value={advForm.note} onChange={(e) => setAdvForm({ ...advForm, note: e.target.value })} />
          </Field>
          <button className="btn-gold" onClick={addAdvance}>
            {tx('سجّل سلفة')}
          </button>
        </div>
        <div className="mt-2 space-y-1">
          {advances.slice(0, 20).map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-[12px] border-b border-white/5 py-1">
              <span className="flex-1 truncate">{staff.find((u) => u.id === a.userId)?.name || a.userId}</span>
              <span className="text-slate-500" dir="ltr">{a.date}</span>
              <span className="tabular-nums">{money(a.amount, cur)}</span>
              <Badge tone={a.deducted >= a.amount ? 'mint' : 'gold'}>{a.deducted >= a.amount ? tx('اتخصمت') : money(a.amount - a.deducted, cur)}</Badge>
            </div>
          ))}
          {!advances.length && <div className="text-[12.5px] text-slate-500 py-4 text-center">{tx('مفيش سلف')}</div>}
        </div>
      </Card>
    </div>
  )
}
