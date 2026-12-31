import type { PriceList, Product } from './types'

/**
 * سعر الصنف لقائمة أسعار معيّنة: بنجرّب الشريحة اللي الكمية وصلتها (أعلى شريحة مناسبة)،
 * وبعدين سعر القائمة، ولو الصنف مش في القائمة نرجع لسعره العادي.
 */
export function priceFromList(product: Pick<Product, 'id' | 'price'>, qty: number, list?: PriceList | null): number {
  if (!list || !list.active) return product.price
  const row = (list.items || []).find((i) => i.productId === product.id)
  if (!row) return product.price
  const tiers = (row.tiers || []).filter((t) => qty >= t.minQty).sort((a, b) => b.minQty - a.minQty)
  if (tiers.length) return tiers[0].price
  return row.price
}

/** نص الشريحة في المحرر: «10:12.5، 50:11» */
export function parseTiers(text: string): { minQty: number; price: number }[] {
  return text
    .split(/[،,\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [q, p] = part.split(':')
      return { minQty: Number(q) || 0, price: Number(p) || 0 }
    })
    .filter((t) => t.minQty > 0 && t.price > 0)
    .sort((a, b) => a.minQty - b.minQty)
}

export function tiersText(tiers?: { minQty: number; price: number }[]): string {
  return (tiers || []).map((t) => `${t.minQty}:${t.price}`).join('، ')
}

/**
 * ترتيب القوائم المرشحة لقناة: القنوات المخصوصة، وبعدها «كل القنوات»، وبعدها
 * قائمة العميل. الترتيب ده هو اللي بيتنزّل فيه **لو الصنف مش موجود في القايمة**:
 * قايمة قناة مفيهاش الصنف مايوقفش السعر عند سعر الصنف — بيكمّل للمستوى اللي بعده.
 */
export function candidateLists(
  lists: PriceList[] | undefined,
  channel: 'delivery' | 'takeaway' | 'dine-in',
  customerList?: PriceList | null
): PriceList[] {
  const active = (lists || []).filter((l) => l.active)
  const out: PriceList[] = []
  const push = (l?: PriceList | null) => {
    if (l && l.active && !out.some((x) => x.id === l.id)) out.push(l)
  }
  // 374: الأولوية — قائمة العميل + القناة، وبعدها قائمة العميل، وبعدها قناة/عامة
  if (customerList) {
    const ch = customerList.channel || 'all'
    if (ch === channel || ch === 'all') push(customerList)
  }
  // قائمة مربوطة بعميل تاني مالهاش لازمة هنا
  const general = active.filter((l) => !l.customerId)
  general.filter((l) => (l.channel || 'all') === channel).forEach(push)
  general.filter((l) => (l.channel || 'all') === 'all').forEach(push)
  return out
}

/** أول قائمة فيها الصنف فعلًا (للعرض/الاختيار) */
export function listForChannel(
  lists: PriceList[] | undefined,
  channel: 'delivery' | 'takeaway' | 'dine-in',
  customerList?: PriceList | null
): PriceList | null {
  return candidateLists(lists, channel, customerList)[0] || null
}

/**
 * سعر الصنف بالقناة — ترتيب واحد لكل الشاشات:
 * قائمة العميل + القناة ← قائمة العميل ← قائمة القناة ← قائمة عامة ←
 * سعر الفرع (اللي بيتحسب في priceAt) ← السعر العام.
 * أول قايمة فيها الصنف هي اللي بتسعّره.
 */
export function priceForChannel(
  product: Pick<Product, 'id' | 'price'>,
  qty: number,
  lists: PriceList[] | undefined,
  channel: 'delivery' | 'takeaway' | 'dine-in',
  customerList?: PriceList | null
): number {
  for (const list of candidateLists(lists, channel, customerList)) {
    if (!(list.items || []).some((i) => i.productId === product.id)) continue
    return priceFromList(product, qty, list)
  }
  return product.price
}

/** اسم القناة للعرض */
export function channelLabel(ch?: PriceList['channel']): string {
  if (ch === 'delivery') return 'توصيل'
  if (ch === 'takeaway') return 'تيك أوي'
  if (ch === 'dine-in') return 'صالة'
  return 'كل القنوات'
}
