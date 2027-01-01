'use client'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Stat, Tabs, useConfirm, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { csvDownload, fmtDate, fmtDateTime, money, num, uid } from '@/lib/utils'
import {
  DEFAULT_PAY_METHODS,
  OPTIONAL_PAY_METHODS,
  PAY_KINDS,
  PAY_STATE_LABEL,
  PAY_STATE_TONE,
  kindLabel,
  missingMethods,
  payState,
  purchasePaid,
  salePaid
} from '@/lib/pay'
import type { PaymentAccount, PaymentTxn, PurchaseOrder, Sale } from '@/lib/types'
import { NoAccess } from '@/components/NoAccess'

type DocType = 'sale' | 'purchase' | 'saleReturn' | 'purchaseReturn' | 'refund' | 'exchange' | 'none'

type Draft = {
  id?: string
  docType: DocType
  direction: 'in' | 'out'
  methodId: string
  amount: string
  cashReceived: string
  at: string
  invoice: string
  ref: string
  note: string
  status: 'done' | 'pending' | 'cancelled'
}

const DOC_TYPES: { key: DocType; label: string; dir: 'in' | 'out' }[] = [
  { key: 'none', label: 'مستقلة — بدون مستند', dir: 'in' },
  { key: 'sale', label: 'فاتورة بيع', dir: 'in' },
  { key: 'purchase', label: 'أمر شراء', dir: 'out' },
  { key: 'saleReturn', label: 'مرتجع مبيعات', dir: 'out' },
  { key: 'purchaseReturn', label: 'مرتجع مشتريات', dir: 'in' },
  { key: 'refund', label: 'مردود للعميل', dir: 'out' },
  { key: 'exchange', label: 'استبدال', dir: 'in' }
]

const DOC_LABEL: Record<string, string> = {
  none: 'مستقلة',
  sale: 'فاتورة',
  purchase: 'أمر شراء',
  saleReturn: 'مرتجع مبيعات',
  purchaseReturn: 'مرتجع مشتريات',
  refund: 'مردود',
  exchange: 'استبدال',
  expense: 'مصروف',
  wholesale: 'جملة'
}

const nowLocal = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const emptyDraft = (methodId = ''): Draft => ({
  docType: 'none',
  direction: 'in',
  cashReceived: '',
  methodId,
  amount: '',
  at: nowLocal(),
  invoice: '',
  ref: '',
  note: '',
  status: 'done'
})

