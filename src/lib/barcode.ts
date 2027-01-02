/**
 * باركود داخلي بيبدأ بـ`04`.
 * ⚠️ ممنوع نبدأ بـ`2`: النطاق `2x` محجوز لباركودات الموازين، فأي صنف
 * باركوده يبدأ بـ2 بيتقرا كوزن على الكاشير والسعر يطلع غلط.
 */
export function internalBarcode(): string {
  const rnd = String(Math.floor(Math.random() * 1e9)).padStart(9, '0')
  return '04' + rnd
}

/** أي باركود داخلي بيبدأ بـ2 = خطر (هيتقرا كباركود ميزان) */
export function looksLikeScaleBarcode(code?: string): boolean {
  const c = String(code || '').trim()
  return /^2\d{12}$/.test(c)
}

export type WeightBarcodeHit = { plu: string; kg: number }

/**
 * باركود الميزان (13 رقم بيبدأ بـ2) بيتفسّر بأكتر من صيغة — بنرجّع كل
 * التفسيرات الممكنة والكاشير بيطابق الـPLU مع الأصناف.
 * الصيغ المدعومة: 2+PLU5+وزن5+تحقق · 2+PLU6+وزن5+تحقق · 2+PLU4+وزن6+تحقق
 */
export function weightBarcodeCandidates(code: string): WeightBarcodeHit[] {
  const digits = String(code || '').replace(/\D/g, '')
  if (digits.length < 8 || !digits.startsWith('2')) return []
  const out: WeightBarcodeHit[] = []
  const push = (plu: string, grams: number) => {
    const g = Math.round(Number(grams))
    if (!plu || !Number.isFinite(g) || g <= 0 || g > 99999) return
    const kg = Math.round(g) / 1000
    if (out.some((x) => x.plu === plu && x.kg === kg)) return
    out.push({ plu, kg })
  }
  const body = digits.slice(0, 13)
  push(body.slice(1, 6), Number(body.slice(6, 11)))
  push(body.slice(1, 7), Number(body.slice(7, 12)))
  push(body.slice(1, 5), Number(body.slice(5, 11)))
  if (body.length === 12) push(body.slice(1, 6), Number(body.slice(6, 12)))
  return out
}

/** وزن مقروء للكاشير */
export function weightLabel(kg: number): string {
  const n = Math.round((Number(kg) || 0) * 1000) / 1000
  return `${n} كجم`
}

export type ScaleHit =
  | { kind: 'weight'; plu: string; kg: number; raw: string }
  | { kind: 'price'; plu: string; price: number; raw: string }

/**
 * باركود الميزان بصيغتيه:
 * - وزن: `2` + PLU(5) + وزن بالجرام(5) + تحقق — مثال 2 00123 01500 7 = 1.5 كجم من الصنف 00123
 * - سعر: `22` + PLU(5) + السعر بالقروش(5) + تحقق — مثال 22 00123 03000 7 = 30.00 جنيه
 * الكاشير بيحوّل السعر لكيلو بسعر الكيلو للصنف (السعر ÷ سعر الكيلو)،
 * فالسطر في الفاتورة يفضل بالوزن زي أي صنف بالوزن.
 * ⚠️ ده متحقق بالمحاكاة بس — التأكيد النهائي على ميزان حقيقي.
 */
export function scaleBarcodeCandidates(code: string, decimals: 2 | 3 = 2): ScaleHit[] {
  const digits = String(code || '').replace(/\D/g, '')
  const out: ScaleHit[] = []
  const add = (h: ScaleHit) => {
    if (!h.plu) return
    if (h.kind === 'weight' && !(h.kg > 0)) return
    if (h.kind === 'price' && !(h.price > 0)) return
    if (out.some((x) => x.kind === h.kind && x.plu === h.plu && (x as { kg?: number }).kg === (h as { kg?: number }).kg && (x as { price?: number }).price === (h as { price?: number }).price)) return
    out.push(h)
  }
  const body = digits.slice(0, 13)
  if (body.startsWith('22')) {
    // سعر: القيمة آخر 5 أرقام قبل رقم التحقق
    const value = Number(body.slice(7, 12))
    // 537: عدد الخانات العشرية إعداد — ميزان بخانتين: 0300 = 30.00، بتلاتة: 0300 = 3.000
    add({ kind: 'price', plu: body.slice(2, 7), price: Math.round(value) / (decimals === 3 ? 1000 : 100), raw: body })
    return out
  }
  if (body.startsWith('2')) {
    const grams = Number(body.slice(6, 11))
    add({ kind: 'weight', plu: body.slice(1, 6), kg: Math.round(grams) / 1000, raw: body })
  }
  return out
}

/** وزن من سعر مقروء من الميزان: السعر ÷ سعر الكيلو */
export function kgFromPrice(price: number, pricePerKg: number): number {
  const p = Number(pricePerKg) || 0
  if (!(p > 0)) return 0
  return Math.round(((Number(price) || 0) / p) * 1000) / 1000
}
