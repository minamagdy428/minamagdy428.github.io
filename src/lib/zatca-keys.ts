/**
 * مفاتيح ZATCA بتاعة الجهاز — **مش بتتزامن ولا بتترفع للسحابة أبدًا**.
 *
 * مفتاح التوقيع الضريبي معناه: أي حد يمسكه يقدر يوقّع فواتير باسم المطعم.
 * فمكانه الوحيد هو الجهاز اللي بيوقّع (localStorage على المتصفح ده)، وأي جهاز
 * تاني لازم صاحب الحساب يلزق الشهادة والمفتاح فيه من جديد.
 */
const PREFIX = 'mkp-zatca-key-'

export type ZatcaLocalKeys = { certificate: string; privateKey: string }

function keyOf(businessId: string) {
  return PREFIX + businessId
}

export function getZatcaKeys(businessId: string | undefined): ZatcaLocalKeys | null {
  if (!businessId || typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(keyOf(businessId))
    if (!raw) return null
    const v = JSON.parse(raw) as ZatcaLocalKeys
    return v.privateKey ? v : null
  } catch {
    return null
  }
}

export function setZatcaKeys(businessId: string, keys: ZatcaLocalKeys) {
  if (typeof window === 'undefined') return
  localStorage.setItem(keyOf(businessId), JSON.stringify(keys))
}

export function clearZatcaKeys(businessId: string) {
  if (typeof window === 'undefined') return
  localStorage.removeItem(keyOf(businessId))
}

export function hasZatcaKeys(businessId: string | undefined): boolean {
  return !!getZatcaKeys(businessId)
}

/** بصمة قصيرة توريّها في الواجهة بدل المفتاح نفسه */
export function keyFingerprint(keys: ZatcaLocalKeys | null): string {
  if (!keys?.privateKey) return ''
  const body = keys.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  let h = 0
  for (let i = 0; i < body.length; i++) h = (h * 31 + body.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0').toUpperCase()
}
