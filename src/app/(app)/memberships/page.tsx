'use client'
import { safeConfirm } from '@/lib/confirm'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { inBranch } from '@/lib/sales-scope'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast } from '@/components/ui'
import { csvDownload } from '@/lib/utils'
import { Icon } from '@/components/icons'
import { addDays, addMonths, dateKey, daysBetween, fmtDate, money, uid } from '@/lib/utils'
import type { Member, Plan } from '@/lib/types'

export default function MembershipsPage() {
  const { tx } = useT()
  const { data, business, branch, rows, insert, update, checkInMember } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState('members')
  const [open, setOpen] = useState(false)
  const [planId, setPlanId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [startDate, setStartDate] = useState(dateKey())
  const [planOpen, setPlanOpen] = useState(false)
  const [editPlan, setEditPlan] = useState<Plan | null>(null)

  const plans = rows<Plan>('plans')
  const [q, setQ] = useState('')
  const allMembers = rows<Member>('members').filter((x) => inBranch(branch?.id, (x as { branchId?: string }).branchId))
  const members = allMembers.filter((m) => !q || m.name.includes(q) || (m.phone || '').includes(q))
  // العضو اللي متسجل على فرع بيتحسب على فرعه؛ اللي من غير فرع على النشاط
  const checkIns = data.checkIns.filter((c) => c.businessId === business?.id && inBranch(branch?.id, (c as { branchId?: string }).branchId))

  const expiring = members.filter((m) => m.status === 'active' && daysBetween(dateKey(), m.endDate) <= 7 && daysBetween(dateKey(), m.endDate) >= 0)
  const expired = members.filter((m) => m.status === 'expired' || daysBetween(dateKey(), m.endDate) < 0)

  const todayChecks = checkIns.filter((c) => dateKey(c.at) === dateKey())

  const addMember = () => {
    if (!business) return
    if (!name.trim() || !planId) return toast.push(tx('اختر باقة واكتب الاسم'), 'err')
    const plan = plans.find((p) => p.id === planId)
    const m: Member = {
      id: uid('mb'),
      businessId: business.id,
      name,
      phone,
      planId,
      startDate,
      endDate: dateKey(addMonths(startDate, plan?.months || 1)),
      status: 'active',
      createdAt: new Date().toISOString()
    }
    insert('members', m)
    setOpen(false)
    setName('')
    setPhone('')
    toast.push(tx('تم إضافة العضو'))
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('الاشتراكات والعضويات')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {members.filter((m) => m.status === 'active').length} {tx('عضو نشط ·')} {expiring.length} {tx('قرب ينتهي ·')} {todayChecks.length} {tx('حضور النهاردة')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full sm:w-[200px]" placeholder={tx('بحث بالاسم أو التليفون')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn-dark" onClick={() => setPlanOpen(true)}>
            <Icon name="plus" size={16} /> {tx('باقة')}
          </button>
          <button id="add-member" className="btn-gold" onClick={() => setOpen(true)}>
            <Icon name="plus" size={16} /> {tx('عضو جديد')}
          </button>
        </div>
      </div>

      <Tabs
        tabs={[
          { key: 'members', label: 'الأعضاء', badge: members.length },
          { key: 'plans', label: 'الباقات', badge: plans.length },
          { key: 'checkins', label: 'الحضور', badge: todayChecks.length }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'members' && (
        <>
          {(expiring.length > 0 || expired.length > 0) && (
            <Card className="card-pad border-gold-400/30">
              <SectionTitle title={tx('تنبيهات الاشتراكات')} />
              <div className="flex flex-wrap gap-1.5">
                {expiring.map((m) => (
                  <span key={m.id} className="chip inline-flex items-center gap-1.5">
                    {m.name} <b className="text-gold-300">{tx('فاضل')} {daysBetween(dateKey(), m.endDate)} {tx('يوم')}</b>
                    <button
                      className="px-1.5 py-0.5 rounded bg-white/10 text-[10.5px]"
                      onClick={async () => {
                        const plan = plans.find((p) => p.id === m.planId)
                        update('members', m.id, { endDate: dateKey(addMonths(m.endDate, plan?.months || 1)), status: 'active' })
                        toast.push(tx('تم التجديد'))
                      }}
                    >
                      {tx('تجديد')}
                    </button>
                  </span>
                ))}
                {expired.map((m) => (
                  <span key={m.id} className="chip">
                    {m.name} <b className="text-coral">{tx('منتهي')}</b>
                  </span>
                ))}
              </div>
              {members.filter((m) => m.status === 'active').length > 0 && (
                <button
                  className="btn-dark mt-2 ms-2"
                  onClick={async () => {
                    const actives = members.filter((m) => m.status === 'active')
                    if (!await safeConfirm(tx('تجميد') + ' ' + actives.length + ' ' + tx('عضوية نشطة؟'))) return
                    actives.forEach((m) => update('members', m.id, { status: 'frozen', frozenAt: dateKey() }))
                    toast.push(tx('تم تجميد') + ' ' + actives.length)
                  }}
                >
                  <Icon name="clock" size={15} /> {tx('تجميد كل النشطة')}
                </button>
              )}
              {expired.length > 0 && (
                <button
                  className="btn-gold mt-2"
                  onClick={async () => {
                    if (!await safeConfirm(tx('تجديد') + ' ' + expired.length + ' ' + tx('عضوية منتهية بنفس الباقة؟'))) return
                    expired.forEach((m) => {
                      const plan = plans.find((p) => p.id === m.planId)
                      update('members', m.id, { endDate: dateKey(addMonths(dateKey(), plan?.months || 1)), status: 'active' })
                    })
                    toast.push(tx('تم تجديد') + ' ' + expired.length + ' ' + tx('عضوية'))
                  }}
                >
                  <Icon name="refresh" size={15} /> {tx('تجديد كل المنتهية')} ({expired.length})
                </button>
              )}
            </Card>
          )}
          <div className="flex justify-end">
            <button
              className="btn-dark"
              onClick={async () => {
                if (!members.length) return toast.push(tx('مفيش أعضاء'), 'err')
                csvDownload('members.csv', [
                  [tx('الاسم'), tx('التليفون'), tx('الباقة'), tx('البداية'), tx('النهاية'), tx('الحالة'), tx('حضور اليوم')],
                  ...members.map((m) => [
                    m.name,
                    m.phone || '',
                    plans.find((p) => p.id === m.planId)?.name || '',
                    m.startDate,
                    m.endDate,
                    m.status,
                    checkIns.filter((c) => c.memberId === m.id && dateKey(c.at) === dateKey()).length
                  ])
                ])
              }}
            >
              <Icon name="download" size={15} /> CSV
            </button>
          </div>
          <Card>
            {members.length === 0 ? (
              <Empty text={tx('مفيش أعضاء')} icon="users" action={<button className="btn-gold" onClick={() => document.getElementById('add-member')?.click()}><Icon name="plus" size={16} /> {tx('عضو')}</button>} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="th">{tx('العضو')}</th>
                      <th className="th">{tx('الباقة')}</th>
                      <th className="th">{tx('من')}</th>
                      <th className="th">{tx('إلى')}</th>
                      <th className="th">{tx('الحالة')}</th>
                      <th className="th">{tx('حضور النهاردة')}</th>
                      <th className="th"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const plan = plans.find((p) => p.id === m.planId)
                      const today = checkIns.filter((c) => c.memberId === m.id && dateKey(c.at) === dateKey()).length
                      const monthCount = checkIns.filter((c) => c.memberId === m.id && dateKey(c.at).slice(0, 7) === dateKey().slice(0, 7)).length
                      const quota = plan?.quotaPerDay || 0
                      const expiredNow = daysBetween(dateKey(), m.endDate) < 0
                      return (
                        <tr key={m.id} className="border-b border-white/5 row-hover">
                          <td className="td">
                            <div className="font-bold">{m.name}</div>
                            <div className="text-[11px] text-slate-500" dir="ltr">
                              {m.phone}
                            </div>
                            {(() => {
                              const last = checkIns
                                .filter((c) => c.memberId === m.id)
                                .slice()
                                .sort((a, b) => +new Date(b.at) - +new Date(a.at))[0]
                              return (
                                <div className="text-[10.5px] text-slate-500">
                                  {last ? `${tx('آخر حضور')}: ${fmtDate(last.at)}` : tx('لسه محضرش')}
                                  {` · ${monthCount} ${tx('مرة الشهر ده')}`}
                                </div>
                              )
                            })()}
                          </td>
                          <td className="td text-slate-300">{plan?.name}</td>
                          <td className="td text-slate-400 whitespace-nowrap">{fmtDate(m.startDate)}</td>
                          <td className="td text-slate-400 whitespace-nowrap">{fmtDate(m.endDate)}</td>
                          <td className="td">
                            <Badge tone={m.status === 'frozen' ? 'sky' : expiredNow ? 'coral' : 'mint'}>
                              {tx(m.status === 'frozen' ? 'موقوف' : expiredNow ? 'منتهي' : 'نشط')}
                            </Badge>
                          </td>
                          <td className="td">
                            {quota ? (
                              <span className={today >= quota ? 'text-coral' : 'text-slate-300'}>
                                {today}/{quota}
                              </span>
                            ) : (
                              <span className="text-slate-500">{today}</span>
                            )}
                          </td>
                          <td className="td">
                            <div className="flex gap-1 justify-end">
                              <button
                                className="px-2 py-1 rounded-lg bg-mint/15 text-mint text-[11.5px] font-bold"
                                onClick={async () => {
                                  const r = checkInMember(m.id)
                                  toast.push(r.ok ? tx('تم تسجيل حضور') + (m.name) : r.error || 'تعذر', r.ok ? 'ok' : 'err')
                                }}
                              >
                                {tx('حضور')}
                              </button>
                              <button
                                className="px-2 py-1 rounded-lg bg-white/5 text-[11.5px]"
                                onClick={() => update('members', m.id, { status: m.status === 'frozen' ? 'active' : 'frozen', frozenAt: m.status === 'frozen' ? undefined : dateKey() })}
                              >
                                {tx(m.status === 'frozen' ? 'تفعيل' : 'تجميد')}
                              </button>
                              <button
                                className="px-2 py-1 rounded-lg bg-white/5 text-[11.5px]"
                                onClick={async () => {
                                  const plan = plans.find((p) => p.id === m.planId)
                                  update('members', m.id, { endDate: dateKey(addMonths(m.endDate, plan?.months || 1)), status: 'active' })
                                  toast.push(tx('تم التجديد'))
                                }}
                              >
                                {tx('تجديد')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'plans' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {plans.map((p) => (
            <Card key={p.id} className="card-pad">
              <div className="flex items-center justify-between">
                <div className="font-bold text-[14px]">{p.name}</div>
                <div className="text-gold-200 font-extrabold">{money(p.price, cur)}</div>
              </div>
              <div className="text-[11.5px] text-slate-400 mt-1">
                {p.months} {tx('شهر')} {p.quotaPerDay ? `· ${p.quotaLabel || `${p.quotaPerDay} يوميًا`}` : ''}
              </div>
              <div className="text-[11.5px] text-slate-500 mt-1">{members.filter((m) => m.planId === p.id).length} {tx('مشترك')}</div>
              <button className="btn-dark w-full mt-2" onClick={() => setEditPlan({ ...p })}>
                {tx('تعديل')}
              </button>
            </Card>
          ))}
          {plans.length === 0 && (
            <Card className="card-pad">
              <Empty text={tx('مفيش باقات')} icon="gift" />
            </Card>
          )}
        </div>
      )}

      {tab === 'checkins' && (
        <Card>
          {checkIns.length === 0 ? (
            <Empty text={tx('مفيش حضور مسجل')} icon="check" />
          ) : (
            <div className="divide-y divide-white/5">
              {checkIns.slice(0, 40).map((c) => (
                <div key={c.id} className="p-2.5 flex items-center justify-between text-[12.5px]">
                  <span className="font-bold">{c.memberName}</span>
                  <span className="text-slate-400">{new Date(c.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short', hour12: false })}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tx('عضو جديد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={addMember}>
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx('الاسم')}>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={tx('التليفون')}>
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
            </Field>
          </div>
          <Field label={tx('الباقة')}>
            <select className="input" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">{tx('اختر باقة')}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {money(p.price, cur)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('تاريخ البداية')}>
            <input className="input" type="date" dir="ltr" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={planOpen || !!editPlan}
        onClose={() => {
          setPlanOpen(false)
          setEditPlan(null)
        }}
        title={tx('باقة')}
        footer={
          <>
            <button className="btn-dark" onClick={async () => { setPlanOpen(false); setEditPlan(null) }}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (editPlan) {
                  if (plans.some((p) => p.id === editPlan.id)) update('plans', editPlan.id, editPlan)
                  else insert('plans', editPlan)
                  setEditPlan(null)
                  setPlanOpen(false)
                  toast.push(tx('تم الحفظ'))
                }
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {editPlan ? (
          <div className="space-y-3">
            <Field label={tx('الاسم')}>
              <input className="input" value={editPlan.name} onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label={tx('السعر')}>
                <input className="input" type="number" dir="ltr" value={editPlan.price} onChange={(e) => setEditPlan({ ...editPlan, price: Number(e.target.value) })} />
              </Field>
              <Field label={tx('عدد الشهور')}>
                <input className="input" type="number" dir="ltr" value={editPlan.months} onChange={(e) => setEditPlan({ ...editPlan, months: Number(e.target.value) })} />
              </Field>
              <Field label={tx('حصة يومية')}>
                <input className="input" type="number" dir="ltr" value={editPlan.quotaPerDay || 0} onChange={(e) => setEditPlan({ ...editPlan, quotaPerDay: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label={tx('وصف الحصة')}>
              <input className="input" value={editPlan.quotaLabel || ''} onChange={(e) => setEditPlan({ ...editPlan, quotaLabel: e.target.value })} placeholder={tx('وجبة واحدة يوميًا')} />
            </Field>
          </div>
        ) : (
          <button
            className="btn-gold w-full"
            onClick={async () => {
              if (!business) return
              setEditPlan({ id: uid('pl'), businessId: business.id, name: '', price: 0, months: 1, active: true })
            }}
          >
            {tx('باقة جديدة')}
          </button>
        )}
      </Modal>
    </div>
  )
}
