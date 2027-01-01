'use client'
import { useEffect, useMemo, useState } from 'react'
import { kvGet, kvMergeSet, kvSet } from '@/lib/db'
import { mergeDocs } from '@/lib/merge-docs'
import { fetchPublicSite, postOnlineOrder } from '@/lib/public-site'
import { money, uid } from '@/lib/utils'
import { cartTotals, taxModeOf } from '@/lib/cart'
import type { Business, Product, Sale, Tables } from '@/lib/types'

const DATA_KEY = 'mkp.data.v1'

type Line = { product: Product; qty: number }

/**
 * The public online site for one business: `?b=<slug>`.
 * Menu, cart, delivery/pickup and an order that lands in the owner's orders.
 */
export default function PublicSite() {
  const [slug, setSlug] = useState('')
  const [data, setData] = useState<Tables | null>(null)
  const [loading, setLoading] = useState(true)
  const [remote, setRemote] = useState<Awaited<ReturnType<typeof fetchPublicSite>> | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [step, setStep] = useState<'menu' | 'checkout' | 'done'>('menu')
  const [form, setForm] = useState({ name: '', phone: '', address: '', mode: 'delivery' as 'delivery' | 'pickup', note: '' })
  const [err, setErr] = useState('')
  const [orderNo, setOrderNo] = useState<number | null>(null)
  // the total is kept: emptying the cart after the order made the payment step
  // show the delivery fee only
  const [orderTotal, setOrderTotal] = useState(0)
  const [cat, setCat] = useState('all')
  // الدفع الأونلاين: كاش عند الاستلام، أو Paymob (بطاقة/محفظة) لو صاحب المكان فعّله
  const [pay, setPay] = useState<'cash' | 'card' | 'wallet'>('cash')

  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get('b') || ''
    setSlug(b)
    // the visitor's phone has none of the owner's data: read the published site from the cloud
    ;(async () => {
      try {
        const cloud = await fetchPublicSite(b)
        if (cloud.business) {
          setRemote(cloud)
          // a visitor's browser only has what the cloud sent: every other table
          // the screen touches must exist, or the order button crashes on submit
          setData({
            businesses: [cloud.business],
            products: cloud.products,
            categories: cloud.categories,
            branches: cloud.branches as never,
            sales: [],
            users: [],
            customers: [],
            brands: []
          } as unknown as Tables)
          setLoading(false)
          return
        }
      } catch {
        /* fall through to the local copy */
      }
      const local = await kvGet<Tables>(DATA_KEY)
      setData(local || null)
      setLoading(false)
    })()
  }, [])

  const business: Business | undefined = useMemo(() => {
    if (!data) return undefined
    // 526: نفس الكراش كان ممكن يحصل هنا لو الـslug وصل فاضي
    const k = String(slug || '').trim()
    const low = k.toLowerCase()
    return data.businesses.find((x) => x.slug === k || String(x.accountNumber || '').toLowerCase() === low)
  }, [data, slug])

  const site = business?.site
  const cur = business?.currency || 'EGP'

  const products = useMemo(() => {
    if (!data || !business) return []
    return data.products.filter((p) => p.businessId === business.id && p.active !== false)
  }, [data, business])

  const categories = useMemo(() => {
    if (!data || !business) return []
    return data.categories.filter((c) => c.businessId === business.id)
  }, [data, business])

  // the customer menu sells products; services/add-ons are not orderable online
  const sellable = products.filter((p) => p.kind !== 'service')
  const shown = cat === 'all' ? sellable : sellable.filter((p) => p.categoryId === cat)

  const totals = useMemo(() => {
    const linesTotal = lines.reduce((a, l) => a + l.product.price * l.qty, 0)
    return cartTotals({
      linesTotal,
      taxRate: business?.taxRate || 0,
      taxMode: taxModeOf(business),
      tip: 0
    })
  }, [lines, business])

  const deliveryFee = form.mode === 'delivery' && site?.delivery ? Number(site.deliveryFee) || 0 : 0
  // Paymob: the owner pastes the payment links in /online — no secret key on the device
  const paymobOn = !!business?.paymob?.enabled && (!!business?.paymob?.cardLink || !!business?.paymob?.walletLink)
  const cardLink = (business?.paymob?.cardLink || '').trim()
  const walletLink = (business?.paymob?.walletLink || '').trim()
  const payLink = pay === 'wallet' ? walletLink : cardLink
  const grand = Math.round((totals.total + deliveryFee) * 100) / 100
  const count = lines.reduce((a, l) => a + l.qty, 0)

  const add = (p: Product) => {
    setLines((ls) => {
      const hit = ls.find((l) => l.product.id === p.id)
      if (hit) return ls.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l))
      return [...ls, { product: p, qty: 1 }]
    })
  }
  const less = (id: string) =>
    setLines((ls) => ls.flatMap((l) => (l.product.id === id ? (l.qty > 1 ? [{ ...l, qty: l.qty - 1 }] : []) : [l])))

  const placeOrder = async () => {
    if (!data || !business) return
    if (!form.name.trim()) return setErr('اكتب اسمك')
    if (!/^[0-9+\s-]{7,}$/.test(form.phone.trim())) return setErr('اكتب رقم موبايل صحيح')
    if (closedReason) return setErr(closedReason.text)
    if (form.mode === 'delivery' && !form.address.trim()) return setErr('اكتب العنوان للتوصيل')
    if (site?.minOrder && totals.total < site.minOrder) return setErr(`أقل قيمة للطلب ${money(site.minOrder, cur)}`)
    if (!lines.length) return setErr('السلة فاضية — اختار صنف الأول')
    if (!(grand > 0)) return setErr('قيمة الطلب صفر — راجع الأصناف')
    // صنف اتقفل أو خلص بعد ما العميل حطّه في السلة
    for (const l of lines) {
      const p = (data.products || []).find((x) => x.id === l.product.id)
      if (!p) continue
      if (p.active === false) return setErr(`«${p.name}» مش متاح دلوقتي — شيله من الطلب`)
      if (p.trackStock && p.stock <= 0) return setErr(`«${p.name}» خلص — شيله من الطلب`)
    }
    setErr('')
    // a visitor's browser has no sales table at all when the menu came from the
    // cloud — and the customer gets a reference, not the restaurant's invoice number
    const number = Math.floor(Date.now() / 1000) % 90000 + 10000
    const order: Sale = {
      id: uid('sale'),
      businessId: business.id,
      branchId: (data.branches || []).find((b) => b.businessId === business.id)?.id,
      number,
      at: new Date().toISOString(),
      lines: lines.map((l) => ({
        id: uid('line'),
        productId: l.product.id,
        name: l.product.name,
        price: l.product.price,
        qty: l.qty,
        mods: []
      })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      discountType: 'none',
      discountValue: 0,
      tax: totals.tax,
      tip: 0,
      total: grand,
      orderType: form.mode === 'delivery' ? 'delivery' : 'takeaway',
      payments: [],
      staffId: 'online',
      staffName: 'طلب أونلاين',
      customerName: form.name.trim(),
      note: [form.phone.trim(), form.mode === 'delivery' ? form.address.trim() : 'استلام من الفرع', form.note].filter(Boolean).join(' · '),
      status: 'held',
      refundedAmount: 0,
      source: 'online',
      synced: false,
      createdAt: new Date().toISOString(),
      payment:
        pay === 'cash'
          ? { method: 'cash' as const, status: 'unpaid' as const }
          : { method: pay, provider: 'paymob' as const, status: 'unpaid' as const }
    }
    if (remote) {
      // real customer: the order goes to the cloud so the owner sees it
      try {
        await postOnlineOrder(business.accountNumber, {
          number,
          customerName: order.customerName,
          phone: form.phone.trim(),
          address: form.mode === 'delivery' ? form.address.trim() : '',
          note: order.note,
          total: order.total,
          lines: order.lines,
          mode: form.mode,
          at: order.at,
          payment: order.payment
        })
      } catch {
        setErr('مش قادر أبعت الطلب دلوقتي — جرّب تاني')
        return
      }
    } else {
      const next: Tables = { ...data, sales: [order, ...(data.sales || [])] } as Tables
      // 456: كتابة دمجية — طلب أونلاين مايمسحش صفوف اتكتبت في تبويب/دورة تانية
      await kvMergeSet(DATA_KEY, next, (stored, incoming) =>
        mergeDocs(stored as Tables | null, incoming as Tables, {})
      )
      setData(next)
    }
    setOrderNo(number)
    setOrderTotal(grand)
    setLines([])
    setStep('done')
  }

  if (!business && loading) {
    return (
      <main dir="rtl" className="min-h-screen grid place-items-center bg-[#0b1220] text-[#d7e0ee] p-6">
        <div className="text-center text-[13px]">بنفتح المنيو…</div>
      </main>
    )
  }

  if (!business) {
    return (
      <main dir="rtl" className="min-h-screen grid place-items-center bg-[#0b1220] text-[#d7e0ee] p-6">
        <div className="text-center max-w-[420px]">
          <div className="text-[18px] font-black">{!slug ? 'الرابط ناقص' : 'مش لاقيين المنيو'}</div>
          <p className="text-[12.5px] text-[#93a1b6] mt-2">
            {!slug
              ? 'اللينك لازم يكون فيه رقم الحساب، مثال: /site?b=MK-XXXX'
              : `مفيش نشاط منشور بالرقم ${slug} — اتأكد من الرابط أو افتح منيو النشاط من كود QR.`}
          </p>
        </div>
      </main>
    )
  }

  if (site && !site.published) {
    return (
      <main dir="rtl" className="min-h-screen grid place-items-center bg-[#0b1220] text-[#d7e0ee] p-6">
        <div className="text-center">
          <div className="text-[18px] font-black">{business.name}</div>
          <p className="text-[12.5px] text-[#93a1b6] mt-2">الموقع لسه مش منشور — صاحب النشاط هيفتحه قريب.</p>
        </div>
      </main>
    )
  }

  /** Why ordering is closed right now: the shop's own switch, or its hours. */
  const closedReason = (() => {
    const br = (data?.branches || []).find((b) => b.businessId === business.id)
    const today = br?.hours?.[String(new Date().getDay())]
    const now = new Date()
    const mins = now.getHours() * 60 + now.getMinutes()
    const parse = (v?: string) => {
      const [h, m] = String(v || '').split(':').map(Number)
      return (h || 0) * 60 + (m || 0)
    }
    let outside = false
    let todayHours = ''
    if (today && !today.closed) {
      const o = parse(today.open)
      let c = parse(today.close)
      if (c <= o) c += 24 * 60
      outside = mins < o || mins > c
      todayHours = `${to12(today.open)} — ${to12(today.close)}`
    }
    // the shop's own switch is what closes ordering; hours only explain it
    if (business.onlineOrdering !== false) return null
    // hours are the real reason only when they say so; otherwise the shop closed orders itself
    if (today?.closed) return { kind: 'today-closed' as const, text: 'المطعم مقفول النهاردة — شوف المنيو وارجع لنا بكرة.' }
    if (outside && todayHours) return { kind: 'hours' as const, text: `المطعم مش بيستقبل طلبات دلوقتي — مواعيد الطلب النهاردة من ${todayHours}.` }
    return { kind: 'off' as const, text: 'المطعم مش بيستقبل طلبات أونلاين دلوقتي — تقدر تتفرج على المنيو وترجع بعدين.' }
  })()

  const hours = (() => {
    if (!site?.showHours || !data) return ''
    const br = (data.branches || []).find((b) => b.businessId === business.id)
    if (!br) return ''
    const today = br.hours?.[String(new Date().getDay())]
    if (!today) return ''
    if (today.closed) return 'مقفول النهاردة'
    return `النهاردة ${to12(today.open)} — ${to12(today.close)}`
  })()

  return (
    <main dir="rtl" style={{ colorScheme: 'dark' }} className="min-h-screen bg-[#0b1220] text-[#e6edf7] pb-28">
      <header className="relative">
        {site?.hero ? (
          <img src={site.hero} alt="" className="w-full h-40 object-cover" />
        ) : (
          <div className="h-32 bg-gradient-to-l from-amber-500/30 via-amber-400/10 to-transparent" />
        )}
        <div className="px-4 -mt-8 flex items-end gap-3">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-[#0b1220] bg-[#121a2b] grid place-items-center">
            {business.logo ? <img src={business.logo} alt="" className="w-full h-full object-cover" /> : <span className="text-[22px]">🍽️</span>}
          </div>
          <div className="pb-1">
            <h1 className="text-[19px] font-black leading-tight">{business.name}</h1>
            <div className="text-[11.5px] text-[#93a1b6]">{site?.headline || 'أطلب أونلاين — توصيل أو استلام'}</div>
          </div>
        </div>
      </header>

      <div className="px-4 mt-3 space-y-1 text-[12px] text-[#93a1b6]">
        {business.address ? <div>📍 {business.address}</div> : null}
        {business.phone ? <div dir="ltr" className="text-start">☎ {business.phone}</div> : null}
        {hours ? <div>🕒 {hours}</div> : null}
        {site?.about ? <p className="pt-1 text-[12.5px] text-[#b6c2d4] leading-relaxed">{site.about}</p> : null}
        {closedReason ? (
          <div className="mt-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-200">{closedReason.text}</div>
        ) : null}
      </div>

      {step === 'menu' && (
        <>
          <div className="px-3 mt-4 flex gap-1.5 overflow-x-auto pb-1">
            <button onClick={() => setCat('all')} className={`px-3 py-1.5 rounded-full text-[12px] whitespace-nowrap ${cat === 'all' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436] text-[#b6c2d4]'}`}>
              الكل
            </button>
            {categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={`px-3 py-1.5 rounded-full text-[12px] whitespace-nowrap ${cat === c.id ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436] text-[#b6c2d4]'}`}>
                {c.name}
              </button>
            ))}
          </div>

          <div className="px-4 mt-3 space-y-2">
            {shown.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-[#121a2b] border border-[#223047] p-2.5">
                {p.image ? <img src={p.image} alt="" className="w-14 h-14 rounded-xl object-cover" /> : <div className="w-14 h-14 rounded-xl bg-[#1b2436] grid place-items-center text-[20px]">🍴</div>}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[13.5px] truncate">{p.name}</div>
                  {p.description ? <div className="text-[11px] text-[#93a1b6] line-clamp-1">{p.description}</div> : null}
                  <div className="text-[12.5px] text-amber-300 font-bold mt-0.5">{money(p.price, cur)}</div>
                </div>
                <button onClick={() => add(p)} className="w-9 h-9 rounded-full bg-amber-400 text-black font-black text-[18px] leading-none">+</button>
              </div>
            ))}
            {!shown.length && (
              <div className="text-center text-[12.5px] text-[#7b8aa0] py-10 leading-relaxed">
                {closedReason
                  ? 'المنيو بيتظبط دلوقتي — ارجع لنا بعد شوية أو كلّم المطعم على الرقم اللي فوق.'
                  : 'المنيو فاضي حالياً'}
              </div>
            )}
          </div>
        </>
      )}

      {step === 'checkout' && (
        <div className="px-4 mt-4 space-y-3">
          <div className="rounded-2xl bg-[#121a2b] border border-[#223047] p-3 space-y-1.5">
            {lines.map((l) => (
              <div key={l.product.id} className="flex items-center gap-2 text-[12.5px]">
                <span className="flex-1 truncate">{l.product.name}</span>
                <button onClick={() => less(l.product.id)} className="w-6 h-6 rounded-lg bg-[#1b2436]">−</button>
                <span className="w-6 text-center font-bold">{l.qty}</span>
                <button onClick={() => add(l.product)} className="w-6 h-6 rounded-lg bg-[#1b2436]">+</button>
                <span className="w-20 text-end">{money(l.product.price * l.qty, cur)}</span>
              </div>
            ))}
            {site?.delivery && (
              <div className="flex gap-1.5 pt-2">
                <button onClick={() => setForm({ ...form, mode: 'delivery' })} className={`flex-1 py-2 rounded-xl text-[12.5px] ${form.mode === 'delivery' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436]'}`}>
                  توصيل
                </button>
                {site.pickup && (
                  <button onClick={() => setForm({ ...form, mode: 'pickup' })} className={`flex-1 py-2 rounded-xl text-[12.5px] ${form.mode === 'pickup' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436]'}`}>
                    استلام
                  </button>
                )}
              </div>
            )}
            <div className="border-t border-[#2a3a55] pt-2 space-y-1 text-[12.5px]">
              <div className="flex justify-between"><span className="text-[#93a1b6]">المجموع (قبل الضريبة)</span><span>{money(totals.subtotal, cur)}</span></div>
              {totals.tax > 0 && (
                <div className="flex justify-between"><span className="text-[#93a1b6]">ضريبة {Math.round((business?.taxRate || 0) * 100) / 100}%</span><span>{money(totals.tax, cur)}</span></div>
              )}
              {deliveryFee > 0 && <div className="flex justify-between"><span className="text-[#93a1b6]">التوصيل</span><span>{money(deliveryFee, cur)}</span></div>}
              <div className="flex justify-between font-black text-amber-300"><span>الإجمالي</span><span>{money(grand, cur)}</span></div>
            </div>
          </div>

          <div className="space-y-2">
            <input className="w-full rounded-xl bg-[#121a2b] border border-[#2a3a55] px-3 py-2.5 text-[13px]" placeholder="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="w-full rounded-xl bg-[#121a2b] border border-[#2a3a55] px-3 py-2.5 text-[13px]" dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            {form.mode === 'delivery' && (
              <input className="w-full rounded-xl bg-[#121a2b] border border-[#2a3a55] px-3 py-2.5 text-[13px]" placeholder="العنوان بالتفصيل" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            )}
            <textarea className="w-full rounded-xl bg-[#121a2b] border border-[#2a3a55] px-3 py-2.5 text-[13px]" rows={2} placeholder="ملاحظات (اختياري)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>

          {paymobOn ? (
            <div className="space-y-1.5">
              <div className="text-[12px] text-[#93a1b6]">طريقة الدفع</div>
              <div className="flex gap-1.5">
                <button onClick={() => setPay('cash')} className={`flex-1 py-2 rounded-xl text-[12px] ${pay === 'cash' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436]'}`}>
                  كاش عند الاستلام
                </button>
                {cardLink ? (
                  <button onClick={() => setPay('card')} className={`flex-1 py-2 rounded-xl text-[12px] ${pay === 'card' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436]'}`}>
                    بطاقة
                  </button>
                ) : null}
                {walletLink ? (
                  <button onClick={() => setPay('wallet')} className={`flex-1 py-2 rounded-xl text-[12px] ${pay === 'wallet' ? 'bg-amber-400 text-black font-bold' : 'bg-[#1b2436]'}`}>
                    محفظة
                  </button>
                ) : null}
              </div>
              {pay !== 'cash' ? (
                <div className="text-[11px] text-[#7b8aa0] leading-relaxed">
                  هتفتح صفحة الدفع بعد تأكيد الطلب. الطلب بيتحسب «مش محصّل» لحد ما الدفع يتأكد.
                </div>
              ) : null}
            </div>
          ) : null}
          {err ? <div className="text-[12px] text-rose-400">{err}</div> : null}
          <button onClick={placeOrder} className="w-full py-3 rounded-xl bg-amber-400 text-black font-black text-[14px]">تأكيد الطلب</button>
        </div>
      )}

      {step === 'done' && (
        <div className="px-6 mt-10 text-center">
          <div className="text-[40px]">✅</div>
          <div className="text-[16px] font-black mt-2">وصلنا طلبك</div>
          <p className="text-[12.5px] text-[#93a1b6] mt-1">
            رقم المتابعة <b dir="ltr">#{orderNo}</b> — {business.name} هيتواصل معاك على {form.phone}
          </p>
          <p className="text-[11px] text-[#7b8aa0] mt-1">ده رقم متابعة للطلب، مش رقم فاتورة — الفاتورة بتتصدر في المطعم.</p>
          {pay !== 'cash' && payLink ? (
            <div className="mt-4 rounded-2xl bg-[#121a2b] border border-[#2a3a55] p-3 space-y-2">
              <div className="text-[12.5px] font-bold text-amber-300">كمّل الدفع</div>
              <div className="text-[11.5px] text-[#93a1b6] leading-relaxed">
                ادفع {money(orderTotal, cur)} على Paymob واكتب رقم المتابعة <b dir="ltr">#{orderNo}</b> في خانة الملاحظات عشان الطلب يتطابق.
              </div>
              <a href={payLink} target="_blank" rel="noreferrer" className="block text-center py-3 rounded-xl bg-amber-400 text-black font-black text-[14px]">
                ادفع الآن — {money(orderTotal, cur)}
              </a>
              {business?.paymob?.note ? <div className="text-[11px] text-[#7b8aa0]">{business.paymob.note}</div> : null}
              <div className="text-[10.5px] text-[#7b8aa0]">لو الصفحة مفتحتش، كلّم المكان على الرقم اللي فوق.</div>
            </div>
          ) : null}
          <button onClick={() => { setStep('menu'); setOrderNo(null); setOrderTotal(0); setPay('cash') }} className="mt-5 px-4 py-2 rounded-xl bg-[#1b2436] text-[12.5px]">اطلب تاني</button>
        </div>
      )}

      {step === 'menu' && count > 0 && (
        <div className="fixed bottom-0 inset-x-0 p-3 bg-[#0b1220]/95 border-t border-[#2a3a55] backdrop-blur">
          <button onClick={() => setStep('checkout')} className="w-full py-3 rounded-xl bg-amber-400 text-black font-black text-[14px] flex items-center justify-between px-4">
            <span>{count} صنف</span>
            <span>{money(grand, cur)} · كمّل الطلب</span>
          </button>
        </div>
      )}
    </main>
  )
}


/** 24h "00:00" reads as "12:00 ص" for the customer. */
function to12(hhmm: string): string {
  const [h, m] = String(hhmm || '').split(':').map(Number)
  const hour = Number.isFinite(h) ? h : 0
  const suffix = hour < 12 ? 'ص' : 'م'
  const h12 = hour % 12 === 0 ? 12 : hour % 12
  return `${h12}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')} ${suffix}`
}
