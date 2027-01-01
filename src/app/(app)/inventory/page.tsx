'use client'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { inBranch } from '@/lib/sales-scope'
import { carriedAt, productQtyAt, qtyAt } from '@/lib/stock-scope'
import { Badge, Card, Empty, Field, Modal, Tabs, useConfirm, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { fmtDate, fmtDateTime, money, num, uid, csvDownload } from '@/lib/utils'
import type { Category, PaymentAccount, PaymentTxn, Product, PurchaseOrder, RecipeLine, StockItem, Supplier } from '@/lib/types'
import { PAY_STATE_LABEL, PAY_STATE_TONE, payState, purchasePaid } from '@/lib/pay'
import { flatTree, productCount, wouldLoop } from '@/lib/categories'
import { stockItemCost } from '@/lib/costing'
import { useT } from '@/i18n/useT'

export default function InventoryPage() {
  const { tx } = useT()
  const { data, business, branches, branch, rows, insert, update, remove, adjustStock, adjustStockItem, receivePO, wasteStock, transferStock } = useApp()
  const toast = useToast()
  const confirm = useConfirm()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState('stock')
  const [trOpen, setTrOpen] = useState(false)
  const [trFrom, setTrFrom] = useState('')
  const [trTo, setTrTo] = useState('')
  const [trLines, setTrLines] = useState<{ productId: string; qty: string }[]>([{ productId: '', qty: '' }])
  const [trErr, setTrErr] = useState('')
  const [wasteOpen, setWasteOpen] = useState(false)
  const [wKind, setWKind] = useState<'product' | 'item'>('item')
  const [wId, setWId] = useState('')
  const [wQty, setWQty] = useState('')
  const [wReason, setWReason] = useState('')
  const [supDraft, setSupDraft] = useState<{ id?: string; name: string; phone: string; notes: string } | null>(null)
  const [supPay, setSupPay] = useState<{ supplier: Supplier; remaining: number } | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('')
  const [payPo, setPayPo] = useState('')
  const [payRef, setPayRef] = useState('')
  const [q, setQ] = useState('')
  const [moveFor, setMoveFor] = useState<Product | null>(null)
  const [moveType, setMoveType] = useState<'in' | 'out' | 'adjust'>('in')
  const [moveQty, setMoveQty] = useState(1)
  const [moveReason, setMoveReason] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [outOnly, setOutOnly] = useState(false)
  const [countItem, setCountItem] = useState<StockItem | null>(null)
  const [countQty, setCountQty] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('low') === '1') {
      setLowOnly(true)
      setTab('stock')
    }
  }, [])
  const [poOpen, setPoOpen] = useState(false)
  const [poLines, setPoLines] = useState<{ productId: string; qty: number; cost: number }[]>([])
  const [poSupplier, setPoSupplier] = useState('')
  const [itemEdit, setItemEdit] = useState<StockItem | null>(null)
  const [itemQ, setItemQ] = useState('')
  const [scEdit, setScEdit] = useState<Category | null>(null)
  const [moveItem, setMoveItem] = useState<StockItem | null>(null)
  const [miType, setMiType] = useState<'in' | 'out' | 'adjust' | 'transfer'>('in')
  const [miQty, setMiQty] = useState(1)
  const [miReason, setMiReason] = useState('')

  const stockItems = rows('stockItems') as unknown as StockItem[]
  const recipes = rows('recipes') as unknown as RecipeLine[]
  const stockCats = rows('stockCategories') as unknown as Category[]
  // المخزون بيتقسم على الفروع: صنف المخزون ليه branchId
  // رصيد كل فرع على حدة: الصنف بيظهر برصيد الفرع المختار
  const branchItems = stockItems
    .filter((i) => inBranch(branch?.id, i.branchId))
    .map((i) => ({ ...i, qty: qtyAt(i, branch?.id, branches[0]?.id) }))
  const items = branchItems
    .filter((i) => !itemQ || i.name.includes(itemQ) || i.sku.toLowerCase().includes(itemQ.toLowerCase()))
    .filter((i) => !outOnly || (i.active && i.qty <= 0))
  // رصيد المنتج بيتقري من الفرع المختار (branchStock) مش من الرقم القديم المفرد
  const products = rows<Product>('products')
    .filter((p) => p.trackStock)
    .map((p) => ({ ...p, stock: productQtyAt(p, branch?.id, branches[0]?.id) }))
  const moves = useMemo(() => {
    const real = data.stockMoves.filter((m) => m.businessId === business?.id)
    if (real.length) return real.slice(0, 60)
    // a material that was added with an opening balance before movements were
    // recorded still has to show its trace: one opening row per material
    return (stockItems as StockItem[])
      .filter((i) => i.active !== false && Number(i.qty) > 0)
      .map((i) => ({
        id: 'open_' + i.id,
        businessId: business?.id || '',
        productId: i.id,
        itemId: i.id,
        productName: i.name,
        type: 'in',
        qty: Number(i.qty),
        reason: 'رصيد افتتاحي',
        at: (i as unknown as { createdAt?: string }).createdAt || new Date().toISOString()
      })) as unknown as typeof data.stockMoves
  }, [data.stockMoves, business, stockItems])
  const pos = data.purchaseOrders.filter((p) => p.businessId === business?.id)
  const suppliers = rows<Supplier>('suppliers')
  const payMethods = rows<PaymentAccount>('paymentAccounts').filter((m) => m.active)
  const payTxns = rows<PaymentTxn>('paymentTxns')
  // البحث مش حساس لحالة الحروف وبيشمل الكود والباركود: الكاشير بيكتب tomato أو SKU
  const qq = q.trim().toLowerCase()
  const filtered = products
    .filter((p) => !qq || p.name.toLowerCase().includes(qq) || (p.sku || '').toLowerCase().includes(qq) || (p.barcode || '').includes(qq))
    .filter((p) => !lowOnly || p.stock <= p.lowStock)
  // مواد المخزون المطابقة للبحث — عشان الشاشة ما تقولش «مفيش أصناف» وفيه مواد
  const matchingMaterials = (stockItems as StockItem[]).filter(
    (i) => i.active && (!qq || i.name.toLowerCase().includes(qq) || (i.sku || '').toLowerCase().includes(qq))
  )

  const wasteMoves = (data.stockMoves || []).filter((m) => m.businessId === business?.id && m.type === 'waste')
  // «تحت الحد الأدنى» على الفرع المختار: الصنف اللي مش متاح في الفرع مايتحسبش
  const lowCount = products.filter((p) => carriedAt(p, branch?.id) && p.stock <= p.lowStock).length
  const outCount = branchItems.filter((i) => i.active && carriedAt(i, branch?.id) && i.qty <= 0).length
  // the header adds both sides of the stock: retail products and raw materials,
  // otherwise a material worth 1,000.00 leaves the total reading 0.00
  const stockValue = products.reduce((a, p) => a + p.stock * p.cost, 0)
  const itemsValue = branchItems.reduce((a, i) => a + stockItemCost(i, recipes, stockItems) * i.qty, 0)
  const totalStockValue = stockValue + itemsValue

  /** رصيد المورد = إجمالي أوامر الشراء − المدفوع (دفعات الأمر + معاملات ملك الدفع المرتبطة) */
  const supStats = (id: string) => {
    const list = pos.filter((p) => p.supplierId === id && p.status !== 'draft')
    const total = list.reduce((a, p) => a + p.total, 0)
    const paid = list.reduce((a, p) => a + purchasePaid(p, payTxns), 0)
    const last = list.map((p) => p.at).sort().slice(-1)[0]
    return { count: list.length, total, paid, due: Math.max(0, total - paid), last }
  }
  const dueTotal = suppliers.reduce((a, s) => a + supStats(s.id).due, 0)

  const poFromShortages = () => {
    const short = products.filter((p) => p.stock <= p.lowStock)
    if (!short.length) {
      toast.push(tx('مفيش نواقص — كل الأصناف فوق الحد الأدنى'), 'err')
      return
    }
    setPoLines(
      short.map((p) => ({
        productId: p.id,
        qty: Math.max(p.lowStock * 2 - p.stock, p.lowStock, 1),
        cost: p.cost
      }))
    )
    setPoOpen(true)
    toast.push(tx('جهزت أمر شراء') + ' ' + short.length + ' ' + tx('صنف — راجع الكميات واعتمده'))
  }

  const createPO = () => {
    if (!business || !poLines.length) {
      toast.push(tx('أضف صنف واحد على الأقل'), 'err')
      return
    }
    const lines = poLines.map((l) => ({
      productId: l.productId,
      // 421: السطر ممكن يكون مادة خام — الاسم بيتجاب من الاتنين
      name:
        data.products.find((p) => p.id === l.productId)?.name ||
        (data.stockItems || []).find((i) => i.id === l.productId)?.name ||
        '',
      qty: l.qty,
      cost: l.cost
    }))
    const po: PurchaseOrder = {
      id: uid('po'),
      businessId: business.id,
      number: 1000 + data.purchaseOrders.filter((p) => p.businessId === business.id).length + 1,
      supplierId: poSupplier || undefined,
      supplierName: suppliers.find((s: any) => s.id === poSupplier)?.name,
      at: new Date().toISOString(),
      status: 'ordered',
      lines,
      total: lines.reduce((a, l) => a + l.qty * l.cost, 0)
    }
    insert('purchaseOrders', po)
    setPoOpen(false)
    setPoLines([])
    toast.push(tx('تم إنشاء أمر الشراء'))
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('المخزون')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {tx('قيمة المخزون')} {money(totalStockValue, cur)} · {lowCount} {tx('صنف تحت الحد الأدنى')}
            {(() => {
              const since = Date.now() - 7 * 86400000
              const recentMoves = data.stockMoves.filter((m) => m.businessId === business?.id && +new Date(m.at) >= since)
              const delta = recentMoves.reduce((a, m) => a + m.qty * (products.find((p) => p.id === m.productId)?.cost || 0), 0)
              const before = totalStockValue - delta
              const pct = before ? Math.round((delta / before) * 100) : 0
              if (!recentMoves.length) return null
              return (
                <span className={`ms-2 text-[11.5px] ${delta >= 0 ? 'text-mint' : 'text-coral'}`}>
                  {delta >= 0 ? '+' : ''}{money(Math.round(delta * 100) / 100, cur)} ({pct >= 0 ? '+' : ''}{pct}%) {tx('آخر 7 أيام')}
                </span>
              )
            })()}
            <div className="flex flex-wrap gap-1 mt-1.5">
              {stockCats.map((c) => {
                // كروت التصنيفات بتتحسب برصيد الفرع المختار، مش بإجمالي النشاط
                const val = (stockItems as StockItem[])
                  .filter((i) => i.categoryId === c.id)
                  .reduce((a, i) => a + stockItemCost(i, recipes, stockItems) * qtyAt(i, branch?.id, branches[0]?.id), 0)
                if (!val) return null
                return (
                  <span key={c.id} className="chip">
                    {c.name} <b className="text-gold-200">{money(val, cur)}</b>
                  </span>
                )
              })}
            </div>
          </p>
        </div>
        <button
          className="btn-dark"
          onClick={() =>
            csvDownload('stock-balances.csv', [
              ['sku', 'name', 'unit', 'qty', 'minQty', 'cost', 'value'],
              ...stockItems.map((i) => [i.sku, i.name, i.unit, i.qty, i.minQty, i.cost, Math.round(i.cost * i.qty * 100) / 100])
            ])
          }
        >
          <Icon name="download" size={15} /> CSV
        </button>
        <button
          className="btn-dark"
          onClick={() => {
            const short = (stockItems as StockItem[]).filter((i) => i.active && i.qty <= i.minQty)
            if (!short.length) return toast.push(tx('مفيش نواقص'), 'err')
            csvDownload('stock-shortages.csv', [
              [tx('الكود'), tx('المادة'), tx('الرصيد'), tx('الحد الأدنى'), tx('النقص'), tx('التكلفة')],
              ...short.map((i) => [i.sku, i.name, i.qty, i.minQty, Math.max(0, i.minQty - i.qty), i.cost])
            ])
          }}
        >
          <Icon name="download" size={15} /> {tx('النواقص CSV')}
        </button>
        <button className="btn-gold" onClick={() => setPoOpen(true)}>
          <Icon name="plus" size={16} /> {tx('أمر شراء')}
        </button>
      </div>

      {(lowCount > 0 || outCount > 0) && (
        <Card className="card-pad border-coral/30 bg-coral/10">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Icon name="box" size={16} className="text-coral" />
            {outCount > 0 && <span className="font-bold text-coral">{outCount} {tx('مادة خلصت من المخزون')}</span>}
            {lowCount > 0 && <span className="text-gold-200">{lowCount} {tx('تحت الحد الأدنى')}</span>}
            <span className="text-slate-300">{tx('اعمل أمر شراء بسرعة عشان مايقفش البيع.')}</span>
            {outCount > 0 && (
              <button
                className="btn-dark py-1 px-2 text-[11.5px]"
                onClick={() => {
                  setTab('items')
                  setOutOnly(true)
                }}
              >
                {tx('اعرض اللي خلص')}
              </button>
            )}
            {lowCount > 0 && (
              <button
                className="btn-dark py-1 px-2 text-[11.5px]"
                onClick={() => {
                  setTab('stock')
                  setLowOnly(true)
                }}
              >
                {tx('اعرض النواقص')}
              </button>
            )}
            <button className="btn-gold py-1 px-2 text-[11.5px] ms-auto" onClick={poFromShortages}>{tx('أمر شراء للنواقص')}</button>
            <button className="btn-dark py-1 px-2 text-[11.5px]" onClick={() => setPoOpen(true)}>{tx('أمر شراء')}</button>
          </div>
        </Card>
      )}

      <Tabs
        tabs={[
          { key: 'items', label: 'مواد المخزون', badge: stockItems.length },
          { key: 'itemcats', label: 'تصنيفات المواد', badge: stockCats.length },
          { key: 'stock', label: 'أرصدة الأصناف', badge: products.length },
          { key: 'moves', label: 'الحركات', badge: moves.length },
          { key: 'waste', label: 'الهالك', badge: moves.filter((m) => m.type === 'waste').length },
          { key: 'po', label: 'أوامر الشراء', badge: pos.length },
          { key: 'suppliers', label: 'الموردين والأرصدة', badge: suppliers.length }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'items' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
              <input className="input ps-9" placeholder={tx('بحث بالاسم أو الكود')} value={itemQ} onChange={(e) => setItemQ(e.target.value)} />
            </div>
            <button className={`chip ${outOnly ? 'chip-on' : ''}`} onClick={() => setOutOnly((v) => !v)}>
              {tx('خلصت من المخزون')} ({outCount})
            </button>
            <button
              id="add-stock-item"
              className="btn-gold shrink-0"
              onClick={() =>
                setItemEdit({
                  id: uid('si'),
                  businessId: business!.id,
                  sku: 'INV-' + Math.floor(1000 + Math.random() * 9000),
                  name: '',
                  unit: 'كجم',
                  cost: 0,
                  qty: 0,
                  minQty: 0,
                  active: true,
                  categoryId: stockCats[0]?.id
                })
              }
            >
              <Icon name="plus" size={16} /> {tx('مادة')}
            </button>
          </div>
          <Card>
            {items.length === 0 ? (
              <Empty text={tx('مفيش مواد مخزون')} icon="layers" action={<button className="btn-gold" onClick={() => document.getElementById('add-stock-item')?.click()}><Icon name="plus" size={16} /> {tx('مادة')}</button>} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px]">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="th">{tx('الكود')}</th>
                      <th className="th">{tx('المادة')}</th>
                      <th className="th">{tx('التصنيف')}</th>
                      <th className="th">{tx('الرصيد')}</th>
                      <th className="th">{tx('الحد الأدنى')}</th>
                      <th className="th">{tx('التكلفة')}</th>
                      <th className="th">{tx('القيمة')}</th>
                      <th className="th">{tx('الحالة')}</th>
                      <th className="th"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => {
                      const cat = stockCats.find((c) => c.id === i.categoryId)
                      const unitCost = stockItemCost(i, recipes, stockItems)
                      return (
                        <tr key={i.id} className="border-b border-white/5 row-hover">
                          <td className="td text-slate-400 tabular-nums">{i.sku}</td>
                          <td className="td font-bold">
                            {i.name}
                            {i.produced && <span className="ms-1.5 text-[10px] text-gold-300">{tx('منتَج داخلي')}</span>}
                          </td>
                          <td className="td text-slate-400">{cat?.name || '—'}</td>
                          <td className="td">
                            <span className={i.qty <= i.minQty ? 'text-coral font-extrabold' : 'font-bold'}>{num(i.qty)}</span>{' '}
                            <span className="text-[11px] text-slate-500">{tx(i.unit)}</span>
                          </td>
                          <td className="td text-slate-400">{num(i.minQty)}</td>
                          <td className="td text-slate-300">{money(unitCost, cur)}</td>
                          <td className="td">{money(unitCost * i.qty, cur)}</td>
                          <td className="td">{i.active ? <Badge tone="mint">{tx('نشط')}</Badge> : <Badge tone="coral">{tx('موقوف')}</Badge>}</td>
                          <td className="td">
                            <div className="flex gap-1 justify-end">
                              <button
                                className="btn-dark px-2 py-1 text-[11.5px]"
                                onClick={() => { setMoveItem(i); setMiType('in'); setMiQty(1); setMiReason('') }}
                              >
                                {tx('حركة')}
                              </button>
                              <button
                                className="btn-dark px-2 py-1 text-[11.5px]"
                                title={tx('جرد')}
                                onClick={() => { setCountItem(i); setCountQty(i.qty) }}
                              >
                                {tx('جرد')}
                              </button>
                              <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setItemEdit({ ...i })}>
                                <Icon name="edit" size={15} />
                              </button>
                              <button
                                className="p-1.5 rounded-lg hover:bg-white/10"
                                aria-label={tx(i.active ? 'إيقاف' : 'تفعيل')} title={tx(i.active ? 'إيقاف' : 'تفعيل')}
                                onClick={() => update('stockItems', i.id, { active: !i.active })}
                              >
                                <Icon name={i.active ? 'x' : 'check'} size={15} />
                              </button>
                              <button
                                className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                                onClick={async () => {
                                  const usedIn = recipes.filter((r) => r.stockItemId === i.id)
                                  if (usedIn.length) {
                                    const where = usedIn
                                      .slice(0, 3)
                                      .map((r) => {
                                        const prod = data.products.find((p) => p.id === r.ownerId)
                                        const prep = stockItems.find((s) => s.id === r.ownerId)
                                        return r.ownerType === 'product' ? prod?.name || 'صنف' : prep?.name || 'مادة منتجة'
                                      })
                                      .join('، ')
                                    toast.push(tx('المادة مستخدمة في وصفة') + ': ' + (where) + ' — ' + tx('شيلها من الوصفة الأول'), 'err')
                                    return
                                  }
                                  const okDel = await confirm({ title: tx('حذف مادة'), body: tx('حذف') + ' «' + i.name + '» ' + tx('؟'), ok: tx('حذف'), cancel: tx('رجوع'), danger: true })
                                  if (!okDel) return
                                  remove('stockItems', i.id)
                                  toast.push(tx('تم حذف المادة'))
                                }}
                              >
                                <Icon name="trash" size={15} />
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

      {tab === 'itemcats' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-gold"
              onClick={() => setScEdit({ id: uid('sc'), businessId: business!.id, name: '', sort: stockCats.length + 1 })}
            >
              <Icon name="plus" size={16} /> {tx('تصنيف مادة')}
            </button>
            <span className="text-[11.5px] text-slate-500">{stockCats.length} {tx('تصنيف — هرمي زي تصنيفات الأصناف')}</span>
          </div>
          <Card className="divide-y divide-white/5">
            {flatTree(stockCats).map(({ cat, depth }) => (
              <div key={cat.id} className="flex items-center gap-2 px-3 py-2">
                <div style={{ width: depth * 18 }} />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: cat.color || '#94a3b8' }} />
                <div className="min-w-0 flex-1 font-bold text-[13px]">{cat.name}</div>
                <Badge tone="slate">{stockItems.filter((i) => i.categoryId === cat.id).length} {tx('مادة')}</Badge>
                <button
                  className="p-1.5 rounded-lg hover:bg-white/10"
                  aria-label={tx('تصنيف فرعي')} title={tx('تصنيف فرعي')}
                  onClick={() => setScEdit({ id: uid('sc'), businessId: business!.id, name: '', sort: 1, parentId: cat.id })}
                >
                  <Icon name="plus" size={15} />
                </button>
                <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setScEdit({ ...cat })}>
                  <Icon name="edit" size={15} />
                </button>
                <button
                  className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                  onClick={async () => {
                    if (stockCats.some((c) => c.parentId === cat.id)) return toast.push(tx('فيه تصنيفات فرعية — امسحها الأول'), 'err')
                    if (stockItems.some((i) => i.categoryId === cat.id)) return toast.push(tx('فيه مواد على التصنيف — انقلها الأول'), 'err')
                    const okCat = await confirm({ title: tx('حذف تصنيف'), body: tx('حذف') + ' «' + cat.name + '» ' + tx('؟'), ok: tx('حذف'), cancel: tx('رجوع'), danger: true })
                    if (!okCat) return
                    remove('stockCategories', cat.id)
                  }}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
            {stockCats.length === 0 && <div className="p-4"><Empty text={tx('مفيش تصنيفات مواد')} icon="tag" /></div>}
          </Card>
        </div>
      )}

      {tab === 'stock' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative max-w-sm flex-1 min-w-[180px]">
              <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
              <input className="input ps-9" placeholder={tx('بحث عن صنف')} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className={`chip ${lowOnly ? 'chip-on' : ''}`} onClick={() => setLowOnly((v) => !v)}>
              {tx('تحت الحد الأدنى')} ({lowCount})
            </button>
          </div>
          <Card>
            {filtered.length === 0 ? (
              products.length === 0 ? (
                <Empty text={tx('مفيش أصناف بتتتبع مخزون')} icon="layers" />
              ) : (
                <div className="p-4 text-center space-y-2">
                  <div className="text-[12.5px] text-slate-400">
                    {lowOnly ? tx('مفيش صنف مبيعات تحت الحد الأدنى بالبحث ده') : tx('مفيش صنف مبيعات مطابق للبحث')}
                  </div>
                  {matchingMaterials.length ? (
                    <button className="btn-dark mx-auto" onClick={() => setTab('items')}>
                      {tx('فيه')} {matchingMaterials.length} {tx('مادة مخزون مطابقة — افتح مواد المخزون')}
                    </button>
                  ) : null}
                </div>
              )
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="th">{tx('الصنف')}</th>
                      <th className="th">{tx('الرصيد')}</th>
                      <th className="th">{tx('التوزيع على الفروع')}</th>
                      <th className="th">{tx('حد التنبيه')}</th>
                      <th className="th">{tx('التكلفة')}</th>
                      <th className="th">{tx('القيمة')}</th>
                      <th className="th"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => (
                      <tr key={p.id} className="border-b border-white/5 row-hover">
                        <td className="td font-bold">{p.name}</td>
                        <td className="td">
                          <span className={p.stock <= p.lowStock ? 'text-coral font-extrabold' : 'font-bold'}>{p.stock}</span>
                          {p.stock <= p.lowStock && <Badge tone="coral">{tx('ناقص')}</Badge>}
                        </td>
                        <td className="td text-[11.5px] text-slate-400">
                          {branches.length < 2 ? (
                            <span className="text-slate-600">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {branches.map((b) => {
                                const q = p.branchStock?.[b.id] ?? (b.id === branches[0].id ? p.stock : 0)
                                return (
                                  <span key={b.id} className="px-1.5 py-0.5 rounded bg-white/5 whitespace-nowrap">
                                    {b.name.replace(/^الفرع\s*/, '').replace(/\s*—.*$/, '')}: <b className="text-slate-200">{num(q)}</b>
                                  </span>
                                )
                              })}
                            </div>
                          )}
                        </td>
                        <td className="td text-slate-400">{p.lowStock}</td>
                        <td className="td text-slate-400">{money(p.cost, cur)}</td>
                        <td className="td">{money(p.stock * p.cost, cur)}</td>
                        <td className="td">
                          <div className="flex gap-1 justify-end">
                            {(['in', 'out', 'adjust'] as const).map((t) => (
                              <button
                                key={t}
                                className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11.5px]"
                                onClick={() => {
                                  setMoveFor(p)
                                  setMoveType(t)
                                  setMoveQty(t === 'adjust' ? p.stock : 1)
                                  setMoveReason('')
                                }}
                              >
                                {tx(t === 'in' ? 'إضافة' : t === 'out' ? 'صرف' : 'جرد')}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'moves' && (
        <>
        <div className="flex justify-between items-center flex-wrap gap-2">
          <button
            className="btn-gold py-1 px-2 text-[11.5px]"
            onClick={() => {
              if (branches.length < 2) return toast.push(tx('التحويل بين الفروع محتاج أكتر من فرع — ضيف فرع من الإعدادات'), 'err')
              setTrFrom(branch?.id || branches[0].id)
              setTrTo(branches.find((b) => b.id !== (branch?.id || branches[0].id))?.id || '')
              setTrLines([{ productId: '', qty: '' }])
              setTrErr('')
              setTrOpen(true)
            }}
          >
            <Icon name="layers" size={14} /> {tx('تحويل بين الفروع')}
          </button>
          <button
            className="btn-dark"
            onClick={() => {
              if (!moves.length) return toast.push(tx('مفيش حركات مخزون'), 'err')
              csvDownload('stock-moves.csv', [
                [tx('التاريخ'), tx('الصنف'), tx('النوع'), tx('الكمية'), tx('المستخدم'), tx('المرجع')],
                ...moves.map((m) => [m.at, m.productName, m.type, m.qty, m.staffName || '', m.refId || ''])
              ])
            }}
          >
            <Icon name="download" size={15} /> CSV
          </button>
        </div>
        <Card>
          {moves.length === 0 ? (
            <Empty text={tx('مفيش حركات مخزون')} icon="layers" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="th">{tx('التاريخ')}</th>
                    <th className="th">{tx('الصنف')}</th>
                    <th className="th">{tx('النوع')}</th>
                    <th className="th">{tx('الكمية')}</th>
                    <th className="th">{tx('السبب')}</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((m) => (
                    <tr key={m.id} className="border-b border-white/5">
                      <td className="td text-slate-400 whitespace-nowrap">{fmtDateTime(m.at)}</td>
                      <td className="td font-bold">{m.productName}</td>
                      <td className="td">
                        <Badge tone={m.qty > 0 ? 'mint' : 'coral'}>
                          {tx(m.type === 'sale' ? 'بيع' : m.type === 'in' ? 'إضافة' : m.type === 'out' ? 'صرف' : m.type === 'receive' ? 'استلام' : m.type === 'refund' ? 'مرتجع' : m.type === 'transfer' ? 'تحويل' : m.type === 'waste' ? 'هالك' : 'جرد')}
                        </Badge>
                      </td>
                      <td className={`td font-bold ${m.qty > 0 ? 'text-mint' : 'text-coral'}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                      <td className="td text-slate-400">{m.reason === 'transfer' ? tx('تحويل بين الفروع') : m.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        </>
      )}

      {tab === 'po' && (
        <div className="space-y-2.5">
          {pos.map((po) => (
            <Card key={po.id} className="card-pad">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <div className="font-bold text-[13.5px]">
                    {tx('أمر شراء #')}{po.number} · {po.supplierName || 'بدون مورد'}
                  </div>
                  <div className="text-[11.5px] text-slate-400">
                    {fmtDateTime(po.at)} · {po.lines.length} {tx('صنف ·')} {money(po.total, cur)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={po.status === 'received' ? 'mint' : po.status === 'ordered' ? 'gold' : 'slate'}>
                    {tx(po.status === 'received' ? 'مستلم' : po.status === 'ordered' ? 'مطلوب' : 'مسودة')}
                  </Badge>
                  {po.status !== 'received' && (
                    <button
                      className="btn-soft px-3 py-1.5"
                      onClick={async () => {
                        const bName = branches.find((b) => b.id === branch?.id)?.name || tx('الفرع الحالي')
                        const ok = await confirm({
                          title: tx('استلام أمر شراء'),
                          body: tx('هتستلم أمر الشراء #') + po.number + ' — ' + tx('الفرع:') + ' ' + bName + '. ' + tx('المخزون هيزيد بقيمة الأمر.'),
                          ok: tx('استلام'),
                          cancel: tx('رجوع')
                        })
                        if (!ok) return
                        receivePO(po.id)
                        toast.push(tx('تم استلام الأمر وتحديث المخزون') + ' · ' + bName)
                      }}
                    >
                      {tx('استلام')}
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
          {pos.length === 0 && (
            <Card className="card-pad">
              <Empty text={tx('مفيش أوامر شراء')} icon="file" />
            </Card>
          )}
        </div>
      )}

      {tab === 'waste' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-[12.5px] text-slate-400">
              {tx('قيمة الهالك')}: <b className="text-coral-300">{money(wasteMoves.reduce((a, m) => a + (m.cost || 0), 0), cur)}</b>
            </div>
            <button
              className="btn-gold py-1 px-2 text-[11.5px]"
              onClick={() => {
                setWKind((stockItems as StockItem[]).filter((i) => i.active).length ? 'item' : 'product')
                setWId('')
                setWQty('')
                setWReason('')
                setWasteOpen(true)
              }}
            >
              <Icon name="plus" size={14} /> {tx('تسجيل هالك')}
            </button>
          </div>
          <Card className="card-pad">
            {wasteMoves.length === 0 ? (
              <Empty text={tx('مفيش هالك مسجل')} icon="trash" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead className="text-slate-400">
                    <tr>
                      <th className="p-2 text-start">{tx('التاريخ')}</th>
                      <th className="p-2 text-start">{tx('الصنف')}</th>
                      <th className="p-2 text-start">{tx('الكمية')}</th>
                      <th className="p-2 text-start">{tx('القيمة')}</th>
                      <th className="p-2 text-start">{tx('السبب')}</th>
                      <th className="p-2 text-start">{tx('المستخدم')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wasteMoves.map((m) => (
                      <tr key={m.id} className="border-t border-white/5">
                        <td className="p-2 whitespace-nowrap">{fmtDate(m.at)}</td>
                        <td className="p-2 font-bold">{m.productName}</td>
                        <td className="p-2">{num(Math.abs(m.qty))}</td>
                        <td className="p-2 text-coral-300">{money(m.cost || 0, cur)}</td>
                        <td className="p-2 text-slate-400">{m.reason || '—'}</td>
                        <td className="p-2 text-slate-400">{m.staffName || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-white/10 font-extrabold">
                      <td className="p-2" colSpan={3}>{tx('الإجمالي')}</td>
                      <td className="p-2 text-coral-300">{money(wasteMoves.reduce((a, m) => a + (m.cost || 0), 0), cur)}</td>
                      <td className="p-2" colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-[12.5px] text-slate-400">
              {tx('إجمالي المستحق للموردين')}: <b className="text-coral-300">{money(dueTotal, cur)}</b>
            </div>
            <button className="btn-gold py-1 px-2 text-[11.5px]" onClick={() => setSupDraft({ name: '', phone: '', notes: '' })}>
              <Icon name="plus" size={14} /> {tx('مورد جديد')}
            </button>
          </div>
          {suppliers.length === 0 ? (
            <Card className="card-pad">
              <Empty text={tx('مفيش موردين لسه')} icon="users" />
            </Card>
          ) : (
            <Card className="card-pad overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-slate-400">
                  <tr>
                    <th className="p-2 text-start">{tx('المورد')}</th>
                    <th className="p-2 text-start">{tx('الموبايل')}</th>
                    <th className="p-2 text-start">{tx('أوامر الشراء')}</th>
                    <th className="p-2 text-start">{tx('إجمالي المشتريات')}</th>
                    <th className="p-2 text-start">{tx('المدفوع')}</th>
                    <th className="p-2 text-start">{tx('الباقي')}</th>
                    <th className="p-2 text-start">{tx('آخر شراء')}</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((sup) => {
                    const st = supStats(sup.id)
                    const state = payState(st.total, st.paid)
                    return (
                      <tr key={sup.id} className="border-t border-white/5">
                        <td className="p-2 font-bold">
                          {sup.name}
                          {st.due > 0 && (
                            <div className="mt-0.5">
                              <Badge tone={PAY_STATE_TONE[state]}>{tx(PAY_STATE_LABEL[state])}</Badge>
                            </div>
                          )}
                        </td>
                        <td className="p-2 text-slate-400" dir="ltr">{sup.phone || '—'}</td>
                        <td className="p-2">{num(st.count)}</td>
                        <td className="p-2">{money(st.total, cur)}</td>
                        <td className="p-2 text-mint-300">{money(st.paid, cur)}</td>
                        <td className={`p-2 font-extrabold ${st.due > 0 ? 'text-coral-300' : 'text-slate-500'}`}>{money(st.due, cur)}</td>
                        <td className="p-2 text-slate-400 whitespace-nowrap">{st.last ? fmtDateTime(st.last).slice(0, 10) : '—'}</td>
                        <td className="p-2 whitespace-nowrap">
                          <button
                            className="btn-soft px-2 py-1 text-[11px]"
                            onClick={() => {
                              setSupPay({ supplier: sup, remaining: st.due })
                              setPayAmount(st.due ? String(st.due) : '')
                              setPayMethod(payMethods[0]?.id || '')
                              const open = pos.filter((p) => p.supplierId === sup.id && p.status !== 'draft' && p.total - purchasePaid(p, payTxns) > 0)
                              setPayPo(open[0]?.id || '')
                              setPayRef('')
                            }}
                          >
                            {tx('سجّل دفعة')}
                          </button>
                          <button className="p-1.5 rounded-lg hover:bg-white/10 ms-1" onClick={() => setSupDraft({ id: sup.id, name: sup.name, phone: sup.phone || '', notes: sup.notes || '' })}>
                            <Icon name="edit" size={14} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      <Modal
        open={!!moveFor}
        onClose={() => setMoveFor(null)}
        title={moveFor ? (moveType === 'in' ? 'إضافة' : moveType === 'out' ? 'صرف' : 'جرد') + ' — ' + (moveFor.name) : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setMoveFor(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!moveFor) return
                adjustStock(moveFor.id, moveType, moveQty, moveReason)
                setMoveFor(null)
                toast.push(tx('تم تحديث المخزون'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx(moveType === 'adjust' ? 'الرصيد الفعلي بعد الجرد' : 'الكمية')}>
            <input className="input" type="number" dir="ltr" value={moveQty} onChange={(e) => setMoveQty(Number(e.target.value))} />
          </Field>
          <Field label={tx('السبب / ملاحظة')}>
            <input className="input" value={moveReason} onChange={(e) => setMoveReason(e.target.value)} placeholder={tx('توريد، تالف، جرد دوري…')} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={poOpen}
        onClose={() => setPoOpen(false)}
        title={tx('أمر شراء جديد')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setPoOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={createPO}>
              {tx('إنشاء')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('المورد')}>
            <select className="input" value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)}>
              <option value="">{tx('بدون مورد')}</option>
              {suppliers.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="space-y-1.5">
            {poLines.map((l, i) => (
              <div key={i} className="flex gap-2 items-center">
                <select
                  className="input input-sm flex-1"
                  value={l.productId}
                  onChange={(e) => {
                    const next = [...poLines]
                    next[i] = {
                      ...l,
                      productId: e.target.value,
                      cost:
                        data.products.find((p) => p.id === e.target.value)?.cost ||
                        (data.stockItems || []).find((x) => x.id === e.target.value)?.cost ||
                        0
                    }
                    setPoLines(next)
                  }}
                >
                  <option value="">{tx('اختر صنف')}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  {/* 421: أمر الشراء بيشتري مواد خام كمان، مش الأصناف الجاهزة بس */}
                  {(stockItems as StockItem[]).filter((i) => i.active !== false).length ? (
                    <optgroup label={tx('مواد خام')}>
                      {(stockItems as StockItem[])
                        .filter((i) => i.active !== false)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.qty} {i.unit || ''})
                          </option>
                        ))}
                    </optgroup>
                  ) : null}
                </select>
                <input
                  className="input input-sm w-20"
                  type="number" dir="ltr"
                  value={l.qty}
                  onChange={(e) => {
                    const next = [...poLines]
                    next[i] = { ...l, qty: Number(e.target.value) }
                    setPoLines(next)
                  }}
                />
                <input
                  className="input input-sm w-24"
                  type="number" dir="ltr"
                  value={l.cost}
                  onChange={(e) => {
                    const next = [...poLines]
                    next[i] = { ...l, cost: Number(e.target.value) }
                    setPoLines(next)
                  }}
                />
                <button className="text-coral p-1" onClick={() => setPoLines(poLines.filter((_, idx) => idx !== i))}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
            <button className="btn-dark w-full" onClick={() => setPoLines([...poLines, { productId: '', qty: 1, cost: 0 }])}>
              <Icon name="plus" size={15} /> {tx('إضافة صنف')}
            </button>
          </div>
        </div>
      </Modal>

      {/* stock item modal */}
      <Modal
        open={!!itemEdit}
        onClose={() => setItemEdit(null)}
        title={tx(stockItems.some((i) => i.id === itemEdit?.id) ? 'تعديل مادة مخزون' : 'مادة مخزون جديدة')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setItemEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!itemEdit) return
                if (!itemEdit.name.trim()) return toast.push(tx('اسم المادة مطلوب'), 'err')
                if (!itemEdit.sku.trim()) return toast.push(tx('الكود مطلوب'), 'err')
                const exists = stockItems.some((i) => i.id === itemEdit.id)
                if (exists) update('stockItems', itemEdit.id, itemEdit)
                else {
                  insert('stockItems', itemEdit)
                  // an opening balance is stock that arrived: without a movement the
                  // material looks like it appeared out of nowhere and the tab is empty
                  if (Number(itemEdit.qty) > 0 && business) {
                    insert('stockMoves', {
                      id: uid('mv'),
                      businessId: business.id,
                      productId: itemEdit.id,
                      itemId: itemEdit.id,
                      productName: itemEdit.name,
                      type: 'in',
                      qty: Number(itemEdit.qty),
                      reason: 'رصيد افتتاحي',
                      at: new Date().toISOString()
                    })
                  }
                }
                setItemEdit(null)
                toast.push(tx('تم حفظ المادة ✓'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {itemEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label={tx('الكود / SKU')} required>
                <input className="input" dir="ltr" value={itemEdit.sku} onChange={(e) => setItemEdit({ ...itemEdit, sku: e.target.value })} />
              </Field>
              <Field label={tx('الاسم عربي')} required>
                <input className="input" value={itemEdit.name} onChange={(e) => setItemEdit({ ...itemEdit, name: e.target.value })} />
              </Field>
              <Field label={tx('التصنيف')}>
                <select className="input" value={itemEdit.categoryId || ''} onChange={(e) => setItemEdit({ ...itemEdit, categoryId: e.target.value || undefined })}>
                  <option value="">{tx('بدون تصنيف')}</option>
                  {flatTree(stockCats).map(({ cat, depth }) => (
                    <option key={cat.id} value={cat.id}>{'— '.repeat(depth)}{cat.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={tx('الاسم إنجليزي')}>
                <input className="input" dir="ltr" value={itemEdit.translations?.en?.name || ''} onChange={(e) => setItemEdit({ ...itemEdit, translations: { ...(itemEdit.translations || {}), en: { name: e.target.value } } })} />
              </Field>
              <Field label={tx('الاسم ألماني')}>
                <input className="input" dir="ltr" value={itemEdit.translations?.de?.name || ''} onChange={(e) => setItemEdit({ ...itemEdit, translations: { ...(itemEdit.translations || {}), de: { name: e.target.value } } })} />
              </Field>
              <Field label={tx('الاسم فرنسي')}>
                <input className="input" dir="ltr" value={itemEdit.translations?.fr?.name || ''} onChange={(e) => setItemEdit({ ...itemEdit, translations: { ...(itemEdit.translations || {}), fr: { name: e.target.value } } })} />
              </Field>
              <Field label={tx('وحدة التخزين')}>
                <select className="input" value={itemEdit.unit} onChange={(e) => setItemEdit({ ...itemEdit, unit: e.target.value })}>
                  {['كجم', 'جرام', 'لتر', 'مل', 'قطعة', 'علبة', 'كرتونة'].map((u) => <option key={u} value={u}>{tx(u)}</option>)}
                </select>
              </Field>
              <Field label={tx('التكلفة للوحدة')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={itemEdit.cost} onChange={(e) => setItemEdit({ ...itemEdit, cost: Number(e.target.value) })} />
              </Field>
              <Field label={tx('الرصيد الحالي')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={itemEdit.qty} onChange={(e) => setItemEdit({ ...itemEdit, qty: Number(e.target.value) })} />
              </Field>
              <Field label={tx('الحد الأدنى')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={itemEdit.minQty} onChange={(e) => setItemEdit({ ...itemEdit, minQty: Number(e.target.value) })} />
              </Field>
              <Field label={tx('الفرع / المخزن')}>
                <select className="input" value={itemEdit.branchId || ''} onChange={(e) => setItemEdit({ ...itemEdit, branchId: e.target.value || undefined })}>
                  <option value="">{tx('كل الفروع')}</option>
                  {data.branches.filter((b) => b.businessId === business?.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label={tx('الحالة')}>
                <select className="input" value={itemEdit.active ? '1' : '0'} onChange={(e) => setItemEdit({ ...itemEdit, active: e.target.value === '1' })}>
                  <option value="1">{tx('نشط')}</option>
                  <option value="0">{tx('موقوف')}</option>
                </select>
              </Field>
            </div>
            <Field label={tx('الوصف')}>
              <input className="input" value={itemEdit.description || ''} onChange={(e) => setItemEdit({ ...itemEdit, description: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-[12.5px] text-slate-300">
              <input type="checkbox" className="accent-gold-400" checked={!!itemEdit.produced} onChange={(e) => setItemEdit({ ...itemEdit, produced: e.target.checked })} />
              {tx('مادة منتجة داخليًا (تكلفتها بتتحسب من مكوناتها)')}
            </label>
            <div className="text-[11.5px] text-slate-500">
              {tx('التكلفة المحسوبة للمادة:')} <b className="text-gold-200">{money(stockItemCost(itemEdit, recipes, stockItems), cur)}</b>
            </div>
          </div>
        )}
      </Modal>

      {/* stock category modal */}
      <Modal
        open={!!scEdit}
        onClose={() => setScEdit(null)}
        title={tx('تصنيف مواد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setScEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!scEdit) return
                if (!scEdit.name.trim()) return toast.push(tx('اسم التصنيف مطلوب'), 'err')
                const exists = stockCats.some((c) => c.id === scEdit.id)
                if (exists) update('stockCategories', scEdit.id, scEdit)
                else insert('stockCategories', scEdit)
                setScEdit(null)
                toast.push(tx('تم حفظ التصنيف ✓'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {scEdit && (
          <div className="space-y-3">
            <Field label={tx('اسم التصنيف')} required>
              <input className="input" value={scEdit.name} onChange={(e) => setScEdit({ ...scEdit, name: e.target.value })} />
            </Field>
            <Field label={tx('التصنيف الأب')}>
              <select className="input" value={scEdit.parentId || ''} onChange={(e) => setScEdit({ ...scEdit, parentId: e.target.value || undefined })}>
                <option value="">{tx('— رئيسي —')}</option>
                {flatTree(stockCats)
                  .filter(({ cat }) => cat.id !== scEdit.id && !wouldLoop(stockCats, scEdit.id, cat.id))
                  .map(({ cat, depth }) => <option key={cat.id} value={cat.id}>{'— '.repeat(depth)}{cat.name}</option>)}
              </select>
            </Field>
          </div>
        )}
      </Modal>

      {/* stock item movement modal */}
      <Modal
        open={!!moveItem}
        onClose={() => setMoveItem(null)}
        title={tx('حركة مخزون') + '— ' + (moveItem?.name || '')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setMoveItem(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!moveItem || !business) return
                const qty = Number(miQty)
                if (!qty || qty <= 0) return toast.push(tx('اكتب كمية صحيحة'), 'err')
                const nextQty = miType === 'in' ? moveItem.qty + qty : miType === 'out' ? Math.max(0, moveItem.qty - qty) : qty
                if (miType === 'out' && qty > moveItem.qty) return toast.push(tx('الكمية أكبر من الرصيد'), 'err')
                update('stockItems', moveItem.id, { qty: nextQty })
                insert('stockMoves', {
                  id: uid('mv'),
                  businessId: business.id,
                  productId: moveItem.id,
                  itemId: moveItem.id,
                  productName: moveItem.name,
                  type: miType === 'transfer' ? 'transfer' : miType,
                  qty,
                  reason: miReason || (miType === 'in' ? 'إدخال' : miType === 'out' ? 'إخراج' : miType === 'adjust' ? 'تسوية' : 'تحويل'),
                  at: new Date().toISOString()
                })
                setMoveItem(null)
                toast.push(tx('تم تسجيل الحركة') + '— ' + tx('الرصيد الجديد') + (num(nextQty)) + ' ' + (moveItem.unit))
              }}
            >
              {tx('تسجيل الحركة')}
            </button>
          </>
        }
      >
        {moveItem && (
          <div className="space-y-3">
            <div className="text-[12.5px] text-slate-300">
              {tx('الرصيد الحالي:')} <b>{num(moveItem.qty)} {tx(moveItem.unit)}</b> · الحد الأدنى {num(moveItem.minQty)}
            </div>
            <div className="seg w-fit">
              {([
                ['in', 'إدخال'],
                ['out', 'إخراج'],
                ['adjust', 'تسوية'],
                ['transfer', 'تحويل']
              ] as const).map(([k, label]) => (
                <button key={k} className={`seg-btn ${miType === k ? 'seg-btn-on' : ''}`} onClick={() => setMiType(k)}>
                  {label}
                </button>
              ))}
            </div>
            <Field label={tx(miType === 'adjust' ? 'الرصيد الصحيح بعد التسوية' : 'الكمية')}>
              <input className="input tabular-nums" type="number" dir="ltr" value={miQty} onChange={(e) => setMiQty(Number(e.target.value))} />
            </Field>
            <Field label={tx('السبب / ملاحظة')}>
              <input className="input" value={miReason} onChange={(e) => setMiReason(e.target.value)} placeholder={tx('مثال: استلام من المورد')} />
            </Field>
            <div className="text-[11px] text-slate-500">{tx('كل حركة بتتسجل في سجل الحركات وبتعدّل رصيد المادة.')}</div>
          </div>
        )}
      </Modal>
      <Modal
        open={!!countItem}
        onClose={() => setCountItem(null)}
        title={tx('جرد') + ' — ' + (countItem?.name || '')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setCountItem(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!countItem) return
                const diff = Math.round((countQty - countItem.qty) * 1000) / 1000
                if (!diff) {
                  setCountItem(null)
                  return toast.push(tx('الرصيد مطابق — مفيش فرق'), 'ok')
                }
                // P0-1: المادة الخام بتتعدل في جدولها — مش في المنتجات
                adjustStockItem(countItem.id, countQty, tx('جرد'))
                toast.push(tx('اتسجل الجرد') + ' — ' + tx('فرق') + ' ' + diff)
                setCountItem(null)
              }}
            >
              {tx('تسجيل الفرق')}
            </button>
          </>
        }
      >
        {countItem && (
          <div className="space-y-3">
            <div className="flex justify-between text-[12.5px]">
              <span className="text-slate-400">{tx('رصيد النظام')}</span>
              <b>{num(countItem.qty)} {tx(countItem.unit)}</b>
            </div>
            <Field label={tx('الكمية الفعلية بعد الجرد')}>
              <input
                type="number"
                inputMode="decimal"
                dir="ltr"
                className="input"
                value={countQty}
                onChange={(e) => setCountQty(Number(e.target.value))}
              />
            </Field>
            <div className="flex justify-between text-[13px] rounded-xl border border-white/10 bg-ink-850/60 p-2.5">
              <span className="text-slate-400">{tx('الفرق')}</span>
              <b className={countQty - countItem.qty === 0 ? 'text-mint' : countQty > countItem.qty ? 'text-mint' : 'text-coral'}>
                {Math.round((countQty - countItem.qty) * 1000) / 1000} {tx(countItem.unit)}
              </b>
            </div>
          </div>
        )}
      </Modal>


      <Modal
        open={!!supDraft}
        onClose={() => setSupDraft(null)}
        title={supDraft?.id ? tx('تعديل مورد') : tx('مورد جديد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setSupDraft(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!supDraft || !business) return
                if (!supDraft.name.trim()) return toast.push(tx('اسم المورد مطلوب'), 'err')
                if (supDraft.id) {
                  update('suppliers', supDraft.id, { name: supDraft.name.trim(), phone: supDraft.phone.trim(), notes: supDraft.notes.trim() })
                  toast.push(tx('تم تحديث المورد'))
                } else {
                  insert('suppliers', { id: uid('sup'), businessId: business.id, name: supDraft.name.trim(), phone: supDraft.phone.trim(), notes: supDraft.notes.trim() })
                  toast.push(tx('تمت إضافة المورد'))
                }
                setSupDraft(null)
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {supDraft && (
          <div className="space-y-3">
            <Field label="اسم المورد" required>
              <input className="input" value={supDraft.name} onChange={(e) => setSupDraft({ ...supDraft, name: e.target.value })} />
            </Field>
            <Field label="الموبايل">
              <input className="input" dir="ltr" value={supDraft.phone} onChange={(e) => setSupDraft({ ...supDraft, phone: e.target.value })} />
            </Field>
            <Field label="ملاحظات">
              <input className="input" value={supDraft.notes} onChange={(e) => setSupDraft({ ...supDraft, notes: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={!!supPay}
        onClose={() => setSupPay(null)}
        title={`${tx('دفعة لمورد')} — ${supPay?.supplier.name || ''}`}
        footer={
          <>
            <button className="btn-dark" onClick={() => setSupPay(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!supPay || !business) return
                const amount = Number(payAmount)
                if (!(amount > 0)) return toast.push(tx('المبلغ لازم يكون أكبر من صفر'), 'err')
                const m = payMethods.find((x) => x.id === payMethod)
                const po = pos.find((x) => x.id === payPo)
                insert('paymentTxns', {
                  id: uid('pay'),
                  businessId: business.id,
                  at: new Date().toISOString(),
                  methodId: payMethod,
                  methodName: m?.name || '',
                  methodKind: m?.kind || 'other',
                  direction: 'out',
                  amount,
                  invoiceType: 'purchase',
                  invoiceId: po?.id,
                  invoiceNumber: po?.number,
                  ref: payRef.trim() || undefined,
                  note: supPay.supplier.name,
                  status: 'done'
                } as PaymentTxn)
                toast.push(tx('تم تسجيل الدفعة — بتظهر في ملك الدفع'))
                setSupPay(null)
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {supPay && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-400">
              {tx('الباقي للمورد')}: <b className="text-coral-300">{money(supPay.remaining, cur)}</b>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="المبلغ" required>
                <input className="input" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              </Field>
              <Field label="طريقة الدفع">
                <select className="input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="">{tx('اختار')}</option>
                  {payMethods.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="على أمر الشراء">
              <select className="input" value={payPo} onChange={(e) => setPayPo(e.target.value)}>
                <option value="">{tx('بدون ربط')}</option>
                {pos
                  .filter((p) => p.supplierId === supPay.supplier.id && p.status !== 'draft')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {tx('أمر شراء #')}{p.number} — {money(p.total, cur)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="مرجع / رقم تحويل">
              <input className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={trOpen}
        onClose={() => setTrOpen(false)}
        title={tx('تحويل مخزون بين الفروع')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setTrOpen(false)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                let res: { ok: boolean; error?: string }
                setTrErr('')
                try {
                  res = transferStock({
                  fromBranchId: trFrom,
                  toBranchId: trTo,
                    lines: trLines.map((l) => ({ productId: l.productId, qty: Number(l.qty) || 0 }))
                  })
                } catch (e) {
                  toast.push(`${tx('الحفظ فشل')} — ${String((e as Error)?.message || e)}`, 'err')
                  return
                }
                if (!res.ok) {
                  const msg =
                    res.error === 'same-branch'
                      ? tx('اختار فرعين مختلفين')
                      : res.error === 'no-lines'
                        ? tx('ضيف بند واحد على الأقل بكمية')
                        : res.error?.startsWith('short:')
                          ? `${tx('الرصيد في الفرع المصدر مش كفاية')} — ${res.error.slice(6)}`
                          : tx('التحويل ماحصلش — راجع البيانات')
                  setTrErr(msg)
                  toast.push(msg, 'err')
                  return
                }
                toast.push(tx('تم التحويل — الرصيد اتحرك بين الفرعين'))
                setTrOpen(false)
              }}
            >
              {tx('حوّل')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="من فرع" required>
              <select className="input" value={trFrom} onChange={(e) => { setTrErr(''); setTrFrom(e.target.value) }}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </Field>
            <Field label="إلى فرع" required>
              <select className="input" value={trTo} onChange={(e) => { setTrErr(''); setTrTo(e.target.value) }}>
                {branches.filter((b) => b.id !== trFrom).map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="space-y-2">
            {trLines.map((l, i) => {
              const p = products.find((x) => x.id === l.productId)
              const have = p ? p.branchStock?.[trFrom] ?? p.stock : 0
              return (
                <div key={i} className="grid grid-cols-[1fr_90px_36px] gap-2 items-end">
                  <Field label={i === 0 ? 'الصنف' : ''}>
                    <select
                      className="input"
                      value={l.productId}
                      onChange={(e) => {
                        setTrErr('')
                        setTrLines((ls) => ls.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))
                      }}
                    >
                      <option value="">{tx('اختار')}</option>
                      {products.filter((x) => x.trackStock).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} — {num(x.branchStock?.[trFrom] ?? x.stock)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={i === 0 ? 'الكمية' : ''}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={l.qty}
                      onChange={(e) => {
                        setTrErr('')
                        setTrLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))
                      }}
                      placeholder="0"
                    />
                  </Field>
                  <button
                    className="p-2 rounded-lg hover:bg-white/10 text-coral-300"
                    onClick={() => setTrLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))}
                    aria-label={tx('حذف')}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                  {p && Number(l.qty) > have ? (
                    <div className="col-span-3 text-[11px] text-coral-300 -mt-1">
                      {tx('المتاح في الفرع المصدر')}: {num(have)}
                    </div>
                  ) : null}
                </div>
              )
            })}
            <button className="btn-dark py-1 px-2 text-[11.5px]" onClick={() => setTrLines((ls) => [...ls, { productId: '', qty: '' }])}>
              <Icon name="plus" size={14} /> {tx('بند تاني')}
            </button>
          </div>
          {trErr ? (
            <div className="rounded-xl border border-coral/40 bg-coral/10 text-coral-200 text-[12px] font-bold p-2.5">{trErr}</div>
          ) : null}
          <p className="text-[11.5px] text-slate-500">
            {tx('التحويل بيمشي في عملية واحدة: لو أي بند رصيده مش كفاية، التحويل كله بيترفض.')}
          </p>
        </div>
      </Modal>

      <Modal
        open={wasteOpen}
        onClose={() => setWasteOpen(false)}
        title={tx('تسجيل هالك')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setWasteOpen(false)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                const qty = Number(wQty)
                if (!wId) return toast.push(tx('اختار الصنف'), 'err')
                if (!(qty > 0)) return toast.push(tx('الكمية لازم تكون أكبر من صفر'), 'err')
                if (!wReason.trim()) return toast.push(tx('اكتب سبب الهالك'), 'err')
                try {
                  wasteStock({ kind: wKind, id: wId, qty, reason: wReason.trim() })
                  toast.push(tx('تم تسجيل الهالك وخصمه من المخزون'))
                  setWasteOpen(false)
                } catch (e) {
                  toast.push(`${tx('الحفظ فشل')} — ${String((e as Error)?.message || e)}`, 'err')
                }
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="النوع">
            <select
              className="input"
              value={wKind}
              onChange={(e) => {
                setWKind(e.target.value as 'product' | 'item')
                setWId('')
              }}
            >
              <option value="item">{tx('مادة خام')}</option>
              <option value="product">{tx('صنف بيتباع')}</option>
            </select>
          </Field>
          <Field label="الصنف" required>
            <select className="input" value={wId} onChange={(e) => setWId(e.target.value)}>
              <option value="">{tx('اختار')}</option>
              {wKind === 'item'
                ? (stockItems as StockItem[]).filter((i) => i.active).map((i) => (
                    <option key={i.id} value={i.id}>{i.name} — {num(i.qty)} {i.unit}</option>
                  ))
                : products.map((p) => <option key={p.id} value={p.id}>{p.name} — {num(p.stock)}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="الكمية التالفة" required>
              <input className="input" inputMode="decimal" value={wQty} onChange={(e) => setWQty(e.target.value)} placeholder="0" />
            </Field>
            <Field label="السبب" required>
              <input className="input" value={wReason} onChange={(e) => setWReason(e.target.value)} placeholder={tx('مثال: تلف / انتهاء صلاحية / كسر')} />
            </Field>
          </div>
          <p className="text-[11.5px] text-slate-500">
            {tx('الهالك بيتخصم من المخزون فورًا وبيتحسب بقيمته في تقرير الهالك — مش مصروف.')}
          </p>
        </div>
      </Modal>
    </div>
  )
}
