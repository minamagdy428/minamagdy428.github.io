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

const ISSUED_KEY = 'mkp-device-issued'

/** هل الجهاز ده أصدر فاتورة بالفعل؟ (لو أصدر، كوده مايتغيّرش تلقائيًا) */
export function hasIssued(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return localStorage.getItem(ISSUED_KEY) === '1'
  } catch {
    return false
  }
}

export function markIssued() {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(ISSUED_KEY, '1')
  } catch {
    /* ignore */
  }
}

/** الأكواد المستخدمة فعلًا — بتتقرا من أرقام الفواتير (كود = الرقم ÷ 1,000,000) */
export function usedDeviceCodes(numbers: (number | string | undefined | null)[]): number[] {
  const set = new Set<number>()
  for (const n of numbers) {
    const v = Number(n) || 0
    if (v >= SEQ_PER_DEVICE) set.add(Math.floor(v / SEQ_PER_DEVICE))
  }
  return [...set].sort((a, b) => a - b)
}

/**
 * 555: **كود الجهاز بيتظبط لوحده.** جهاز جديد بيشوف الأكواد المستخدمة في
 * الفواتير اللي وصلته:
 * - كوده مش مستخدم → يفضل عليه.
 * - كوده مستخدم وجهاز تاني هو اللي أصدر → ياخد أول كود فاضي.
 * - هو نفسه أصدر فاتورة → **يفضل على كوده** (ممنوع إعادة ترقيم مستند صدر)
 *   ويرجّع تحذير للمستخدم.
 */
export function resolveDeviceCode(saleNumbers: (number | string | undefined | null)[]): {
  code: number
  changed: boolean
  warn: boolean
} {
  const current = getDeviceCode()
  const used = usedDeviceCodes(saleNumbers)
  const others = used.filter((c) => c !== current)
  if (!hasIssued()) {
    if (!used.includes(current)) return { code: current, changed: false, warn: false }
    const free = nextFreeDeviceCode(others)
    if (free !== current) {
      setDeviceCode(free)
      return { code: free, changed: true, warn: false }
    }
  }
  // أصدر بالفعل: يفضل على كوده، لكن لو حد تاني بيستخدمه نبه
  return { code: current, changed: false, warn: used.includes(current) && others.length >= 0 && used.filter((c) => c === current).length > 0 && hasIssued() }
}
