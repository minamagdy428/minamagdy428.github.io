'use client'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, SectionTitle, Tabs, useToast } from '@/components/ui'
import { approvalSteps, chainIssues, chainOf } from '@/lib/chain'
import { grantsOf } from '@/lib/access'
import { applyDecision, decisionFor } from '@/lib/reports'
import { safePrompt } from '@/lib/confirm'
import type { Report } from '@/lib/types'

const ROLE_LABEL: Record<string, string> = { owner: 'مالك', manager: 'مدير', accountant: 'محاسب', cashier: 'كاشير', staff: 'موظف' }

export default function ChainPage() {
  const { tx } = useT()
  const { data, business, branches, can, user, update } = useApp()
  const toast = useToast()
  const [tab, setTab] = useState<'approvals' | 'done' | 'chain'>('approvals')

  const users = useMemo(
    () => data.users.filter((u) => u.businessIds.includes(business?.id || '') && !u.isPlatformOwner),
    [data.users, business?.id]
  )
  const issues = useMemo(() => chainIssues(users), [users])
  const noManager = users.filter((u) => u.role !== 'owner' && !u.reportsTo)
  const branchNames = (u: (typeof users)[number]) => {
    const ids = u.branchIds || []
    if (!ids.length) return tx('كل الفروع')
    if (ids.length >= branches.length && branches.length > 0) return tx('كل الفروع')
    return branches
      .filter((b) => ids.includes(b.id))
      .map((b) => b.name)
      .join(' · ')
  }
  /** كل فرع لازم يبقى فيه مدير واحد على الأقل مربوط بيه */
  const branchesWithoutManager = branches.filter(
    (b) => !users.some((u) => u.role === 'manager' && grantsOf(u).some((g) => g.branchId === 'all' || g.branchId === b.id))
  )

  /* ---------- التقارير والاعتماد ---------- */
  const reports = useMemo(
    () => (data.reports || []).filter((r) => r.businessId === (business?.id || '')),
    [data.reports, business?.id]
  )
  const daysWaiting = (r: Report) => Math.max(0, Math.floor((Date.now() - +new Date(r.submittedAt)) / 86400000))
  const branchOf = (id: string) => branches.find((b) => b.id === id)?.name || tx('فرع محذوف')
  const nameOf = (id?: string) => users.find((u) => u.id === id)?.name || data.users.find((u) => u.id === id)?.name || '—'
  const KIND: Record<Report['kind'], string> = {
    'shift-close': 'تقفيل وردية',
    daily: 'ملخص يومي',
    monthly: 'ملخص شهري',
    purchase: 'أمر شراء'
  }
  const STATUS: Record<Report['status'], string> = {
    pending: 'مستني اعتماد',
    approved: 'معتمد',
    returned: 'مرجوع',
    closed: 'مقفول',
    canceled: 'ملغي'
  }
  const mine = user ? reports.filter((r) => r.step === user.id && r.status === 'pending') : []
  const submitted = user ? reports.filter((r) => r.submittedBy === user.id && r.status !== 'closed') : []
  const done = reports.filter((r) => r.status === 'closed' || r.status === 'approved')
  const canDecide = (r: Report) => (user ? decisionFor(r, user, data.users) : null)
  const approve = (r: Report) => {
    if (!user) return
    const action = decisionFor(r, user, data.users)
    if (!action) return
    update('reports', r.id, applyDecision(r, user, data.users, action) as never)
    toast.push(tx(action === 'self-approve' ? 'اتعتمد (اعتماد ذاتي) ✓' : 'اتعتمد ✓'))
  }
  const sendBack = async (r: Report) => {
    if (!user) return
    // 516: النافذة كانت بتقفل على ملاحظة فاضية — بنسأل تاني لحد ما يكتب سبب
    // أو يلغي، والنافذة بترجع بقيمة السبب اللي كتبه.
    let note: string | null = null
    for (let tries = 0; tries < 5; tries++) {
      // eslint-disable-next-line no-await-in-loop
      note = await safePrompt(tx('اكتب سبب الرجوع — إلزامي'), { ok: tx('رجّعه'), value: note || '' })
      if (note === null) return
      if (note.trim()) break
      toast.push(tx('الملاحظة إلزامية للرجوع'), 'err')
      note = ''
    }
    if (!note || !note.trim()) return
    update('reports', r.id, applyDecision(r, user, data.users, 'return', note.trim()) as never)
    toast.push(tx('التقرير رجع لصاحبه بملاحظتك'))
  }
  const trailText = (r: Report) =>
    r.trail
      .map((t) => {
        const who = t.action === 'self-approve' ? tx('اعتماد ذاتي') : nameOf(t.userId)
        const what = t.action === 'submit' ? tx('قدّم') : t.action === 'return' ? tx('رجّع') : tx('اعتمد')
        return `${who} ${what}`
      })
      .join(' ← ')

  const reportCard = (title: string, list: Report[], empty: string, actions: boolean) => (
    <Card>
      <SectionTitle title={title} hint={list.length ? `${list.length}` : undefined} />
      {!list.length ? (
        <Empty text={empty} />
      ) : (
        <div className="space-y-2 mt-2">
          {list.map((r) => {
            const action = canDecide(r)
            return (
              <div key={r.id} className="rounded-xl bg-white/5 p-2.5 text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={r.status === 'returned' ? 'coral' : r.status === 'pending' ? 'gold' : 'mint'}>{tx(KIND[r.kind] || r.kind)}</Badge>
                  <span className="font-bold">{branchOf(r.branchId)}</span>
                  <span className="text-slate-400">
                    {new Date(r.periodFrom).toLocaleDateString('en-GB')} · {new Date(r.submittedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="text-slate-400">{tx(STATUS[r.status] || r.status)}</span>
                  {r.status === 'pending' && <span className="text-gold-200">{tx('مستني من')} {daysWaiting(r)} {tx('يوم')}</span>}
                </div>
                <div className="text-slate-300 mt-1">
                  {tx('مبيعات')} {r.totals.sales} · {tx('كاش')} {r.totals.cash} · {tx('شبكة')} {r.totals.card} · {tx('مرتجعات')} {r.totals.refunds} · {tx('فرق الدرج')} {r.totals.difference}
                </div>
                <div className="text-slate-500 mt-1">{tx('الحركة:')} {trailText(r)}</div>
                {actions && action && (
                  <div className="flex gap-1.5 mt-1.5">
                    <button className="btn-gold py-1 px-2.5 text-[11.5px]" onClick={() => approve(r)}>
                      {action === 'self-approve' ? tx('اعتماد ذاتي') : tx('اعتمد')}
                    </button>
                    <button className="chip" onClick={() => void sendBack(r)}>{tx('رجّع')}</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )

  // السلسلة نفسها للمديرين والمالك؛ أما الاعتماد فبيشوفه أي حد ليه تقرير (حتى الكاشير
  // اللي قدّم تقرير ورديته) — عشان يعرف تقريره واقف فين.
  const canSeeChain = can('staff') || can('reports')
  if (!canSeeChain && !mine.length && !submitted.length) {
    return <Empty text={tx('مفيش تقارير عليك ولا حاجة مستنية منك')} icon="users" />
  }

  return (
    <div className="space-y-3 max-w-[1100px]">
      <Tabs
        tabs={
          canSeeChain
            ? [
                { key: 'approvals', label: tx('الاعتماد'), badge: mine.length },
                { key: 'done', label: tx('تم'), badge: done.length },
                { key: 'chain', label: tx('السلسلة') }
              ]
            : [
                { key: 'approvals', label: tx('تقاريري'), badge: mine.length },
                { key: 'done', label: tx('تم'), badge: done.length }
              ]
        }
        value={tab}
        onChange={(k) => setTab(k as 'approvals' | 'done' | 'chain')}
      />
      {tab === 'approvals' && (
        <div className="space-y-3">
          {reportCard(tx('مستني عندي'), mine, tx('مفيش تقارير مستنية عندك'), true)}
          {reportCard(tx('اللي قدمته'), submitted, tx('مفيش تقارير قدمتها'), false)}

        </div>
      )}
      {tab === 'done' && (
        <div className="space-y-3">
          {reportCard(tx('تم — معتمد ومقفول') + (done.length ? ` (${done.length})` : ''), done, tx('لسه مفيش تقارير مكتملة'), false)}
        </div>
      )}
      {tab === 'chain' && canSeeChain && (
        <>
      <Card>
        <SectionTitle
          title={tx('سلسلة التقارير')}
          hint={tx('مين بيرفع لمين: مدير الفرع → مدير أعلى → محاسب → المالك')}
        />
        <div className="grid sm:grid-cols-3 gap-2 mt-2">
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[11.5px] text-slate-400">{tx('مستخدمين')}</div>
            <div className="text-[18px] font-black">{users.length}</div>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[11.5px] text-slate-400">{tx('من غير مدير')}</div>
            <div className="text-[18px] font-black">{noManager.length}</div>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[11.5px] text-slate-400">{tx('مشاكل في السلسلة')}</div>
            <div className="text-[18px] font-black">{issues.length}</div>
          </div>
        </div>
        {issues.length > 0 && (
          <div className="mt-2 rounded-xl border border-coral/40 bg-coral/10 p-2.5 text-[12px] text-coral">
            {issues.map((i) => (
              <div key={i.id + i.kind}>· {tx(i.text)}</div>
            ))}
          </div>
        )}
        {branchesWithoutManager.length > 0 && (
          <div className="mt-2 rounded-xl border border-gold-400/40 bg-gold-400/10 p-2.5 text-[12px] text-gold-100">
            {tx('فروع من غير مدير')}: {branchesWithoutManager.map((b) => b.name).join(' · ')}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title={tx('كل مستخدم وطريقه للمالك')} hint={tx('الاعتماد بيمشي من تحت لفوق لحد المالك')} />
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-slate-400 text-right">
                <th className="p-2">{tx('الاسم')}</th>
                <th className="p-2">{tx('الدور')}</th>
                <th className="p-2">{tx('الفروع')}</th>
                <th className="p-2">{tx('بيرفع لـ')}</th>
                <th className="p-2">{tx('السلسلة')}</th>
                <th className="p-2">{tx('الاعتماد')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const chain = chainOf(users, u.id)
                const steps = approvalSteps(users, u.id)
                const manager = chain[1]
                return (
                  <tr key={u.id} className="border-t border-white/5">
                    <td className="p-2 font-bold">{u.name}</td>
                    <td className="p-2">
                      <Badge tone={u.role === 'owner' ? 'gold' : u.role === 'manager' ? 'sky' : 'slate'}>
                        {tx(ROLE_LABEL[u.role] || u.role)}
                      </Badge>
                    </td>
                    <td className="p-2 text-slate-300">{branchNames(u)}</td>
                    <td className="p-2">{manager ? manager.name : <span className="text-coral">{tx('مفيش')}</span>}</td>
                    <td className="p-2 text-slate-400">{chain.map((c) => c.name).join(' ← ')}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        {steps.map((s) => (
                          <span
                            key={s.level}
                            className={`text-[10.5px] px-1.5 py-0.5 rounded-md border ${
                              s.ok ? 'border-mint/40 text-mint' : 'border-white/10 text-slate-500'
                            }`}
                            title={s.who || tx('مش موجود في السلسلة')}
                          >
                            {s.ok ? '✓' : '—'} {tx(s.label)}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!users.length && <Empty text={tx('مفيش مستخدمين لسه')} />}
      </Card>
        </>
      )}
    </div>
  )
}
