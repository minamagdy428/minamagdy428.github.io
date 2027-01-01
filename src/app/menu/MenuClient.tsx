'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AppProvider, useApp } from '@/state/store'
import { availableAt, priceAt } from '@/lib/branch-price'
import { CategoryBar } from '@/components/category-bar'
import { subtreeIds } from '@/lib/categories'
import { money, productEmoji, sum, uid } from '@/lib/utils'
import { Icon, Crown } from '@/components/icons'
import type { CartLine, Product } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { fetchPublicSite } from '@/lib/public-site'

// 523: الصفحة دي بتحمّل الستور بنفسها (مش في الـlayout الجذري)
// 526: الـslug كان بيضيع في الـwrapper فالصفحة تكراش على undefined.toLowerCase()
export default function PublicMenuPage({ slug = '' }: { slug?: string }) {
  return (
    <AppProvider>
      <PublicMenuPageInner slug={slug} />
    </AppProvider>
  )
}

function PublicMenuPageInner({ slug }: { slug: string }) {
  const { tx } = useT()
  const { data, ready, checkout } = useApp()
  // the key in the link can be the menu slug or the account number: a business
  // created after the build has no static slug page, and its link must still work
  const key = String(slug || '').trim()
  const lower = key.toLowerCase()
  // 527: المنيو العام لازم يشتغل على جهاز الزائر — الجهاز مالوش بيانات المطعم،
  // فبنقرا المنيو المنشور من السحابة زي /site بالظبط. قبل كده كان بيدوّر محليًا
  // بس، فأي مطعم مش على الجهاز كان بيطلع «المنيو غير موجود».
  const [cloudView, setCloudView] = useState<{ business: unknown; products: unknown[]; categories: unknown[]; branches: unknown[] } | null>(null)
  const cloudTried = useRef(false)
  const localBusiness = data.businesses.find(
    (b) => b.slug === key || String(b.accountNumber || '').toLowerCase() === lower || b.id === key
  )
  useEffect(() => {
    // 527.1: ممنوع `cloudTried` يبقى في الـdeps — تغييره كان بينضّف الـeffect
    // فيلغي الطلب قبل ما النتيجة توصل (MK-9016 كانت تفضل «مفيش منيو»).
    if (!key || localBusiness || cloudTried.current) return
    cloudTried.current = true
    let alive = true
    ;(async () => {
      try {
        const cloud = await fetchPublicSite(key)
        if (alive && cloud.business) setCloudView(cloud as never)
      } catch {
        /* offline */
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, localBusiness?.id])
  const business = localBusiness || (cloudView?.business as typeof localBusiness)
  const view = cloudView
    ? ({ ...data, businesses: business ? [business] : [], products: cloudView.products, categories: cloudView.categories, branches: cloudView.branches } as typeof data)
    : data
  const [cat, setCat] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [modal, setModal] = useState<Product | null>(null)
  const [sel, setSel] = useState<Record<string, string[]>>({})
  const [cartOpen, setCartOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'default' | 'popular'>('default')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [branchId, setBranchId] = useState('')
  const [tableId, setTableId] = useState('')

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    const b = sp.get('branch') || ''
    const t = sp.get('table') || ''
    if (b) setBranchId(b)
    if (t) setTableId(t)
  }, [])

  const menuBranch = view.branches.find((b) => b.id === branchId)
  const menuTable = (view.tables || []).find((t) => t.id === tableId)

  // 360: المنيو العام بيحترم إتاحة الفرع المختار — الصنف الموقوف في الفرع ده مايظهرش
  const products = useMemo(
    () =>
      view.products
        .filter((p) => p.businessId === business?.id)
        .map((p) => ({ ...p, price: priceAt(p, branchId || undefined) }))
        .filter((p) => availableAt(p, branchId || undefined)),
    [view.products, business, branchId]
  )
  const categories = useMemo(
    () => view.categories.filter((c) => c.businessId === business?.id).sort((a, b) => a.sort - b.sort),
    [view.categories, business]
  )
  const ordering = false // منيو QR = عرض فقط (بدون أوردرات) — الطلبات بتيجي من الموقع
  const brand = (data.brands || []).find((b) => b.businessId === business?.id && b.active)
  const visible = (cat === 'all' ? products : products.filter((p) => p.categoryId && subtreeIds(categories, cat).includes(p.categoryId)))
    .filter((p) => !search || p.name.includes(search) || (p.description || '').includes(search))
    .filter((p) => !availableOnly || !p.trackStock || p.stock > 0)
    .slice()
    .sort((a, b) => (sortBy === 'popular' ? (saleCounts.get(b.id) || 0) - (saleCounts.get(a.id) || 0) : 0))
  const saleCounts = useMemo(() => {
    const counts = new Map<string, number>()
    if (!business) return counts
    data.sales
      .filter((x) => x.businessId === business.id && x.status === 'paid')
      .forEach((x) => x.lines.forEach((l) => counts.set(l.productId, (counts.get(l.productId) || 0) + l.qty)))
    return counts
  }, [data.sales, business])

  const bestSellers = useMemo(() => {
    if (!business) return [] as Product[]
    const counts = saleCounts
    return products
      .filter((p) => (counts.get(p.id) || 0) > 0)
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))
      .slice(0, 4)
  }, [saleCounts, products, business])
  const cur = business?.currency || 'EGP'
  const total = sum(cart.map((l) => (l.price + sum(l.mods.map((m) => m.price))) * l.qty))

  const add = (p: Product, mods: CartLine['mods']) => {
    setCart((c) => {
      const same = c.find((l) => l.productId === p.id && l.mods.length === mods.length)
      if (same) return c.map((l) => (l.id === same.id ? { ...l, qty: l.qty + 1 } : l))
      return [...c, { id: uid('ln'), productId: p.id, name: p.name, price: p.price, cost: p.cost, qty: 1, mods }]
    })
    setModal(null)
  }

  const open = (p: Product) => {
    if (p.trackStock && p.stock <= 0) {
      alert(tx('الصنف ده خلص — جرّب حاجة تانية'))
      return
    }
    const groups = data.modifierGroups.filter((g) => p.modifierGroupIds.includes(g.id))
    if (!groups.length) return add(p, [])
    const init: Record<string, string[]> = {}
    groups.forEach((g) => (init[g.id] = g.required && !g.multiple ? [g.options[0]?.id] : []))
    setSel(init)
    setModal(p)
  }

  const sendWhatsApp = () => {
    if (!business) return
    const lines = cart.map((l) => `• ${l.name} × ${l.qty}${l.mods.length ? ` (${l.mods.map((m) => m.name).join('، ')})` : ''}`).join('\n')
    const text = tx('طلب من منيو') + (business.name) + ':\\n' + (lines) + '\\n\\n' + tx('الإجمالي') + ': ' + (money(total, cur))
    const phone = (business.whatsapp || '').replace(/\D/g, '')
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank')
  }

  const sendToPos = () => {
    if (!business) return
    checkout({
      lines: cart,
      orderType: 'delivery',
      discountType: 'none',
      discountValue: 0,
      tip: 0,
      payments: [],
      status: 'held',
      source: 'qr',
      branchId: branchId || undefined,
      tableId: tableId || undefined
    })
    setCart([])
    setCartOpen(false)
    alert(tx('تم إرسال طلبك للكاشير — هيتم تأكيده فورًا'))
  }

  if (!ready) return <div className="min-h-screen grid place-items-center text-slate-400">{tx('جاري التحميل…')}</div>
  // 527: رسالة صادقة — «مفيش أصناف» مش «المنيو غير موجود»
  if (!business) {
    return (
      <div className="min-h-screen grid place-items-center bg-ink-950 text-slate-300 p-6" dir="rtl">
        <div className="text-center max-w-[360px]">
          <div className="text-[15px] font-bold">{tx('المنيو غير موجود')}</div>
          <p className="mt-2 text-[12.5px] text-slate-400">
            {key
              ? tx('مفيش منيو منشور للنشاط ده دلوقتي — لو انت صاحب المكان، انشر المنيو من الإعدادات.')
              : tx('اللينك ناقص رقم الحساب.')}
          </p>
        </div>
      </div>
    )
  }
  if (!products.length) {
    return (
      <div className="min-h-screen grid place-items-center bg-ink-950 text-slate-300 p-6" dir="rtl">
        <div className="text-center max-w-[360px]">
          <div className="text-[15px] font-bold">{business.name}</div>
          <p className="mt-2 text-[12.5px] text-slate-400">{tx('مفيش أصناف معروضة على المنيو دلوقتي.')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-ink-900 pb-24">
      <header className="sticky top-0 z-20 bg-ink-950/90 backdrop-blur border-b border-white/5">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-gold-200 to-gold-500 text-ink-950 grid place-items-center overflow-hidden">
            {brand?.logo ? <img src={brand.logo} alt="" className="w-full h-full object-cover" /> : <Crown size={20} />}
          </div>
          <div className="flex-1">
            <div className="font-extrabold text-[15px]">{brand?.name || business.name}</div>
            <div className="text-[11px] text-slate-400">
              {business.phone}
              {menuBranch ? ` · ${menuBranch.name}` : ''}
              {menuTable ? ` · ${menuTable.name}` : ''}
            </div>
          </div>
          {ordering ? (
            <button className="relative p-2" onClick={() => setCartOpen(true)}>
              <Icon name="cart" size={20} />
              {cart.length > 0 && <span className="absolute -top-1 -end-1 bg-gold-400 text-ink-950 text-[10px] font-bold rounded-full w-4 h-4 grid place-items-center">{cart.length}</span>}
            </button>
          ) : (
            <span className="chip text-[11px]">{tx('عرض فقط')}</span>
          )}
        </div>
        {!ordering && (
          <div className="max-w-2xl mx-auto px-3 pb-2">
            <div className="rounded-xl border border-gold-400/30 bg-gold-400/10 px-3 py-2 text-[11.5px] text-gold-200">
              {tx('المنيو ده للعرض بس — للطلب افتح موقع النشاط، أو كلّمنا على')} {business?.phone || 'الرقم الموضح'}.
            </div>
          </div>
        )}
        <div className="max-w-2xl mx-auto px-3 pb-2 flex items-center gap-1.5">
          <div className="relative flex-1">
            <Icon name="search" size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input
              className="input ps-9 py-2 text-[12.5px]"
              placeholder={tx('دوّر على صنف في المنيو')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            className={`chip shrink-0 ${availableOnly ? 'chip-on' : ''}`}
            onClick={() => setAvailableOnly((v) => !v)}
            title={tx('متاح فقط')}
          >
            {tx('متاح فقط')}
          </button>
          <button
            className={`chip shrink-0 ${sortBy === 'popular' ? 'chip-on' : ''}`}
            onClick={() => setSortBy((v) => (v === 'popular' ? 'default' : 'popular'))}
            title={tx('ترتيب حسب الأكثر طلبًا')}
          >
            🔥 {tx('الأكثر طلبًا')}
          </button>
          <button
            className="btn-dark px-2.5 py-2"
            aria-label={tx('اتصل بينا واتساب')}
            title={tx('اتصل بينا واتساب')}
            onClick={() => {
              const phone = (business?.whatsapp || '').replace(/\D/g, '')
              if (!phone) return alert(tx('النشاط مش حاطط رقم واتساب'))
              window.open(`https://wa.me/${phone}`, '_blank')
            }}
          >
            <span className="text-[13px]">💬</span>
          </button>
          <button
            className="btn-dark px-2.5 py-2"
            aria-label={tx('مشاركة المنيو')}
            onClick={async () => {
              const url = window.location.href
              const nav: any = navigator
              if (nav.share) {
                try {
                  await nav.share({ title: business?.name || 'Menu', url })
                  return
                } catch {
                  /* user cancelled — fall through to copy */
                }
              }
              try {
                await navigator.clipboard.writeText(url)
                alert(tx('تم نسخ رابط المنيو'))
              } catch {
                alert(url)
              }
            }}
          >
            <Icon name="download" size={15} />
          </button>
        </div>
        <div className="max-w-2xl mx-auto px-3 pb-2">
          <CategoryBar categories={categories} value={cat} onChange={setCat} />
          <div className="text-[11px] text-slate-500 mt-1">{visible.length} {tx('صنف')}</div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-3">
        {cat === 'all' && bestSellers.length > 0 && (
          <div className="mb-3">
            <div className="text-[12.5px] font-bold text-gold-200 mb-1.5">🔥 {tx('الأكثر طلبًا')}</div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {bestSellers.map((p) => (
                <button
                  key={p.id}
                  onClick={() => open(p)}
                  className="shrink-0 w-[132px] text-start rounded-xl border border-gold-400/30 bg-gold-400/10 p-2"
                >
                  <div className="w-full aspect-square rounded-lg mb-1 overflow-hidden bg-ink-800 grid place-items-center">
                    {p.image ? <img src={p.image} alt={p.name} className="w-full h-full object-cover" /> : <span className="text-[26px]">{productEmoji(p.name)}</span>}
                  </div>
                  <div className="text-[12px] font-bold line-clamp-2">{p.name}</div>
                  <div className="text-[11.5px] text-gold-200 font-bold">{money(p.price, cur)}</div>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2.5">
        {visible.map((p) => (
          <button key={p.id} onClick={() => open(p)} className="text-start rounded-2xl border border-white/10 bg-ink-850 p-3">
            <div className="w-full aspect-[4/3] rounded-xl mb-2 overflow-hidden bg-ink-800 grid place-items-center">
              {p.image ? (
                <img src={p.image} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[34px] leading-none">{productEmoji(p.name)}</span>
              )}
            </div>
            <div className="flex items-start justify-between gap-1">
              <div className="text-[13px] font-bold line-clamp-2">{p.name}</div>
              <span className="text-[18px] leading-none opacity-90">{productEmoji(p.name)}</span>
            </div>
            <div className="text-[12px] text-gold-200 font-bold mt-1">
              {money(p.price, cur)}
              {p.trackStock && p.stock <= 0 ? <span className="ms-1 text-[10.5px] text-coral">{tx('غير متاح')}</span> : null}
            </div>
          </button>
        ))}
        </div>
      </main>

      {(business?.whatsapp || business?.phone) && (
        <a
          className="fixed bottom-24 start-4 z-30 px-3 h-10 rounded-full bg-mint text-ink-950 grid place-items-center shadow-lg text-[12.5px] font-bold"
          href={`https://wa.me/${(business.whatsapp || business.phone || '').replace(/\D/g, '')}`}
          target="_blank"
          rel="noreferrer"
        >
          💬 {tx('اطلب واتساب')}
        </a>
      )}

      <button
        className="fixed bottom-24 end-4 z-30 w-10 h-10 rounded-full bg-gold-400 text-ink-950 grid place-items-center shadow-lg"
        aria-label={tx('رجوع لفوق')}
        title={tx('رجوع لفوق')}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <Icon name="chevron" size={18} className="-rotate-90" />
      </button>

      {modal && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setModal(null)}>
          <div className="bg-ink-850 w-full max-w-md rounded-t-2xl sm:rounded-2xl p-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-extrabold">{modal.name}</h3>
              <div className="flex items-center gap-1">
                <button
                  aria-label={tx('مشاركة الصنف')}
                  title={tx('مشاركة الصنف')}
                  onClick={async () => {
                    const text = `${modal.name} — ${money(modal.price, cur)} · ${business?.name || ''}`
                    const url = window.location.href
                    const nav: any = navigator
                    if (nav.share) {
                      try {
                        await nav.share({ title: modal.name, text, url })
                        return
                      } catch {
                        /* cancelled */
                      }
                    }
                    try {
                      await navigator.clipboard.writeText(`${text}\n${url}`)
                      alert(tx('تم نسخ رابط الصنف'))
                    } catch {
                      alert(text)
                    }
                  }}
                >
                  <Icon name="download" size={16} />
                </button>
                <button onClick={() => setModal(null)}>
                  <Icon name="x" size={18} />
                </button>
              </div>
            </div>
            {data.modifierGroups
              .filter((g) => modal.modifierGroupIds.includes(g.id))
              .map((g) => (
                <div key={g.id} className="mb-3">
                  <div className="text-[12.5px] font-bold mb-1.5">
                    {g.name} {g.required && <span className="text-gold-300 text-[11px]">(مطلوب)</span>}
                  </div>
                  {g.options.map((o) => {
                    const on = (sel[g.id] || []).includes(o.id)
                    return (
                      <button
                        key={o.id}
                        className={`w-full flex justify-between px-3 py-2 rounded-lg mb-1 text-[12.5px] ${on ? 'bg-gold-400/15 border border-gold-400/40' : 'bg-ink-800 border border-white/10'}`}
                        onClick={() =>
                          setSel((s) => {
                            const cur2 = s[g.id] || []
                            if (g.multiple) return { ...s, [g.id]: cur2.includes(o.id) ? cur2.filter((x) => x !== o.id) : [...cur2, o.id] }
                            return { ...s, [g.id]: [o.id] }
                          })
                        }
                      >
                        <span>{o.name}</span>
                        <span className="text-slate-400">{o.price ? `+${money(o.price, cur)}` : ''}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            {ordering ? (
            <button
              className="btn-gold w-full"
              onClick={() => {
                const mods = data.modifierGroups
                  .filter((g) => modal.modifierGroupIds.includes(g.id))
                  .flatMap((g) =>
                    (sel[g.id] || []).map((oid) => {
                      const o = g.options.find((x) => x.id === oid)!
                      return { groupId: g.id, groupName: g.name, optionId: o.id, name: o.name, price: o.price }
                    })
                  )
                add(modal, mods)
              }}
            >
              {tx('إضافة —')} {money(modal.price, cur)}
            </button>
            ) : (
              <div className="text-[12px] text-slate-400 text-center py-2">
                {tx('الصنف للعرض بس — الطلب من موقع النشاط')}
              </div>
            )}
          </div>
        </div>
      )}

      {false && cart.length > 0 && !cartOpen && (
        <button className="fixed bottom-4 inset-x-3 max-w-2xl mx-auto btn-gold py-3.5" onClick={() => setCartOpen(true)}>
          <Icon name="cart" size={18} /> {tx('عرض الطلب ·')} {cart.length} {tx('صنف ·')} {money(total, cur)}
        </button>
      )}

      {ordering && cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end justify-center" onClick={() => setCartOpen(false)}>
          <div className="bg-ink-850 w-full max-w-2xl rounded-t-2xl p-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-extrabold">{tx('طلبك')}</h3>
              <button onClick={() => setCartOpen(false)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            {cart.map((l) => (
              <div key={l.id} className="flex items-center gap-2 py-2 border-b border-white/5">
                <div className="flex-1">
                  <div className="text-[12.5px] font-bold">{l.name}</div>
                  {l.mods.length > 0 && <div className="text-[10.5px] text-slate-400">{l.mods.map((m) => m.name).join('، ')}</div>}
                </div>
                <button className="px-2" onClick={() => setCart((c) => c.map((x) => (x.id === l.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x)).filter((x) => x.qty > 0))}>
                  −
                </button>
                <span className="w-5 text-center text-[12px]">{l.qty}</span>
                <button className="px-2" onClick={() => setCart((c) => c.map((x) => (x.id === l.id ? { ...x, qty: x.qty + 1 } : x)))}>
                  +
                </button>
                <span className="w-20 text-end text-[12px] font-bold">{money((l.price + sum(l.mods.map((m) => m.price))) * l.qty, cur)}</span>
              </div>
            ))}
            <div className="flex justify-between font-extrabold my-3">
              <span>{tx('الإجمالي')}</span>
              <span className="text-gold-200">{money(total, cur)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-dark" onClick={sendWhatsApp}>
                <Icon name="gift" size={16} /> {tx('واتساب')}
              </button>
              <button className="btn-gold" onClick={sendToPos}>
                {tx('إرسال للكاشير')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
