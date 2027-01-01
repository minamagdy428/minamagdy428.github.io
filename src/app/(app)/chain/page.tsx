'use client'
import { useMemo } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, SectionTitle } from '@/components/ui'
import { approvalSteps, chainIssues, chainOf } from '@/lib/chain'
import { grantsOf } from '@/lib/access'

const ROLE_LABEL: Record<string, string> = { owner: 'مالك', manager: 'مدير', cashier: 'كاشير', staff: 'موظف' }

export default function ChainPage() {
  const { tx } = useT()
  const { data, business, branches, can } = useApp()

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

  if (!can('staff') && !can('reports')) {
    return <Empty text={tx('الشاشة دي للمديرين والمالك')} icon="users" />
  }

  return (
    <div className="space-y-3 max-w-[1100px]">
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
    </div>
  )
}
