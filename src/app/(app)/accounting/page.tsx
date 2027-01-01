'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { productQtyAt, qtyAt } from '@/lib/stock-scope'
import { stockItemCost } from '@/lib/costing'
import { useT } from '@/i18n/useT'
import { phrase } from '@/i18n/phrases'
import { Card, SectionTitle, Stat, Badge, Field, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { dateKey, money, uid } from '@/lib/utils'
import { ACCOUNTS, accountName, balanceSheet, costCenters, incomeStatement, journal, taxReport, trialBalance } from '@/lib/accounting'
import type { ManualEntry, PurchaseInvoice } from '@/lib/types'

type Tab = 'journal' | 'ledger' | 'trial' | 'sheet' | 'pl' | 'tax' | 'centers' | 'manual' | 'purchases'

export default function AccountingPage() {
  const { tx, locale } = useT()
  // a sentence with numbers inside it has to be translated as one sentence,
  // otherwise English and Arabic words end up glued together
  const txv = (text: string, vars: Record<string, string>) => {
    let out = phrase(locale, text)
    for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(v)
    return out
  }
  // journal descriptions are built as "فاتورة #1310" in the ledger: translate
  // the prefix and keep the number
  const descOf = (d: string) => {
    const m = /^(مرتجع فاتورة|فاتورة|مصروف|مرتب)\s*(.*)$/.exec(d || '')
    return m ? phrase(locale, m[1]) + ' ' + m[2] : phrase(locale, d || '')
  }
  const { data, business, branches, branch, can, insert } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState<Tab>('journal')
  const [account, setAccount] = useState('4000')
  // قيد يدوي: تاريخ + بيان + سطور مدين/دائن
  const [manForm, setManForm] = useState({
    at: dateKey(),
    desc: '',
    ref: '',
    lines: [
      { code: '6000', debit: '', credit: '' },
      { code: '1000', debit: '', credit: '' }
    ]
  })
  // فاتورة شراء بضريبة مدخلات
  const [pinvForm, setPinvForm] = useState({
    at: dateKey(),
    supplierName: '',
    number: '',
    net: '',
    taxRate: String(Number(business?.taxRate) || 14),
    debitCode: '1200',
    paidBy: 'cash' as PurchaseInvoice['paidBy'],
    note: ''
  })

  const entries = useMemo(
    () => (business ? journal(data, business.id, branch?.id || null, branches.find((b) => b.businessId === business.id)?.id) : []),
    [data, business, branch, branches]
  )
  // held orders (mostly unpaid online orders) are money the shop has not taken
  // yet: they are reported here on their own line and never as revenue or cash
  const pendingOrders = useMemo(
    () => data.sales.filter((s) => s.businessId === business?.id && s.status === 'held' && (!branch || !s.branchId || s.branchId === branch.id)),
    [data.sales, business]
  )
  const pendingTotal = pendingOrders.reduce((a, s) => a + (Number(s.total) || 0), 0)
  const tb = useMemo(() => trialBalance(entries), [entries])
  const pl = useMemo(() => incomeStatement(entries), [entries])
  const sheet = useMemo(() => balanceSheet(entries), [entries])
  const tax = useMemo(() => taxReport(entries), [entries])
  const centers = useMemo(
    () => costCenters(entries, branches.filter((b) => b.businessId === business?.id).map((b) => ({ id: b.id, name: b.name }))),
    [entries, branches, business]
  )
  const ledgerRows = useMemo(
    () =>
      entries
        .flatMap((e) => e.lines.filter((l) => l.code === account).map((l) => ({ ...l, at: e.at, ref: e.ref, desc: e.desc })))
        .sort((a, b) => (a.at < b.at ? -1 : 1)),
    [entries, account]
  )

  if (!business) return null
  // من غير صلاحية التقارير: الشاشة مابتفتحش، والرسالة بتقول السبب
  if (!can('reports')) {
    return <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-[13px] text-slate-300">{tx('الشاشة دي مش من صلاحياتك — كلّم المدير')}</div>
  }

  const tabs: { k: Tab; label: string }[] = [
    { k: 'journal', label: 'قيود اليومية' },
    { k: 'ledger', label: 'الأستاذ' },
    { k: 'trial', label: 'ميزان المراجعة' },
    { k: 'sheet', label: 'الميزانية العمومية' },
    { k: 'pl', label: 'قائمة الدخل' },
    { k: 'tax', label: 'الضرائب' },
    { k: 'centers', label: 'مراكز التكلفة' },
    { k: 'manual', label: 'قيود يدوية' },
    { k: 'purchases', label: 'فواتير الشراء' }
  ]

  return (
    <div className="space-y-3 max-w-[1200px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('ملك المحاسبي')}</h1>
        <p className="text-[12.5px] text-slate-400">
          {tx('قيود مزدوجة بتتولد أوتوماتيك من الفواتير والمرتجعات والمصروفات والمرتبات — كل رقم هنا من الحركة نفسها.')}
        </p>
      </div>

      {pendingOrders.length > 0 && (
        <div className="rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[12px] text-gold-200">
          {pendingOrders.length === 1
            ? txv('فيه طلب معلّق واحد (أونلاين/مش متحصّل) بإجمالي {amount} — مش محسوب في الإيراد ولا النقدية ولا مبيعات الوردية. بيتحسب لما يتحصّل.', {
                amount: money(pendingTotal, cur)
              })
            : txv('فيه {n} طلب معلّق (أونلاين/مش متحصّل) بإجمالي {amount} — مش محسوب في الإيراد ولا النقدية ولا مبيعات الوردية. بيتحسب لما يتحصّل.', {
                n: String(pendingOrders.length),
                amount: money(pendingTotal, cur)
              })}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={tx('الإيراد')} value={money(pl.revenue, cur)} sub={tx('صافي بعد المرتجعات')} icon="cash" tone="gold" />
        {/* 355: البقشيش التزام على المطعم للستاف — كارت لوحده، مش مدموج في الإيراد */}
        <Stat label={tx('إكراميات')} value={money(pl.tips, cur)} sub={tx('مش إيراد — بتتسلم للستاف')} icon="gift" tone="mint" />
        <Stat label={tx('تكلفة المبيعات')} value={money(pl.cogs, cur)} sub={tx('من تكلفة الأصناف')} icon="tag" tone="sky" />
        <Stat label={tx('مصروفات')} value={money(pl.opex, cur)} sub={tx('تشغيل + مرتبات')} icon="file" tone="coral" />
        <Stat label={tx('صافي الربح')} value={money(pl.net, cur)} sub={tx('قبل الضريبة')} icon="chart" tone="mint" />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`px-3 py-1.5 rounded-full text-[12px] whitespace-nowrap ${tab === t.k ? 'bg-gold-400 text-black font-bold' : 'bg-ink-800 text-slate-300'}`}
          >
            {tx(t.label)}
          </button>
        ))}
      </div>

      {tab === 'journal' && (
        <Card className="card-pad">
          <SectionTitle title={tx('دفتر اليومية')} hint={txv('كل حركة كقيد مزدوج — {n} قيد', { n: String(entries.length) })} />
          <div className="mt-2 space-y-2">
            {entries.slice(0, 60).map((e) => (
              <div key={e.id} className="rounded-xl border border-white/10 bg-ink-850/60 p-2.5">
                <div className="flex items-center gap-2 text-[12px]">
                  <b>{descOf(e.desc)}</b>
                  <Badge tone="slate">{e.ref}</Badge>
                  <span className="text-slate-500 ms-auto text-[11px]" dir="ltr">
                    {e.at.slice(0, 10)}
                  </span>
                </div>
                <div className="mt-1.5 space-y-0.5">
                  {e.lines.map((l, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11.5px]">
                      <span className="flex-1 truncate text-slate-300">
                        {l.code} · {tx(accountNameOf(l.code))}
                        {l.note ? <span className="text-slate-500"> — {tx(l.note)}</span> : null}
                      </span>
                      <span className="w-24 text-end tabular-nums">{l.debit ? money(l.debit, cur) : ''}</span>
                      <span className="w-24 text-end tabular-nums text-mint">{l.credit ? money(l.credit, cur) : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!entries.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('مفيش حركات لسه')}</div>}
          </div>
        </Card>
      )}

      {tab === 'ledger' && (
        <Card className="card-pad">
          <SectionTitle title={tx('دفتر الأستاذ')} hint={tx('حركات حساب واحد بالترتيب')} />
          <select className="input mt-2 mb-2" value={account} onChange={(e) => setAccount(e.target.value)}>
            {tb.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} — {b.ar}
              </option>
            ))}
          </select>
          <div className="space-y-0.5">
            {ledgerRows.map((l, i) => (
              <div key={i} className="flex items-center gap-2 text-[12px] border-b border-white/5 py-1">
                <span className="text-slate-500 w-20" dir="ltr">
                  {l.at.slice(0, 10)}
                </span>
                <span className="flex-1 truncate">{descOf(l.desc)}</span>
                <span className="w-24 text-end tabular-nums">{l.debit ? money(l.debit, cur) : ''}</span>
                <span className="w-24 text-end tabular-nums text-mint">{l.credit ? money(l.credit, cur) : ''}</span>
              </div>
            ))}
            {!ledgerRows.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('الحساب ده مفيش عليه حركات')}</div>}
          </div>
        </Card>
      )}

      {tab === 'trial' && (
        <Card className="card-pad">
          <SectionTitle title={tx('ميزان المراجعة')} hint={tx('مجموع المدين لازم يساوي مجموع الدائن')} />
          <div className="mt-2 space-y-0.5">
            <div className="flex items-center gap-2 text-[11.5px] text-slate-400 border-b border-white/10 pb-1">
              <span className="flex-1">{tx('الحساب')}</span>
              <span className="w-24 text-end">{tx('مدين')}</span>
              <span className="w-24 text-end">{tx('دائن')}</span>
              <span className="w-24 text-end">{tx('الرصيد')}</span>
            </div>
            {tb.map((b) => (
              <div key={b.code} className="flex items-center gap-2 text-[12px] py-1 border-b border-white/5">
                <span className="flex-1 truncate">
                  {b.code} · {tx(b.ar)}
                </span>
                <span className="w-24 text-end tabular-nums">{money(b.debit, cur)}</span>
                <span className="w-24 text-end tabular-nums">{money(b.credit, cur)}</span>
                <span className={`w-24 text-end tabular-nums font-bold ${b.net >= 0 ? '' : 'text-coral'}`}>{money(Math.abs(b.net), cur)}</span>
              </div>
            ))}
            <div className="flex items-center gap-2 text-[12px] font-bold pt-1">
              <span className="flex-1">{tx('الإجمالي')}</span>
              <span className="w-24 text-end tabular-nums">{money(tb.reduce((a, b) => a + b.debit, 0), cur)}</span>
              <span className="w-24 text-end tabular-nums">{money(tb.reduce((a, b) => a + b.credit, 0), cur)}</span>
              <span className="w-24" />
            </div>
          </div>
        </Card>
      )}

      {tab === 'sheet' && (
        <Card className="card-pad space-y-2">
          <SectionTitle title={tx('الميزانية العمومية')} hint={tx('في تاريخ النهاردة')} action={<Badge tone={sheet.balanced ? 'mint' : 'coral'}>{sheet.balanced ? tx('متوازنة') : tx('مش متوازنة')}</Badge>} />
          <Row label={tx('الأصول')} value={money(sheet.assets, cur)} strong />
          {sheet.assetList.map((r) => (
            <div className="ps-3" key={'a' + r.code}>
              <Row label={tx(r.ar)} value={money(r.value, cur)} />
            </div>
          ))}
          <Row label={tx('الالتزامات')} value={money(sheet.liabilities, cur)} strong />
          {sheet.liabList.map((r) => (
            <div className="ps-3" key={'l' + r.code}>
              <Row label={tx(r.ar)} value={money(r.value, cur)} />
            </div>
          ))}
          <Row label={tx('حقوق الملكية + نتيجة الفترة')} value={money(sheet.equity, cur)} strong />
          {sheet.equityList.map((r) => (
            <div className="ps-3" key={'e' + r.code}>
              <Row label={r.code === '3000' ? tx('رصيد افتتاحي / رأس المال') : tx(r.ar)} value={money(r.value, cur)} />
            </div>
          ))}
          <div className="ps-3">
            <Row label={tx('منها: صافي ربح الفترة')} value={money(sheet.profit, cur)} />
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[11.5px] text-white/60 leading-relaxed">
            {tx('كل رقم هنا من ميزان المراجعة نفسه: المخزون = رصيد 1200، وبين الفروع = 1250، وإجمالي الأصول = مجموع بنوده.')}
          </div>
        </Card>
      )}

      {tab === 'pl' && (
        <Card className="card-pad space-y-2">
          <SectionTitle title={tx('قائمة الدخل')} hint={tx('إيراد − تكلفة − مصروفات = صافي')} />
          <Row label={tx('الإيرادات')} value={money(pl.revenue, cur)} />
          <Row label={tx('منها إكراميات (مش إيراد)')} value={money(pl.tips, cur)} />
          <Row label={tx('تكلفة المبيعات')} value={'- ' + money(pl.cogs, cur)} />
          <Row label={tx('مجمل الربح')} value={money(pl.gross, cur)} strong />
          <Row label={tx('مصروفات تشغيل ومرتبات')} value={'- ' + money(pl.opex, cur)} />
          <Row label={tx('صافي الربح')} value={money(pl.net, cur)} strong />
        </Card>
      )}

      {tab === 'tax' && (
        <Card className="card-pad space-y-2">
          <SectionTitle title={tx('الضرائب')} hint={tx('ضريبة مخرجات − مدخلات = المستحق')} />
          <Row label={tx('ضريبة المخرجات (من الفواتير)')} value={money(tax.output, cur)} />
          <Row label={tx('ضريبة المدخلات (المشتريات)')} value={money(tax.input, cur)} />
          <Row label={tx('صافي المستحق للمصلحة')} value={money(tax.due, cur)} strong />
          <p className="text-[11.5px] text-slate-500">{tx('المصروفات بتتسجل من غير ضريبة مدخلات، فبتظهر صفر لحد ما تتسجل فاتورة شراء بضريبة.')}</p>
        </Card>
      )}

      {tab === 'centers' && (
        <Card className="card-pad">
          <SectionTitle title={tx('مراكز التكلفة')} hint={tx('ربحية كل فرع على حدة')} />
          <div className="mt-2 space-y-0.5">
            {centers.map((c) => (
              <div key={c.branchId} className="flex items-center gap-2 text-[12px] py-1 border-b border-white/5">
                <span className="flex-1 truncate">{c.name}</span>
                <span className="w-24 text-end tabular-nums">{money(c.revenue, cur)}</span>
                <span className="w-24 text-end tabular-nums text-coral">{money(c.cost + c.expenses, cur)}</span>
                <span className={`w-24 text-end tabular-nums font-bold ${c.profit >= 0 ? 'text-mint' : 'text-coral'}`}>{money(c.profit, cur)}</span>
              </div>
            ))}
            {!centers.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('مفيش فروع')}</div>}
          </div>
        </Card>
      )}

      <Card className="card-pad">
        <div className="flex items-center gap-2">
          <Icon name="users" size={16} className="text-gold-300" />
          <span className="font-bold text-[13px]">{tx('الموارد البشرية')}</span>
          <Link href="/hr" className="text-[11.5px] link ms-auto">
            {tx('افتح')}
          </Link>
        </div>
      {tab === 'manual' && (() => {
        const debit = manForm.lines.reduce((a, l) => a + (Number(l.debit) || 0), 0)
        const credit = manForm.lines.reduce((a, l) => a + (Number(l.credit) || 0), 0)
        const diff = Math.round((debit - credit) * 100) / 100
        const used = manForm.lines.filter((l) => Number(l.debit) > 0 || Number(l.credit) > 0)
        const negative = manForm.lines.some((l) => Number(l.debit) < 0 || Number(l.credit) < 0)
        const err = negative
          ? tx('المبالغ لازم تكون أكبر من صفر — مفيش سالب في القيد')
          : used.length < 2
            ? tx('القيد محتاج سطرين على الأقل')
            : diff !== 0
              ? txv('القيد مش متوازن — الفرق {amount}', { amount: money(Math.abs(diff), cur) })
              : ''
        const saved = (data.manualEntries || []).filter((m) => m.businessId === business.id).slice(0, 20)
        return (
          <div className="space-y-2">
            <Card className="card-pad space-y-2">
              <SectionTitle title={tx('قيد يدوي جديد')} hint={tx('مدين = دائن — بيظهر في دفتر اليومية والميزان فورًا')} />
              <div className="grid sm:grid-cols-3 gap-2">
                <Field label={tx('التاريخ')}>
                  <input className="input" type="date" value={manForm.at} onChange={(e) => setManForm({ ...manForm, at: e.target.value })} />
                </Field>
                <Field label={tx('البيان')}>
                  <input className="input" value={manForm.desc} onChange={(e) => setManForm({ ...manForm, desc: e.target.value })} placeholder={tx('مثال: إيجار شهر ديسمبر')} />
                </Field>
                <Field label={tx('مرجع (اختياري)')}>
                  <input className="input" value={manForm.ref} onChange={(e) => setManForm({ ...manForm, ref: e.target.value })} />
                </Field>
              </div>
              <div className="space-y-1.5">
                {manForm.lines.map((l, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <select
                      className="input flex-1"
                      value={l.code}
                      onChange={(e) => {
                        const lines = manForm.lines.slice()
                        lines[i] = { ...l, code: e.target.value }
                        setManForm({ ...manForm, lines })
                      }}
                    >
                      {ACCOUNTS.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} · {tx(a.ar)}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input w-24 text-end tabular-nums"
                      dir="ltr"
                      inputMode="decimal"
                      placeholder={tx('مدين')}
                      value={l.debit}
                      onChange={(e) => {
                        const lines = manForm.lines.slice()
                        lines[i] = { ...l, debit: e.target.value.replace(/[^0-9.-]/g, ''), credit: '' }
                        setManForm({ ...manForm, lines })
                      }}
                    />
                    <input
                      className="input w-24 text-end tabular-nums"
                      dir="ltr"
                      inputMode="decimal"
                      placeholder={tx('دائن')}
                      value={l.credit}
                      onChange={(e) => {
                        const lines = manForm.lines.slice()
                        lines[i] = { ...l, credit: e.target.value.replace(/[^0-9.-]/g, ''), debit: '' }
                        setManForm({ ...manForm, lines })
                      }}
                    />
                    <button
                      className="text-slate-500 hover:text-coral px-1"
                      onClick={() => setManForm({ ...manForm, lines: manForm.lines.filter((_, idx) => idx !== i) })}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
                <button className="btn-dark text-[12px]" onClick={() => setManForm({ ...manForm, lines: [...manForm.lines, { code: '1000', debit: '', credit: '' }] })}>
                  {tx('سطر جديد')}
                </button>
              </div>
              <div className="flex items-center gap-3 text-[12px]">
                <span className="text-slate-400">
                  {tx('مدين')}: <b className="text-slate-200">{money(debit, cur)}</b>
                </span>
                <span className="text-slate-400">
                  {tx('دائن')}: <b className="text-slate-200">{money(credit, cur)}</b>
                </span>
                {err ? <span className="text-coral font-bold">{err}</span> : <span className="text-mint font-bold">{tx('متوازن')}</span>}
              </div>
              <button
                className="btn-gold"
                disabled={!!err}
                onClick={() => {
                  if (err) return toast.push(err, 'err')
                  const row: ManualEntry = {
                    id: uid('man'),
                    businessId: business.id,
                    // القيد بيتسجل على الفرع المختار (كان بياخد أول فرع دايمًا)
                    branchId: branch?.id || branches.find((b) => b.businessId === business.id)?.id,
                    at: new Date(manForm.at + 'T12:00:00').toISOString(),
                    desc: manForm.desc.trim() || tx('قيد يدوي'),
                    ref: manForm.ref.trim() || undefined,
                    lines: used.map((l) => ({
                      code: l.code,
                      debit: Math.round((Number(l.debit) || 0) * 100) / 100,
                      credit: Math.round((Number(l.credit) || 0) * 100) / 100
                    })),
                    createdAt: new Date().toISOString()
                  }
                  insert('manualEntries', row as never)
                  setManForm({ at: dateKey(), desc: '', ref: '', lines: [{ code: '6000', debit: '', credit: '' }, { code: '1000', debit: '', credit: '' }] })
                  toast.push(tx('تم تسجيل القيد ✓'))
                }}
              >
                {tx('حفظ القيد')}
              </button>
            </Card>

            <Card>
              <div className="p-3 border-b border-white/10 text-[13px] font-bold">{tx('قيود يدوية مسجلة')}</div>
              <div className="divide-y divide-white/5">
                {saved.map((m) => (
                  <div key={m.id} className="p-2.5 text-[12px]">
                    <div className="flex items-center gap-2">
                      <b>{m.desc}</b>
                      {m.ref ? <Badge tone="slate">{m.ref}</Badge> : null}
                      <span className="ms-auto text-slate-500 text-[11px]" dir="ltr">
                        {m.at.slice(0, 10)}
                      </span>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {m.lines.map((l, i) => (
                        <div key={i} className="flex gap-2 text-[11.5px]">
                          <span className="flex-1 truncate text-slate-300">
                            {l.code} · {tx(accountName(l.code))}
                          </span>
                          <span className="w-24 text-end tabular-nums">{l.debit ? money(l.debit, cur) : ''}</span>
                          <span className="w-24 text-end tabular-nums text-mint">{l.credit ? money(l.credit, cur) : ''}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {!saved.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('مفيش قيود يدوية لسه')}</div>}
              </div>
            </Card>
          </div>
        )
      })()}

      {tab === 'purchases' && (() => {
        const net = Number(pinvForm.net) || 0
        const rate = Number(pinvForm.taxRate) || 0
        const tax = Math.round(net * (rate / 100) * 100) / 100
        const total = Math.round((net + tax) * 100) / 100
        const err = net <= 0 ? tx('الصافي لازم يكون أكبر من صفر') : rate < 0 ? tx('نسبة الضريبة ممنوعة تكون سالبة') : ''
        const saved = (data.purchaseInvoices || []).filter((p) => p.businessId === business.id).slice(0, 20)
        return (
          <div className="space-y-2">
            <Card className="card-pad space-y-2">
              <SectionTitle title={tx('فاتورة شراء بضريبة مدخلات')} hint={tx('بتزيد المخزون/المصروف وبتحط ضريبة المدخلات على حسابها — المستحق بيقل')} />
              <div className="grid sm:grid-cols-3 gap-2">
                <Field label={tx('المورد')}>
                  <input className="input" value={pinvForm.supplierName} onChange={(e) => setPinvForm({ ...pinvForm, supplierName: e.target.value })} />
                </Field>
                <Field label={tx('رقم الفاتورة')}>
                  <input className="input" dir="ltr" value={pinvForm.number} onChange={(e) => setPinvForm({ ...pinvForm, number: e.target.value })} />
                </Field>
                <Field label={tx('التاريخ')}>
                  <input className="input" type="date" value={pinvForm.at} onChange={(e) => setPinvForm({ ...pinvForm, at: e.target.value })} />
                </Field>
                <Field label={tx('الصافي قبل الضريبة')}>
                  <input className="input tabular-nums" dir="ltr" inputMode="decimal" value={pinvForm.net} onChange={(e) => setPinvForm({ ...pinvForm, net: e.target.value.replace(/[^0-9.-]/g, '') })} />
                </Field>
                <Field label={tx('نسبة الضريبة %')}>
                  <input className="input tabular-nums" dir="ltr" inputMode="decimal" value={pinvForm.taxRate} onChange={(e) => setPinvForm({ ...pinvForm, taxRate: e.target.value.replace(/[^0-9.-]/g, '') })} />
                </Field>
                <Field label={tx('يتحسب على')}>
                  <select className="input" value={pinvForm.debitCode} onChange={(e) => setPinvForm({ ...pinvForm, debitCode: e.target.value })}>
                    <option value="1200">{tx('المخزون')}</option>
                    <option value="6000">{tx('مصروفات تشغيل')}</option>
                    <option value="5000">{tx('تكلفة المبيعات')}</option>
                  </select>
                </Field>
                <Field label={tx('السداد')}>
                  <select className="input" value={pinvForm.paidBy} onChange={(e) => setPinvForm({ ...pinvForm, paidBy: e.target.value as PurchaseInvoice['paidBy'] })}>
                    <option value="cash">{tx('كاش')}</option>
                    <option value="card">{tx('كارت / بنك')}</option>
                    <option value="wallet">{tx('محفظة إلكترونية')}</option>
                    <option value="account">{tx('على الحساب (ذمم موردين)')}</option>
                  </select>
                </Field>
              </div>
              <div className="flex items-center gap-3 text-[12px]">
                <span className="text-slate-400">
                  {tx('الضريبة')}: <b className="text-slate-200">{money(tax, cur)}</b>
                </span>
                <span className="text-slate-400">
                  {tx('الإجمالي')}: <b className="text-gold-200">{money(total, cur)}</b>
                </span>
                {err ? <span className="text-coral font-bold">{err}</span> : null}
              </div>
              <button
                className="btn-gold"
                disabled={!!err}
                onClick={() => {
                  if (err) return toast.push(err, 'err')
                  const row: PurchaseInvoice = {
                    id: uid('pinv'),
                    businessId: business.id,
                    // فاتورة الشراء بتتسجل على الفرع المختار
                    branchId: branch?.id || branches.find((b) => b.businessId === business.id)?.id,
                    at: new Date(pinvForm.at + 'T12:00:00').toISOString(),
                    supplierName: pinvForm.supplierName.trim() || tx('مورد'),
                    number: pinvForm.number.trim() || undefined,
                    net: Math.round(net * 100) / 100,
                    taxRate: rate,
                    tax,
                    total,
                    debitCode: pinvForm.debitCode,
                    paidBy: pinvForm.paidBy,
                    note: pinvForm.note.trim() || undefined,
                    createdAt: new Date().toISOString()
                  }
                  insert('purchaseInvoices', row as never)
                  setPinvForm({ ...pinvForm, supplierName: '', number: '', net: '', note: '' })
                  toast.push(tx('تم تسجيل فاتورة الشراء ✓'))
                }}
              >
                {tx('حفظ فاتورة الشراء')}
              </button>
            </Card>

            <Card>
              <div className="p-3 border-b border-white/10 text-[13px] font-bold">{tx('فواتير الشراء')}</div>
              <div className="divide-y divide-white/5">
                {saved.map((p) => (
                  <div key={p.id} className="p-2.5 flex items-center gap-2 text-[12px]">
                    <b className="flex-1 truncate">
                      {p.supplierName}
                      {p.number ? ' · ' + p.number : ''}
                    </b>
                    <span className="text-slate-400">
                      {tx('ضريبة')} {money(p.tax, cur)}
                    </span>
                    <span className="text-gold-200 font-bold">{money(p.total, cur)}</span>
                    <span className="text-slate-500 text-[11px]" dir="ltr">
                      {p.at.slice(0, 10)}
                    </span>
                  </div>
                ))}
                {!saved.length && <div className="text-[12.5px] text-slate-500 py-6 text-center">{tx('مفيش فواتير شراء لسه')}</div>}
              </div>
            </Card>
          </div>
        )
      })()}

      </Card>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between text-[12.5px] py-1 ${strong ? 'font-black border-t border-white/10 pt-2' : ''}`}>
      <span className="text-slate-300">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

function accountNameOf(code: string) {
  const map: Record<string, string> = {
    '1000': 'النقدية بالصندوق',
    '1010': 'تحصيل كارت / بنك',
    '1020': 'محافظ إلكترونية',
    '1100': 'ذمم عملاء',
    '1200': 'المخزون',
    '1300': 'سلف الموظفين',
    '2000': 'ضريبة مخرجات',
    '2010': 'ضريبة مدخلات',
    '2020': 'ذمم موردين',
    '2100': 'مرتبات مستحقة',
    '3000': 'حقوق الملكية',
    '3100': 'أرباح محتجزة',
    '4000': 'إيرادات المبيعات',
    '4010': 'إيرادات التوصيل',
    '4020': 'إكراميات',
    '4100': 'مرتجعات',
    '5000': 'تكلفة المبيعات',
    '6000': 'مصروفات تشغيل',
    '6100': 'مرتبات وأجور'
  }
  return map[code] || code
}
