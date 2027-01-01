'use client'
import { safeConfirm } from '@/lib/confirm'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Stat, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { csvDownload, dateKey, fmtDate, fmtDateTime, money, num, sum, uid } from '@/lib/utils'
import { POINTS_TXN_LABEL } from '@/lib/loyalty'
import { Receipt } from '@/components/Receipt'
import type { Customer, PriceList, Sale } from '@/lib/types'

export default function CustomersPage() {
  const { tx } = useT()
  const { data, business, rows, insert, update, remove, can } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(20)
  const [edit, setEdit] = useState<Customer | null>(null)
  const [view, setView] = useState<Customer | null>(null)
  const [creditDraft, setCreditDraft] = useState<string | null>(null)
  const [seg, setSeg] = useState('all')
  const [sort, setSort] = useState('spend')
  const [stmt, setStmt] = useState<Customer | null>(null)
  const [printSale, setPrintSale] = useState<Sale | null>(null)
  const [balAmt, setBalAmt] = useState('')

  const customers = rows<Customer>('customers')
  const filtered = useMemo(() => {
    let list = customers.filter((c) => !q || c.name.includes(q) || (c.phone || '').includes(q) || (c.nationalId || '').includes(q))
    if (seg === 'vip') list = list.filter((c) => c.totalSpent >= 2000)
    if (seg === 'balance') list = list.filter((c) => (c.balance || 0) > 0)
    if (seg === 'birthday') list = list.filter((c) => !!c.birthday)
    if (seg === 'inactive') list = list.filter((c) => (Number(c.visits) || 0) <= 2)
    if (seg === 'dormant') list = list.filter((c) => {
      if (!c.lastVisit) return true
      return Date.now() - +new Date(c.lastVisit) > 60 * 86400000
    })
    return list.slice().sort((a, b) => (sort === 'spend' ? b.totalSpent - a.totalSpent : sort === 'visits' ? (Number(b.visits) || 0) - (Number(a.visits) || 0) : a.name.localeCompare(b.name)))
  }, [customers, q, seg, sort])

  const salesOf = (id: string) => data.sales.filter((s) => s.customerId === id && s.status === 'paid')

  const blank = (): Customer => ({
    id: uid('cu'),
    businessId: business!.id,
    name: '',
    phone: '',
    points: 0,
    balance: 0,
    visits: 0,
    totalSpent: 0,
    createdAt: new Date().toISOString()
  })

  const birthdaySoon = customers.filter((c) => {
    if (!c.birthday) return false
    const t = dateKey()
    const tomorrow = dateKey(new Date(Date.now() + 86400000))
    return c.birthday.slice(5) === t.slice(5) || c.birthday.slice(5) === tomorrow.slice(5)
  })

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={tx('كل العملاء')} value={String(customers.length)} sub={tx('في الحساب')} icon="users" tone="gold" />
        <Stat label={tx('عملاء VIP')} value={String(customers.filter((c) => c.totalSpent >= 2000).length)} sub={tx('أكثر من 2000 ج.م')} icon="spark" tone="mint" />
        <Stat
          label={tx('إجمالي المشتريات')}
          value={money(sum(customers.map((c) => c.totalSpent)), cur)}
          sub={`${tx('مستحق')}: ${money(sum(customers.map((c) => Math.max(0, c.balance || 0))), cur)}`}
          icon="cash"
          tone="sky"
        />
        <Stat label={tx('أعياد ميلاد قريبة')} value={String(birthdaySoon.length)} sub={tx('النهاردة وبكرة')} icon="gift" tone="coral" />
      </div>

      {customers.length > 0 && (
        <Card className="card-pad">
          <SectionTitle title={tx('أعلى 5 عملاء')} hint={tx('بإجمالي الشراء')} />
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {customers
              .slice()
              .sort((a, b) => b.totalSpent - a.totalSpent)
              .slice(0, 5)
              .map((c, i) => (
                <button
                  key={c.id}
                  className="rounded-xl border border-white/10 bg-ink-850/60 p-2 text-start"
                  onClick={() => setView(c)}
                >
                  <div className="text-[11px] text-slate-500">#{i + 1}</div>
                  <div className="text-[12.5px] font-bold truncate">{c.name}</div>
                  <div className="text-[11.5px] text-gold-200 font-bold">{money(c.totalSpent, cur)}</div>
                </button>
              ))}
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          tabs={[
            { key: 'all', label: tx('الكل') + '(' + (customers.length) + ')' },
            { key: 'vip', label: 'VIP' },
            { key: 'balance', label: 'عليهم رصيد' },
            { key: 'birthday', label: 'بعيد ميلاد' },
            { key: 'inactive', label: 'زيارات قليلة' },
            { key: 'dormant', label: 'غايبين 60 يوم' }
          ]}
          value={seg}
          onChange={setSeg}
        />
        <button
          className="btn-dark px-2.5 py-1 text-[11.5px] ms-auto"
          onClick={async () => {
            const withBd = customers.filter((c) => c.birthday)
            if (!withBd.length) return toast.push(tx('مفيش تواريخ ميلاد مسجلة'), 'err')
            csvDownload('birthdays.csv', [
              [tx('الاسم'), tx('التليفون'), tx('عيد الميلاد'), tx('آخر زيارة')],
              ...withBd.map((c) => [c.name, c.phone || '', c.birthday || '', c.lastVisit || ''])
            ])
          }}
        >
          <Icon name="gift" size={14} /> {tx('أعياد الميلاد CSV')}
        </button>
        <select className="input input-sm w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="spend">{tx('الأعلى شراءً')}</option>
          <option value="visits">{tx('الأكثر زيارات')}</option>
          <option value="name">{tx('الاسم')}</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('العملاء')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {customers.length} {tx('عميل ·')} {birthdaySoon.length} {tx('عيد ميلاد قريب')}
            {' · '}
            {customers.filter((c) => (c.createdAt || '').slice(0, 7) === dateKey().slice(0, 7)).length} {tx('جديد الشهر ده')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 min-w-0">
          <button
            className="btn-dark"
            onClick={async () => {
              const byPhone: Record<string, Customer[]> = {}
              customers.forEach((c) => {
                const key = (c.phone || '').replace(/\D/g, '')
                if (!key) return
                byPhone[key] = byPhone[key] || []
                byPhone[key].push(c)
              })
              const dups = Object.values(byPhone).filter((list) => list.length > 1)
              if (!dups.length) return toast.push(tx('مفيش عملاء مكررين'), 'ok')
              const total = dups.reduce((a, l) => a + l.length - 1, 0)
              if (!await safeConfirm(tx('دمج') + ' ' + total + ' ' + tx('عميل مكرر بنفس التليفون؟'))) return
              dups.forEach((list) => {
                const sorted = list.slice().sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))
                const keep = sorted[0]
                const rest = sorted.slice(1)
                update('customers', keep.id, {
                  visits: list.reduce((a, c) => a + (c.visits || 0), 0),
                  totalSpent: list.reduce((a, c) => a + (c.totalSpent || 0), 0),
                  points: list.reduce((a, c) => a + (c.points || 0), 0),
                  balance: list.reduce((a, c) => a + (c.balance || 0), 0),
                  notes: list.map((c) => c.notes).filter(Boolean).join(' · ') || keep.notes
                })
                rest.forEach((c) => remove('customers', c.id))
              })
              toast.push(tx('تم دمج') + ' ' + total + ' ' + tx('عميل'))
            }}
          >
            <Icon name="users" size={15} /> {tx('دمج المكرر')}
          </button>
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full sm:w-[220px]" placeholder={tx('بحث بالاسم أو التليفون')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button
            className="btn-dark shrink-0"
            onClick={() =>
              csvDownload('customers.csv', [
                [tx('الاسم'), tx('التليفون'), tx('الإيميل'), tx('عيد الميلاد'), tx('الزيارات'), tx('النقاط'), tx('الرصيد'), tx('إجمالي الشراء'), tx('آخر زيارة')],
                ...customers.map((c) => [c.name, c.phone || '', c.email || '', c.birthday || '', c.visits, c.points, c.balance, c.totalSpent, c.lastVisit || ''])
              ])
            }
          >
            <Icon name="download" size={15} /> CSV
          </button>
          {can('customers') && (
            <button className="btn-gold shrink-0" onClick={() => setEdit(blank())}>
              <Icon name="plus" size={16} /> {tx('عميل جديد')}
            </button>
          )}
        </div>
      </div>

      <Card>
        {filtered.length === 0 ? (
          <Empty text={tx('مفيش عملاء')} icon="users" action={<button className="btn-gold" onClick={() => setEdit(blank())}><Icon name="plus" size={16} /> {tx('عميل جديد')}</button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">{tx('العميل')}</th>
                  <th className="th">{tx('التليفون')}</th>
                  <th className="th">{tx('الزيارات')}</th>
                  <th className="th">{tx('إجمالي الشراء')}</th>
                  <th className="th">{tx('النقاط')}</th>
                  <th className="th">{tx('عيد الميلاد')}</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, limit).map((c) => (
                  <tr key={c.id} className="border-b border-white/5 row-hover">
                    <td className="td font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        {c.name}
                        {(c.tags || []).includes('أونلاين') ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-gold-400/20 text-gold-200 whitespace-nowrap">
                            {tx('أونلاين')}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="td text-slate-400" dir="ltr">
                      {c.phone || '—'}
                    </td>
                    <td className="td">{Number(c.visits) || 0}</td>
                    <td className="td font-bold text-gold-200">{money(c.totalSpent, cur)}</td>
                    <td className="td">{c.points}</td>
                    <td className="td text-slate-400">{c.birthday ? fmtDate(c.birthday) : '—'}</td>
                    <td className="td">
                      <div className="flex gap-1 justify-end">
                        <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setView(c)}>
                          <Icon name="file" size={15} />
                        </button>
                        <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setEdit({ ...c })}>
                          <Icon name="edit" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > limit && (
              <div className="p-3 text-center border-t border-white/5">
                <button className="btn-dark" onClick={() => setLimit((l) => l + 20)}>
                  {tx('عرض المزيد')} ({filtered.length - limit})
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={customers.some((c) => c.id === edit?.id) ? tx('تعديل عميل') : tx('عميل جديد')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setEdit(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!edit) return
                if (!edit.name.trim()) {
                  toast.push(tx('اكتب اسم العميل'), 'err')
                  return
                }
                if (edit.phone && !/^[+0-9\s-]{7,18}$/.test(edit.phone.trim())) {
                  toast.push(tx('رقم التليفون مش صحيح — أرقام و+ ومسافات بس'), 'err')
                  return
                }
                if (edit.email && !/^\S+@\S+\.\S+$/.test(edit.email.trim())) {
                  toast.push(tx('الإيميل مش صحيح'), 'err')
                  return
                }
                if (customers.some((c) => c.id !== edit.id && c.phone && edit.phone && c.phone.trim() === edit.phone.trim())) {
                  toast.push(tx('فيه عميل تاني بنفس رقم التليفون'), 'err')
                  return
                }
                if (customers.some((c) => c.id === edit.id)) update('customers', edit.id, edit)
                else insert('customers', edit)
                setEdit(null)
                toast.push(tx('تم الحفظ'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {edit && (
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('الاسم')}>
              <input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label={tx('التليفون')}>
              <input className="input" value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} dir="ltr" />
            </Field>
            <Field label={tx('تاريخ الميلاد')} hint={tx('يستخدم لتنبيه أعياد الميلاد')}>
              <input className="input" type="date" dir="ltr" value={edit.birthday || ''} onChange={(e) => setEdit({ ...edit, birthday: e.target.value })} />
            </Field>
            <Field label={tx('الرقم القومي')}>
              <input className="input" value={edit.nationalId || ''} onChange={(e) => setEdit({ ...edit, nationalId: e.target.value })} dir="ltr" />
            </Field>
            <Field label={tx('البريد')}>
              <input className="input" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} dir="ltr" />
            </Field>
            {/* 433: حد الائتمان — بدونه «على الحساب» مالوش سقف */}
            <Field label={tx('حد الائتمان')} hint={tx('أقصى مديونية مسموحة للعميل — صفر = بدون حد')}>
              <input
                className="input"
                type="number"
                dir="ltr"
                min={0}
                value={edit.creditLimit ?? ''}
                onChange={(e) => setEdit({ ...edit, creditLimit: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </Field>
            <Field label={tx('عميل جملة')}>
              <select
                className="input"
                value={edit.isWholesale ? '1' : '0'}
                onChange={(e) => setEdit({ ...edit, isWholesale: e.target.value === '1' })}
              >
                <option value="0">{tx('تجزئة')}</option>
                <option value="1">{tx('جملة')}</option>
              </select>
            </Field>
            <Field label={tx('قائمة الأسعار')} hint={tx('سعر خاص للعميل ده بيتطبق في الكاشير')}>
              <select
                className="input"
                value={edit.priceListId || ''}
                onChange={(e) => setEdit({ ...edit, priceListId: e.target.value || undefined })}
              >
                <option value="">{tx('السعر العادي')}</option>
                {rows<PriceList>('priceLists')
                  .filter((pl) => pl.active)
                  .map((pl) => (
                    <option key={pl.id} value={pl.id}>{pl.name}</option>
                  ))}
              </select>
            </Field>
            <Field label={tx('النقاط')}>
              <input className="input" type="number" dir="ltr" value={edit.points} onChange={(e) => setEdit({ ...edit, points: Number(e.target.value) })} />
            </Field>
            <div className="sm:col-span-2">
              <Field label={tx('ملاحظات')}>
                <textarea className="input min-h-[70px]" value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
              </Field>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!view} onClose={() => setView(null)} title={view?.name || ''} wide>
        {view && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="card card-pad text-center">
                <div className="text-[11px] text-slate-400">{tx('زيارات')}</div>
                <div className="text-[18px] font-black">{view.visits}</div>
              </div>
              <div className="card card-pad text-center">
                <div className="text-[11px] text-slate-400">{tx('إجمالي الشراء')}</div>
                <div className="text-[18px] font-black text-gold-200">{money(view.totalSpent, cur)}</div>
              </div>
              <div className="card card-pad text-center">
                <div className="text-[11px] text-slate-400">{tx('نقاط')}</div>
                <div className="text-[18px] font-black">{view.points}</div>
              </div>
            </div>
            {/* سجل حركات النقاط: كسب/صرف/عكس بالتاريخ والفاتورة والرصيد بعدها */}
            {(() => {
              const txs = (data.pointsTxns || [])
                .filter((t) => t.customerId === view.id)
                .slice()
                .sort((a, b) => +new Date(b.at) - +new Date(a.at))
                .slice(0, 12)
              if (!txs.length) return null
              return (
                <div className="card card-pad">
                  <div className="text-[12.5px] font-bold mb-1.5">{tx('سجل النقاط')}</div>
                  <div className="divide-y divide-white/5">
                    {txs.map((t) => (
                      <div key={t.id} className="py-1.5 flex items-center gap-2 text-[11.5px]">
                        <span className={t.points >= 0 ? 'text-mint font-bold' : 'text-coral font-bold'}>
                          {t.points >= 0 ? '+' : ''}
                          {t.points}
                        </span>
                        <span className="text-slate-300">{tx(POINTS_TXN_LABEL[t.kind])}</span>
                        {t.saleNumber ? <span className="text-slate-500">#{t.saleNumber}</span> : null}
                        <span className="ms-auto text-slate-500">{fmtDateTime(t.at)}</span>
                        <span className="text-slate-400">{tx('الرصيد')} {t.balanceAfter}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}
            <div className="text-[12.5px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('التليفون')}</span>
                <span dir="ltr">{view.phone || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('الرقم القومي')}</span>
                <span dir="ltr">{view.nationalId || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('عيد الميلاد')}</span>
                <span>{view.birthday ? fmtDate(view.birthday) : '—'}</span>
              </div>
              {view.notes && <p className="text-slate-300 bg-ink-800/60 p-2 rounded-lg mt-1">{view.notes}</p>}
            </div>
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="text-[12px] font-bold text-slate-300">{tx('تعديل الرصيد')}</div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[120px]">
                  <div className="label">{tx('المبلغ (سالب للخصم)')}</div>
                  <input className="input" inputMode="decimal" dir="ltr" value={balAmt} onChange={(e) => setBalAmt(e.target.value)} placeholder="0" />
                </div>
                <button
                  className="btn-gold"
                  onClick={async () => {
                    const v = Number(balAmt)
                    if (!v) return toast.push(tx('اكتب مبلغ'), 'err')
                    update('customers', view.id, { balance: Math.round(((view.balance || 0) + v) * 100) / 100 })
                    setView({ ...view, balance: Math.round(((view.balance || 0) + v) * 100) / 100 })
                    setBalAmt('')
                    toast.push(tx('تم تعديل الرصيد'))
                  }}
                >
                  {tx('تطبيق')}
                </button>
              </div>
              <div className="text-[11.5px] text-slate-500">{tx('الرصيد الحالي:')} {money(view.balance || 0, cur)}</div>
              {/* 433: حد الائتمان لازم يتعدل من درج العميل الموجود كمان، مش من فورم الإضافة بس */}
              <div className="flex flex-wrap items-end gap-2 pt-1">
                <div className="flex-1 min-w-[120px]">
                  <div className="label">{tx('حد الائتمان')}</div>
                  <input
                    className="input"
                    inputMode="decimal"
                    dir="ltr"
                    value={creditDraft ?? (view.creditLimit ?? '')}
                    onChange={(e) => setCreditDraft(e.target.value)}
                    placeholder="0"
                  />
                </div>
                <button
                  className="btn-soft"
                  onClick={async () => {
                    const v = Number(creditDraft ?? view.creditLimit ?? 0)
                    if (!Number.isFinite(v) || v < 0) return toast.push(tx('اكتب رقم صحيح'), 'err')
                    update('customers', view.id, { creditLimit: v } as never)
                    setView({ ...view, creditLimit: v })
                    setCreditDraft(null)
                    toast.push(tx('تم تحديث حد الائتمان') + ': ' + money(v, cur))
                  }}
                >
                  {tx('حفظ الحد')}
                </button>
              </div>
              <div className="text-[11.5px] text-slate-500">{tx('صفر = بدون حد — البيع على الحساب بيتوقف عند الحد.')}</div>
              {(view.balance || 0) > 0 && !!view.phone && (
                <button
                  className="btn-soft w-full justify-center"
                  onClick={async () => {
                    const digits = (view.phone || '').replace(/\D/g, '')
                    if (!digits) return toast.push(tx('مفيش رقم تليفون للعميل'), 'err')
                    const msg =
                      tx('أهلاً') + ' ' + view.name + ' 👋\n' +
                      tx('تذكير ودّي: عليك رصيد') + ' ' + money(view.balance || 0, cur) + ' ' + tx('عند') + ' ' + (business?.name || '') + '.\n' +
                      tx('لو تحب نسدد قول لنا ونتظبط — شكراً ليك.')
                    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank')
                  }}
                >
                  <Icon name="bell" size={15} /> {tx('تذكير واتساب بالرصيد')}
                </button>
              )}
            </div>
            <div className="flex justify-end">
              <button
                className="btn-dark"
                onClick={async () => {
                  setStmt(view)
                  setTimeout(() => window.print(), 400)
                }}
              >
                <Icon name="printer" size={15} /> {tx('طباعة كشف حساب')}
              </button>
            </div>
            <div>
              <SectionTitle title={tx('آخر الزيارات')} />
              {salesOf(view.id).length === 0 ? (
                <Empty text={tx('مفيش فواتير مسجلة للعميل')} icon="file" />
              ) : (
                <div className="space-y-1">
                  {salesOf(view.id)
                    .slice(0, 6)
                    .map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 text-[12.5px] px-2 py-1.5 rounded-lg bg-ink-800/60">
                        <span>#{s.number}</span>
                        <span className="text-slate-400">{fmtDate(s.at)}</span>
                        <span className="font-bold">{money(s.total, cur)}</span>
                        <button
                          className="p-1 rounded-lg hover:bg-white/10 text-gold-200"
                          title={tx('إعادة طباعة')}
                          aria-label={tx('إعادة طباعة')}
                          onClick={async () => {
                            setPrintSale(s)
                            setTimeout(() => window.print(), 400)
                          }}
                        >
                          <Icon name="printer" size={14} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {printSale && business && (
        <Receipt
          sale={printSale}
          business={business}
          brand={(data.brands || []).find((b) => b.businessId === business.id && b.active) || null}
        />
      )}

      {stmt && (
        <div className="print-area" dir="rtl">
          <div className="r-center">
            <h1>{business?.name}</h1>
            <div>{business?.phone || ''}</div>
            <div>{tx('كشف حساب عميل')}</div>
          </div>
          <hr />
          <div className="r-row"><span>{tx('العميل:')} {stmt.name}</span><span dir="ltr">{stmt.phone || ''}</span></div>
          <div className="r-row"><span>{tx('التاريخ:')} {fmtDate(dateKey())}</span><span>{tx('زيارات:')} {stmt.visits}</span></div>
          <hr />
          {salesOf(stmt.id).slice(0, 40).map((s) => (
            <div className="r-row" key={s.id}>
              <span>#{s.number} · {fmtDate(s.at)}</span>
              <span>{money(s.total, cur)}</span>
            </div>
          ))}
          <hr />
          <div className="r-row"><span>{tx('إجمالي الشراء')}</span><span>{money(stmt.totalSpent, cur)}</span></div>
          <div className="r-row"><span>{tx('النقاط')}</span><span>{stmt.points}</span></div>
          {!!stmt.balance && <div className="r-row"><span>{tx('رصيد مستحق')}</span><span>{money(stmt.balance, cur)}</span></div>}
          <hr />
          <div className="r-center">{tx('شكرًا لتعاملكم معنا')}</div>
        </div>
      )}
    </div>
  )
}