export default function PayPage() {
  const { tx } = useT()
  const { business, branch, user, rows, insert, update, remove, can } = useApp()
  const toast = useToast()
  const confirm = useConfirm()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState('txns')
  const [draft, setDraft] = useState<Draft | null>(null)

  const methods = rows<PaymentAccount>('paymentAccounts')
  const txns = rows<PaymentTxn>('paymentTxns')
  const sales = rows<Sale>('sales')
  const purchases = rows<PurchaseOrder>('purchaseOrders')

  // كل حساب جديد بيبدأ بالطرق الثلاثة الافتراضية
  useEffect(() => {
    if (!business) return
    if (methods.length) return
    for (const m of DEFAULT_PAY_METHODS) {
      insert('paymentAccounts', { id: uid('pm'), businessId: business.id, name: m.name, kind: m.kind, active: true, system: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, methods.length])

  const activeMethods = methods.filter((m) => m.active)
  const methodName = (id: string) => methods.find((m) => m.id === id)?.name || '—'

  // ---------- filters ----------
  const [q, setQ] = useState('')
  const [fMethod, setFMethod] = useState('all')
  const [fDir, setFDir] = useState('all')
  const [fLink, setFLink] = useState('all')
  const [fStatus, setFStatus] = useState('all')

  const filtered = useMemo(() => {
    const t = q.trim()
    return txns
      .filter((x) => fMethod === 'all' || x.methodId === fMethod)
      .filter((x) => fDir === 'all' || x.direction === fDir)
      .filter((x) => fStatus === 'all' || x.status === fStatus)
      .filter((x) => (fLink === 'all' ? true : fLink === 'linked' ? !!x.invoiceId : !x.invoiceId))
      .filter((x) => !t || (x.ref || '').includes(t) || (x.note || '').includes(t) || String(x.invoiceNumber || '').includes(t) || (x.methodName || '').includes(t))
      .slice()
      .sort((a, b) => +new Date(b.at) - +new Date(a.at))
  }, [txns, q, fMethod, fDir, fLink, fStatus])

  const inTotal = txns.filter((x) => x.status !== 'cancelled' && x.direction === 'in').reduce((a, x) => a + x.amount, 0)
  const outTotal = txns.filter((x) => x.status !== 'cancelled' && x.direction === 'out').reduce((a, x) => a + x.amount, 0)
  const unlinked = txns.filter((x) => !x.invoiceId && x.status !== 'cancelled')

  // ---------- invoice options ----------
  const openSales = sales.filter((s) => s.status !== 'void')
  const invoiceOptions = useMemo(() => {
    const list: { key: string; label: string; remaining: number; total: number }[] = []
    const want = draft?.docType || 'none'
    if (want === 'none') return list
    const withSales = want === 'sale' || want === 'saleReturn' || want === 'refund' || want === 'exchange'
    if (!withSales) {
      for (const p of purchases) {
        const paid = purchasePaid(p, txns)
        list.push({
          key: `purchase:${p.id}`,
          label: `${tx('أمر شراء')} #${p.number} — ${p.supplierName || tx('بدون مورد')} — ${money(p.total, cur)}`,
          remaining: Math.max(0, p.total - paid),
          total: p.total
        })
      }
      return list
    }
    for (const s of openSales) {
      const paid = salePaid(s, txns)
      list.push({
        key: `sale:${s.id}`,
        label: `${tx('فاتورة')} #${s.number} — ${s.customerName || tx('عميل نقدي')} — ${money(s.total, cur)}`,
        remaining: Math.max(0, s.total - paid),
        total: s.total
      })
    }
    return list
  }, [openSales, purchases, txns, cur, tx, draft?.docType])

  const invoiceLabel = (x: PaymentTxn) => {
    const name = x.invoiceType ? DOC_LABEL[x.invoiceType] : ''
    if (!x.invoiceType) return '—'
    if (!x.invoiceId) return tx(name)
    return `${tx(name)} #${x.invoiceNumber}`
  }

  // ---------- txn dialog ----------
  const openNew = () => setDraft(emptyDraft(''))
  const openEdit = (x: PaymentTxn) =>
    setDraft({
      id: x.id,
      docType: (x.invoiceType as DocType) || 'none',
      cashReceived: x.cashReceived ? String(x.cashReceived) : '',
      direction: x.direction,
      methodId: x.methodId,
      amount: String(x.amount),
      at: x.at.slice(0, 16),
      invoice: x.invoiceId ? `${x.invoiceType}:${x.invoiceId}` : '',
      ref: x.ref || '',
      note: x.note || '',
      status: x.status
    })

  const saveTxn = () => {
    if (!draft || !business) return
    const amount = Number(draft.amount)
    if (!draft.methodId) return toast.push(tx('اختار طريقة الدفع'), 'err')
    if (!(amount > 0)) return toast.push(tx('المبلغ لازم يكون أكبر من صفر'), 'err')
    const m = methods.find((x) => x.id === draft.methodId)
    const [kind, invId] = draft.invoice ? draft.invoice.split(':') : ['', '']
    const inv =
      kind === 'sale' ? sales.find((s) => s.id === invId) : kind === 'purchase' ? purchases.find((p) => p.id === invId) : undefined
    const isCash = (m?.kind || 'other') === 'cash'
    const received = Number(draft.cashReceived) || 0
    const row: PaymentTxn = {
      id: draft.id || uid('pay'),
      businessId: business.id,
      // الفرع المختار في الهيدر (وهو مضمون إنه جوه نطاق المستخدم) — مش أول فرع في القائمة
      branchId: branch?.id || user?.branchIds?.[0],
      at: new Date(draft.at).toISOString(),
      methodId: draft.methodId,
      methodName: m?.name || '',
      methodKind: m?.kind || 'other',
      direction: draft.direction,
      amount,
      invoiceType: draft.docType === 'none' ? undefined : draft.docType,
      invoiceId: inv?.id,
      invoiceNumber: inv?.number,
      cashReceived: isCash && received > 0 ? received : undefined,
      change: isCash && received > 0 ? Math.max(0, received - amount) : undefined,
      ref: draft.ref.trim() || undefined,
      note: draft.note.trim() || undefined,
      status: draft.status,
      staffId: user?.id,
      staffName: user?.name
    }
    if (draft.id) {
      update('paymentTxns', draft.id, row)
      toast.push(tx('تم تحديث المعاملة'))
    } else {
      insert('paymentTxns', row)
      toast.push(`${tx('تم تسجيل المعاملة')} — ${tx(m?.name || '')}`)
    }
    setDraft(null)
  }

  const delTxn = async (x: PaymentTxn) => {
    if (!(await confirm({ title: tx('حذف المعاملة'), body: `${money(x.amount, cur)} — ${x.methodName}`, danger: true, ok: tx('احذف') }))) return
    remove('paymentTxns', x.id)
    toast.push(tx('اتحذفت المعاملة'))
  }

  // ---------- methods ----------
  const [mDraft, setMDraft] = useState<{ id?: string; name: string; kind: PaymentAccount['kind']; ref: string; active: boolean } | null>(null)
  const saveMethod = () => {
    if (!mDraft || !business) return
    if (!mDraft.name.trim()) return toast.push(tx('اسم الطريقة مطلوب'), 'err')
    if (mDraft.id) {
      update('paymentAccounts', mDraft.id, { name: mDraft.name.trim(), kind: mDraft.kind, ref: mDraft.ref.trim(), active: mDraft.active })
      toast.push(tx('تم تحديث الطريقة'))
    } else {
      insert('paymentAccounts', { id: uid('pm'), businessId: business.id, name: mDraft.name.trim(), kind: mDraft.kind, ref: mDraft.ref.trim(), active: mDraft.active })
      toast.push(tx('تمت إضافة الطريقة'))
    }
    setMDraft(null)
  }
  const addPreset = (m: { name: string; kind: PaymentAccount['kind'] }) => {
    if (!business) return
    insert('paymentAccounts', { id: uid('pm'), businessId: business.id, name: m.name, kind: m.kind, active: true })
    toast.push(tx('تمت إضافة الطريقة'))
  }

  // ---------- report ----------
  const byMethod = useMemo(() => {
    return activeMethods.concat(methods.filter((m) => !m.active)).map((m) => {
      const list = txns.filter((x) => x.methodId === m.id && x.status !== 'cancelled')
      const inSum = list.filter((x) => x.direction === 'in').reduce((a, x) => a + x.amount, 0)
      const outSum = list.filter((x) => x.direction === 'out').reduce((a, x) => a + x.amount, 0)
      return { m, count: list.length, inSum, outSum, net: inSum - outSum }
    })
  }, [methods, txns])

  const openInvoices = useMemo(() => {
    const salesOpen = openSales
      .map((s) => ({ label: `${tx('فاتورة')} #${s.number}`, total: s.total, paid: salePaid(s, txns) }))
      .filter((r) => payState(r.total, r.paid) === 'partial' || payState(r.total, r.paid) === 'unpaid')
    const poOpen = purchases
      .map((p) => ({ label: `${tx('أمر شراء')} #${p.number}`, total: p.total, paid: purchasePaid(p, txns) }))
      .filter((r) => payState(r.total, r.paid) === 'partial' || payState(r.total, r.paid) === 'unpaid')
    return { salesOpen, poOpen }
  }, [openSales, purchases, txns, tx])

  const docTotals = useMemo(() => {
    const keys = ['sale', 'purchase', 'saleReturn', 'purchaseReturn', 'refund', 'exchange', 'none']
    return keys.map((key) => {
      const list = txns.filter((x) => x.status !== 'cancelled' && ((x.invoiceType || 'none') === key))
      return {
        key,
        count: list.length,
        inSum: list.filter((x) => x.direction === 'in').reduce((a, x) => a + x.amount, 0),
        outSum: list.filter((x) => x.direction === 'out').reduce((a, x) => a + x.amount, 0)
      }
    })
  }, [txns])
  const cashIn = txns.filter((x) => x.status !== 'cancelled' && x.cashReceived).reduce((a, x) => a + (x.cashReceived || 0), 0)
  const cashChange = txns.filter((x) => x.status !== 'cancelled' && x.change).reduce((a, x) => a + (x.change || 0), 0)

  if (!business) return <Empty text={tx('محتاج حساب شغال عشان تسجل معاملات')} icon="card" />

  // الشاشة دي مش من صلاحيات المستخدم: الناف بار بيخفيها، والحارس ده بيمنع الوصول بالرابط
  if (!can('accounting', branch?.id)) {
    return <NoAccess what={'ملك الدفع محتاج صلاحية «المحاسبي».'} />
  }
  return (
    <div className="space-y-4">
      <SectionTitle
        title={tx('ملك الدفع')}
        hint={tx('تسجيل ومتابعة كل المدفوعات — مفيش فلوس بتتحرك ولا ربط ببنوك أو بوابات دفع')}
        action={
          <button className="btn btn-gold" onClick={openNew}>
            <Icon name="plus" size={16} /> {tx('معاملة جديدة')}
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={tx('داخل')} value={money(inTotal, cur)} icon="cash" tone="mint" />
        <Stat label={tx('خارج')} value={money(outTotal, cur)} icon="minus" tone="coral" />
        <Stat label={tx('الصافي')} value={money(inTotal - outTotal, cur)} icon="card" tone="gold" />
        <Stat label={tx('مش مربوطة بفاتورة')} value={money(unlinked.reduce((a, x) => a + (x.direction === 'in' ? x.amount : -x.amount), 0), cur)} sub={`${num(unlinked.length)} ${tx('معاملة')}`} icon="tag" tone="sky" />
      </div>

      <Tabs
        tabs={[
          { key: 'txns', label: 'المعاملات', badge: txns.length },
          { key: 'methods', label: 'طرق الدفع', badge: methods.length },
          { key: 'reports', label: 'التقارير' }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'txns' && (
        <Card className="p-3 space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[180px]">
              <input className="input w-full ps-9" placeholder={tx('ابحث بمرجع أو ملاحظة أو رقم فاتورة')} value={q} onChange={(e) => setQ(e.target.value)} />
              <Icon name="search" size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-500" />
            </div>
            <select className="input w-auto" value={fMethod} onChange={(e) => setFMethod(e.target.value)}>
              <option value="all">{tx('كل الطرق')}</option>
              {methods.map((m) => (
                <option key={m.id} value={m.id}>{tx(m.name)}</option>
              ))}
            </select>
            <select className="input w-auto" value={fDir} onChange={(e) => setFDir(e.target.value)}>
              <option value="all">{tx('داخل وخارج')}</option>
              <option value="in">{tx('داخل')}</option>
              <option value="out">{tx('خارج')}</option>
            </select>
            <select className="input w-auto" value={fLink} onChange={(e) => setFLink(e.target.value)}>
              <option value="all">{tx('الكل')}</option>
              <option value="linked">{tx('مرتبطة بفاتورة')}</option>
              <option value="unlinked">{tx('مستقلة')}</option>
            </select>
            <select className="input w-auto" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
              <option value="all">{tx('كل الحالات')}</option>
              <option value="done">{tx('منفذة')}</option>
              <option value="pending">{tx('معلقة')}</option>
              <option value="cancelled">{tx('ملغية')}</option>
            </select>
            <button
              className="btn btn-ghost"
              onClick={() =>
                csvDownload(
                  `king-pay-${Date.now()}.csv`,
                  [
                    [tx('التاريخ'), tx('الطريقة'), tx('الاتجاه'), tx('المبلغ'), tx('الفاتورة'), tx('مرجع'), tx('ملاحظة'), tx('الحالة')],
                    ...filtered.map((x) => [
                      fmtDateTime(x.at),
                      x.methodName,
                      x.direction === 'in' ? tx('داخل') : tx('خارج'),
                      x.amount,
                      x.invoiceId ? `${x.invoiceType} #${x.invoiceNumber}` : '',
                      x.ref || '',
                      x.note || '',
                      x.status
                    ])
                  ]
                )
              }
            >
              <Icon name="download" size={16} /> {tx('تصدير')}
            </button>
          </div>

          {filtered.length === 0 ? (
            <Empty text={tx('مفيش معاملات بالفلتر ده')} icon="card" action={<button className="btn btn-gold" onClick={openNew}>{tx('سجّل أول معاملة')}</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-slate-400">
                  <tr className="text-start">
                    <th className="p-2 text-start">{tx('التاريخ')}</th>
                    <th className="p-2 text-start">{tx('الطريقة')}</th>
                    <th className="p-2 text-start">{tx('المبلغ')}</th>
                    <th className="p-2 text-start">{tx('الاتجاه')}</th>
                    <th className="p-2 text-start">{tx('الفاتورة')}</th>
                    <th className="p-2 text-start">{tx('مرجع / ملاحظة')}</th>
                    <th className="p-2 text-start">{tx('الحالة')}</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((x) => (
                    <tr key={x.id} className="border-t border-white/5">
                      <td className="p-2 whitespace-nowrap">{fmtDate(x.at)}</td>
                      <td className="p-2">
                        <div className="font-bold">{tx(x.methodName)}</div>
                        <div className="text-[11px] text-slate-500">{tx(kindLabel(x.methodKind))}</div>
                      </td>
                      <td className={`p-2 font-extrabold whitespace-nowrap ${x.direction === 'in' ? 'text-mint-300' : 'text-coral-300'}`}>
                        {x.direction === 'in' ? '+' : '−'} {money(x.amount, cur)}
                        {x.cashReceived ? (
                          <div className="text-[10.5px] font-normal text-slate-500">
                            {tx('دفع')} {money(x.cashReceived, cur)} · {tx('الباقي')} {money(x.change || 0, cur)}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2">
                        <Badge tone={x.direction === 'in' ? 'mint' : 'coral'}>{x.direction === 'in' ? tx('داخل') : tx('خارج')}</Badge>
                      </td>
                      <td className="p-2 whitespace-nowrap">{invoiceLabel(x)}</td>
                      <td className="p-2 max-w-[220px]">
                        {x.ref && <div className="font-bold">{x.ref}</div>}
                        {x.note && <div className="text-[11px] text-slate-500 truncate">{x.note}</div>}
                        {!x.ref && !x.note && <span className="text-slate-600">—</span>}
                      </td>
                      <td className="p-2">
                        <Badge tone={x.status === 'done' ? 'mint' : x.status === 'pending' ? 'gold' : 'slate'}>
                          {x.status === 'done' ? tx('منفذة') : x.status === 'pending' ? tx('معلقة') : tx('ملغية')}
                        </Badge>
                      </td>
                      <td className="p-2 whitespace-nowrap">
                        <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => openEdit(x)} aria-label={tx('تعديل')}>
                          <Icon name="edit" size={15} />
                        </button>
                        <button className="p-1.5 rounded-lg hover:bg-white/10 text-coral-300" onClick={() => delTxn(x)} aria-label={tx('حذف')}>
                          <Icon name="trash" size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'methods' && (
        <div className="space-y-3">
          <Card className="p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="font-extrabold text-[13px]">{tx('طرق الدفع')}</div>
              <button className="btn btn-gold" onClick={() => setMDraft({ name: '', kind: 'cash', ref: '', active: true })}>
                <Icon name="plus" size={16} /> {tx('طريقة جديدة')}
              </button>
            </div>
            <div className="space-y-1.5">
              {methods.map((m) => {
                const used = txns.filter((x) => x.methodId === m.id).length
                return (
                  <div key={m.id} className="flex items-center gap-2 p-2 rounded-lg bg-ink-800/60">
                    <Icon name={m.kind === 'cash' ? 'cash' : 'card'} size={16} className={m.active ? 'text-gold-300' : 'text-slate-600'} />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[13px]">{tx(m.name)}</div>
                      <div className="text-[11px] text-slate-500">
                        {tx(kindLabel(m.kind))}
                        {m.ref ? ` · ${m.ref}` : ''}
                        {` · ${num(used)} ${tx('معاملة')}`}
                      </div>
                    </div>
                    <button
                      className={`chip ${m.active ? 'chip-on' : ''}`}
                      onClick={() => update('paymentAccounts', m.id, { active: !m.active })}
                    >
                      {m.active ? tx('مفعّلة') : tx('متعطلة')}
                    </button>
                    <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setMDraft({ id: m.id, name: m.name, kind: m.kind, ref: m.ref || '', active: m.active })}>
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      className="p-1.5 rounded-lg hover:bg-white/10 text-coral-300 disabled:opacity-30"
                      disabled={!!m.system || used > 0}
                      title={m.system ? tx('الطرق الافتراضية بتتعطّل بدل ما تتحذف') : used ? tx('في معاملات مسجلة عليها') : tx('حذف')}
                      onClick={async () => {
                        if (!(await confirm({ title: tx('حذف الطريقة'), body: m.name, danger: true, ok: tx('احذف') }))) return
                        remove('paymentAccounts', m.id)
                        toast.push(tx('اتحذفت الطريقة'))
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                )
              })}
              {methods.length === 0 && <Empty text={tx('مفيش طرق دفع لسه')} icon="card" />}
            </div>
          </Card>

          <Card className="p-3">
            <div className="font-extrabold text-[13px] mb-1">{tx('طرق جاهزة تضيفها بضغطة')}</div>
            <div className="text-[11.5px] text-slate-500 mb-2">{tx('للحسابات اللي برّه مصر (السعودية والخليج) — تسجيل بس، مفيش ربط بأي بنك')}</div>
            <div className="flex flex-wrap gap-2">
              {missingMethods(methods).map((m) => (
                <button key={m.name} className="chip" onClick={() => addPreset(m)}>
                  <Icon name="plus" size={13} /> {m.name}
                  {m.region ? <span className="text-[10px] text-slate-500 ms-1">({tx(m.region)})</span> : null}
                </button>
              ))}
              {missingMethods(methods).length === 0 && <span className="text-[12px] text-slate-500">{tx('كل الطرق الجاهزة مضافة')}</span>}
            </div>
          </Card>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          <Card className="p-3">
            <div className="font-extrabold text-[13px] mb-2">{tx('الإجماليات لكل طريقة')}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-slate-400">
                  <tr>
                    <th className="p-2 text-start">{tx('الطريقة')}</th>
                    <th className="p-2 text-start">{tx('عدد المعاملات')}</th>
                    <th className="p-2 text-start">{tx('داخل')}</th>
                    <th className="p-2 text-start">{tx('خارج')}</th>
                    <th className="p-2 text-start">{tx('الصافي')}</th>
                  </tr>
                </thead>
                <tbody>
                  {byMethod.map((r) => (
                    <tr key={r.m.id} className="border-t border-white/5">
                      <td className="p-2 font-bold">
                        {tx(r.m.name)} {!r.m.active && <span className="text-[10px] text-slate-500">({tx('متعطلة')})</span>}
                      </td>
                      <td className="p-2">{num(r.count)}</td>
                      <td className="p-2 text-mint-300">{money(r.inSum, cur)}</td>
                      <td className="p-2 text-coral-300">{money(r.outSum, cur)}</td>
                      <td className="p-2 font-extrabold">{money(r.net, cur)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/10 font-extrabold">
                    <td className="p-2">{tx('الإجمالي')}</td>
                    <td className="p-2">{num(txns.filter((x) => x.status !== 'cancelled').length)}</td>
                    <td className="p-2 text-mint-300">{money(inTotal, cur)}</td>
                    <td className="p-2 text-coral-300">{money(outTotal, cur)}</td>
                    <td className="p-2">{money(inTotal - outTotal, cur)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <Card className="p-3">
            <div className="font-extrabold text-[13px] mb-2">{tx('حسب نوع المستند')}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-slate-400">
                  <tr>
                    <th className="p-2 text-start">{tx('النوع')}</th>
                    <th className="p-2 text-start">{tx('عدد المعاملات')}</th>
                    <th className="p-2 text-start">{tx('داخل')}</th>
                    <th className="p-2 text-start">{tx('خارج')}</th>
                  </tr>
                </thead>
                <tbody>
                  {docTotals.map((r) => (
                    <tr key={r.key} className="border-t border-white/5">
                      <td className="p-2 font-bold">{tx(DOC_LABEL[r.key] || r.key)}</td>
                      <td className="p-2">{num(r.count)}</td>
                      <td className="p-2 text-mint-300">{money(r.inSum, cur)}</td>
                      <td className="p-2 text-coral-300">{money(r.outSum, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2 text-[12px]">
              <div className="p-2 rounded-lg bg-ink-800/60">
                {tx('إجمالي الكاش المستلم')} <b className="text-gold-300">{money(cashIn, cur)}</b>
              </div>
              <div className="p-2 rounded-lg bg-ink-800/60">
                {tx('إجمالي الباقي المرتجع')} <b className="text-coral-300">{money(cashChange, cur)}</b>
              </div>
            </div>
          </Card>

          <Card className="p-3">
            <div className="font-extrabold text-[13px] mb-2">{tx('معاملات مش مربوطة بفاتورة')}</div>
            {unlinked.length === 0 ? (
              <div className="text-[12px] text-slate-500">{tx('كل المعاملات مربوطة بفواتير')}</div>
            ) : (
              <div className="space-y-1">
                {unlinked.slice(0, 12).map((x) => (
                  <div key={x.id} className="flex items-center justify-between text-[12.5px] p-1.5 rounded bg-ink-800/50">
                    <span className="text-slate-400">{fmtDate(x.at)} · {x.methodName}</span>
                    <span className={`font-bold ${x.direction === 'in' ? 'text-mint-300' : 'text-coral-300'}`}>
                      {x.direction === 'in' ? '+' : '−'} {money(x.amount, cur)}
                    </span>
                  </div>
                ))}
                {unlinked.length > 12 && <div className="text-[11.5px] text-slate-500">+{num(unlinked.length - 12)} {tx('غيرها')}</div>}
              </div>
            )}
          </Card>

          <Card className="p-3">
            <div className="font-extrabold text-[13px] mb-2">{tx('فواتير لسه فيها باقي')}</div>
            {openInvoices.salesOpen.length === 0 && openInvoices.poOpen.length === 0 ? (
              <div className="text-[12px] text-slate-500">{tx('مفيش فواتير مفتوحة')}</div>
            ) : (
              <div className="space-y-1">
                {[...openInvoices.salesOpen, ...openInvoices.poOpen].slice(0, 12).map((r) => {
                  const st = payState(r.total, r.paid)
                  return (
                    <div key={r.label} className="flex items-center justify-between text-[12.5px] p-1.5 rounded bg-ink-800/50">
                      <span className="font-bold">{r.label}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-slate-400">
                          {tx('مدفوع')} {money(r.paid, cur)} / {money(r.total, cur)}
                        </span>
                        <Badge tone={PAY_STATE_TONE[st]}>{tx(PAY_STATE_LABEL[st])}</Badge>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ---------- txn modal ---------- */}
      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? tx('تعديل معاملة') : tx('معاملة جديدة')}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setDraft(null)}>{tx('إلغاء')}</button>
            <button className="btn btn-gold" onClick={saveTxn}>{tx('حفظ')}</button>
          </>
        }
      >
        {draft && (
          <div className="space-y-3">
            <div className="seg w-full">
              <button className={`seg-btn flex-1 ${draft.direction === 'in' ? 'seg-btn-on' : ''}`} onClick={() => setDraft({ ...draft, direction: 'in' })}>
                {tx('داخل')}
              </button>
              <button className={`seg-btn flex-1 ${draft.direction === 'out' ? 'seg-btn-on' : ''}`} onClick={() => setDraft({ ...draft, direction: 'out' })}>
                {tx('خارج')}
              </button>
            </div>
            <Field label="طريقة الدفع" required>
              <select className="input" value={draft.methodId} onChange={(e) => setDraft({ ...draft, methodId: e.target.value })}>
                <option value="">{tx('اختار')}</option>
                {activeMethods.map((m) => (
                  <option key={m.id} value={m.id}>{tx(m.name)}</option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="المبلغ" required>
                <input className="input" inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0" />
              </Field>
              <Field label="التاريخ والوقت">
                <input className="input" type="datetime-local" value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} />
              </Field>
            </div>
            <Field label="نوع المستند" hint="فاتورة، أمر شراء، أو أي مرتجع/مردود/استبدال">
              <select
                className="input"
                value={draft.docType}
                onChange={(e) => {
                  const key = e.target.value as DocType
                  const meta = DOC_TYPES.find((d) => d.key === key)
                  setDraft({ ...draft, docType: key, invoice: '', direction: meta?.dir || draft.direction })
                }}
              >
                {DOC_TYPES.map((d) => (
                  <option key={d.key} value={d.key}>{tx(d.label)}</option>
                ))}
              </select>
            </Field>
            {draft.docType !== 'none' && (
              <Field label={draft.docType === 'purchase' || draft.docType === 'purchaseReturn' ? 'أمر الشراء' : 'الفاتورة'}>
                <select
                  className="input"
                  value={draft.invoice}
                  onChange={(e) => {
                    const key = e.target.value
                    const opt = invoiceOptions.find((o) => o.key === key)
                    setDraft({ ...draft, invoice: key, amount: opt && !draft.amount ? String(opt.remaining || opt.total) : draft.amount })
                  }}
                >
                  <option value="">{tx('اختار')}</option>
                  {invoiceOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                      {o.remaining > 0 ? ` · ${tx('المتبقي')} ${money(o.remaining, cur)}` : ` · ${tx('مدفوعة')}`}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {methods.find((m) => m.id === draft.methodId)?.kind === 'cash' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="المدفوع من العميل" hint="الكاش اللي اتدفع فعلًا">
                  <input className="input" inputMode="decimal" value={draft.cashReceived} onChange={(e) => setDraft({ ...draft, cashReceived: e.target.value })} placeholder="0" />
                </Field>
                <Field label="الباقي اللي اترجع">
                  <div className="input bg-ink-800/60 text-slate-300">
                    {money(Math.max(0, (Number(draft.cashReceived) || 0) - (Number(draft.amount) || 0)), cur)}
                  </div>
                </Field>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Field label="مرجع / رقم تحويل">
                <input className="input" value={draft.ref} onChange={(e) => setDraft({ ...draft, ref: e.target.value })} />
              </Field>
              <Field label="الحالة">
                <select className="input" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Draft['status'] })}>
                  <option value="done">{tx('منفذة')}</option>
                  <option value="pending">{tx('معلقة')}</option>
                  <option value="cancelled">{tx('ملغية')}</option>
                </select>
              </Field>
            </div>
            <Field label="ملاحظة">
              <input className="input" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>

      {/* ---------- method modal ---------- */}
      <Modal
        open={!!mDraft}
        onClose={() => setMDraft(null)}
        title={mDraft?.id ? tx('تعديل طريقة دفع') : tx('طريقة دفع جديدة')}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setMDraft(null)}>{tx('إلغاء')}</button>
            <button className="btn btn-gold" onClick={saveMethod}>{tx('حفظ')}</button>
          </>
        }
      >
        {mDraft && (
          <div className="space-y-3">
            <Field label="الاسم" required>
              <input className="input" value={mDraft.name} onChange={(e) => setMDraft({ ...mDraft, name: e.target.value })} placeholder={tx('مثال: محفظة فودافون')} />
            </Field>
            <Field label="النوع">
              <select className="input" value={mDraft.kind} onChange={(e) => setMDraft({ ...mDraft, kind: e.target.value as PaymentAccount['kind'] })}>
                {PAY_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>{tx(k.label)}</option>
                ))}
              </select>
            </Field>
            <Field label="رقم المحفظة أو الحساب" hint="اختياري — بيظهر لك بس">
              <input className="input" value={mDraft.ref} onChange={(e) => setMDraft({ ...mDraft, ref: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={mDraft.active} onChange={(e) => setMDraft({ ...mDraft, active: e.target.checked })} />
              {tx('مفعّلة في الكاشير')}
            </label>
          </div>
        )}
      </Modal>
    </div>
  )
}
