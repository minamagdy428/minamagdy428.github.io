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
