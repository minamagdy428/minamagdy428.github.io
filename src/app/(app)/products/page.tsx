'use client'
import { safeConfirm, safePrompt } from '@/lib/confirm'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { flatTree, productCount, subtreeIds, wouldLoop, pathOf } from '@/lib/categories'
import { MENU_COLUMNS, importMenu, parseCsv, templateCsv, type ImportResult } from '@/lib/menu-import'
import { importSheets, readSheetFiles, type SheetImportResult } from '@/lib/menu-import-sheets'
import { LOCALES } from '@/i18n'
import { productCost } from '@/lib/costing'
import { downloadFile } from '@/lib/utils'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast , useConfirm } from '@/components/ui'
import { parseTiers, tiersText, channelLabel } from '@/lib/pricing'
import { Icon } from '@/components/icons'
import { money, productEmoji, uid } from '@/lib/utils'
import type { Category, Combo, ModifierGroup, PriceList, Product } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { internalBarcode, looksLikeScaleBarcode } from '@/lib/barcode'
import { hasBranchPrice, priceAt } from '@/lib/branch-price'

const COLORS = ['#f59e0b', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316']

export default function ProductsPage() {
  const { tx } = useT()
  const { data, business, branches, branch, rows, insert, update, remove, can, persistMany, bulkUpdate } = useApp()
  // 534: القايمة بتعرض سعر الفرع الحالي — الصنف اللي سعره متحدد للفرع كان بيظهر «سعر صفر»
  const priceOfP = (p: Product) => priceAt(p, branch?.id)
  const toast = useToast()
  const confirm = useConfirm()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState('products')
  const priceLists = rows<PriceList>('priceLists')
  const [plEdit, setPlEdit] = useState<{
    id?: string
    name: string
    active: boolean
    channel?: 'all' | 'delivery' | 'takeaway' | 'dine-in'
    customerId?: string
    items: { productId: string; price: string; tiers: string }[]
  } | null>(null)
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(20)
  const [catFilter, setCatFilter] = useState('all')
  const [bulk, setBulk] = useState(false)
  const [bulkCat, setBulkCat] = useState('all')
  const [bulkPct, setBulkPct] = useState(10)
  const [bulkMode, setBulkMode] = useState<'markup' | 'margin'>('markup')
  const [zeroOnly, setZeroOnly] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [edit, setEdit] = useState<Product | null>(null)
  const [catEdit, setCatEdit] = useState<Category | null>(null)
  const [mgEdit, setMgEdit] = useState<ModifierGroup | null>(null)
  const [comboEdit, setComboEdit] = useState<Combo | null>(null)

  const products = rows<Product>('products')
  const categories = rows<Category>('categories')
  const stockItems = rows('stockItems') as unknown as import('@/lib/types').StockItem[]
  const recipes = rows('recipes') as unknown as import('@/lib/types').RecipeLine[]
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [csvText, setCsvText] = useState('')
  const [fileName, setFileName] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [sheetFiles, setSheetFiles] = useState<{ name: string; text: string }[]>([])
  const [sheetResult, setSheetResult] = useState<SheetImportResult | null>(null)
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const groups = rows<ModifierGroup>('modifierGroups')
  const combos = rows<Combo>('combos')

  const filtered = useMemo(
    () =>
      products
        .filter((p) => !q || p.name.includes(q) || p.sku.toLowerCase().includes(q.toLowerCase()))
        .filter((p) => catFilter === 'all' || p.categoryId === catFilter)
        .filter((p) => !zeroOnly || !priceAt(p, branch?.id)),
    [products, q, catFilter, zeroOnly, branch?.id]
  )

  const blank = (): Product => ({
    id: uid('p'),
    businessId: business!.id,
    kind: 'product',
    name: '',
    price: 0,
    cost: 0,
    fixedCost: true,
    stock: 0,
    trackStock: false,
    lowStock: 5,
    sku: 'SKU-' + Math.floor(Math.random() * 9000 + 1000),
    active: true,
    color: COLORS[0],
    modifierGroupIds: [],
    categoryId: categories[0]?.id
  })

  const save = () => {
    if (!edit) return
    if (!edit.name.trim()) {
      toast.push(tx('اكتب اسم الصنف'), 'err')
      return
    }
    // الباركود اللي بيبدأ بـ2 بيتقرا كباركود ميزان على الكاشير — ممنوع
    if (looksLikeScaleBarcode(edit.barcode)) {
      toast.push(tx('الباركود ده في نطاق باركودات الموازين (يبدأ بـ2) — غيّره أو اضغط «توليد»'), 'err')
      return
    }
    if ((edit.variants || []).some((v) => looksLikeScaleBarcode(v.barcode))) {
      toast.push(tx('في متغير باركوده يبدأ بـ2 (نطاق الموازين) — غيّره أو اضغط «توليد»'), 'err')
      return
    }
    const exists = products.some((p) => p.id === edit.id)
    if (exists) update('products', edit.id, edit)
    else insert('products', edit)
    setEdit(null)
    toast.push(tx('تم الحفظ'))
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('المنتجات والخدمات')}</h1>
          <p className="text-[12.5px] text-slate-400">{tx('الأصناف، التصنيفات، مجموعات المعدلات، والعروض')}</p>
          {/* 517: تغطية الوصفات — الأصناف من غير وصفة مالهاش خصم مخزون ولا تكلفة */}
          {(() => {
            const withRecipe = products.filter((p) => data.recipes.some((r) => r.ownerType === 'product' && r.ownerId === p.id)).length
            const missing = products.length - withRecipe
            return (
              <p className="text-[11.5px] mt-0.5 text-slate-500" dir="auto">
                {tx('الوصفات')}: <b className="text-slate-300">{withRecipe}</b> {tx('من')} {products.length} {tx('صنف مربوط بوصفة')}
                {missing > 0 ? (
                  <span className="text-gold-200"> · {missing} {tx('مفيش وصفة — مفيش خصم مخزون ولا تكلفة')}</span>
                ) : null}
              </p>
            )
          })()}
        </div>
        {can('products') && (
          <div className="flex flex-wrap gap-1.5">
            <button className="btn-dark" onClick={() => setBulk(true)}>
              <Icon name="tag" size={15} /> {tx('تعديل أسعار جماعي')}
            </button>
            <button
            className="btn-gold"
            onClick={() => {
              if (tab === 'products') setEdit(blank())
              if (tab === 'categories') setCatEdit({ id: uid('c'), businessId: business!.id, name: '', sort: categories.length + 1 })
              if (tab === 'modifiers') setMgEdit({ id: uid('mg'), businessId: business!.id, name: '', required: false, multiple: false, options: [] })
              if (tab === 'combos') setComboEdit({ id: uid('cb'), businessId: business!.id, name: '', price: 0, items: [], active: true })
            }}
          >
            <Icon name="plus" size={16} />{' '}
            {tx(tab === 'products' ? 'صنف' : tab === 'categories' ? 'تصنيف رئيسي' : tab === 'modifiers' ? 'مجموعة إضافات' : tab === 'combos' ? 'عرض' : 'جديد')}
            </button>
          </div>
        )}
      </div>

      <Tabs
        tabs={[
          { key: 'products', label: 'الأصناف', badge: products.length },
          { key: 'categories', label: 'التصنيفات', badge: categories.length },
          { key: 'modifiers', label: 'الإضافات', badge: groups.length },
          { key: 'combos', label: 'العروض', badge: combos.length },
          { key: 'pricelists', label: 'قوائم الأسعار', badge: priceLists.length },
          { key: 'import', label: 'رفع منيو' }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'products' && (
        <>
          {/* تقرير أصناف باركود الموازين: أي باركود يبدأ بـ2 بيتقرا وزن على الكاشير */}
          {(() => {
            const bad = products.filter(
              (p) => looksLikeScaleBarcode(p.barcode) || (p.variants || []).some((v) => looksLikeScaleBarcode(v.barcode))
            )
            if (!bad.length) return null
            return (
              <Card className="card-pad border-coral/50 bg-coral/5 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon name="bell" size={16} className="text-coral" />
                  <b className="text-[13px] text-coral">
                    {bad.length} {bad.length === 1 ? tx('صنف') : tx('أصناف')} {tx('باركوده في نطاق الموازين (يبدأ بـ2)')}
                  </b>
                  <span className="text-[11.5px] text-slate-400">
                    {tx('لو اتباع بالباركود القديم هيتقرا كباركود وزن والسعر يطلع غلط — ده إصلاح عاجل.')}
                  </span>
                  <button
                    className="btn-gold ms-auto px-2.5 py-1 text-[12px]"
                    onClick={() => {
                      let n = 0
                      bad.forEach((p) => {
                        if (!p.active || !p.barcode) return
                        update('products', p.id, { barcode: internalBarcode() })
                        n += 1
                      })
                      toast.push(tx('اتولّد باركود جديد لـ') + n + ' ' + tx('صنف'))
                    }}
                  >
                    {tx('ولّد باركود جديد للكل')}
                  </button>
                </div>
                <div className="space-y-1">
                  {bad.slice(0, 12).map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center gap-2 text-[11.5px] text-slate-300">
                      <span className="font-bold">{p.name}</span>
                      <bdi className="font-mono text-coral" dir="ltr">{p.barcode || (p.variants || []).find((v) => looksLikeScaleBarcode(v.barcode))?.barcode}</bdi>
                      <span className="text-slate-500">→</span>
                      <span className="font-mono text-mint" dir="ltr">04…</span>
                      {!p.active ? <span className="text-slate-500">({tx('موقوف — مش بيتلمس')})</span> : null}
                    </div>
                  ))}
                  {bad.length > 12 ? <div className="text-[11px] text-slate-500">+{bad.length - 12} …</div> : null}
                </div>
              </Card>
            )
          })()}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative max-w-sm flex-1 min-w-[180px]">
              <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
              <input className="input ps-9" placeholder={tx('بحث بالاسم أو الكود')} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className={`chip ${zeroOnly ? 'chip-on' : ''}`} onClick={() => { setZeroOnly((v) => !v); setLimit(20) }}>
              {tx('بدون سعر')} ({products.filter((p) => !priceAt(p, branch?.id)).length})
            </button>
            <select className="input w-auto" value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setLimit(20) }}>
              <option value="all">{tx('كل التصنيفات')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {picked.length > 0 && (
            <Card className="card-pad border-gold-400/40 bg-gold-400/10">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="font-bold text-gold-100">{picked.length} {tx('صنف محدد')}</span>
                <button
                  className="btn-dark py-1 px-2 text-[11.5px]"
                  onClick={() => {
                    picked.forEach((id) => update('products', id, { active: true }))
                    toast.push(tx('تم تفعيل') + ' ' + picked.length)
                    setPicked([])
                  }}
                >
                  {tx('تفعيل')}
                </button>
                <button
                  className="btn-dark py-1 px-2 text-[11.5px]"
                  onClick={() => {
                    picked.forEach((id) => update('products', id, { active: false }))
                    toast.push(tx('تم إيقاف') + ' ' + picked.length)
                    setPicked([])
                  }}
                >
                  {tx('إيقاف')}
                </button>
                <button className="btn-dark py-1 px-2 text-[11.5px] ms-auto" onClick={() => setPicked([])}>
                  {tx('إلغاء التحديد')}
                </button>
              </div>
            </Card>
          )}

          {(() => {
            const loss = products.filter((p) => {
              const info = productCost(p, recipes, stockItems)
              return info.cost > 0 && p.price < info.cost
            })
            if (!loss.length) return null
            return (
              <Card className="card-pad border-coral/40 bg-coral/10">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <Icon name="bell" size={16} className="text-coral" />
                  <span className="font-bold text-coral">{loss.length} {tx('صنف سعره أقل من تكلفته')}</span>
                  <span className="text-slate-300 truncate">{loss.slice(0, 4).map((p) => p.name).join(' · ')}</span>
                  <button className="btn-dark py-1 px-2 text-[11.5px] ms-auto" onClick={() => setBulk(true)}>
                    {tx('تعديل أسعار جماعي')}
                  </button>
                </div>
              </Card>
            )
          })()}
          <Card>
            {filtered.length === 0 ? (
              <Empty text={tx('مفيش أصناف')} icon="box" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="th w-8">
                        <input
                          type="checkbox"
                          aria-label={tx('تحديد الكل')}
                          checked={filtered.length > 0 && picked.length === filtered.slice(0, limit).length}
                          onChange={(e) => setPicked(e.target.checked ? filtered.slice(0, limit).map((p) => p.id) : [])}
                        />
                      </th>
                      <th className="th">{tx('الصنف')}</th>
                      <th className="th">{tx('الباركود')}</th>
                      <th className="th">{tx('النوع')}</th>
                      <th className="th">{tx('التصنيف')}</th>
                      <th className="th">{tx('السعر')}</th>
                      <th className="th">{tx('التكلفة')}</th>
                      <th className="th">{tx('الهامش')}</th>
                      <th className="th">{tx('المخزون')}</th>
                      <th className="th">{tx('الحالة')}</th>
                      <th className="th"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.slice(0, limit).map((p) => (
                      <tr key={p.id} className="border-b border-white/5 row-hover">
                        <td className="td">
                          <input
                            type="checkbox"
                            aria-label={p.name}
                            checked={picked.includes(p.id)}
                            onChange={(e) => setPicked((v) => (e.target.checked ? [...v, p.id] : v.filter((x) => x !== p.id)))}
                          />
                        </td>
                        <td className="td font-bold">
                          <span className="me-1.5">{productEmoji(p.name)}</span>
                          <span className="inline-block w-2 h-2 rounded-full me-2" style={{ background: p.color }} />
                          {p.name}
                          {!priceOfP(p) ? <span className="ms-1.5 text-[10.5px] px-1.5 py-0.5 rounded bg-gold-400/20 text-gold-200">{tx('سعر صفر')}</span> : null}
                          {hasBranchPrice(p, branch?.id) ? <span className="ms-1.5 text-[10.5px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300">{tx('سعر فرع')}</span> : null}
                          {p.durationMin ? <span className="text-[11px] text-slate-500"> · {p.durationMin} {tx('د')}</span> : null}
                          {(() => {
                            const lines = recipes.filter((r) => r.productId === p.id)
                            const missing = lines.filter((r) => {
                              const item = stockItems.find((x) => x.id === r.stockItemId)
                              return item && item.qty <= 0
                            })
                            return missing.length ? (
                              <span className="ms-1.5 text-[10.5px] px-1.5 py-0.5 rounded bg-coral/20 text-coral" title={missing.map((m) => stockItems.find((x) => x.id === m.stockItemId)?.name).join(' · ')}>
                                {tx('مكوّن ناقص')}
                              </span>
                            ) : null
                          })()}
                        </td>
                        <td className="td text-slate-400" dir="ltr">
                          {p.barcode ? <bdi className="font-mono text-[11.5px]">{p.barcode}</bdi> : <span className="text-slate-600">—</span>}
                        </td>
                        <td className="td text-slate-400">{tx(p.kind === 'service' ? 'خدمة' : 'منتج')}</td>
                        <td className="td text-slate-400">{categories.find((c) => c.id === p.categoryId)?.name || '—'}</td>
                        <td className="td font-bold text-gold-200">{money(priceOfP(p), cur)}</td>
                        <td className="td">
                          {(() => {
                            const info = productCost(p, recipes, stockItems)
                            return (
                              <div>
                                <div className="font-bold text-slate-200">{money(info.cost, cur)}</div>
                                <div className="text-[10.5px] text-slate-500">
                                  {tx(info.source === 'recipe' ? 'محسوبة من المكونات' : info.source === 'fixed' ? 'ثابتة' : 'بدون تكلفة')}
                                </div>
                              </div>
                            )
                          })()}
                        </td>
                        <td className="td">
                          {(() => {
                            const info = productCost(p, recipes, stockItems)
                            if (!info.cost) return <span className="text-slate-500">—</span>
                            const shown = priceOfP(p)
                            const margin = shown - info.cost
                            const pctMargin = shown ? Math.round((margin / shown) * 100) : 0
                            return (
                              <div>
                                <div className={`font-bold ${margin < 0 ? 'text-coral' : pctMargin < 15 ? 'text-gold-200' : 'text-mint'}`}>
                                  {pctMargin}%
                                </div>
                                <div className="text-[10.5px] text-slate-500">{money(margin, cur)}</div>
                              </div>
                            )
                          })()}
                        </td>
                        <td className="td">{p.trackStock ? <span className={p.stock <= p.lowStock ? 'text-coral font-bold' : ''}>{p.stock}</span> : '—'}</td>
                        <td className="td">{p.active ? <Badge tone="mint">{tx('نشط')}</Badge> : <Badge>{tx('موقوف')}</Badge>}</td>
                        <td className="td">
                          <div className="flex gap-1 justify-end">
                            <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setEdit({ ...p })}>
                              <Icon name="edit" size={15} />
                            </button>
                            <button
                              className="p-1.5 rounded-lg hover:bg-white/10"
                              aria-label={tx(p.active ? 'إيقاف' : 'تفعيل')} title={tx(p.active ? 'إيقاف' : 'تفعيل')}
                              onClick={() => {
                                update('products', p.id, { active: !p.active })
                                toast.push(tx(p.active ? 'تم إيقاف الصنف' : 'تم تفعيل الصنف'))
                              }}
                            >
                              <Icon name={p.active ? 'x' : 'check'} size={15} />
                            </button>
                            <button
                              className="p-1.5 rounded-lg hover:bg-white/10"
                              aria-label={tx('نسخ الصنف')} title={tx('نسخ الصنف')}
                              onClick={async () => {
                                const target = await safePrompt(
                                  tx('اسم التصنيف الجديد (سيبه فاضي يفضل في نفس التصنيف)') + ' — ' + flatTree(categories).map(({ cat }) => cat.name).join(' · ')
                                )
                                const cat = target ? categories.find((c) => c.name.trim() === target.trim()) : undefined
                                insert('products', {
                                  ...p,
                                  id: uid('p'),
                                  name: p.name + ' ' + tx('(نسخة)'),
                                  sku: p.sku + '-C',
                                  barcode: undefined,
                                  categoryId: cat?.id || p.categoryId
                                })
                                toast.push(cat ? tx('تم نسخ الصنف') + ' → ' + cat.name : tx('تم نسخ الصنف'))
                              }}
                            >
                              <Icon name="layers" size={15} />
                            </button>
                            <button
                              className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                              aria-label={tx('حذف')} title={tx('حذف')}
                              onClick={async () => {
                                const okDel = await confirm({
                                  title: tx('حذف صنف'),
                                  body: tx('حذف') + ' «' + p.name + '» ' + tx('؟ الحذف بيتزامن على كل الأجهزة.'),
                                  ok: tx('احذف'),
                                  danger: true
                                })
                                if (!okDel) return
                                remove('products', p.id)
                                toast.push(tx('تم حذف الصنف'))
                              }}
                            >
                              <Icon name="trash" size={15} />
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
        </>
      )}

      {tab === 'categories' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-gold"
              onClick={() => setCatEdit({ id: uid('c'), businessId: business!.id, name: '', sort: categories.length + 1, parentId: undefined })}
            >
              <Icon name="plus" size={16} /> {tx('تصنيف رئيسي')}
            </button>
            <button className="btn-dark" onClick={() => setExpanded(new Set(categories.map((c) => c.id)))}>
              {tx('فتح الكل')}
            </button>
            <button className="btn-dark" onClick={() => setExpanded(new Set())}>
              {tx('قفل الكل')}
            </button>
            <span className="text-[11.5px] text-slate-500">{categories.length} {tx('تصنيف · لحد 3 مستويات (رئيسي › فرعي › فرعي-فرعي)')}</span>
          </div>

          <Card className="divide-y divide-white/5">
            {flatTree(categories).map(({ cat, depth }) => {
              const kids = categories.filter((c) => c.parentId === cat.id)
              const open = expanded.has(cat.id)
              return (
                <div key={cat.id} className="flex items-center gap-2 px-3 py-2 hover:bg-white/[0.03]">
                  <div style={{ width: depth * 18 }} />
                  {kids.length ? (
                    <button className="p-1 rounded hover:bg-white/10" onClick={() => toggle(cat.id)} aria-label={tx('فتح/قفل')}>
                      <Icon name="chevron" size={14} className={open ? 'rotate-90' : ''} />
                    </button>
                  ) : (
                    <span className="w-6" />
                  )}
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: cat.color || '#94a3b8' }} />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[13.5px] truncate">{cat.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {pathOf(categories, cat.id)}
                      {kids.length ? ' · ' + (kids.length) + ' ' + tx('فرعي') : ''}
                    </div>
                  </div>
                  <Badge tone="slate">{productCount(products, categories, cat.id)} {tx('صنف')}</Badge>
                  <button
                    className="p-1.5 rounded-lg hover:bg-white/10"
                    aria-label={tx('إضافة تصنيف فرعي')} title={tx('إضافة تصنيف فرعي')}
                    onClick={() =>
                      setCatEdit({ id: uid('c'), businessId: business!.id, name: '', sort: kids.length + 1, parentId: cat.id })
                    }
                  >
                    <Icon name="plus" size={15} />
                  </button>
                  <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setCatEdit({ ...cat })}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                    onClick={() => {
                      if (kids.length) return toast.push(tx('التصنيف فيه تصنيفات فرعية — انقلها أو امسحها الأول'), 'err')
                      if (products.some((p) => p.categoryId === cat.id)) return toast.push(tx('التصنيف فيه أصناف — انقل الأصناف الأول'), 'err')
                      remove('categories', cat.id)
                    }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )
            })}
            {categories.length === 0 && (
              <div className="p-4">
                <Empty text={tx('مفيش تصنيفات')} icon="tag" />
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'import' && (
        <div className="space-y-3">
          <Card className="card-pad space-y-3">
            <SectionTitle
              title={tx('رفع المنيو من قالب Menu King POS')}
              hint={tx('نزّل القالب، املا الشيت، وارفعه هنا — بنتحقق من كل صف قبل ما نستورد أي حاجة')}
            />
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-gold"
                onClick={() => {
                  downloadFile('menu-king-pos-template.csv', templateCsv(), 'text/csv;charset=utf-8')
                  toast.push(tx('نزّل القالب — افتحه في Google Sheets أو Excel'))
                }}
              >
                <Icon name="download" size={16} /> {tx('نزّل القالب (CSV)')}
              </button>
              <a
                className="btn-dark"
                href="https://docs.google.com/spreadsheets/d/1oR-hBuLH-U3AaB7Ra4cI__mzLmc9UihCASG-JrKNqlE/edit"
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="file" size={16} /> {tx('قالب الصفحات (11 صفحة)')}
              </a>
              <a
                className="btn-dark"
                href="https://docs.google.com/spreadsheets/d/1YJReC6qN_NSRE-c7ikunVFh68GPi44EvaTsxnzeHPRc/edit"
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="file" size={16} /> {tx('قالب صفحة واحدة (للاستيراد)')}
              </a>
              <button
                className="btn-dark"
                onClick={() => {
                  const cols = MENU_COLUMNS.join(',')
                  setCsvText('')
                  toast.push(tx('انسخ الأعمدة من القالب واستخدم «لصق CSV»'))
                  navigator.clipboard?.writeText(cols).catch(() => {})
                }}
              >
                {tx('نسخ أسماء الأعمدة')}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <div className="label">{tx('ارفع ملف CSV من القالب')}</div>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="input"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const text = await f.text()
                    setFileName(f.name)
                    setCsvText(text)
                    setResult(null)
                    toast.push(tx('اتقرأ') + (f.name))
                  }}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                {tx('قالب الصفحات (11 صفحة) هو المرجع الكامل لكل الجداول. للاستيراد دلوقتي: من «قالب صفحة واحدة» File → Make a copy، املا نسختك، File → Download → CSV، وارفعه هنا — التطبيق بيتحقق من كل صف قبل الاستيراد.')}
              </p>
              </div>
              <div>
                <div className="label">{tx('أو الصق محتوى CSV')}</div>
                <textarea
                  className="input h-24 font-mono text-[11px]"
                  dir="ltr"
                  placeholder={tx('النوع,الكود,التصنيف الأب,الاسم عربي,…')}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value)
                    setResult(null)
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn-gold"
                disabled={!csvText.trim()}
                onClick={() => {
                  const rows = parseCsv(csvText)
                  const enabled = business?.enabledLocales?.length
                    ? business.enabledLocales
                    : data.platform?.availableLocales?.length
                      ? data.platform.availableLocales
                      : ['ar']
                  const langs = enabled.filter((l) => LOCALES.some((x) => x.code === l)) as ('ar' | 'en' | 'de' | 'fr')[]
                  const res = importMenu({
                    rows,
                    businessId: business!.id,
                    existingCategories: categories,
                    existingProducts: products,
                    existingGroups: groups,
                    requiredLanguages: langs.length ? langs : ['ar']
                  })
                  setResult(res)
                  if (!res.ok) toast.push(tx('فيه') + (res.errors.length) + ' ' + tx('خطأ') + '— ' + tx('الرفع مرفوض'), 'err')
                  else toast.push(tx('الملف سليم — راجع التقرير وبعدين اضغط «استيراد»'))
                }}
              >
                <Icon name="check" size={16} /> {tx('تحقق من الملف')}
              </button>
              {result?.ok && (
                <button
                  className="btn-gold"
                  onClick={() => {
                    const d = result.data!
                    persistMany({
                      categories: [...data.categories, ...d.categories],
                      products: [...data.products, ...d.products],
                      modifierGroups: [
                        ...data.modifierGroups.filter((g) => !d.groups.some((ng) => ng.id === g.id)),
                        ...d.groups
                      ]
                    })
                    toast.push(
                      tx('تم الاستيراد') + ': ' + (result.summary.categories) + ' ' + tx('تصنيف') + '· ' + (result.summary.products) + ' ' + tx('صنف') + '· ' + (result.summary.groups) + ' ' + tx('مجموعة')
                    )
                    setResult(null)
                    setCsvText('')
                    setFileName('')
                    setTab('products')
                  }}
                >
                  <Icon name="download" size={16} /> {tx('استيراد')} {result.summary.categories + result.summary.products} {tx('صف')}
                </button>
              )}
              {fileName && <span className="text-[11.5px] text-slate-500">{fileName}</span>}
            </div>
          </Card>

          <Card className="card-pad space-y-3">
            <SectionTitle
              title={tx('رفع قالب الصفحات (متعدد الملفات)')}
              hint={tx('من قالب الـ11 صفحة: نزّل كل صفحة CSV (File → Download → CSV) وارفعهم مع بعض — التطبيق بيتعرف على كل صفحة لوحدها')}
            />
            <input
              type="file"
              accept=".csv,text/csv"
              multiple
              className="input"
              onChange={async (e) => {
                const list = Array.from(e.target.files || [])
                const texts = await Promise.all(
                  list.map(async (f) => ({ name: f.name.replace(/\.csv$/i, ''), text: await f.text() }))
                )
                setSheetFiles(texts)
                setSheetResult(null)
                toast.push(tx('اتقرأ') + (texts.length) + ' ' + tx('ملف'))
              }}
            />
            {sheetFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {sheetFiles.map((f) => (
                  <span key={f.name} className="chip">{f.name}</span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn-gold"
                disabled={!sheetFiles.length}
                onClick={() => {
                  const res = importSheets({
                    files: readSheetFiles(sheetFiles),
                    businessId: business!.id,
                    categories,
                    products,
                    groups,
                    stockItems,
                    requiredLanguages: (business?.enabledLocales?.length ? business.enabledLocales : ['ar'])
                  })
                  setSheetResult(res)
                  if (!res.ok) toast.push(tx('فيه') + (res.errors.length) + ' ' + tx('خطأ') + '— ' + tx('الرفع مرفوض'), 'err')
                  else toast.push(tx('الملفات سليمة — راجع الملخص وبعدين استورد'))
                }}
              >
                <Icon name="check" size={16} /> {tx('تحقق من الملفات')}
              </button>
              {sheetResult?.ok && (
                <button
                  className="btn-gold"
                  onClick={() => {
                    const d = sheetResult.data
                    const nextGroups = [
                      ...data.modifierGroups.map((g) => {
                        const fresh = d.groups.find((x) => x.name === g.name)
                        return fresh ? { ...g, options: [...g.options, ...fresh.options] } : g
                      }),
                      ...d.groups.filter((g) => !data.modifierGroups.some((x) => x.name === g.name))
                    ]
                    persistMany({
                      categories: [...data.categories, ...d.categories],
                      modifierGroups: nextGroups,
                      stockItems: [...(data.stockItems || []), ...d.stockItems],
                      recipes: [...(data.recipes || []), ...d.recipes],
                      products: data.products.map((p) => {
                        const links = d.productGroupLinks.filter((l) => l.productId === p.id).map((l) => l.groupId)
                        if (!links.length) return p
                        return { ...p, modifierGroupIds: Array.from(new Set([...p.modifierGroupIds, ...links])) }
                      })
                    })
                    toast.push(
                      tx('تم الاستيراد') + ': ' + (sheetResult.summary.categories) + ' ' + tx('تصنيف') + '· ' + (sheetResult.summary.groups) + ' ' + tx('مجموعة') + '· ' + (sheetResult.summary.options) + ' ' + tx('خيار') + '· ' + (sheetResult.summary.stock) + ' ' + tx('مادة') + '· ' + (sheetResult.summary.recipes) + ' ' + tx('مكوّن')
                    )
                    setSheetResult(null)
                    setSheetFiles([])
                    setTab('products')
                  }}
                >
                  <Icon name="download" size={16} /> {tx('استيراد الملفات')}
                </button>
              )}
            </div>
            {sheetResult && (
              <div className="space-y-2">
                <div className={`text-[13px] font-black ${sheetResult.ok ? 'text-mint' : 'text-coral'}`}>
                  {sheetResult.ok ? 'الملفات سليمة' : tx('الرفع مرفوض') + '— ' + (sheetResult.errors.length) + ' ' + tx('خطأ')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sheetResult.sheets.map((sh) => (
                    <span key={sh.name} className="chip text-[11px]">
                      {sh.name} · {sh.kind === 'unknown' ? 'غير معروف' : sh.rows + ' صف'}
                    </span>
                  ))}
                </div>
                {sheetResult.errors.length > 0 && (
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-coral/30 bg-coral/5 divide-y divide-coral/10">
                    {sheetResult.errors.map((e, i) => (
                      <div key={i} className="px-3 py-1.5 text-[12px] flex gap-2">
                        <span className="font-bold text-coral whitespace-nowrap">{e.sheet}</span>
                        <span className="text-slate-400 whitespace-nowrap">{tx('صف')} {e.row}</span>
                        <span className="text-slate-300">{e.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          {result && (
            <Card className="card-pad space-y-3">
              <div className={`text-[13.5px] font-black ${result.ok ? 'text-mint' : 'text-coral'}`}>
                {result.ok ? 'الملف سليم وجاهز للاستيراد' : tx('الرفع مرفوض') + '— ' + (result.errors.length) + ' ' + tx('خطأ')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                {[
                  { l: 'تصنيفات', v: result.summary.categories },
                  { l: 'أصناف', v: result.summary.products },
                  { l: 'مجموعات', v: result.summary.groups },
                  { l: 'خيارات', v: result.summary.options },
                  { l: 'مواد مخزون', v: result.summary.stock }
                ].map((x) => (
                  <div key={x.l} className="rounded-xl border border-white/10 p-2">
                    <div className="text-[16px] font-black tabular-nums">{x.v}</div>
                    <div className="text-[11px] text-slate-500">{x.l}</div>
                  </div>
                ))}
              </div>
              {result.errors.length > 0 && (
                <div className="max-h-64 overflow-y-auto rounded-xl border border-coral/30 bg-coral/5 divide-y divide-coral/10">
                  {result.errors.map((e, i) => (
                    <div key={i} className="px-3 py-1.5 text-[12px] flex gap-2">
                      <span className="font-bold text-coral tabular-nums whitespace-nowrap">{tx('صف')} {e.row}</span>
                      <span className="text-slate-400 whitespace-nowrap">[{e.column}]</span>
                      <span className="text-slate-300">{e.message}</span>
                    </div>
                  ))}
                </div>
              )}
              {result.warnings.length > 0 && (
                <div className="rounded-xl border border-gold-400/30 bg-gold-400/5 px-3 py-2 text-[12px] text-slate-300 space-y-1">
                  {result.warnings.map((w, i) => (
                    <div key={i}>⚠ {w.message}</div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {tab === 'modifiers' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-gold"
              onClick={() => setMgEdit({ id: uid('mg'), businessId: business!.id, name: '', required: false, multiple: false, options: [] })}
            >
              <Icon name="plus" size={16} /> {tx('مجموعة إضافات')}
            </button>
            <span className="text-[11.5px] text-slate-500">{groups.length} {tx('مجموعة ·')} {groups.reduce((a, g) => a + g.options.length, 0)} {tx('خيار')}</span>
          </div>
          {groups.map((g) => (
            <Card key={g.id} className="card-pad">
              <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[13.5px]">{g.name}</span>
                  {g.required ? <Badge tone="gold">{tx('مطلوب')}</Badge> : <Badge>{tx('اختياري')}</Badge>}
                  {g.multiple ? <Badge tone="sky">{tx('متعدد')}</Badge> : <Badge>{tx('اختيار واحد')}</Badge>}
                  {g.maxSelect ? <Badge tone="slate">{tx('حد')} {g.maxSelect}</Badge> : null}
                </div>
                <div className="flex gap-1">
                  <button
                    className="btn-dark px-2 py-1 text-[11.5px]"
                    onClick={() =>
                      setMgEdit({
                        ...g,
                        options: [...g.options, { id: uid('mo'), name: '', price: 0, cost: 0 } as never]
                      })
                    }
                  >
                    <Icon name="plus" size={13} /> {tx('خيار')}
                  </button>
                  <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setMgEdit({ ...g })}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                    onClick={async () => {
                      const used = products.filter((p) => p.modifierGroupIds.includes(g.id)).length
                      if (used > 0 && !(await confirm({ title: tx('حذف مجموعة'), body: tx('المجموعة مربوطة بـ') + ' ' + used + ' ' + tx('صنف') + ' — ' + tx('هيتشال الربط'), danger: true, ok: tx('كمّل') }))) return
                      products.forEach((p) => {
                        if (p.modifierGroupIds.includes(g.id))
                          update('products', p.id, { modifierGroupIds: p.modifierGroupIds.filter((id) => id !== g.id) })
                      })
                      remove('modifierGroups', g.id)
                    }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.options.length === 0 && <span className="text-[11.5px] text-slate-500">{tx('مفيش خيارات — ضيف «+ خيار»')}</span>}
                {g.options.map((o) => (
                  <span key={o.id} className="chip">
                    {o.name || 'بدون اسم'} {o.price ? <b className="text-gold-300">+{o.price}</b> : null}
                  </span>
                ))}
              </div>
            </Card>
          ))}
          {groups.length === 0 && (
            <Card className="card-pad">
              <Empty text={tx('مفيش مجموعات إضافات')} icon="layers" />
            </Card>
          )}
        </div>
      )}

      {tab === 'combos' && (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {combos.map((c) => (
            <Card key={c.id} className="card-pad">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[13.5px]">{c.name}</div>
                <div className="flex items-center gap-1">
                  <div className="text-gold-200 font-bold">{money(c.price, cur)}</div>
                  <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setComboEdit({ ...c })}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    className="p-1.5 rounded-lg hover:bg-white/10"
                    onClick={() => update('combos', c.id, { active: !c.active })}
                    title={tx(c.active ? 'إيقاف' : 'تفعيل')}
                  >
                    <Icon name={c.active ? 'x' : 'check'} size={15} />
                  </button>
                  <button className="p-1.5 rounded-lg hover:bg-white/10 text-coral" onClick={async () => { if (!(await confirm({ title: tx('حذف'), body: c.name, danger: true, ok: tx('احذف') }))) return; remove('combos', c.id) }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
              <div className="text-[11.5px] text-slate-400 mt-1">
                {c.items.map((i) => `${products.find((p) => p.id === i.productId)?.name || '?'} ×${i.qty}`).join(' · ')}
              </div>
            </Card>
          ))}
          {combos.length === 0 && (
            <Card className="card-pad">
              <Empty text={tx('مفيش عروض')} icon="gift" />
            </Card>
          )}
        </div>
      )}

      {/* product modal */}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={tx(products.some((p) => p.id === edit?.id) ? 'تعديل صنف' : 'صنف جديد')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setEdit(null)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={save}>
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
            <Field label={tx('صورة الصنف')} hint={tx('ارفع صورة أو حط لينك — بتظهر في الكاشير والموقع والمنيو')}>
              <div className="flex items-center gap-2">
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-ink-800 grid place-items-center shrink-0">
                  {edit.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={edit.image} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[18px]">🍴</span>
                  )}
                </div>
                <input
                  className="input flex-1"
                  dir="ltr"
                  placeholder="https://…"
                  value={edit.image || ''}
                  onChange={(e) => setEdit({ ...edit, image: e.target.value })}
                />
                <label className="btn-dark px-2 py-1.5 text-[11.5px] cursor-pointer shrink-0">
                  {tx('رفع')}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const dataUrl = await shrinkImage(file)
                      setEdit((cur) => (cur ? { ...cur, image: dataUrl } : cur))
                    }}
                  />
                </label>
              </div>
            </Field>
            <Field label={tx('النوع')}>
              <select className="input" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as never })}>
                <option value="product">{tx('منتج')}</option>
                <option value="service">{tx('خدمة (مواعيد)')}</option>
              </select>
            </Field>
            <Field label={tx('التصنيف')}>
              <select className="input" value={edit.categoryId || ''} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value })}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('الكود (SKU)')}>
              <input className="input" value={edit.sku} onChange={(e) => setEdit({ ...edit, sku: e.target.value })} />
            </Field>
            <Field label={tx('الباركود')} hint={tx('اللي الكاشير بيقراه بالماسح — سيبه فاضي لو مش عندك')}>
              <div className="flex gap-1.5">
                <input
                  className="input flex-1"
                  dir="ltr"
                  value={edit.barcode || ''}
                  onChange={(e) => setEdit({ ...edit, barcode: e.target.value.replace(/[^0-9A-Za-z-]/g, '') })}
                  placeholder="0400000000001"
                />
                <button
                  type="button"
                  className="btn-dark shrink-0"
                  onClick={() => setEdit({ ...edit, barcode: internalBarcode() })}
                >
                  {tx('توليد')}
                </button>
              </div>
            </Field>
            <div className="sm:col-span-2 rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-[12.5px] font-bold">{tx('المتغيرات (أحجام / أنواع)')}</div>
                <button
                  type="button"
                  className="btn-dark py-1 px-2 text-[11.5px]"
                  onClick={() => setEdit({ ...edit, variants: [...(edit.variants || []), { id: uid('vr'), name: '', price: edit.price, barcode: '' }] })}
                >
                  <Icon name="plus" size={14} /> {tx('متغير')}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">{tx('كل متغير بسعره وباركوده — الكاشير بيسأل يختار المتغير قبل ما يضيف الصنف.')}</p>
              {(edit.variants || []).map((v, i) => (
                <div key={v.id} className="grid grid-cols-[1fr_90px_1fr_36px] gap-2 items-end">
                  <Field label={i === 0 ? 'الاسم' : ''}>
                    <input
                      className="input"
                      value={v.name}
                      onChange={(e) => setEdit({ ...edit, variants: (edit.variants || []).map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x)) })}
                      placeholder={tx('مثال: كبير')}
                    />
                  </Field>
                  <Field label={i === 0 ? 'السعر' : ''}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={v.price}
                      onChange={(e) => setEdit({ ...edit, variants: (edit.variants || []).map((x) => (x.id === v.id ? { ...x, price: Number(e.target.value) } : x)) })}
                    />
                  </Field>
                  <Field label={i === 0 ? 'الباركود' : ''}>
                    <div className="flex gap-1.5">
                      <input
                        className="input flex-1"
                        dir="ltr"
                        value={v.barcode || ''}
                        onChange={(e) => setEdit({ ...edit, variants: (edit.variants || []).map((x) => (x.id === v.id ? { ...x, barcode: e.target.value.replace(/[^0-9A-Za-z-]/g, '') } : x)) })}
                      />
                      <button
                        type="button"
                        className="btn-dark shrink-0 px-2"
                        onClick={() => setEdit({ ...edit, variants: (edit.variants || []).map((x) => (x.id === v.id ? { ...x, barcode: internalBarcode() } : x)) })}
                      >
                        {tx('توليد')}
                      </button>
                    </div>
                  </Field>
                  <button
                    type="button"
                    className="p-2 rounded-lg hover:bg-white/10 text-coral-300"
                    onClick={() => setEdit({ ...edit, variants: (edit.variants || []).filter((x) => x.id !== v.id) })}
                    aria-label={tx('حذف')}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              ))}
            </div>
            <Field label={tx('السعر')}>
              <input className="input" type="number" dir="ltr" value={edit.price} onChange={(e) => setEdit({ ...edit, price: Number(e.target.value) })} />
            </Field>
            {/* 360: سعر وإتاحة لكل فرع — الفاضي = السعر/الإتاحة العامة */}
            {branches.filter((b) => b.businessId === business?.id).length > 1 && (
              <Field label={tx('سعر وإتاحة لكل فرع')} hint={tx('سيب السعر فاضي = بياخد السعر العام. الإتاحة الافتراضية زي حالة الصنف.')}>
                <div className="space-y-2">
                  {branches
                    .filter((b) => b.businessId === business?.id)
                    .map((b) => {
                      const bp = edit.branchPrices?.[b.id]
                      const av = edit.branchAvailability?.[b.id]
                      return (
                        <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/5 px-2.5 py-2">
                          <span className="text-[12.5px] font-bold flex-1 min-w-[110px]">{b.name}</span>
                          <input
                            className="input w-24 tabular-nums"
                            type="number"
                            dir="ltr"
                            placeholder={String(edit.price)}
                            value={bp === undefined ? '' : bp}
                            onChange={(e) => {
                              const v = e.target.value
                              const next = { ...(edit.branchPrices || {}) }
                              if (v === '') delete next[b.id]
                              else next[b.id] = Number(v)
                              setEdit({ ...edit, branchPrices: next })
                            }}
                          />
                          <select
                            className="input w-auto"
                            value={av === undefined ? 'inherit' : av ? 'on' : 'off'}
                            onChange={(e) => {
                              const v = e.target.value
                              const next = { ...(edit.branchAvailability || {}) }
                              if (v === 'inherit') delete next[b.id]
                              else next[b.id] = v === 'on'
                              setEdit({ ...edit, branchAvailability: next })
                            }}
                          >
                            <option value="inherit">{tx('زي حالة الصنف')}</option>
                            <option value="on">{tx('متاح')}</option>
                            <option value="off">{tx('موقوف')}</option>
                          </select>
                        </div>
                      )
                    })}
                </div>
              </Field>
            )}
            <Field label={tx('التكلفة')} hint={tx('ثابتة = الرقم اللي بتكتبه هو المعتمد. محسوبة = من مكونات الوصفة.')}>
              <div className="space-y-2">
                <div className="seg w-fit">
                  <button
                    type="button"
                    className={`seg-btn ${!edit.fixedCost ? 'seg-btn-on' : ''}`}
                    onClick={() => setEdit({ ...edit, fixedCost: false })}
                  >
                    {tx('محسوبة من المكونات')}
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${edit.fixedCost ? 'seg-btn-on' : ''}`}
                    onClick={() => setEdit({ ...edit, fixedCost: true })}
                  >
                    {tx('تكلفة ثابتة')}
                  </button>
                </div>
                <input
                  className="input"
                  type="number" dir="ltr"
                  disabled={!edit.fixedCost}
                  value={edit.cost}
                  onChange={(e) => setEdit({ ...edit, cost: Number(e.target.value) })}
                />
                <div className="text-[11.5px] text-slate-400">
                  {(() => {
                    const info = productCost(edit, recipes, stockItems)
                    return (
                      <>
                        {tx('التكلفة المحسوبة من المكونات:')} <b className="text-gold-200">{money(info.recipeCost, cur)}</b>
                        {' · '}
                        {tx('المعتمدة:')} <b className="text-slate-100">{money(info.cost, cur)}</b>
                        {tx(info.source === 'fixed' ? ' (ثابتة)' : info.source === 'recipe' ? ' (من الوصفة)' : '')}
                      </>
                    )
                  })()}
                </div>
              </div>
            </Field>
            <div className="sm:col-span-2 rounded-xl border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-[12.5px] font-bold">{tx('مكونات الوصفة')}</div>
                <button
                  className="btn-dark px-2 py-1 text-[11.5px]"
                  onClick={() => {
                    const first = stockItems[0]
                    if (!first) return toast.push(tx('ضيف مواد مخزون الأول'), 'err')
                    insert('recipes', { id: uid('rc'), businessId: business!.id, ownerType: 'product', ownerId: edit.id, stockItemId: first.id, qty: 1 })
                  }}
                >
                  <Icon name="plus" size={14} /> {tx('مكوّن')}
                </button>
              </div>
              {recipes.filter((r) => r.ownerType === 'product' && r.ownerId === edit.id).length === 0 ? (
                <div className="text-[11.5px] text-slate-500">
                  {tx('مفيش مكونات — التكلفة هتيجي من الرقم الثابت (أو صفر).')}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {recipes
                    .filter((r) => r.ownerType === 'product' && r.ownerId === edit.id)
                    .map((line) => (
                      <div key={line.id} className="flex items-center gap-1.5">
                        <select
                          className="input flex-1 text-[12px]"
                          value={line.stockItemId}
                          onChange={(e) => update('recipes', line.id, { stockItemId: e.target.value })}
                        >
                          {stockItems.map((si) => (
                            <option key={si.id} value={si.id}>
                              {si.name} ({si.unit}) — {si.cost}/{si.unit}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input w-20 text-center tabular-nums"
                          type="number" dir="ltr"
                          step="0.001"
                          value={line.qty}
                          onChange={(e) => update('recipes', line.id, { qty: Number(e.target.value) })}
                        />
                        <span className="text-[11px] text-slate-500 w-10">
                          {stockItems.find((si) => si.id === line.stockItemId)?.unit}
                        </span>
                        <button className="p-1.5 rounded-lg hover:bg-white/10 text-coral" onClick={async () => { if (!(await confirm({ title: tx('حذف'), body: tx('مكوّن'), danger: true, ok: tx('احذف') }))) return; remove('recipes', line.id) }}>
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
              <div className="text-[11.5px] text-slate-400">
                {tx('إجمالي المكونات:')} <b className="text-gold-200">{money(productCost(edit, recipes, stockItems).recipeCost, cur)}</b>
              </div>
            </div>

            {edit.kind === 'service' && (
              <Field label={tx('المدة (دقيقة)')}>
                <input className="input" type="number" dir="ltr" value={edit.durationMin || 30} onChange={(e) => setEdit({ ...edit, durationMin: Number(e.target.value) })} />
              </Field>
            )}
            <Field label={tx('اللون')}>
              <div className="flex gap-1.5 flex-wrap">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    className={`w-7 h-7 rounded-lg border-2 ${edit.color === c ? 'border-white' : 'border-transparent'}`}
                    style={{ background: c }}
                    onClick={() => setEdit({ ...edit, color: c })}
                  />
                ))}
              </div>
            </Field>
            <div className="sm:col-span-2 grid sm:grid-cols-3 gap-3">
              <Field label={tx('يتباع بالوزن')} hint={tx('الكيلو هو الوحدة — الكاشير بيدخل الوزن أو يقرا باركود الميزان')}>
                <button className={`chip ${edit.soldByWeight ? 'chip-on' : ''}`} onClick={() => setEdit({ ...edit, soldByWeight: !edit.soldByWeight })}>
                  {tx(edit.soldByWeight ? 'بالوزن' : 'بالقطعة')}
                </button>
              </Field>
              {edit.soldByWeight ? (
                <Field label={tx('رقم الصنف على الميزان (PLU)')} hint={tx('5 أرقام — نفس الرقم اللي بيتظبط على الميزان')}>
                  <input
                    className="input"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={5}
                    value={edit.plu || ''}
                    onChange={(e) => setEdit({ ...edit, plu: e.target.value.replace(/\D/g, '').slice(0, 5) })}
                    placeholder="00123"
                  />
                </Field>
              ) : null}
              <Field label={tx('تتبع المخزون')}>
                <button className={`btn ${edit.trackStock ? 'btn-soft' : 'btn-dark'} w-full`} onClick={() => setEdit({ ...edit, trackStock: !edit.trackStock })}>
                  {tx(edit.trackStock ? 'مفعّل' : 'مطفي')}
                </button>
              </Field>
              {edit.trackStock && (
                <>
                  <Field label={tx('الكمية')}>
                    <input className="input" type="number" dir="ltr" value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: Number(e.target.value) })} />
                  </Field>
                  <Field label={tx('حد التنبيه')}>
                    <input className="input" type="number" dir="ltr" value={edit.lowStock} onChange={(e) => setEdit({ ...edit, lowStock: Number(e.target.value) })} />
                  </Field>
                </>
              )}
            </div>
            <div className="sm:col-span-2">
              <span className="label">{tx('مجموعات المعدلات المرتبطة')}</span>
              <div className="flex flex-wrap gap-1.5">
                {groups.map((g) => {
                  const on = edit.modifierGroupIds.includes(g.id)
                  return (
                    <button
                      key={g.id}
                      className={`chip ${on ? 'chip-on' : ''}`}
                      onClick={() =>
                        setEdit({
                          ...edit,
                          modifierGroupIds: on ? edit.modifierGroupIds.filter((x) => x !== g.id) : [...edit.modifierGroupIds, g.id]
                        })
                      }
                    >
                      {g.name}
                    </button>
                  )
                })}
                {groups.length === 0 && <span className="text-[12px] text-slate-500">{tx('مفيش مجموعات — أضفها من تاب المعدلات')}</span>}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* category modal */}
      <Modal
        open={!!catEdit}
        onClose={() => setCatEdit(null)}
        title={tx('تصنيف')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setCatEdit(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!catEdit) return
                if (categories.some((c) => c.id === catEdit.id)) update('categories', catEdit.id, catEdit)
                else insert('categories', catEdit)
                setCatEdit(null)
                toast.push(tx('تم الحفظ'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {catEdit && (
          <div className="space-y-3">
            <Field label={tx('اسم التصنيف')}>
              <input className="input" value={catEdit.name} onChange={(e) => setCatEdit({ ...catEdit, name: e.target.value })} />
            </Field>
            <Field label={tx('التصنيف الأب')} hint={tx('سيبه فاضي لو التصنيف رئيسي')}>
              <select
                className="input"
                value={catEdit.parentId || ''}
                onChange={(e) => setCatEdit({ ...catEdit, parentId: e.target.value || undefined })}
              >
                <option value="">{tx('— رئيسي —')}</option>
                {flatTree(categories)
                  .filter(({ cat }) => cat.id !== catEdit.id && !wouldLoop(categories, catEdit.id, cat.id))
                  .map(({ cat, depth }) => (
                    <option key={cat.id} value={cat.id}>
                      {'— '.repeat(depth)}{cat.name}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx('الترتيب')}>
                <input
                  type="number" dir="ltr"
                  className="input"
                  value={catEdit.sort}
                  onChange={(e) => setCatEdit({ ...catEdit, sort: Number(e.target.value) })}
                />
              </Field>
              <Field label={tx('اللون')}>
                <input
                  type="color"
                  className="input h-11 p-1"
                  value={catEdit.color || '#94a3b8'}
                  onChange={(e) => setCatEdit({ ...catEdit, color: e.target.value })}
                />
              </Field>
            </div>
          </div>
        )}
      </Modal>

      {/* modifier group modal */}
      <Modal
        open={!!mgEdit}
        onClose={() => setMgEdit(null)}
        title={tx('مجموعة إضافات')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setMgEdit(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!mgEdit) return
                if (groups.some((g) => g.id === mgEdit.id)) update('modifierGroups', mgEdit.id, mgEdit)
                else insert('modifierGroups', mgEdit)
                setMgEdit(null)
                toast.push(tx('تم الحفظ'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {mgEdit && (
          <div className="space-y-3">
            <Field label={tx('اسم المجموعة')}>
              <input className="input" value={mgEdit.name} onChange={(e) => setMgEdit({ ...mgEdit, name: e.target.value })} />
            </Field>
            <div className="flex gap-2">
              <button className={`btn ${mgEdit.required ? 'btn-soft' : 'btn-dark'}`} onClick={() => setMgEdit({ ...mgEdit, required: !mgEdit.required })}>
                {tx(mgEdit.required ? 'مطلوب' : 'اختياري')}
              </button>
              <button className={`btn ${mgEdit.multiple ? 'btn-soft' : 'btn-dark'}`} onClick={() => setMgEdit({ ...mgEdit, multiple: !mgEdit.multiple })}>
                {tx(mgEdit.multiple ? 'اختيار متعدد' : 'اختيار واحد')}
              </button>
            </div>
            <div className="space-y-1.5">
              {mgEdit.options.map((o, i) => (
                <div key={o.id} className="flex gap-2">
                  <input
                    className="input input-sm flex-1"
                    value={o.name}
                    placeholder={tx('اسم الخيار')}
                    onChange={(e) => {
                      const opts = [...mgEdit.options]
                      opts[i] = { ...o, name: e.target.value }
                      setMgEdit({ ...mgEdit, options: opts })
                    }}
                  />
                  <input
                    className="input input-sm w-24"
                    type="number" dir="ltr"
                    title={tx('سعر الإضافة')}
                    placeholder={tx('+سعر')}
                    value={o.price}
                    onChange={(e) => {
                      const opts = [...mgEdit.options]
                      opts[i] = { ...o, price: Number(e.target.value) }
                      setMgEdit({ ...mgEdit, options: opts })
                    }}
                  />
                  <input
                    className="input input-sm w-24"
                    type="number" dir="ltr"
                    title={tx('تكلفة الخيار')}
                    placeholder={tx('تكلفة')}
                    value={o.cost || 0}
                    onChange={(e) => {
                      const opts = [...mgEdit.options]
                      opts[i] = { ...o, cost: Number(e.target.value) }
                      setMgEdit({ ...mgEdit, options: opts })
                    }}
                  />
                  <button className="p-1.5 text-coral" onClick={() => setMgEdit({ ...mgEdit, options: mgEdit.options.filter((x) => x.id !== o.id) })}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              ))}
              <button
                className="btn-dark w-full"
                onClick={() => setMgEdit({ ...mgEdit, options: [...mgEdit.options, { id: uid('mo'), name: '', price: 0 }] })}
              >
                <Icon name="plus" size={15} /> {tx('إضافة خيار')}
              </button>
            </div>
          </div>
        )}
      </Modal>
      {tab === 'pricelists' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-[12px] text-slate-400">
              {tx('قائمة الأسعار بتتطبق على العميل اللي مخصص لها — في الكاشير تختار العميل والسعر بيتغير لوحده.')}
            </div>
            <button
              className="btn-gold py-1 px-2 text-[11.5px]"
              onClick={() => setPlEdit({ name: '', active: true, items: [{ productId: '', price: '', tiers: '' }] })}
            >
              <Icon name="plus" size={14} /> {tx('قائمة جديدة')}
            </button>
          </div>
          {priceLists.length === 0 ? (
            <Card className="card-pad">
              <Empty text={tx('مفيش قوائم أسعار')} icon="tag" />
            </Card>
          ) : (
            priceLists.map((pl) => (
              <Card key={pl.id} className="card-pad">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <div className="font-bold text-[13.5px] flex items-center gap-2">
                      {pl.name}
                      <Badge tone={pl.active ? 'mint' : 'slate'}>{pl.active ? tx('مفعّلة') : tx('متعطلة')}</Badge>
                      <Badge tone="sky">{tx(channelLabel(pl.channel))}</Badge>
                    </div>
                    <div className="text-[11.5px] text-slate-400">
                      {pl.items.length} {pl.items.length === 1 ? tx('صنف') : tx('أصناف')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button className="chip" onClick={() => update('priceLists', pl.id, { active: !pl.active })}>
                      {pl.active ? tx('عطّلها') : tx('فعّلها')}
                    </button>
                    <button
                      className="p-1.5 rounded-lg hover:bg-white/10"
                      onClick={() =>
                        setPlEdit({
                          id: pl.id,
                          name: pl.name,
                          active: pl.active,
                          channel: pl.channel || 'all',
                          items: pl.items.length
                            ? pl.items.map((i) => ({ productId: i.productId, price: String(i.price), tiers: tiersText(i.tiers) }))
                            : [{ productId: '', price: '', tiers: '' }]
                        })
                      }
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      className="p-1.5 rounded-lg hover:bg-white/10 text-coral-300"
                      onClick={async () => {
                        if (!(await confirm({ title: tx('حذف قائمة الأسعار'), body: pl.name, danger: true, ok: tx('احذف') }))) return
                        remove('priceLists', pl.id)
                        toast.push(tx('اتحذفت القائمة'))
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {pl.items.slice(0, 8).map((i) => {
                    const p = products.find((x) => x.id === i.productId)
                    return (
                      <span key={i.productId} className="text-[11px] px-2 py-1 rounded-lg bg-ink-800/60">
                        {p?.name || '—'} · {money(i.price, cur)}
                        {i.tiers?.length ? ` (+${i.tiers.length} ${tx('شرائح')})` : ''}
                      </span>
                    )
                  })}
                  {pl.items.length > 8 && <span className="text-[11px] text-slate-500">+{pl.items.length - 8}</span>}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      <Modal
        open={bulk}
        onClose={() => setBulk(false)}
        title={tx('تعديل أسعار جماعي')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setBulk(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!business) return
                const ids = bulkCat === 'all' ? products.map((p) => p.id) : products.filter((p) => p.categoryId && subtreeIds(categories, bulkCat).includes(p.categoryId)).map((p) => p.id)
                if (!ids.length) return toast.push(tx('مفيش أصناف في التصنيف ده'), 'err')
                if (!bulkPct) return toast.push(tx('اكتب نسبة مش صفر'), 'err')
                // 467: كانت `window.confirm` — بتترجع false في المتصفحات المؤتمتة وبعض
                // المتصفحات الداخلية، فالعملية كانت تخرج من غير أي رسالة (نجاح صامت).
                const okGo = await confirm({
                  title: tx('تعديل أسعار جماعي'),
                  body: tx('تغيير سعر') + ' ' + ids.length + ' ' + tx('صنف بنسبة') + ' ' + bulkPct + '%؟',
                  ok: tx('تأكيد التعديل')
                })
                if (!okGo) return
                // تحديث واحد لكل الصفوف — مش update() في لوب (كل نداء بيقرا نسخة)
                const patches: { id: string; patch: Record<string, unknown> }[] = []
                for (const id of ids) {
                  const p = products.find((x) => x.id === id)
                  if (!p) continue
                  let next = p.price
                  if (bulkMode === 'markup') {
                    next = p.price * (1 + bulkPct / 100)
                  } else {
                    const cost = productCost(p, recipes, stockItems).cost
                    if (!cost) continue
                    next = cost / (1 - bulkPct / 100)
                  }
                  next = Math.max(0, Math.round(next * 100) / 100)
                  if (next === p.price) continue
                  patches.push({ id, patch: { price: next } })
                }
                if (!patches.length) return toast.push(tx('مفيش صنف اتغير سعره — كلهم بنفس القيمة'), 'err')
                const done = bulkUpdate('products', patches)
                setBulk(false)
                toast.push(tx('اتعدّل') + ' ' + done + ' ' + tx('صنف'))
              }}
            >
              {tx('خصم / تعديل جماعي')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('التصنيف')}>
            <select className="input" value={bulkCat} onChange={(e) => setBulkCat(e.target.value)}>
              <option value="all">{tx('كل التصنيفات')}</option>
              {flatTree(categories).map(({ cat, depth }) => (
                <option key={cat.id} value={cat.id}>{'— '.repeat(depth)}{cat.name}</option>
              ))}
            </select>
          </Field>
          <Field label={tx('طريقة الحساب')}>
            <select className="input" value={bulkMode} onChange={(e) => setBulkMode(e.target.value as 'markup' | 'margin')}>
              <option value="markup">{tx('زيادة/تخفيض على السعر الحالي')}</option>
              <option value="margin">{tx('هامش ربح مستهدف على التكلفة')}</option>
            </select>
          </Field>
          <Field label={bulkMode === 'markup' ? tx('النسبة % (سالب لتخفيض السعر)') : tx('هامش الربح المطلوب %')}>
            <input type="number" dir="ltr" className="input" value={bulkPct} onChange={(e) => setBulkPct(Number(e.target.value))} />
          </Field>
          <p className="text-[11.5px] text-slate-500">
            {tx('السعر الجديد = السعر الحالي × (1 + النسبة). بيتطبق على كل أصناف التصنيف والفروع.')}
          </p>
        </div>
      </Modal>


      <Modal
        open={!!plEdit}
        onClose={() => setPlEdit(null)}
        title={plEdit?.id ? tx('تعديل قائمة أسعار') : tx('قائمة أسعار جديدة')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setPlEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!plEdit || !business) return
                if (!plEdit.name.trim()) return toast.push(tx('اسم القائمة مطلوب'), 'err')
                const items = plEdit.items
                  .filter((i) => i.productId && Number(i.price) > 0)
                  .map((i) => ({ productId: i.productId, price: Number(i.price), tiers: parseTiers(i.tiers) }))
                if (!items.length) return toast.push(tx('ضيف صنف واحد على الأقل بسعر'), 'err')
                const listId = plEdit.id || uid('pl')
                const payload = { name: plEdit.name.trim(), active: plEdit.active, channel: plEdit.channel || 'all', customerId: plEdit.customerId || '', items }
                if (plEdit.id) {
                  update('priceLists', plEdit.id, payload)
                  toast.push(tx('تم تحديث القائمة'))
                } else {
                  insert('priceLists', { id: listId, businessId: business.id, ...payload })
                  toast.push(tx('تمت إضافة القائمة'))
                }
                // الاتجاه التاني: العميل بيعرف قائمته — عشان الكاشير يلاقيها مهما كان
                if (plEdit.customerId) update('customers', plEdit.customerId, { priceListId: listId })
                setPlEdit(null)
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {plEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-2">
              <Field label="اسم القائمة" required>
                <input className="input" value={plEdit.name} onChange={(e) => setPlEdit({ ...plEdit, name: e.target.value })} placeholder={tx('مثال: أسعار الجملة')} />
              </Field>
              <Field label="الحالة">
                <select className="input" value={plEdit.active ? '1' : '0'} onChange={(e) => setPlEdit({ ...plEdit, active: e.target.value === '1' })}>
                  <option value="1">{tx('مفعّلة')}</option>
                  <option value="0">{tx('متعطلة')}</option>
                </select>
              </Field>
            </div>
            <Field
              label={tx('العميل (اختياري)')}
              hint={tx('فاضية = قائمة عامة بتتطبق على كل العملاء حسب الفرع/القناة · مليانة = قائمة خاصة بالعميل ده بس')}
            >
              <select
                className="input"
                value={plEdit.customerId || ''}
                onChange={(e) => setPlEdit({ ...plEdit, customerId: e.target.value })}
              >
                <option value="">{tx('كل العملاء (قائمة عامة)')}</option>
                {(data.customers || [])
                  .filter((c) => c.businessId === business?.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
            </Field>
            <Field label={tx('القناة')} hint={tx('فاضية = قائمة عامة · مربوطة بعميل = بتسري على العميل ده بس. الأولوية: قائمة العميل + القناة ← قائمة العميل ← قائمة القناة ← سعر الفرع ← السعر العام')}>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'delivery', 'takeaway', 'dine-in'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className={`chip ${(plEdit.channel || 'all') === ch ? 'chip-on' : ''}`}
                    onClick={() => setPlEdit({ ...plEdit, channel: ch })}
                  >
                    {tx(channelLabel(ch))}
                  </button>
                ))}
              </div>
            </Field>
            <div className="space-y-2">
              {plEdit.items.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_100px_1fr_36px] gap-2 items-end">
                  <Field label={i === 0 ? 'الصنف' : ''}>
                    <select
                      className="input"
                      value={row.productId}
                      onChange={(e) => setPlEdit({ ...plEdit, items: plEdit.items.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)) })}
                    >
                      <option value="">{tx('اختار')}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} — {money(p.price, cur)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label={i === 0 ? 'السعر' : ''}>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={row.price}
                      onChange={(e) => setPlEdit({ ...plEdit, items: plEdit.items.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)) })}
                    />
                  </Field>
                  <Field label={i === 0 ? 'شرائح (كمية:سعر)' : ''}>
                    <input
                      className="input"
                      dir="ltr"
                      value={row.tiers}
                      onChange={(e) => setPlEdit({ ...plEdit, items: plEdit.items.map((x, j) => (j === i ? { ...x, tiers: e.target.value } : x)) })}
                      placeholder="10:12.5, 50:11"
                    />
                  </Field>
                  <button
                    className="p-2 rounded-lg hover:bg-white/10 text-coral-300"
                    onClick={() => setPlEdit({ ...plEdit, items: plEdit.items.length > 1 ? plEdit.items.filter((_, j) => j !== i) : plEdit.items })}
                    aria-label={tx('حذف')}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              ))}
              <button
                className="btn-dark py-1 px-2 text-[11.5px]"
                onClick={() => setPlEdit({ ...plEdit, items: [...plEdit.items, { productId: '', price: '', tiers: '' }] })}
              >
                <Icon name="plus" size={14} /> {tx('صنف تاني')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}


/** Downscales a picked picture to 420px so a menu full of photos still syncs fast. */
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, 420 / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(String(reader.result || ''))
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.onerror = () => resolve(String(reader.result || ''))
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}
