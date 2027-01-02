'use client'
import { safeConfirm, safePrompt } from '@/lib/confirm'
import { saleNoLabel } from '@/lib/device-code'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { claimCoupon } from '@/lib/sync'
import { useT } from '@/i18n/useT'
import { salesMetrics, expectedCashOf } from '@/lib/metrics'
import { availableAt, priceAt } from '@/lib/branch-price'
import { inBranch } from '@/lib/sales-scope'
import { CategoryBar } from '@/components/category-bar'
import { subtreeIds } from '@/lib/categories'
import { cartTotals, taxModeOf } from '@/lib/cart'
import { Badge, Card, Empty, Field, Modal, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { Receipt, printReceipt } from '@/components/Receipt'
import { printSaleThermal } from '@/lib/thermal-receipt'
import { qrDataURL } from '@/lib/qr'
import { receiptQrPayload, usesZatca, zatcaQrPayload } from '@/lib/zatca'
import { dateKeyIn } from '@/lib/utils'
import { money, num, productEmoji, sum, uid } from '@/lib/utils'
import { priceForChannel } from '@/lib/pricing'
import { loyaltyOf, maxRedeemAmount } from '@/lib/loyalty'
import { kgFromPrice, scaleBarcodeCandidates, weightBarcodeCandidates, weightLabel } from '@/lib/barcode'
import { getHardwarePrefs } from '@/lib/hardware'
import type { CartLine, CartMod, ModifierGroup, OrderType, PaymentMethod, Product, ProductVariant, Sale } from '@/lib/types'
import { ORDER_TYPES, PAYMENT_METHODS } from '@/lib/types'
import { isDemo } from '@/lib/demo-mode'
import { NoAccess } from '@/components/NoAccess'

const COLOR_TILE: Record<string, string> = {
  '#f59e0b': 'from-amber-400/25 to-amber-600/10 border-amber-400/30',
  '#ef4444': 'from-red-400/25 to-red-600/10 border-red-400/30',
  '#10b981': 'from-emerald-400/25 to-emerald-600/10 border-emerald-400/30',
  '#3b82f6': 'from-blue-400/25 to-blue-600/10 border-blue-400/30',
  '#8b5cf6': 'from-violet-400/25 to-violet-600/10 border-violet-400/30',
  '#ec4899': 'from-pink-400/25 to-pink-600/10 border-pink-400/30',
  '#14b8a6': 'from-teal-400/25 to-teal-600/10 border-teal-400/30',
  '#f97316': 'from-orange-400/25 to-orange-600/10 border-orange-400/30'
}

export default function POSPage() {
  const { tx } = useT()
  const { business, branch, data, user, can, checkout, claimSaleNumber, releaseSaleNumber, confirmSaved, online, pendingCount, resumeHeld, rows, currentShift, openShift, closeShift, insert, checkManagerWho } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'

  const [lines, setLines] = useState<CartLine[]>([])
  const [variantFor, setVariantFor] = useState<Product | null>(null)
  const [variantPick, setVariantPick] = useState<ProductVariant | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [orderType, setOrderType] = useState<OrderType>(business?.type === 'restaurant' || business?.type === 'cafe' ? 'dine-in' : 'takeaway')
  const [tableId, setTableId] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'fixed'>('none')
  // 463: خصم مخصص + حد موافقة (نسبة/مبلغ) + سبب إلزامي فوق الحد
  const [payErr, setPayErr] = useState('')
  const [discOpen, setDiscOpen] = useState(false)
  const [discType, setDiscType] = useState<'percent' | 'fixed'>('percent')
  const [discVal, setDiscVal] = useState('')
  const [discReason, setDiscReason] = useState('')
  const [discPin, setDiscPin] = useState('')
  const [discErr, setDiscErr] = useState('')
  const [discApprovedBy, setDiscApprovedBy] = useState('')
  const [discountValue, setDiscountValue] = useState(0)
  const [coupon, setCoupon] = useState('')
  const [tip, setTip] = useState(0)
  const [tipNeg, setTipNeg] = useState('')
  const [modProduct, setModProduct] = useState<Product | null>(null)
  const [modSel, setModSel] = useState<Record<string, string[]>>({})
  const [payOpen, setPayOpen] = useState(false)
  const [payments, setPayments] = useState<{ method: PaymentMethod; amount: number }[]>([])
  const [cashInput, setCashInput] = useState('')
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitCount, setSplitCount] = useState('2')
  const [splitRows, setSplitRows] = useState<{ method: PaymentMethod; amount: string; paid?: boolean }[]>([])
  const [receipt, setReceipt] = useState<Sale | null>(null)
  const [heldOpen, setHeldOpen] = useState(false)
  // T8: الفاتورة المعلّقة اللي بندفعها دلوقتي — بتحتفظ برقمها
  const [resumeId, setResumeId] = useState('')
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  // تعديل سعر سطر يدويًا: السطر ده سعره يدوي ومش بيتأثر بإعادة تسعير القناة
  const [priceFor, setPriceFor] = useState<string | null>(null)
  const [priceText, setPriceText] = useState('')
  const [searchCust, setSearchCust] = useState('')
  const [shiftModal, setShiftModal] = useState<'open' | 'close' | null>(null)
  const [shiftReport, setShiftReport] = useState(false)
  const [shiftCash, setShiftCash] = useState('')
  const [quickOpen, setQuickOpen] = useState(false)
  // نافذة الوزن: الصنف اللي بيتباع بالكيلو
  const [weightFor, setWeightFor] = useState<Product | null>(null)
  const [weightKg, setWeightKg] = useState('1')
  // 537: عدد خانات سعر الميزان (2 أو 3) من إعدادات الأجهزة — بيحكم تفسير باركود السعر
  const scaleDecimals = useMemo(() => getHardwarePrefs().scaleDecimals, [])
  const [quick, setQuick] = useState({ name: '', price: '', categoryId: '' })

  // a barcode on a variant finds the product too: the search matches the parent
  // barcode, every variant barcode, and the variant name
  const products = useMemo(() => {
    // 360: الكاشير بيقرا سعر وإتاحة الفرع الحالي — الفرع اللي مالوش سعر بياخد العام
    const all = rows<Product>('products')
      .map((p) => ({ ...p, price: priceAt(p, branch?.id) }))
      .filter((p) => availableAt(p, branch?.id))
    if (!q) return all
    const digits = q.replace(/\D/g, '')
    const num = (v?: string) => String(v || '').replace(/\D/g, '').replace(/^0+/, '')
    const ql = q.trim().toLowerCase()
    // PLU بيتطابق بالظبط: الأول نص مطابق زي ما هو مكتوب، وبعدين رقمي
    const pluExact = (p: Product) => {
      if (!digits) return false
      const raw = String(p.plu || '').trim()
      if (!raw) return false
      if (raw === digits) return true
      return num(raw) === num(digits)
    }
    // باركود ميزان: بنعرض الصنف اللي Enter هيختاره بالظبط — مش كل اللي PLU بتاعه جزء من الرقم
    const scaleHit = (() => {
      // باركود الميزان بالسعر (`22` + PLU + سعر): بنطابق الـPLU برضه
      const priced = scaleBarcodeCandidates(q, scaleDecimals).find((h) => h.kind === 'price')
      if (priced) {
        const hit = all.find((p) => !!num(p.plu) && num(p.plu) === num(priced.plu))
        if (hit) return hit.id
      }
      const cands = weightBarcodeCandidates(q)
      if (!cands.length) return null
      for (const c of cands) {
        const hit = all.find((p) => !!num(c.plu) && (num(p.plu) === num(c.plu) || num(p.barcode) === num(c.plu)))
        if (hit) return hit.id
      }
      return null
    })()
    if (scaleHit) return all.filter((p) => p.id === scaleHit)
    // مطابقة PLU نصية بالظبط بتاخد الأولوية: 123 ماينفعش يطلّع 00123 و123 مع بعض
    const stringPlu = all.filter((p) => !!digits && String(p.plu || '').trim() === digits)
    if (stringPlu.length) return stringPlu
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(ql) ||
        (p.barcode || '').includes(q) ||
        pluExact(p) ||
        (p.sku || '').toLowerCase().includes(ql) ||
        (p.variants || []).some((v) => (v.barcode || '').includes(q) || v.name.toLowerCase().includes(ql))
    )
  }, [data.products, business, q, branch?.id, scaleDecimals])

  /** تحت خانة البحث: الكاشير يشوف الباركود اتقرأ إزاي قبل ما يدوس Enter */
  const barcodeHint = useMemo(() => {
    const digits = q.replace(/\D/g, '')
    if (digits.length < 8 || digits.length !== q.trim().length) return null
    const num = (v?: string) => String(v || '').replace(/\D/g, '').replace(/^0+/, '')
    const allActive = rows<Product>('products').filter((p) => p.active)
    // باركود بالسعر (`22` + PLU + سعر): الوزن = السعر ÷ سعر الكيلو للصنف
    const priced = scaleBarcodeCandidates(q, scaleDecimals).find((h) => h.kind === 'price')
    if (priced && priced.kind === 'price') {
      const hit = allActive.find((p) => !!num(p.plu) && num(p.plu) === num(priced.plu))
      const kg = hit ? kgFromPrice(priced.price, priceAt(hit, branch?.id)) : 0
      return hit
        ? { ok: true as const, name: hit.name, kg, plu: priced.plu, price: priced.price }
        : { ok: false as const, name: '', kg: 0, plu: priced.plu, price: priced.price }
    }
    const cands = weightBarcodeCandidates(q)
    if (!cands.length) return null
    const all = allActive
    for (const c of cands) {
      const hit = all.find((p) => !!num(c.plu) && num(p.plu) === num(c.plu))
      if (hit) return { ok: true as const, name: hit.name, kg: c.kg, plu: c.plu, price: undefined as number | undefined }
    }
    // 538: التفسير الأول هو PLU الخمس أرقام — التفسيرات التانية (6 أرقام) احتياطي
    return { ok: false as const, name: '', kg: 0, plu: cands[0].plu, price: undefined as number | undefined }
  }, [q, data.products, business, scaleDecimals])

  /** أول متغير مطابق للبحث — عشان الكاشير يفتح على المتغير مباشرة */
  const variantHit = (p: Product) => {
    if (!q || !p.variants?.length) return null
    return p.variants.find((v) => (v.barcode || '').includes(q) || v.name.includes(q)) || null
  }
  const categories = useMemo(() => rows('categories').slice().sort((a: any, b: any) => a.sort - b.sort), [data.categories, business])
  const visible = useMemo(() => {
    if (cat === 'all') return products
    const ids = new Set(subtreeIds(categories as never, cat))
    return products.filter((p) => p.categoryId && ids.has(p.categoryId))
  }, [products, cat, categories])
  const tables = useMemo(() => rows('tables'), [data.tables, business])
  const customers = useMemo(() => rows('customers'), [data.customers, business])

  const subtotal = sum(lines.map((l) => (l.price + sum(l.mods.map((m) => m.price))) * l.qty))
  const discountAmount =
    discountType === 'percent' ? Math.round(subtotal * (discountValue / 100) * 100) / 100 : discountType === 'fixed' ? Math.min(subtotal, discountValue) : 0
  const totals = cartTotals({
    linesTotal: subtotal,
    discountType: discountType === 'percent' || discountType === 'fixed' ? discountType : null,
    discountValue,
    tip,
    taxRate: business?.taxRate || 0,
    taxMode: taxModeOf(business)
  })
  const taxable = totals.taxable
  const tax = totals.tax
  const total = totals.total
  // a cashier who types the amount handed over means cash, even before tapping
  // the method: otherwise the confirm button just sits there with no reason
  const cashTyped = Math.round((Number(cashInput) || 0) * 100) / 100
  const effectivePayments: { method: PaymentMethod; amount: number }[] =
    payments.length > 0 ? payments : cashTyped > 0 ? [{ method: 'cash' as PaymentMethod, amount: cashTyped }] : []
  const paid = sum(effectivePayments.map((p) => p.amount))
  const remaining = Math.round((total - paid) * 100) / 100

  /**
   * 547: **الإيصال بيقرا الفاتورة الحية.** هاش سلسلة ZATCA بيتحسب بعد الحفظ
   * (async)، فالنسخة اللي في الحالة وقت الفتح مالهاش hash — والـQR كان بيطلع
   * 5 tags من غير tag 6. بنقرا أحدث نسخة من نفس الفاتورة من المخزن.
   */
  const liveReceipt = receipt ? (data.sales || []).find((x) => x.id === receipt.id) || receipt : null

  const openProduct = (p: Product) => {
    // صنف بالوزن: الكاشير بيكتب الكيلو الأول — مش قطعة واحدة
    if (p.soldByWeight) {
      setWeightFor(p)
      setWeightKg('1')
      return
    }
    // a scanned variant barcode goes straight to that variant
    const hit = variantHit(p)
    if (hit) {
      setVariantPick(hit)
      continueWithVariant(p, hit)
      return
    }
    // a product with sizes asks for the variant first, then for its modifiers
    if (p.variants && p.variants.length) {
      setVariantFor(p)
      return
    }
    continueWithVariant(p, null)
  }

  const continueWithVariant = (p: Product, variant: ProductVariant | null) => {
    const groups = data.modifierGroups.filter((g) => (p.modifierGroupIds || []).includes(g.id))
    if (groups.length) {
      const init: Record<string, string[]> = {}
      groups.forEach((g) => {
        const req = g.options.find(() => g.required)
        init[g.id] = g.required && !g.multiple ? [g.options[0]?.id] : []
      })
      setModSel(init)
      setVariantPick(variant)
      setModProduct(p)
    } else addLine(p, [], variant)
  }

  const activeCustomer = customers.find((c) => c.id === customerId) as { id?: string; priceListId?: string } | undefined
  // 374: قائمة العميل بتتلاقى من الاتجاهين — من العميل (priceListId) أو من
  // القائمة نفسها (customerId). قبل كده كانت بتتخطى لو العميل مش متسجل عليها.
  const customerList = activeCustomer
    ? (data.priceLists || []).find(
        (pl) => pl.active && (pl.id === activeCustomer.priceListId || pl.customerId === activeCustomer.id)
      ) || null
    : null
  // سعر القناة (توصيل/تيك أوي/صالة) بيغلب قائمة العميل، وقائمة العميل بتغلب سعر الصنف
  // سعر القناة بيتحسب بالترتيب الكامل: قناة مخصوصة > كل القنوات > قائمة العميل > سعر الصنف
  const priceOf = (p: { id: string; price: number }, qty: number) =>
    priceForChannel(p, qty, data.priceLists, orderType as 'delivery' | 'takeaway' | 'dine-in', customerList)

  // 404: تغيير العميل **أو** القناة بيعيد تسعير السلة كلها من تعريفات الأصناف
  // (السطر، الإضافات، والإجمالي اللي بيتخصم منه زر الدفع) — سعر يدوي بيتمسك زي ما هو.
  // قبل كده القناة بس كانت بتعيد التسعير، فلما العميل يتغيّر بعد الصنف كان
  // كارت الصنف يقول سعر قائمة العميل وزر الدفع يفضل على السعر القديم.
  const repriceCart = (ls: CartLine[], list: typeof customerList) =>
    ls.map((l) => {
      if (l.manual) return l
      const p = data.products.find((x) => x.id === l.productId)
      if (!p) return l
      // 536: سعر الفرع أساس كل تسعير في الكاشير — مش السعر العام
      const base = l.variantId ? p.variants?.find((v) => v.id === l.variantId)?.price ?? priceAt(p, branch?.id) : priceAt(p, branch?.id)
      const mods = l.mods.map((m) => {
        const g = (rows('modifierGroups') as unknown as ModifierGroup[]).find((x) => x.id === m.groupId)
        const o = g?.options.find((x) => x.id === m.optionId)
        return o && o.price !== m.price ? { ...m, price: o.price } : m
      })
      return {
        ...l,
        mods,
        price: priceForChannel({ id: p.id, price: base }, l.qty, data.priceLists, orderType as 'delivery' | 'takeaway' | 'dine-in', list)
      }
    })

  const lastPricingKey = useRef(orderType + '|' + customerId)
  useEffect(() => {
    const key = orderType + '|' + customerId
    if (lastPricingKey.current === key) return
    lastPricingKey.current = key
    setLines((cur) => repriceCart(cur, customerList))
  }, [orderType, customerId, data.priceLists, data.products, customerList])


  const addLine = (p: Product, mods: CartMod[], variant: ProductVariant | null = variantPick) => {
    const same = lines.find(
      (l) =>
        l.productId === p.id &&
        (l.variantId || '') === (variant?.id || '') &&
        l.mods.length === mods.length &&
        l.mods.every((m) => mods.some((x) => x.optionId === m.optionId))
    )
    if (same)
      setLines(
        lines.map((l) => {
          if (l.id !== same.id) return l
          const qty = l.qty + 1
          const price = l.manual ? l.price : priceOf({ id: p.id, price: variant?.price ?? priceAt(p, branch?.id) }, qty)
          return { ...l, qty, price }
        })
      )
    else
      setLines([
        ...lines,
        {
          id: uid('ln'),
          productId: p.id,
          variantId: variant?.id,
          variantName: variant?.name,
          name: variant ? `${p.name} — ${variant.name}` : p.name,
          price: priceOf({ id: p.id, price: variant?.price ?? priceAt(p, branch?.id) }, 1),
          cost: variant?.cost ?? p.cost,
          qty: 1,
          mods,
          trackStock: p.trackStock
        }
      ])
    setModProduct(null)
  }

  /** صنف بالوزن: الكمية = الوزن بالكيلو، والسعر سعر الكيلو */
  const addWeightLine = (p: Product, kg: number) => {
    // 536: **سعر الفرع مش السعر العام.** باركود الميزان كان بيقرا `p.price`،
    // وصنف سعره للفرع بس (والعام 0) كان بيتضاف بسعر 0.00 — يعني بيتباع ببلاش.
    const kgPrice = priceAt(p, branch?.id)
    const same = lines.find((l) => l.productId === p.id && !l.mods.length && l.soldByWeight)
    if (same) {
      setLines(
        lines.map((l) =>
          l.id === same.id
            ? { ...l, qty: Math.round((l.qty + kg) * 1000) / 1000, price: priceOf({ id: p.id, price: kgPrice }, l.qty + kg) }
            : l
        )
      )
    } else {
      setLines([
        ...lines,
        {
          id: uid('ln'),
          productId: p.id,
          name: p.name,
          price: priceOf({ id: p.id, price: kgPrice }, kg),
          cost: p.cost,
          qty: Math.round(kg * 1000) / 1000,
          mods: [],
          trackStock: p.trackStock,
          soldByWeight: true
        }
      ])
    }
    setQ('')
    toast.push(`${p.name} — ${weightLabel(kg)}`)
  }

  const confirmMods = () => {
    if (!modProduct) return
    const groups: ModifierGroup[] = data.modifierGroups.filter((g) => (modProduct.modifierGroupIds || []).includes(g.id))
    for (const g of groups) {
      const picked = modSel[g.id] || []
      if (g.required && !picked.length) {
        toast.push(tx('اختر') + '«' + (g.name) + '» ' + tx('أول'), 'err')
        return
      }
    }
    const mods: CartMod[] = []
    groups.forEach((g) =>
      (modSel[g.id] || []).forEach((oid) => {
        const o = g.options.find((x) => x.id === oid)
        if (o) mods.push({ groupId: g.id, groupName: g.name, optionId: o.id, name: o.name, price: o.price })
      })
    )
    addLine(modProduct, mods)
  }

  const changeQty = (id: string, delta: number) => {
    setLines((ls) =>
      ls
        .map((l) => {
          if (l.id !== id) return l
          const qty = Math.max(0, l.qty + delta)
          const prod = products.find((p) => p.id === l.productId)
          const price = l.manual || !prod ? l.price : priceOf({ id: prod.id, price: priceAt(prod, branch?.id) }, qty)
          return { ...l, qty, price }
        })
        .filter((l) => l.qty > 0)
    )
  }

  const reset = () => {
    setLines([])
    setCartOpen(false)
    setDiscountType('none')
    setDiscountValue(0)
    setCoupon('')
    setTip(0)
    setPayments([])
    setCashInput('')
    setTableId('')
    setCustomerId('')
    // T8: خلاص الفاتورة اتقفلت (أو اتلغت) — مفيش استئناف معلّق
    setResumeId('')
  }

  // خطأ الكود بيتعرض تحت الخانة ويفضل ظاهر — التوست لوحده بيختفي والكاشير مش بيلحق
  const [couponErr, setCouponErr] = useState('')
  // الكود اللي اتطبق فعلًا: هو اللي بيتحفظ على الفاتورة، مش آخر حاجة اتكتبت
  const [appliedCoupon, setAppliedCoupon] = useState('')
  const applyCoupon = () => {
    setCouponErr('')
    const c = data.coupons.find((x) => x.businessId === business?.id && x.code.toLowerCase() === coupon.trim().toLowerCase() && x.active)
    if (!c) {
      const msg = tx('الكود مش صحيح أو مش مفعّل')
      setCouponErr(msg)
      toast.push(msg, 'err')
      return
    }
    if (subtotal < c.minTotal) {
      const msg = tx('الكوبون يحتاج حد أدنى') + ' ' + money(c.minTotal, cur)
      setCouponErr(msg)
      toast.push(msg, 'err')
      return
    }
    // P0-7: حدود الاستخدام — قبل أي خصم، برسالة تقول السبب بالظبط
    if (c.maxUses && Number(c.usedCount || 0) >= Number(c.maxUses)) {
      const msg = tx('الكوبون ده خلص — استُخدم') + ' ' + c.maxUses + ' ' + tx('مرة (الحد الأقصى)')
      setCouponErr(msg)
      toast.push(msg, 'err')
      return
    }
    if (c.perCustomer) {
      if (!customerId) {
        const msg = tx('الكوبون ده مرة واحدة لكل عميل — اختار العميل الأول')
        setCouponErr(msg)
        toast.push(msg, 'err')
        return
      }
      const used = data.sales.some(
        (s) => s.businessId === business?.id && (s.couponCode || '') === c.code && s.customerId === customerId && s.status !== 'void'
      )
      if (used) {
        const msg = tx('العميل ده استخدم الكوبون قبل كده — الكوبون مرة واحدة لكل عميل')
        setCouponErr(msg)
        toast.push(msg, 'err')
        return
      }
    }
    // 423: الكوبون المنتهي بيترفض في الخانة نفسها برسالة صريحة
    if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) {
      const msg = tx('الكوبون ده منتهي') + ' — ' + new Date(c.expiresAt).toLocaleDateString('en-GB')
      setCouponErr(msg)
      toast.push(msg, 'err')
      return
    }
    if (c.categoryId) {
      const catLines = lines.filter((l) => data.products.find((x) => x.id === l.productId)?.categoryId === c.categoryId)
      if (!catLines.length) {
        const catName = data.categories.find((x) => x.id === c.categoryId)?.name || ''
        const msg = tx('الكوبون ده على تصنيف') + ' ' + catName + ' ' + tx('بس')
        setCouponErr(msg)
        toast.push(msg, 'err')
        return
      }
      // 431: الخصم على أصناف التصنيف بس — بنحوّله مبلغ ثابت عشان الرقم اللي
      // الكاشير شايفه هو نفسه اللي بيتحاسب عليه
      const catTotal =
        Math.round(
          catLines.reduce(
            (a, l) => a + (Number(l.price) + (l.mods || []).reduce((x, m) => x + (Number(m.price) || 0), 0)) * (Number(l.qty) || 0),
            0
          ) * 100
        ) / 100
      setCouponErr('')
      setAppliedCoupon(c.code)
      setDiscountType('fixed')
      setDiscountValue(
        Math.min(
          c.type === 'percent' ? Math.round(catTotal * (Math.min(100, c.value) / 100) * 100) / 100 : Math.min(catTotal, c.value),
          Number(c.maxDiscount || 0) > 0 ? Number(c.maxDiscount) : Number.MAX_SAFE_INTEGER
        )
      )
      toast.push(tx('تم تطبيق') + (c.code) + ' — ' + money(c.type === 'percent' ? Math.round(catTotal * (Math.min(100, c.value) / 100) * 100) / 100 : Math.min(catTotal, c.value), cur))
      return
    }
    setCouponErr('')
    setAppliedCoupon(c.code)
    // P0-7: سقف مبلغ الخصم — بنحوّله مبلغ ثابت عشان الرقم المعروض = المحسوب
    const rawPct = Math.round(((subtotal * Math.min(100, c.value)) / 100) * 100) / 100
    if (c.type === 'percent' && Number(c.maxDiscount || 0) > 0 && rawPct > Number(c.maxDiscount)) {
      setDiscountType('fixed')
      setDiscountValue(Number(c.maxDiscount))
      toast.push(tx('تم تطبيق') + ' ' + c.code + ' — ' + tx('الخصم اتحدد بالحد الأقصى') + ' ' + money(Number(c.maxDiscount), cur))
      return
    }
    setDiscountType(c.type)
    setDiscountValue(c.value)
    toast.push(tx('تم تطبيق') + (c.code))
  }

  /**
   * 439: الكوبون بيتعاد التحقق منه **لحظة تغيير العميل أو السلة** — مش عند الدفع.
   * قبل كده الكاشير كان شايف خصم وإجمالي مخفّض لعميل مش مسموح له، ويعرف بس
   * لما يدوس «تأكيد الدفع».
   */
  useEffect(() => {
    if (!appliedCoupon || !business) return
    const c = data.coupons.find((x) => x.businessId === business.id && x.code === appliedCoupon)
    let reason = ''
    if (!c) reason = 'الكوبون مش موجود'
    else if (!c.active) reason = 'الكوبون مبقاش مفعّل'
    else if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) reason = 'الكوبون منتهي'
    else if (c.maxUses && Number(c.usedCount || 0) >= Number(c.maxUses)) reason = 'الكوبون خلص (الحد الأقصى)'
    else if (c.perCustomer && !customerId) reason = 'الكوبون محتاج عميل'
    else if (
      c.perCustomer &&
      data.sales.some(
        (x) => x.businessId === business.id && (x.couponCode || '') === c.code && x.customerId === customerId && x.status !== 'void'
      )
    )
      reason = 'العميل ده استخدم الكوبون قبل كده'
    else if (c.minTotal && subtotal < c.minTotal) reason = 'الكوبون يحتاج حد أدنى'
    else if (c.categoryId && !lines.some((l) => data.products.find((p) => p.id === l.productId)?.categoryId === c.categoryId))
      reason = 'مفيش أصناف من تصنيف الكوبون'
    if (reason) {
      setAppliedCoupon('')
      setDiscountType(null)
      setDiscountValue(0)
      setCouponErr(tx('الكوبون اتشال — ') + tx(reason))
      toast.push(tx('الكوبون اتشال — ') + tx(reason), 'err')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, appliedCoupon, lines.length])

  const hold = () => {
    if (!lines.length) return
    checkout({
      lines,
      orderType,
      tableId: tableId || undefined,
      customerId: customerId || undefined,
      discountType,
      discountValue,
      couponCode: appliedCoupon || undefined,
      tip,
      payments: [],
      status: 'held',
      // T8: إعادة تعليق نفس الطلب بتحافظ على رقمه
      resumeId: resumeId || undefined
    })
    reset()
    toast.push(tx('تم تعليق الطلب — تقدر ترجع له من «المعلّقة»'))
  }

  const resume = (sale: Sale) => {
    setLines(sale.lines)
    setOrderType(sale.orderType)
    setCustomerId(sale.customerId || '')
    setTableId(sale.tableId || '')
    setDiscountType(sale.discountType)
    setDiscountValue(sale.discountValue)
    setTip(sale.tip)
    // T8: مابنمسحش الفاتورة المعلّقة — بنكمل عليها بنفس رقمها
    setResumeId(sale.id)
    setHeldOpen(false)
  }

  // T8: الدفع مرة واحدة — ضغطة مزدوجة مابتعملش فاتورتين ولا بتفضّي السلة من غير فاتورة
  const paying = useRef(false)
  const doCheckout = async () => {
    if (!lines.length) {
      setPayErr(tx('السلة فاضية — ضيف صنف الأول'))
      return
    }
    if (paying.current) {
      // ضغطة تانية والبيعة الأولى شغالة: بنقولها، مش بنسكت
      setPayErr(tx('البيعة الأولى لسه بتتحفظ — استنى ثانية'))
      return
    }
    // a part payment is a real sale: the invoice closes as «مدفوعة جزئيًا» with the rest showing on it
    const partial = remaining > 0.01
    // 463: خصم 100% = فاتورة صفر مدفوعة — مش خطأ
    if (paid <= 0 && total > 0.005) {
      console.error('[pos] reject: NO_PAYMENT', { total, paid })
      setPayErr(tx('سجّل المبلغ المدفوع الأول'))
      toast.push(tx('سجّل المبلغ المدفوع الأول'), 'err')
      return
    }
    // 414: الحارس بيفضل مقفول لحد ما تفتح شاشة دفع تانية — الضغط المتتابع
    // على «تأكيد الدفع» كان بيدخل checkout كذا مرة ويحرق أرقام فواتير.
    paying.current = true
    // 441: الكوبون بياخد «حجز استخدام» على السيرفر قبل ما الفاتورة تتكتب —
    // تبويبين على نفس الحد مابيعدّوش، والعدّاد ماينزلش
    if (appliedCoupon && business) {
      const claim = await claimCoupon(business.accountNumber, appliedCoupon, customerId || undefined)
      if (!claim.ok) {
        console.error('[pos] reject: COUPON', claim)
        paying.current = false
        const why =
          claim.reason === 'exhausted'
            ? tx('الكوبون خلص — الحد الأقصى') + ' ' + (claim.max ?? '') + ' ' + tx('استخدام')
            : claim.reason === 'used-by-customer'
              ? tx('العميل ده استخدم الكوبون قبل كده')
              : claim.reason === 'needs-customer'
                ? tx('الكوبون محتاج عميل')
                : tx('الكوبون مش متاح دلوقتي')
        toast.push(why, 'err')
        setAppliedCoupon('')
        setDiscountType(null)
        setDiscountValue(0)
        return
      }
    }
    // 505: مفيش وردية مفتوحة = مفيش بيع. قبل كده الضغط على «تأكيد الدفع» كان
    // بيفشل في السكوت (أو بيفتح نافذة الوردية من غير سبب مكتوب).
    if (!currentShift()) {
      paying.current = false
      const msg = tx('مفيش وردية مفتوحة — افتح وردية الأول عشان تقدر تقبض.')
      setPayErr(msg)
      toast.push(msg, 'err')
      setShiftModal('open')
      return
    }
    let sale: Sale
    // 448: الرقم بيتخصّص ذرّيًا قبل الحفظ — تبويبين بيفتحوا نفس اللحظة كانوا
    // بيطبعوا نفس الرقم على إيصالين، والداتا بعدين تتصحح والورق يفضل غلط
    let numberOverride: number | undefined
    try {
      // 474: تخصيص الرقم بيفتح معاملة IndexedDB — لو علّق لأي سبب، الزرار كان
      // يفضل «مضغوط» بلا نهاية ولا بيعة ولا رسالة. مهلة صريحة وبعدها نكمّل بالعدّاد المحلي.
      numberOverride = await Promise.race([
        claimSaleNumber(),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2500))
      ])
    } catch (e) {
      console.error('[pos] claimSaleNumber failed:', e)
      numberOverride = undefined
    }
    try {
      sale = checkout({
        numberOverride,
        lines,
        orderType,
        tableId: tableId || undefined,
        customerId: customerId || undefined,
        discountType,
        discountValue,
        discountApprovedBy: discApprovedBy || undefined,
        discountReason: discReason.trim() || undefined,
        couponCode: appliedCoupon || undefined,
        tip,
        payments: effectivePayments,
        status: partial ? 'partial' : 'paid',
        resumeId: resumeId || undefined
      })
    } catch (e) {
      paying.current = false
      // 500: البيعة ماحصلتش — الرقم يرجع للبلوك
      if (numberOverride) releaseSaleNumber(numberOverride)
      // رسالة صريحة تحت الكاشير بدل شاشة بيضاء — السلة تفضل زي ما هي
      const msg = (e as Error)?.message || tx('مش قادر أكمّل البيع')
      console.error('[pos] checkout failed:', e)
      setPayErr(msg)
      toast.push(msg, 'err')
      // 469: البيعة اتوقفت عشان مفيش وردية — نفتح نافذة الوردية على طول،
      // والسلة بتفضل زي ما هي فالكاشير مايخسرش الأوردر.
      if (msg.includes('وردية')) setShiftModal('open')
      return
    }
    // 451: الإيصال مش بيتطبع غير لما الفاتورة تتأكد على القرص — رقم من غير صف
    // معناه عميل دفع وإيصال مش موجود في السجل
    const saved = await confirmSaved(sale.id)
    if (!saved) {
      console.error('[pos] reject: NOT_SAVED', { id: sale.id, number: sale.number })
      if (numberOverride) releaseSaleNumber(numberOverride)
      paying.current = false
      setPayErr(tx('الفاتورة ماحفظتش — مفيش إيصال. جرّب تبيع تاني'))
      toast.push(tx('الفاتورة ماحفظتش — مفيش إيصال. جرّب تبيع تاني'), 'err')
      return
    }
    setPayOpen(false)
    setReceipt(sale)
    console.info('[pos] sale ok', { id: sale.id, number: sale.number, total: sale.total })
    reset()
    // 474 (P0): الحارس ده كان بيفضل مقفول بعد **أول بيعة ناجحة**، فكل بيعة بعدها
    // كانت ترجع من غير ما تعمل حاجة ولا تقول سبب — «البيعة مش بتكتمل، ومفيش رسالة».
    paying.current = false
    setPayErr('')
    toast.push(tx('تم البيع') + '— ' + tx('فاتورة') + '#' + saleNoLabel(sale.number))
  }

  /** تقسيم بالتساوي: كل جزء بنصيبه، وآخر جزء بياخد الباقي بالقرش */
  const splitEqual = (n: number) => {
    if (!(n >= 2)) return
    const base = Math.floor((total / n) * 100) / 100
    const rows = Array.from({ length: n }, (_, i) => ({
      method: 'cash' as PaymentMethod,
      amount: String(i === n - 1 ? Math.round((total - base * (n - 1)) * 100) / 100 : base)
    }))
    setSplitRows(rows)
    setSplitOpen(true)
  }

  /** تقسيم بمبلغ حر: بنبدأ بسطر فاضي ونكمّل */
  const splitFree = () => {
    setSplitRows([{ method: 'cash', amount: '' }])
    setSplitOpen(true)
  }

  /** التقسيم خطة مش دفع: بنتأكد إن المجموع = الإجمالي، وكل جزء بيتحصّل لوحده بطريقته */
  const checkSplit = () => {
    const rows = splitRows
      .map((r) => ({ method: r.method, amount: Math.round((Number(r.amount) || 0) * 100) / 100 }))
      .filter((r) => r.amount > 0)
    const sumRows = Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100
    if (!rows.length) return toast.push(tx('ضيف جزء واحد على الأقل'), 'err')
    if (Math.abs(sumRows - total) > 0.01)
      return toast.push(`${tx('مجموع الأجزاء لازم يساوي الإجمالي')} — ${money(sumRows, cur)} / ${money(total, cur)}`, 'err')
    toast.push(`${tx('التقسيم جاهز — حصّل كل جزء بطريقته')}`)
  }

  /** تحصيل جزء واحد: بيتسجل في الدفعات بس لما الكاشير يضغط */
  const collectPart = (i: number) => {
    const r = splitRows[i]
    if (!r || r.paid) return
    const wanted = Math.round((Number(r.amount) || 0) * 100) / 100
    if (wanted <= 0) return
    if (remaining <= 0.01) return toast.push(tx('الفاتورة اتحصّلت بالكامل — مفيش متبقي'), 'err')
    setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, paid: true } : x)))
    // the cap lives inside the updater: two fast taps would both read the same
    // stale total and collect the bill twice
    setPayments((p) => {
      const left = Math.round((total - sum(p.map((x) => x.amount))) * 100) / 100
      if (left <= 0.01) return p
      return [...p, { method: r.method, amount: Math.min(wanted, left) }]
    })
  }

  const addPayment = (method: PaymentMethod) => {
    const amount = cashInput ? Number(cashInput) : Math.max(0, remaining)
    if (!(amount > 0)) {
      if (cashInput) toast.push(tx('المبلغ لازم يكون أكبر من صفر'), 'err')
      return
    }
    // النقاط ليها قيمة وسقف: ممنوع دفع أكتر من الرصيد أو أكتر من نسبة الفاتورة
    if (method === 'points') {
      const cfg = loyaltyOf(business)
      const cust = customers.find((c: any) => c.id === customerId)
      if (!cust) {
        toast.push(tx('اختار العميل الأول — النقاط بتتخصم من رصيده'), 'err')
        return
      }
      const cap = maxRedeemAmount({ points: Number((cust as { points?: number }).points) || 0 }, total, cfg)
      if (cap <= 0) {
        toast.push(tx('مفيش رصيد نقاط كافي للعميل ده'), 'err')
        return
      }
      if (amount > cap + 0.009) {
        toast.push(tx('أقصى مبلغ يتدفع بالنقاط') + ': ' + money(cap, cur), 'err')
        return
      }
    }
    setPayments((p) => [...p, { method, amount }])
    setCashInput('')
  }

  const heldSales = data.sales.filter((s) => s.businessId === business?.id && s.status === 'held' && s.id !== resumeId)
  const selectedCustomer = customers.find((c: any) => c.id === customerId)
  const filteredCustomers = customers.filter((c: any) => !searchCust || c.name.includes(searchCust) || (c.phone || '').includes(searchCust))

  const shift = currentShift()
  // 352c: كل فواتير الوردية — مش «paid» بس. وردية كل فواتيرها اترجعت كانت
  // بتطلع «0 فاتورة» و«10 مرتجعات»، وده تناقض.
  const shiftSales = shift ? data.sales.filter((x) => x.shiftId === shift.id && x.status !== 'held' && x.status !== 'void') : []
  /** Change handed back to the customer never stays in the drawer. */
  const changeOf = (sale: Sale) => {
    const paidAll = sum(sale.payments.map((p) => p.amount))
    return Math.max(0, Math.round((paidAll - sale.total) * 100) / 100)
  }
  // only the cash part of a split payment belongs in the drawer — net of change
  const cashPart = (sale: Sale) => {
    const cash = sum(sale.payments.filter((p) => p.method === 'cash').map((p) => p.amount))
    return Math.round((cash - Math.min(cash, changeOf(sale))) * 100) / 100
  }
  const shiftCashSales = sum(shiftSales.map(cashPart))
  // refunds paid back in cash take money out of the drawer
  // 352: الاسترجاع الجزئي كمان بيطلع فلوس من الدرج — بالمبلغ المرتجع مش بكامل الفاتورة
  const shiftRefunds = shift
    ? data.sales.filter((x) => x.shiftId === shift.id && (x.status === 'refunded' || x.status === 'void' || (x.refundedAmount || 0) > 0))
    : []
  const shiftCashRefunds = sum(
    shiftRefunds.map((x) => Math.min(cashPart(x), Number(x.refundedAmount || x.total) || 0))
  )
  // 362: مصدر واحد للمتوقع — نفس الدالة اللي الحفظ بيستخدمها
  const shiftExpected = shift ? expectedCashOf(shift, data.sales) : 0

  // Keyboard shortcuts: F2 pay, F4 hold, Esc close, / search
  useEffect(() => {
    const onKey = async (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      // خانة بحث الكاشير مش "كتابة": السكانر بيكتب فيها وبيبعت Enter، فلازم
      // Enter يتعامل زي ما لو الكاشير دوسه على الشاشة
      const inSearch = (document.activeElement as HTMLElement | null)?.id === 'pos-search'
      if (e.key === 'F2') {
        e.preventDefault()
        if (lines.length) { paying.current = false; setPayments([]); setCashInput(String(Math.max(0, Math.round((total - tip) * 100) / 100))); setPayOpen(true) }
      } else if (e.key === 'F4') {
        e.preventDefault()
        if (lines.length) hold()
      } else if (e.key === 'Enter' && (!typing || inSearch) && !payOpen) {
        try {
        // باركود الميزان بالسعر (`22` + PLU + سعر): الوزن = السعر ÷ سعر الكيلو
        const pricedHit = scaleBarcodeCandidates(q, scaleDecimals).find((h) => h.kind === 'price')
        if (pricedHit && pricedHit.kind === 'price') {
          const allP = rows<Product>('products').filter((p) => p.active)
          const numP = (v?: string) => String(v || '').replace(/\D/g, '').replace(/^0+/, '')
          const byPlu = allP.find((p) => !!numP(p.plu) && numP(p.plu) === numP(pricedHit.plu))
          const kg = byPlu ? kgFromPrice(pricedHit.price, priceAt(byPlu, branch?.id)) : 0
          if (byPlu && kg > 0) {
            e.preventDefault()
            addWeightLine(byPlu, kg)
            // 537: الكاشير لازم يشوف إيه اللي اتقرأ — الباركود، السعر، الوزن، وسعر الكيلو
            toast.push(
              `${tx('باركود سعر')}: ${money(pricedHit.price, cur)} → ${weightLabel(kg)} (${tx('سعر الكيلو')} ${money(priceAt(byPlu, branch?.id), cur)})`
            )
            return
          }
        }
        // باركود الميزان: بنجرّب كل تفسيرات الصيغة ونطابق PLU مع الأصناف
        const candidates = weightBarcodeCandidates(q)
        if (candidates.length) {
          const all = rows<Product>('products').filter((p) => p.active)
          // PLU بيتقارن كرقم: 00123 = 123 = "00123 " — الكاشير والملف مش دايمًا بنفس التنسيق
          const num = (v?: string) => String(v || '').replace(/\D/g, '').replace(/^0+/, '')
          const digits = q.replace(/\D/g, '')
          // 1) تطابق PLU بالظبط — الوزن بياخده من التفسير اللي طابق
          for (const c of candidates) {
            const byPlu = all.find((p) => !!num(c.plu) && (num(p.plu) === num(c.plu) || num(p.barcode) === num(c.plu)))
            if (byPlu) {
              e.preventDefault()
              addWeightLine(byPlu, c.kg)
              return
            }
          }
          // 2) مفيش تطابق: PLU الصنف ظاهر جوّه الباركود → الوزن هو الخمس أرقام اللي بعده
          for (const p of all) {
            const plu = num(p.plu)
            if (!plu) continue
            const at = digits.indexOf(plu.padStart(5, '0'))
            if (at < 0) continue
            const grams = Number(digits.slice(at + 5, at + 10))
            if (!Number.isFinite(grams) || grams <= 0) continue
            e.preventDefault()
            addWeightLine(p, Math.round(grams) / 1000)
            return
          }
          toast.push(`${tx('باركود وزن لصنف مش موجود')} — PLU ${candidates[candidates.length - 1].plu}`, 'err')
        }
        // a barcode scanner sends the digits then Enter: add the match straight away
        const hit = visible.length === 1 ? visible[0] : q ? products[0] : null
        if (q && hit) {
          e.preventDefault()
          openProduct(hit)
          setQ('')
          return
        }
        if (lines.length) {
          e.preventDefault()
          setPayments([])
          setCashInput(String(Math.max(0, Math.round((total - tip) * 100) / 100)))
          paying.current = false
          setPayErr('')
          setPayOpen(true)
        }
        } catch (err) {
          // شاشة الكاشير ممنوع تقع بسبب باركود — بنقول للمستخدم ويكمّل شغل عادي
          console.error('barcode path failed:', err)
          toast.push(tx('باركود غير معروف — جرّب تاني أو دوّر على الصنف بالاسم'), 'err')
        }
      } else if (e.key === 'Escape') {
        if (payOpen) {
          setPayOpen(false)
        } else if (lines.length && !typing) {
          if (await safeConfirm(tx('تفريغ السلة؟'))) {
            setLines([])
          }
        }
      } else if (e.key === '/' && !typing) {
        e.preventDefault()
        document.getElementById('pos-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!business) return null

  // الصلاحية على الفرع المختار: كاشير فرع مش من حقه يفتح كاشير فرع تاني
  if (!can('pos', branch?.id)) return <NoAccess what={'الكاشير محتاج صلاحية الكاشير على الفرع ده.'} />
  return (
    <div className="grid lg:grid-cols-[1fr_380px] gap-3 max-w-[1500px]">
      {/* catalog */}
      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[20px] font-black">{tx('ملك')}</h1>
          <div className="flex items-center gap-2">
            {branch && <span className="text-[12px] text-slate-400 hidden sm:inline">{branch.name}</span>}
            {can('products') && (
              <>
                <button className="btn-soft py-1.5 px-2.5 text-[11.5px]" onClick={() => setQuickOpen(true)}>
                  <Icon name="plus" size={14} /> {tx('صنف')}
                </button>
                <Link href="/products" className="btn-soft py-1.5 px-2.5 text-[11.5px] hidden sm:inline-flex">
                  <Icon name="box" size={14} /> {tx('إدارة الأصناف')}
                </Link>
              </>
            )}
            {can('tables') && (
              <Link href="/tables" className="btn-soft py-1.5 px-2.5 text-[11.5px]">
                <Icon name="table" size={14} /> {tx('الطاولات')}
              </Link>
            )}
            <button
              className="btn-soft py-1.5 px-2.5 text-[11.5px]"
              aria-label={tx('وضع العرض')} title={tx('وضع العرض')}
              onClick={async () => {
                if (typeof document === 'undefined') return
                if (document.fullscreenElement) document.exitFullscreen?.()
                else document.documentElement.requestFullscreen?.().catch(() => undefined)
              }}
            >
              <Icon name="gear" size={14} />
            </button>
          </div>
        </div>

        {(() => {
          const counts = new Map<string, number>()
          data.sales
            .filter((x) => x.businessId === business?.id && x.status === 'paid')
            .slice(-120)
            .forEach((x) => x.lines.forEach((l) => counts.set(l.productId, (counts.get(l.productId) || 0) + l.qty)))
          const top = Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([id]) => data.products.find((p) => p.id === id))
            .filter(Boolean) as typeof data.products
          if (!top.length) return null
          return (
            <Card className="card-pad">
              <div className="text-[12px] font-bold text-slate-300 mb-1.5">{tx('الأكثر مبيعًا — ضغطة تضيفه')}</div>
              <div className="flex flex-wrap gap-1.5">
                {top.map((p) => (
                  <button
                    key={p.id}
                    className="chip"
                    onClick={() => openProduct(p)}
                  >
                    {productEmoji(p.name)} {p.name} · {money(priceOf({ id: p.id, price: priceAt(p, branch?.id) }, 1), cur)}
                  </button>
                ))}
              </div>
            </Card>
          )
        })()}

        <Card className="card-pad flex flex-wrap items-center gap-2">
          {(() => {
            // 444: «آخر فاتورة» لازم تكون آخر فاتورة على **الفرع المختار** — ترتيب بالوقت مش بالرقم
            const last = data.sales
              .filter((x) => x.businessId === business?.id && x.status === 'paid' && inBranch(branch?.id, x.branchId))
              .slice()
              .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0]
            if (!last) return null
            return (
              <button
                className="btn-dark"
                title={tx('إعادة طباعة آخر فاتورة')}
                onClick={async () => {
                  setReceipt(last)
                  setTimeout(() => window.print(), 450)
                }}
              >
                <Icon name="printer" size={15} /> {tx('آخر فاتورة')} #{last.number}
              </button>
            )
          })()}
          {shift ? (
            <>
              <Badge tone="mint">{tx('وردية مفتوحة')}</Badge>
              <span className="text-[12px] text-slate-300">{tx('بداية:')} <b>{money(shift.openingCash, cur)}</b></span>
              <span className="text-[12px] text-slate-300">
                {tx('صافي مبيعات الوردية:')} <b>{money(salesMetrics(shiftSales || []).net ?? 0, cur)}</b>
                {(salesMetrics(shiftSales || []).tips ?? 0) > 0 && (
                  <span className="text-gold-200"> · {tx('تيبس')} <b>{money(salesMetrics(shiftSales || []).tips ?? 0, cur)}</b></span>
                )}
              </span>
              <span className="text-[12px] text-slate-300">{tx('المتوقع في الدرج:')} <b className={shiftExpected < 0 ? 'text-coral' : 'text-gold-200'}>{money(shiftExpected, cur)}</b></span>
              {/* 350: الدرج بالسالب مستحيل فيزيائيًا — لازم تحذير مش رقم ساكت */}
              {shiftExpected < 0 && (
                <span className="text-[11.5px] text-coral font-bold">
                  {tx('الدرج بالسالب — راجع المصروف من الدرج والفكة؛ المفروض الدرج مايقلش عن صفر.')}
                </span>
              )}
              <div className="ms-auto flex flex-wrap gap-1.5">
                <button className="btn-dark" onClick={() => setShiftReport(true)}>
                  <Icon name="file" size={15} /> {tx('تقرير الوردية')}
                </button>
                {(() => {
                  // 470: نفس حارس /shifts — الكاشير ميقفلش وردية مش بتاعته، والزرار نفسه ميتفعّلش
                  const sh = currentShift()
                  const mineShift = !sh?.staffId || sh.staffId === user?.id || !!user?.isPlatformOwner || user?.role === 'owner' || user?.role === 'manager'
                  if (!mineShift)
                    return (
                      <span className="text-[11.5px] text-amber-300 self-center px-2">
                        {tx('الوردية دي مفتوحة على اسم')} {sh?.staffName || sh?.staffId} — {tx('مالهاش تقفيل من حسابك')}
                      </span>
                    )
                  return (
                    <button className="btn-dark" onClick={async () => { setShiftCash(''); setShiftModal('close') }}>
                      <Icon name="cash" size={16} /> {tx('تقفيل الوردية')}
                    </button>
                  )
                })()}
              </div>
            </>
          ) : (
            <>
              <Badge tone="gold">{tx('مفيش وردية مفتوحة')}</Badge>
              <span className="text-[12px] text-slate-400">{tx('افتح وردية عشان تتسجل مبيعاتك في تقفيل الصندوق')}</span>
              <button className="btn-gold ms-auto" onClick={async () => { setShiftCash(''); setShiftModal('open') }}>
                <Icon name="plus" size={16} /> {tx('فتح وردية')}
              </button>
            </>
          )}
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input id="pos-search" className="input ps-9" placeholder={tx('ابحث بالاسم أو الباركود…')} value={q} onChange={(e) => setQ(e.target.value)} />
            {barcodeHint ? (
              <div className={`mt-1 text-[11px] font-bold ${barcodeHint.ok ? 'text-mint' : 'text-coral'}`}>
                {barcodeHint.ok
                  ? barcodeHint.price !== undefined
                    ? `${tx('باركود ميزان (سعر)')}: ${barcodeHint.name} · ${money(barcodeHint.price, cur)} → ${weightLabel(barcodeHint.kg)} — ${tx('دوس Enter')}`
                    : `${tx('باركود ميزان')}: ${barcodeHint.name} · ${weightLabel(barcodeHint.kg)} — ${tx('دوس Enter')}`
                  : `${tx('باركود وزن لصنف مش موجود')} — PLU ${barcodeHint.plu}`}
                <div className="mt-0.5 text-[10px] font-normal text-slate-400">
                  {tx('متحقق بالمحاكاة — محتاج ميزان حقيقي للتأكيد')}
                </div>
              </div>
            ) : null}
          </div>
          <button className="btn-dark" onClick={() => setHeldOpen(true)}>
            <Icon name="clock" size={16} /> {tx('المعلّقة')} {heldSales.length > 0 && <span className="badge bg-gold-400/20 text-gold-200">{heldSales.length}</span>}
          </button>
          {!online && <Badge tone="gold">{tx('أوفلاين ·')} {pendingCount} {tx('في الانتظار')}</Badge>}
        </div>

        <CategoryBar categories={categories as never} value={cat} onChange={setCat} />

        {visible.length === 0 ? (
          <Card className="card-pad">
            <Empty text={tx('مفيش أصناف مطابقة')} icon="box" />
          </Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {visible.map((p: Product) => {
              const out = p.trackStock && p.stock <= 0
              return (
                <button
                  key={p.id}
                  onClick={() => !out && openProduct(p)}
                  className={`text-start rounded-2xl border bg-gradient-to-b p-3 h-[104px] flex flex-col justify-between transition hover:border-gold-400/40 active:scale-[.99] ${
                    out ? 'opacity-40 border-white/10 from-ink-800 to-ink-850' : COLOR_TILE[p.color || '#f59e0b'] || 'from-ink-800 to-ink-850 border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="text-[13px] font-extrabold leading-snug line-clamp-2">{p.name}</div>
                    <span className="text-[18px] leading-none opacity-90">{productEmoji(p.name)}</span>
                  </div>
                  <div className="flex items-end justify-between w-full">
                    <span className="text-[12.5px] font-bold text-gold-200">
                      {money(priceOf({ id: p.id, price: p.price }, 1), cur)}
                      {p.soldByWeight ? <span className="text-[10px] font-bold text-slate-300"> / {tx('كجم')}</span> : null}
                    </span>
                    {p.trackStock && <span className={`text-[10.5px] ${p.stock <= p.lowStock ? 'text-coral' : 'text-slate-400'}`}>{p.stock}</span>}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* mobile: the cart opens as a bottom sheet so selling doesn't need a long scroll */}
      <button
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-gold-400 text-black font-black text-[13.5px] py-3 px-4 flex items-center justify-between"
        onClick={() => setCartOpen(true)}
      >
        <span>
          {tx('السلة')} ({lines.length})
        </span>
        <span>{money(total, cur)}</span>
      </button>

      {/* cart */}
      <Card
        className={`lg:sticky lg:top-[72px] h-fit flex flex-col max-h-[calc(100vh-90px)] ${
          cartOpen ? 'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:max-h-[80vh] max-lg:rounded-b-none max-lg:overflow-y-auto' : 'max-lg:hidden'
        }`}
      >
        <div className="p-3 border-b border-white/10 space-y-2">
          <button className="lg:hidden btn-dark w-full justify-center" onClick={() => setCartOpen(false)}>
            {tx('إغلاق السلة')}
          </button>
          <div className="seg">
            {ORDER_TYPES.map((t) => (
              <button key={t.key} className={`seg-btn ${orderType === t.key ? 'seg-btn-on' : ''}`} onClick={() => setOrderType(t.key)}>
                {tx(t.label)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {tables.length > 0 && orderType === 'dine-in' && (
              <select className="input input-sm" value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">{tx('اختر طاولة')}</option>
                {tables.map((t: any) => (
                  <option key={t.id} value={t.id} disabled={t.status === 'occupied' && t.saleId !== undefined}>
                    {t.name} {t.status === 'occupied' ? '(مشغولة)' : ''}
                  </option>
                ))}
              </select>
            )}
            <select className="input input-sm" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">{tx('عميل نقدي')}</option>
              {filteredCustomers.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `— ${c.phone}` : ''}
                </option>
              ))}
            </select>
            <button
              className="btn-soft px-2 py-1.5 text-[11.5px] shrink-0"
              title={tx('عميل جديد')}
              onClick={async () => {
                const name = await safePrompt(tx('اسم العميل الجديد'))
                if (!name || !name.trim() || !business) return
                const phone = (await safePrompt(tx('رقم التليفون (اختياري)'))) || ''
                const id = uid('c')
                insert('customers', {
                  id, businessId: business.id, name: name.trim(), phone: phone.trim() || undefined,
                  points: 0, balance: 0, visits: 0, totalSpent: 0, createdAt: new Date().toISOString()
                })
                setCustomerId(id)
                toast.push(tx('تم إضافة العميل ✓'))
              }}
            >
              <Icon name="plus" size={14} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-[120px]">
          {lines.length === 0 ? (
            <Empty text={tx('السلة فاضية — اختر أصناف من اليمين')} icon="cart" />
          ) : (
            lines.map((l) => (
              <div key={l.id} className="p-2 rounded-xl bg-ink-800/70 border border-white/5">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-bold truncate">{l.name}</div>
                    {l.mods.length > 0 && <div className="text-[10.5px] text-slate-400 truncate">+ {l.mods.map((m) => m.name).join('، ')}</div>}
                    {l.note && <div className="text-[10.5px] text-gold-300 truncate">📝 {l.note}</div>}
                    {l.manual && (
                      <div className="text-[10.5px] text-amber-300 truncate">
                        ✎ {tx('سعر يدوي')} · {money(l.price, cur)}
                      </div>
                    )}
                  </div>
                  <div className="text-[12px] font-bold text-gold-200">{money((l.price + sum(l.mods.map((m) => m.price))) * l.qty, cur)}</div>
                </div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <button className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 grid place-items-center" onClick={() => changeQty(l.id, -1)}>
                    <Icon name="minus" size={13} />
                  </button>
                  <span className={`text-[12px] font-bold text-center ${l.soldByWeight ? 'min-w-14' : 'w-6'}`}>{l.soldByWeight ? weightLabel(l.qty) : l.qty}</span>
                  <button className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 grid place-items-center" onClick={() => changeQty(l.id, 1)}>
                    <Icon name="plus" size={13} />
                  </button>
                  {can('discounts') && (
                    <button
                      className="ms-auto text-[11px] text-slate-400 hover:text-amber-300"
                      onClick={async () => {
                        setPriceFor(l.id)
                        setPriceText(String(l.price))
                      }}
                    >
                      {tx('السعر')}
                    </button>
                  )}
                  <button
                    className={`${can('discounts') ? '' : 'ms-auto '}text-[11px] text-slate-400 hover:text-gold-200`}
                    onClick={async () => {
                      setNoteFor(l.id)
                      setNoteText(l.note || '')
                    }}
                  >
                    {tx('ملاحظة')}
                  </button>
                  <button className="text-slate-500 hover:text-coral" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="border-t border-white/10 p-3 space-y-2">
          {can('discounts') && (
            <div className="space-y-1">
            <div className="flex gap-1.5">
              <input
                className={`input input-sm flex-1 ${couponErr ? 'border-coral/60' : ''}`}
                placeholder={tx('كود خصم أو كوبون')}
                value={coupon}
                onChange={(e) => {
                  setCoupon(e.target.value.toUpperCase())
                  setCouponErr('')
                }}
              />
              <button className="btn-soft btn-sm px-3" onClick={applyCoupon} type="button">
                {tx('تطبيق كود الخصم')}
              </button>
              {/* 463: أزرار سريعة + خصم مخصص (نسبة أو مبلغ) */}
              {[5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  className={`px-3 py-2 rounded-xl border text-[12px] font-bold ${
                    discountType === 'percent' && discountValue === pct
                      ? 'bg-gold-400/20 border-gold-400/50 text-gold-100'
                      : 'bg-ink-800/70 border-white/10'
                  }`}
                  onClick={() => {
                    const on = discountType === 'percent' && discountValue === pct
                    setDiscountType(on ? 'none' : 'percent')
                    setDiscountValue(on ? 0 : pct)
                  }}
                  type="button"
                  title={tx('خصم') + ' ' + pct + '%'}
                >
                  {pct}%
                </button>
              ))}
              <button
                className="px-3 py-2 rounded-xl border text-[12px] font-bold bg-ink-800/70 border-white/10"
                onClick={() => {
                  setDiscOpen(true)
                  setDiscType(discountType === 'fixed' ? 'fixed' : 'percent')
                  setDiscVal(String(discountValue || ''))
                  setDiscReason('')
                  setDiscPin('')
                  setDiscErr('')
                }}
                type="button"
                title={tx('خصم مخصص')}
              >
                {tx('خصم مخصص')}
              </button>
            </div>
            {couponErr ? <div className="text-[11.5px] font-bold text-coral">{couponErr}</div> : null}
            </div>
          )}
          <div className="flex items-center justify-between text-[12px] text-slate-400">
            <span>{tx('المجموع')}</span>
            <span>{money(subtotal, cur)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-[12px] text-coral">
              <span className="flex items-center gap-1.5">
                {tx('خصم')}
                <button
                  className="chip"
                  onClick={async () => {
                    setDiscountType('none')
                    setDiscountValue(0)
                  }}
                  title={tx('شيل الخصم')}
                  aria-label={tx('شيل الخصم')}
                >
                  <Icon name="x" size={11} /> {tx('شيل الخصم')}
                </button>
              </span>
              <span>-{money(discountAmount, cur)}</span>
            </div>
          )}
          {tax > 0 && (
            <div className="flex items-center justify-between text-[12px] text-slate-400">
              <span>
                {tx('ضريبة')} {business.taxRate}% {totals.inclusive ? '(' + tx('مضمّنة في السعر') + ')' : ''}
              </span>
              <span>{money(tax, cur)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-[15px] font-extrabold">
            <span>{tx('الإجمالي')}</span>
            <span className="text-gold-200">{money(total, cur)}</span>
          </div>
          <div className="flex gap-2">
            <button
              className="btn-dark flex-1"
              disabled={!lines.length}
              title={tx('تراجع عن آخر صنف')}
              onClick={async () => {
                const last = lines[lines.length - 1]
                if (!last) return
                changeQty(last.id, -1)
                // the discount belongs to the cart it was set on: an empty cart drops it
                if (lines.length <= 1) {
                  setDiscountType('none')
                  setDiscountValue(0)
                }
                toast.push(tx('اتشال') + ' ' + last.name)
              }}
            >
              <Icon name="refresh" size={15} /> {tx('تراجع')}
            </button>
            <button className="btn-dark flex-1" onClick={hold} disabled={!lines.length}>
              {tx('تعليق')}
            </button>
            <button
              className="btn-gold flex-[2]"
              disabled={!lines.length}
              onClick={async () => {
                setPayments([])
                setCashInput(String(Math.max(0, Math.round((total - tip) * 100) / 100)))
                paying.current = false
                setPayOpen(true)
              }}
            >
              <Icon name="cash" size={17} /> {tx('الدفع')} {money(total, cur)}
            </button>
          </div>
          <div className="hidden lg:flex items-center justify-center gap-3 text-[10.5px] text-slate-500">
            <span>F2 {tx('دفع')}</span><span>·</span><span>Enter {tx('دفع')}</span><span>·</span><span>F4 {tx('تعليق')}</span><span>·</span><span>Esc {tx('إغلاق')}</span><span>·</span><span>/ {tx('بحث')}</span>
          </div>
        </div>
      </Card>

      {/* weight picker: a kilo item needs its weight before it goes in the cart */}
      <Modal
        open={!!weightFor}
        onClose={() => setWeightFor(null)}
        title={weightFor ? `${weightFor.name} — ${money(priceOf({ id: weightFor.id, price: priceAt(weightFor, branch?.id) }, 1), cur)} / ${tx('كجم')}` : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setWeightFor(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              disabled={Number(weightKg) <= 0}
              onClick={async () => {
                const p = weightFor
                const kg = Math.round((Number(weightKg) || 0) * 1000) / 1000
                if (!p || kg <= 0) return toast.push(tx('اكتب وزن أكبر من صفر'), 'err')
                setWeightFor(null)
                addWeightLine(p, kg)
              }}
            >
              {tx('إضافة للسلة')}
            </button>
          </>
        }
      >
        {weightFor ? (
          <div className="space-y-2">
            <div className="text-[12.5px] text-slate-400">{tx('اكتب الوزن بالكيلو — أو امسح باركود الميزان في شاشة البيع.')}</div>
            <div className="flex items-center gap-2">
              <input
                className="input text-center text-[20px] font-black"
                dir="ltr"
                inputMode="decimal"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value.replace(/[^0-9.-]/g, ''))}
              />
              <span className="text-[13px] font-bold text-slate-400">{tx('كجم')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[0.25, 0.5, 1, 2, 5].map((v) => (
                <button key={v} className="chip" onClick={() => setWeightKg(String(v))}>
                  {v} {tx('كجم')}
                </button>
              ))}
            </div>
            {Number(weightKg) <= 0 ? (
              <div className="text-[11.5px] text-coral font-bold">{tx('الوزن لازم يكون أكبر من صفر')}</div>
            ) : null}
            <div className="rounded-xl bg-gold-400/10 border border-gold-400/25 px-3 py-2 text-[13px] font-bold text-gold-200 flex items-center justify-between">
              <span>{tx('الإجمالي')}</span>
              <span>{Number(weightKg) > 0 ? money(Math.round(Number(weightKg) * priceAt(weightFor, branch?.id) * 100) / 100, cur) : '—'}</span>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* variant picker */}
      <Modal
        open={!!variantFor}
        onClose={() => setVariantFor(null)}
        title={variantFor ? `${variantFor.name} — ${tx('اختار المتغير')}` : ''}
        footer={
          <button className="btn-dark" onClick={() => setVariantFor(null)}>
            {tx('إلغاء')}
          </button>
        }
      >
        {variantFor && (
          <div className="space-y-1.5">
            {(variantFor.variants || []).map((v) => (
              <button
                key={v.id}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-white/10 bg-ink-800/60 hover:border-gold-400/40 text-[13px]"
                onClick={async () => {
                  const p = variantFor
                  setVariantFor(null)
                  setVariantPick(v)
                  continueWithVariant(p, v)
                }}
              >
                <span className="font-bold">{v.name || tx('بدون اسم')}</span>
                <span className="text-gold-200 font-extrabold">{money(priceOf({ id: variantFor.id, price: v.price }, 1), cur)}</span>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* modifiers */}
      <Modal
        open={!!modProduct}
        onClose={() => setModProduct(null)}
        title={modProduct ? `${modProduct.name} — ${money(priceOf({ id: modProduct.id, price: modProduct.price }, 1), cur)}` : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setModProduct(null)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={confirmMods}>
              {tx('إضافة للسلة')}
            </button>
          </>
        }
      >
        {modProduct && (
          <div className="space-y-4">
            {data.modifierGroups
              .filter((g) => (modProduct.modifierGroupIds || []).includes(g.id))
              .map((g) => (
                <div key={g.id}>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-[13px] font-bold">{g.name}</span>
                    {g.required ? <Badge tone="gold">{tx('مطلوب')}</Badge> : <Badge>{tx('اختياري')}</Badge>}
                  </div>
                  <div className="space-y-1">
                    {g.options.map((o) => {
                      const picked = (modSel[g.id] || []).includes(o.id)
                      return (
                        <button
                          key={o.id}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-[13px] ${
                            picked ? 'bg-gold-400/15 border-gold-400/40 text-gold-100' : 'bg-ink-800/60 border-white/10'
                          }`}
                          onClick={async () => {
                            setModSel((s) => {
                              const cur = s[g.id] || []
                              if (g.multiple) {
                                if (cur.includes(o.id)) return { ...s, [g.id]: cur.filter((x) => x !== o.id) }
                                if (g.maxSelect && cur.length >= g.maxSelect) return s
                                return { ...s, [g.id]: [...cur, o.id] }
                              }
                              return { ...s, [g.id]: [o.id] }
                            })
                          }}
                        >
                          <span>{o.name}</span>
                          <span className="text-slate-400">{o.price ? `+${money(o.price, cur)}` : 'مجانًا'}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}
      </Modal>

      {/* payment */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={tx('الدفع')}
        wide
        footer={
          <>
            {payErr ? (
              <div className="w-full mb-2 rounded-xl bg-coral/10 border border-coral/40 px-3 py-2 text-[12.5px] font-bold text-coral" role="alert">
                {payErr}
              </div>
            ) : null}
            <button className="btn-dark" onClick={() => setPayOpen(false)}>
              {tx('رجوع')}
            </button>
            <button
              className="btn-gold"
              onClick={doCheckout}
              disabled={(paid <= 0 && total > 0.005) || paying.current}
            >
              {remaining > 0.01 ? `${tx('تأكيد دفع جزئي')} · ${tx('المتبقي')} ${money(remaining, cur)}` : tx('تأكيد الدفع')}
            </button>
          </>
        }
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <div className="rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2.5 mb-3 space-y-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-slate-400">{totals.mode === 'none' ? tx('المجموع') : tx('قبل الضريبة')}</span>
                <span className="font-bold text-slate-200">{money(Math.round((total - tax - tip) * 100) / 100, cur)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    {tx('الخصم')}
                    <button
                      className="chip"
                      onClick={async () => {
                        setDiscountType('none')
                        setDiscountValue(0)
                      }}
                      title={tx('شيل الخصم')}
                      aria-label={tx('شيل الخصم')}
                    >
                      <Icon name="x" size={11} /> {tx('شيل الخصم')}
                    </button>
                  </span>
                  <span className="font-bold text-coral">- {money(totals.discount, cur)}</span>
                </div>
              )}
              {totals.mode !== 'none' && (
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-slate-400">
                    {tx('الضريبة')} {business?.taxRate || 0}% {totals.inclusive ? <span className="text-[10.5px] text-gold-300">({tx('مضمّنة')})</span> : null}
                  </span>
                  <span className="font-bold text-slate-200">{money(tax, cur)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-[13px] pt-1.5 border-t border-white/10">
                <span className="text-gold-200 font-bold">{tx('الإجمالي')}</span>
                <span className="font-black text-gold-200">{money(total, cur)}</span>
              </div>
            </div>
            <div className="mt-2 mb-1">
              <span className="label">{tx('بقشيش (اختياري)')} <span className="text-[10.5px] text-slate-500">({tx('النسبة على الصافي قبل الضريبة')})</span></span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[5, 10, 15].map((pct) => {
                  const base = Math.round((total - tax - tip) * 100) / 100
                  const value = Math.round(base * pct) / 100
                  return (
                    <button
                      key={pct}
                      className={`chip ${Math.abs(tip - value) < 0.01 && tip > 0 ? 'chip-on' : ''}`}
                      onClick={() => setTip(value)}
                    >
                      {pct}%
                    </button>
                  )
                })}
                <input
                  className={`input w-24 py-1 text-[12px] ${tipNeg ? 'border-coral/60' : ''}`}
                  inputMode="decimal"
                  value={tipNeg ? tipNeg : tip || ''}
                  onChange={(e) => {
                    const raw = e.target.value
                    const v = Number(raw)
                    if (raw.trim() !== '' && v < 0) {
                      setTipNeg(raw)
                      setTip(0)
                      return
                    }
                    setTipNeg('')
                    setTip(Math.max(0, v || 0))
                  }}
                  placeholder="0"
                />
                {tipNeg ? <span className="text-[11.5px] text-coral font-bold">{tx('الإكرامية لازم تكون أكبر من صفر')}</span> : null}
                {tip > 0 ? (
                  // 460: البقشيش بيزوّد الإجمالي — لازم يبان قبل التأكيد مش بعده
                  <span className="w-full text-[11.5px] text-amber-300 font-bold">
                    {tx('البقشيش بيزوّد الإجمالي')}: {money(Math.round((total - tip) * 100) / 100, cur)} ← {money(total, cur)} ·{' '}
                    {tx('ده مش المبلغ المدفوع')}
                  </span>
                ) : null}
                {tip > 0 && (
                  <button className="chip" onClick={() => setTip(0)}>
                    {tx('امسح')}
                  </button>
                )}
              </div>
            </div>
            <div className="text-[12px] text-slate-400">{tx('المطلوب')}</div>
            <div className="text-[40px] font-black text-gold-200 leading-none mb-1">{money(total, cur)}</div>
            <div className="flex items-center gap-2 text-[12px]">
              <span className="px-2 py-1 rounded-lg bg-ink-800/70 border border-white/10 text-slate-300">
                {tx('مدفوع')} <b className="text-slate-100">{money(paid, cur)}</b>
              </span>
              <span className={`px-2 py-1 rounded-lg border ${remaining > 0.01 ? 'bg-coral/10 border-coral/30 text-coral' : 'bg-mint/10 border-mint/30 text-mint'}`}>
                {remaining < -0.01 ? (
                  <>
                    {tx('الباقي للعميل')} <b>{money(-remaining, cur)}</b>
                  </>
                ) : (
                  <>
                    {tx('المتبقي')} <b>{money(Math.max(0, remaining), cur)}</b>
                  </>
                )}
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              {payments.map((p, i) => (
                <div key={i} className="flex items-center justify-between text-[12.5px] px-3 py-2 rounded-lg bg-ink-800/70">
                  <span>{tx(PAYMENT_METHODS.find((m) => m.key === p.method)?.label || '')}</span>
                  <span className="font-bold">{money(p.amount, cur)}</span>
                  <button className="text-slate-500 hover:text-coral" onClick={() => setPayments(payments.filter((_, idx) => idx !== i))}>
                    <Icon name="x" size={13} />
                  </button>
                </div>
              ))}
            </div>
            {remaining > 0.01 && (
              <div className="mt-3 rounded-lg bg-coral/10 border border-coral/30 px-3 py-2 text-[11.5px] text-coral">
                {tx('فاضل')} {money(remaining, cur)} — {tx('اكتب المبلغ المستلم (بيتسجل كاش) أو اختار طريقة الدفع من القايمة.')}
              </div>
            )}
            <div className="mt-3">
              <span className="label">{tx('المبلغ المدفوع')} <span className="text-[10.5px] text-slate-500">({tx('اللي الكاشير استلمه فعلًا')})</span></span>
              <input
                className={`input ${Number(cashInput) < 0 ? 'border-coral/60' : ''}`}
                inputMode="decimal"
                value={cashInput}
                onChange={(e) => setCashInput(e.target.value)}
                placeholder={String(remaining)}
              />
              {Number(cashInput) < 0 ? (
                <div className="text-[11.5px] text-coral font-bold mt-1">{tx('المبلغ لازم يكون أكبر من صفر')}</div>
              ) : null}
              <div className="flex gap-1.5 mt-2 flex-wrap">
                {[10, 20, 50, 100, 200].map((v) => (
                  <button key={v} className="chip" onClick={() => setCashInput(String(v))}>
                    {v}
                  </button>
                ))}
                <button className="chip" onClick={() => setCashInput(String(remaining))}>
                  {tx('المتبقي')}
                </button>
              </div>
            </div>
          </div>
            <div className="mt-3 rounded-xl border border-white/10 bg-ink-850/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold">{tx('تقسيم الفاتورة')}</span>
                <span className="text-[11px] text-slate-500">{tx('كل جزء سطر دفع بطريقته')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  className="input w-16 py-1 text-[12px]"
                  inputMode="numeric"
                  value={splitCount}
                  onChange={(e) => setSplitCount(e.target.value)}
                />
                <button className="chip" onClick={() => splitEqual(Number(splitCount) || 0)}>
                  {tx('بالتساوي')}
                </button>
                <button className="chip" onClick={splitFree}>
                  {tx('مبلغ حر')}
                </button>
              </div>
              {splitOpen && (
                <div className="space-y-1.5">
                  {splitRows.map((r, i) => (
                    <div key={i} className="grid grid-cols-[1fr_80px_auto_28px] gap-1.5 items-center">
                      <select
                        className="input py-1 text-[12px]"
                        value={r.method}
                        onChange={(e) =>
                          setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, method: e.target.value as PaymentMethod } : x)))
                        }
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.key} value={m.key}>
                            {tx(m.label)}
                          </option>
                        ))}
                      </select>
                      <input
                        className="input py-1 text-[12px]"
                        inputMode="decimal"
                        value={r.amount}
                        onChange={(e) => setSplitRows((rows) => rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                        placeholder="0"
                      />
                      <button
                        className={`chip ${r.paid ? 'chip-on' : ''}`}
                        onClick={() => collectPart(i)}
                        disabled={!!r.paid}
                        title={tx('تحصيل الجزء ده')}
                      >
                        {r.paid ? <Icon name="check" size={12} /> : tx('حصّل')}
                      </button>
                      <button
                        className="p-1 rounded-lg hover:bg-white/10 text-coral-300"
                        onClick={() => setSplitRows((rows) => (rows.length > 1 ? rows.filter((_, j) => j !== i) : rows))}
                        aria-label={tx('حذف')}
                      >
                        <Icon name="x" size={13} />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className={Math.abs(splitRows.reduce((a, r) => a + (Number(r.amount) || 0), 0) - total) > 0.01 ? 'text-coral-300' : 'text-mint'}>
                      {money(splitRows.reduce((a, r) => a + (Number(r.amount) || 0), 0), cur)} / {money(total, cur)}
                    </span>
                    <div className="flex gap-1.5">
                      <button className="chip" onClick={() => setSplitRows((rows) => [...rows, { method: 'cash', amount: '' }])}>
                        <Icon name="plus" size={12} /> {tx('جزء')}
                      </button>
                      <button className="chip chip-on" onClick={checkSplit}>
                        {tx('تحقق من التقسيم')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          <div className={`space-y-2 ${splitOpen ? 'hidden' : ''}`}>
            <span className="label">{tx('طريقة الدفع')}</span>
            {PAYMENT_METHODS.map((m) => (
              <button key={m.key} className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-ink-800/70 border border-white/10 hover:border-gold-400/40 text-[13px]" onClick={() => addPayment(m.key)}>
                <span className="flex items-center gap-2">
                  <Icon name={m.key === 'cash' ? 'cash' : m.key === 'card' ? 'card' : 'tag'} size={16} className="text-gold-300" />
                  {tx(m.label)}
                </span>
                <Icon name="plus" size={14} className="text-slate-500" />
              </button>
            ))}
            {payments.length > 0 && (
              <div className="text-[11.5px] text-slate-400">{tx('تقدر تقسّم الدفع على أكتر من طريقة — بيتسجلوا مع بعض.')}</div>
            )}
          </div>
        </div>
      </Modal>

      {/* quick add product */}
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title={tx('إضافة صنف سريع')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setQuickOpen(false)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!business) return
                if (!quick.name.trim()) return toast.push(tx('اكتب اسم الصنف'), 'err')
                const price = Number(quick.price)
                if (!Number.isFinite(price) || price <= 0) return toast.push(tx('اكتب سعر صحيح'), 'err')
                // تكرار بالاسم = داتا مكررة في القائمة وفي التقارير: بنمنعه ونقول
                // للكاشير إن الصنف موجود بدل ما يضيفه مرتين
                const cleanName = quick.name.trim().toLowerCase()
                const dup = data.products.find(
                  (p) => p.businessId === business.id && (p.name || '').trim().toLowerCase() === cleanName && p.active !== false
                )
                if (dup) {
                  toast.push(tx('فيه صنف بنفس الاسم') + ': ' + dup.name + ' — ' + tx('استخدمه بدل ما تضيفه تاني'), 'err')
                  return
                }
                insert('products', {
                  id: uid('p'), businessId: business.id, kind: 'product', name: quick.name.trim(),
                  categoryId: quick.categoryId || undefined, price, cost: 0, stock: 0, trackStock: false,
                  lowStock: 0, sku: 'Q-' + Math.floor(1000 + Math.random() * 9000), active: true,
                  modifierGroupIds: []
                })
                setQuick({ name: '', price: '', categoryId: '' })
                setQuickOpen(false)
                // الشبكة لازم توريه فورًا: نمسح البحث ونفتح تصنيفه (أو «الكل»)
                setQ('')
                setCat(quick.categoryId || 'all')
                toast.push(tx('تم إضافة الصنف ✓') + ' — ' + quick.name.trim())
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('اسم الصنف')}>
            <input className="input" value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('السعر')}>
              <input className="input" type="number" dir="ltr" value={quick.price} onChange={(e) => setQuick({ ...quick, price: e.target.value })} />
            </Field>
            <Field label={tx('التصنيف')}>
              <select className="input" value={quick.categoryId} onChange={(e) => setQuick({ ...quick, categoryId: e.target.value })}>
                <option value="">{tx('بدون تصنيف')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </Modal>

      {/* held */}
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title={tx('الطلبات المعلّقة')}>
        {heldSales.length === 0 ? (
          <Empty text={tx('مفيش طلبات معلّقة')} icon="clock" />
        ) : (
          <div className="space-y-2">
            {heldSales.map((s) => (
              <div key={s.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-ink-800/70">
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-bold">
                    #{s.number} · {s.lines.length} {tx('صنف ·')} {money(s.total, cur)}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {s.customerName || 'عميل نقدي'} · {s.tableName || s.orderType}
                  </div>
                </div>
                <button className="btn-soft px-3 py-1.5" onClick={() => resume(s)}>
                  {tx('استئناف')}
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* note */}
      <Modal
        open={!!noteFor}
        onClose={() => setNoteFor(null)}
        title={tx('ملاحظة على الصنف')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setNoteFor(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                setLines((ls) => ls.map((l) => (l.id === noteFor ? { ...l, note: noteText } : l)))
                setNoteFor(null)
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <textarea className="input min-h-[90px]" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder={tx('مثال: بدون بصل، حار زيادة…')} />
      </Modal>

      {/* تعديل سعر سطر يدويًا */}
      <Modal
        open={!!priceFor}
        onClose={() => setPriceFor(null)}
        title={tx('تعديل سعر السطر')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setPriceFor(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                const v = Number(priceText)
                if (!v || v <= 0) {
                  toast.push(tx('السعر لازم يكون رقم أكبر من صفر'), 'err')
                  return
                }
                setLines((ls) => ls.map((l) => (l.id === priceFor ? { ...l, price: v, manual: true } : l)))
                setPriceFor(null)
              }}
            >
              {tx('حفظ السعر')}
            </button>
          </>
        }
      >
        {(() => {
          const line = lines.find((l) => l.id === priceFor)
          if (!line) return null
          return (
            <div className="space-y-2">
              <div className="text-[12px] text-slate-300">
                {line.name} · {tx('سعر القايمة')}:{' '}
                {money(
                  priceOf(
                    {
                      id: line.productId,
                      price: line.variantId
                        ? products.find((x) => x.id === line.productId)?.variants?.find((v) => v.id === line.variantId)?.price ??
                          products.find((x) => x.id === line.productId)?.price ??
                          line.price
                        : products.find((x) => x.id === line.productId)?.price ?? line.price
                    },
                    line.qty
                  ),
                  cur
                )}
              </div>
              <Field label={tx('سعر الوحدة')}>
                <input className="input" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
              </Field>
              <div className="text-[11px] text-slate-400">{tx('السعر اليدوي بيتحفظ على السطر ومش بيتغير لما تبدّل القناة.')}</div>
              {line.manual && (
                <button
                  className="text-[11.5px] text-amber-300 hover:underline"
                  onClick={async () => {
                    const prod = products.find((x) => x.id === line.productId)
                    if (!prod) return
                    const base = line.variantId ? prod.variants?.find((v) => v.id === line.variantId)?.price ?? prod.price : prod.price
                    const listPrice = priceOf({ id: prod.id, price: base }, line.qty)
                    // الرجوع بيتطبق فورًا: السطر بيرجع لسعر القايمة وعلامة «يدوي» بتتشال
                    setLines((ls) => ls.map((l) => (l.id === line.id ? { ...l, price: listPrice, manual: false } : l)))
                    setPriceFor(null)
                    toast.push(tx('رجّع سعر القايمة') + ': ' + money(listPrice, cur))
                  }}
                >
                  {tx('رجّع سعر القايمة')}
                </button>
              )}
            </div>
          )
        })()}
      </Modal>

      {/* receipt */}
      <Modal
        open={!!receipt}
        onClose={() => setReceipt(null)}
        title={receipt ? tx('فاتورة') + '#' + saleNoLabel(receipt.number) : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setReceipt(null)}>
              {tx('إغلاق')}
            </button>
            <button
              className="btn-soft"
              onClick={async () => {
                const live = liveReceipt
                if (!live) return
                try {
                  // 588: الإيصال الحقيقي على الطابعة الحرارية (ESC/POS) — لو مفيش طابعة متوصلة بنقولها
                  const brand = (data.brands || []).find((b) => b.id === (branch?.brandId || (data.brands || []).find((x) => x.businessId === business.id)?.id))
                  // 541: نفس دالة الإيصال على الشاشة — مفيش نسختين من الـQR
                  const qrPayload = live.zatca?.qr
                    ? live.zatca.qr
                    : usesZatca(business) || live.zatcaChain?.hash || live.icv
                      ? receiptQrPayload({
                          sellerName: brand?.name || business.name,
                          vatNumber: business.taxNumber || '',
                          at: live.at,
                          totalWithVat: live.total - (live.tip || 0),
                          vatAmount: live.tax || 0,
                          hash: live.zatcaChain?.hash,
                          signature: live.zatca?.signature
                        })
                      : `${business.accountNumber}|${live.number}|${(live.total - (live.tip || 0)).toFixed(2)}|${dateKeyIn(live.at, business.timezone)}`
                  const qr = await qrDataURL(qrPayload).catch(() => undefined)
                  const res = await printSaleThermal(live, business, brand, qr)
                  toast.push(res === 'printed' ? tx('طُبعت على الطابعة الحرارية') : tx('مفيش طابعة حرارية متوصلة — وصّلها من الإعدادات ← الطابعة والميزان'), res === 'printed' ? 'ok' : 'err')
                } catch (e) {
                  toast.push(String((e as Error)?.message || e), 'err')
                }
              }}
            >
              <Icon name="printer" size={16} /> {tx('طباعة حرارية')}
            </button>
            <button className="btn-gold" onClick={printReceipt}>
              <Icon name="printer" size={16} /> {tx('طباعة')}
            </button>
          </>
        }
      >
        {liveReceipt && (
          <div className="receipt-preview">
          <Receipt
            sale={liveReceipt}
            business={business}
            brand={(data.brands || []).find((b) => b.id === (branch?.brandId || (data.brands || []).find((x) => x.businessId === business.id)?.id))}
            extraPayments={(data.paymentTxns || []).filter((t) => t.invoiceId === receipt.id && t.status !== 'cancelled').map((t) => ({ name: tx(t.methodName), amount: t.direction === 'in' ? t.amount : -t.amount }))}
            paid={receipt.payments.reduce((a, p) => a + p.amount, 0) + (data.paymentTxns || []).filter((t) => t.invoiceId === receipt.id && t.status === 'done').reduce((a, t) => a + (t.direction === 'in' ? t.amount : -t.amount), 0)}
            remaining={Math.max(0, receipt.total - (receipt.payments.reduce((a, p) => a + p.amount, 0) + (data.paymentTxns || []).filter((t) => t.invoiceId === receipt.id && t.status === 'done').reduce((a, t) => a + (t.direction === 'in' ? t.amount : -t.amount), 0)))}
          />
          </div>
        )}
      </Modal>
      <Modal
        open={shiftReport}
        onClose={() => setShiftReport(false)}
        title={tx('تقرير الوردية')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setShiftReport(false)}>{tx('إغلاق')}</button>
            <button className="btn-gold" onClick={() => window.print()}>
              <Icon name="printer" size={15} /> {tx('طباعة')}
            </button>
          </>
        }
      >
        {shift && (() => {
          const byMethod: Record<string, number> = {}
          shiftSales.forEach((x) => {
            const change = changeOf(x)
            let left = change
            x.payments.forEach((pm) => {
              let amount = pm.amount
              if (left > 0 && pm.method === 'cash') {
                const cut = Math.min(amount, left)
                amount -= cut
                left -= cut
              }
              byMethod[pm.method] = Math.round(((byMethod[pm.method] || 0) + amount) * 100) / 100
            })
          })
          // 353: نفس تعريف النظام (lib/metrics) — رقم واحد للوردية في كل مكان.
          // لازم يتعرّف **قبل** أي استخدام (كانت وقعة TDZ: shiftTips = sm.tips
          // قبل const sm).
          const sm = salesMetrics(shiftSales || [])
          const shiftTips = sm.tips ?? 0
          const totalSales = sm.net ?? 0
          const refundedSales = data.sales.filter((x) => x.shiftId === shift.id && (x.status === 'refunded' || (x.refundedAmount || 0) > 0))
          const refunds = refundedSales.length
          const refundsValue =
            Math.round(refundedSales.reduce((a, x) => a + (Number(x.refundedAmount) || (x.status === 'refunded' ? Number(x.total) : 0)), 0) * 100) / 100
          return (
            <div className="space-y-2">
              <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-1.5 text-[12.5px]">
                <div className="flex justify-between"><span className="text-slate-400">{tx('بداية الوردية')}</span><b>{money(shift.openingCash, cur)}</b></div>
                <div className="flex justify-between"><span className="text-slate-400">{tx('عدد الفواتير')}</span><b>{shiftSales.length}</b></div>
                {/* P0-5 UX: الرقم الصافي جنب المدفوعات كان بيبان «مش متطابق» —
                    بقى فيه سطر صريح للإجمالي قبل المرتجعات وسطر للمرتجعات بالمبلغ */}
                <div className="flex justify-between"><span className="text-slate-400">{tx('إجمالي قبل المرتجعات')}</span><b className="text-slate-200">{money(Math.round((totalSales + refundsValue) * 100) / 100, cur)}</b></div>
                <div className="flex justify-between"><span className="text-slate-400">{tx('مرتجعات (مبلغ)')}</span><b className="text-coral">{money(refundsValue, cur)}</b></div>
                <div className="flex justify-between"><span className="text-slate-400">{tx('صافي المبيعات (بعد المرتجعات)')}</span><b className="text-gold-200">{money(totalSales, cur)}</b></div>
                {shiftTips > 0 && (
                  <div className="flex justify-between"><span className="text-slate-400">{tx('تيبس')}</span><b className="text-mint">{money(shiftTips, cur)}</b></div>
                )}
                <div className="flex justify-between"><span className="text-slate-400">{tx('عدد المرتجعات')}</span><b className="text-coral">{refunds}</b></div>
                <div className="flex justify-between border-t border-white/10 pt-1.5"><span className="text-slate-400">{tx('المتوقع في الدرج')}</span><b className="text-mint">{money(shiftExpected, cur)}</b></div>
              </div>
              <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 text-[12.5px]">
                <div className="font-bold mb-1.5">{tx('حسب طريقة الدفع')}</div>
                {Object.keys(byMethod).length === 0 ? (
                  <div className="text-slate-500">{tx('مفيش مدفوعات في الوردية')}</div>
                ) : (
                  Object.entries(byMethod).map(([m, v]) => (
                    <div key={m} className="flex justify-between"><span className="text-slate-400">{tx(m === 'cash' ? 'كاش' : m === 'card' ? 'كارت' : m === 'wallet' ? 'محفظة' : m === 'account' ? 'على الحساب' : m === 'gift' ? 'كارت هدية' : 'نقاط')}</span><b>{money(v, cur)}</b></div>
                  ))
                )}
              </div>
              <div className="print-area" dir="rtl">
                <div className="r-center"><h1>{business?.name}</h1><div>{tx('تقرير وردية')}</div></div>
                <hr />
                <div className="r-row"><span>{tx('بداية الوردية')}</span><span>{money(shift.openingCash, cur)}</span></div>
                <div className="r-row"><span>{tx('عدد الفواتير')}</span><span>{shiftSales.length}</span></div>
                <div className="r-row"><span>{tx('إجمالي المبيعات')}</span><span>{money(totalSales, cur)}</span></div>
                {Object.entries(byMethod).map(([m, v]) => (
                  <div className="r-row" key={m}><span>{m}</span><span>{money(v, cur)}</span></div>
                ))}
                <hr />
                <div className="r-row"><span>{tx('المتوقع في الدرج')}</span><span>{money(shiftExpected, cur)}</span></div>
              </div>
            </div>
          )
        })()}
      </Modal>

      {/* 463: خصم مخصص — نسبة أو مبلغ، وحد موافقة بـPIN مدير */}
      <Modal open={discOpen} onClose={() => setDiscOpen(false)} title={tx('خصم مخصص')}>
        <div className="space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              className={discType === 'percent' ? 'btn-gold btn-sm' : 'btn-soft btn-sm'}
              onClick={() => setDiscType('percent')}
            >
              {tx('نسبة %')}
            </button>
            <button type="button" className={discType === 'fixed' ? 'btn-gold btn-sm' : 'btn-soft btn-sm'} onClick={() => setDiscType('fixed')}>
              {tx('مبلغ')} {cur}
            </button>
          </div>
          <Field label={discType === 'percent' ? tx('النسبة (0-100)') : tx('المبلغ')}>
            <input
              className="input tabular-nums"
              dir="ltr"
              inputMode="decimal"
              value={discVal}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9.]/g, '')
                // 479: نسبة أكبر من 100 مرفوضة عند الكتابة نفسها، مش مقصوصة في الحساب
                if (discType === 'percent' && Number(raw) > 100) {
                  setDiscVal('100')
                  toast.push(tx('النسبة القصوى 100% — تم ضبطها على 100'), 'err')
                  return
                }
                setDiscVal(raw)
              }}
            />
          </Field>
          {(() => {
            const v = Number(discVal) || 0
            const amount = discType === 'percent' ? Math.round(subtotal * (Math.min(100, v) / 100) * 100) / 100 : Math.min(subtotal, v)
            const pct = subtotal > 0 ? (amount / subtotal) * 100 : 0
            const limitPct = Number((business as { discountApprovalPct?: number })?.discountApprovalPct ?? 20)
            const limitAmt = Number((business as { discountApprovalAmount?: number })?.discountApprovalAmount ?? 50)
            const over = pct > limitPct + 0.001 || amount > limitAmt + 0.001
            return (
              <div className="space-y-2 text-[12px]">
                <div className="text-slate-400">
                  {tx('الخصم')} {money(amount, cur)} · {tx('من')} {money(subtotal, cur)} ({Math.round(pct * 10) / 10}%)
                </div>
                {v > 100 && discType === 'percent' ? <div className="text-coral font-bold">{tx('النسبة القصوى 100%')}</div> : null}
                {discType === 'fixed' && v > subtotal + 0.005 ? (
                  <div className="text-coral font-bold">{tx('الخصم أكبر من الإجمالي — أقصى مبلغ')} {money(subtotal, cur)}</div>
                ) : null}
                {over ? (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 space-y-2">
                    <div className="text-amber-300 font-bold">
                      {tx('خصم فوق الحد')} ({limitPct}% / {money(limitAmt, cur)}) — {tx('محتاج اعتماد مدير وسبب')}
                    </div>
                    <Field label={tx('سبب الخصم (مطلوب)')}>
                      <input className="input" value={discReason} onChange={(e) => setDiscReason(e.target.value)} />
                    </Field>
                    <Field label={tx('اعتماد المدير — PIN أو باسورد')}>
                      <input
                        className="input"
                        type="password"
                        dir="ltr"
                        value={discPin}
                        onChange={(e) => setDiscPin(e.target.value)}
                        aria-label={tx('اعتماد المدير — PIN من 4 لـ8 أرقام، أو باسورد المالك/المدير')}
                        placeholder={tx('PIN من 4 لـ8 أرقام، أو باسورد المالك')}
                      />
                      <div className="text-[11px] text-slate-400 mt-1">
                        {tx('PIN المدير من 4 لـ8 أرقام، أو باسورد المالك/المدير')}
                      </div>
                    </Field>
                    {discApprovedBy ? (
                      <div className="text-[12px] font-bold text-emerald-400">✓ {tx('اتعتمد من')} {discApprovedBy}</div>
                    ) : null}
                  </div>
                ) : null}
                {discErr ? <div className="text-coral font-bold">{discErr}</div> : null}
              </div>
            )
          })()}
          <div className="flex gap-2">
            <button
              className="btn-gold"
              onClick={async () => {
                const v = Number(discVal) || 0
                if (!(v > 0)) return setDiscErr(tx('اكتب قيمة خصم أكبر من صفر'))
                if (discType === 'percent' && v > 100) return setDiscErr(tx('النسبة القصوى 100%'))
                const amount = discType === 'percent' ? Math.round(subtotal * (Math.min(100, v) / 100) * 100) / 100 : Math.min(subtotal, v)
                if (discType === 'fixed' && v > subtotal + 0.005) return setDiscErr(tx('الخصم أكبر من الإجمالي'))
                const pct = subtotal > 0 ? (amount / subtotal) * 100 : 0
                const limitPct = Number((business as { discountApprovalPct?: number })?.discountApprovalPct ?? 20)
                const limitAmt = Number((business as { discountApprovalAmount?: number })?.discountApprovalAmount ?? 50)
                const over = pct > limitPct + 0.001 || amount > limitAmt + 0.001
                if (over) {
                  if (!discReason.trim()) return setDiscErr(tx('سبب الخصم مطلوب فوق الحد'))
                  const who = await checkManagerWho(discPin)
                  if (!who) return setDiscErr(tx('PIN أو باسورد المدير غلط — جرّب تاني'))
                  setDiscApprovedBy(who)
                  setDiscErr('')
                  // اعتماد ناجح: نطبّق الخصم على طول عشان مفيش خطوة تانية مخفية
                  setDiscountType(discType)
                  setDiscountValue(v)
                  setDiscOpen(false)
                  return
                } else setDiscApprovedBy('')
                setDiscountType(discType)
                setDiscountValue(v)
                setDiscOpen(false)
              }}
            >
              {tx('تطبيق الخصم')}
            </button>
            <button className="btn-dark" onClick={() => setDiscOpen(false)}>
              {tx('إلغاء')}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!shiftModal}
        onClose={() => setShiftModal(null)}
        title={tx(shiftModal === 'close' ? 'تقفيل الوردية' : 'فتح وردية')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setShiftModal(null)}>{tx('إلغاء')}</button>
            <button
              className={String(shiftCash).trim() === '' ? 'btn-gold opacity-40 cursor-not-allowed' : 'btn-gold'}
              disabled={String(shiftCash).trim() === ''}
              title={String(shiftCash).trim() === '' ? tx('اكتب المبلغ الأول — من غيره مفيش عهدة') : ''}
              onClick={async () => {
                const v = Number(shiftCash) || 0
                if (shiftModal === 'open') {
                  openShift(v)
                  toast.push(tx('تم فتح الوردية'))
                } else if (shift) {
                  try {
                    closeShift(v)
                    const diff = Math.round((v - shiftExpected) * 100) / 100
                    toast.push(diff === 0 ? tx('تم تقفيل الوردية — الصندوق مطابق') : tx('تم التقفيل') + '— ' + tx('فرق') + (money(diff, cur)))
                  } catch (e) {
                    // 470: الرفض بيتقال — قبل كده كان استثناء بيضيع والنافذة بتقفل كأنه نجح
                    toast.push(String((e as Error)?.message || tx('مش قادر أقفل الوردية')), 'err')
                    setShiftModal(null)
                    return
                  }
                }
                setShiftModal(null)
              }}
            >
              {tx(shiftModal === 'close' ? 'تأكيد التقفيل' : 'فتح')}
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <Field label={tx(shiftModal === 'close' ? 'النقدية المعدودة في الدرج' : 'نقدية بداية الوردية')}>
            <input className="input" inputMode="decimal" value={shiftCash} onChange={(e) => setShiftCash(e.target.value)} placeholder={shiftModal === 'close' ? tx('اكتب اللي عدّيته في الدرج') : '0'} />
          </Field>
          {shiftModal === 'close' && String(shiftCash).trim() !== '' && (() => {
            const diff = Math.round(((Number(shiftCash) || 0) - shiftExpected) * 100) / 100
            if (diff === 0) return <div className="rounded-xl bg-mint/10 border border-mint/30 px-3 py-2 text-[12.5px] text-mint font-bold">{tx('مطابق ✓')} — {tx('الدرج زي المتوقع بالقرش')}</div>
            return (
              <div className={`rounded-xl px-3 py-2 text-[12.5px] font-bold ${diff < 0 ? 'bg-coral/10 border border-coral/30 text-coral' : 'bg-orange-500/10 border border-orange-500/30 text-orange-300'}`}>
                {diff < 0 ? tx('عجز') : tx('زيادة')} {money(Math.abs(diff), cur)} — {diff < 0 ? tx('ناقص عن المتوقع') : tx('زيادة عن المتوقع')}
              </div>
            )
          })()}
          {shiftModal === 'close' && shift && (
            <div className="rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2 space-y-1 text-[12px]">
              <div className="flex justify-between"><span className="text-slate-400">{tx('نقدية بداية الوردية')}</span><b>{money(shift.openingCash, cur)}</b></div>
              <div className="flex justify-between"><span className="text-slate-400">{tx('كاش من المبيعات')}</span><b>{money(shiftCashSales, cur)}</b></div>
              {shiftCashRefunds > 0 && (
                <div className="flex justify-between"><span className="text-slate-400">{tx('كاش مرتجع')}</span><b className="text-coral">- {money(shiftCashRefunds, cur)}</b></div>
              )}
              <div className="flex justify-between border-t border-white/10 pt-1.5">
                <span className="text-gold-200 font-bold">{tx('المتوقع في الدرج')}</span>
                <b className="text-gold-200">{money(shiftExpected, cur)}</b>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}
