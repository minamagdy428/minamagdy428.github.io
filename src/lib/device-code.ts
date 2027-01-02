/**
 * 555: **سلسلة أرقام لكل جهاز.**
 * رقم الفاتورة المعروض = `<كود الجهاز>-<تسلسل 6 خانات>` (مثال `1-000123`)،
 * والقيمة المخزنة في `Sale.number` تفضل **رقم**: `code * 1_000_000 + seq`.
 * كده مستحيل جهازين ياخدوا نفس الرقم حتى لو باعوا في نفس المللي ثانية،
 * والأرقام القديمة اللي اتصدرت قبل التغيير تفضل زي ما هي.
 *
 * قواعد ثابتة:
 * - التسلسل مستقل لكل جهاز ومش بيتعاد استخدامه أبدًا (حتى لو الفاتورة اتلغت).
 * - الـICV في نطاق الجهاز كمان.
 * - سلسلة الهاش (PIH) تفضل على مستوى الحساب — كل الفواتير بترتيبها.
 * - **مستند اتصدر مايتغيّرش رقمه**؛ تعارض كود الجهاز بيتحل بتغيير كود الجهاز
 *   الأحدث (مع إيقاف إصدار فواتير عليه) مش بإعادة ترقيم.
 */
const KEY = 'mkp-device-code'
export const SEQ_PER_DEVICE = 1_000_000

export function getDeviceCode(): number {
  if (typeof window === 'undefined') return 1
  try {
    const n = Number(localStorage.getItem(KEY) || '1')
    return Number.isFinite(n) && n >= 1 && n <= 99 ? Math.floor(n) : 1
  } catch {
    return 1
  }
}

export function setDeviceCode(code: number) {
  if (typeof window === 'undefined') return
  const n = Math.floor(Number(code) || 1)
  try {
    localStorage.setItem(KEY, String(Math.min(99, Math.max(1, n))))
  } catch {
    /* ignore */
  }
}

/** رقم داخلي فريد عالميًا من كود الجهاز + التسلسل */
export function composeSaleNumber(code: number, seq: number): number {
  return Math.min(99, Math.max(1, Math.floor(code))) * SEQ_PER_DEVICE + Math.max(0, Math.floor(seq))
}

/** الرقم اللي بيتعرض للعميل: `1-000123`، والأرقام القديمة زي ما هي */
export function saleNoLabel(n: number | string | undefined | null): string {
  const num = Number(n) || 0
  if (num >= SEQ_PER_DEVICE) {
    const code = Math.floor(num / SEQ_PER_DEVICE)
    const seq = num % SEQ_PER_DEVICE
    return `${code}-${String(seq).padStart(6, '0')}`
  }
  return String(num)
}

/** كود جهاز بديل مش مستخدم — من أكواد الأجهزة التانية اللي شوفناها */
export function nextFreeDeviceCode(usedCodes: number[]): number {
  for (let c = 1; c <= 99; c++) if (!usedCodes.includes(c)) return c
  return 99
}
