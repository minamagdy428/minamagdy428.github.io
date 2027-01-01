/**
 * 462: مقارنة صفوف بين الجهاز والسحابة — **مش حساسة لترتيب المفاتيح ولا لنوع القيمة**.
 *
 * سببان حقيقيان كانا بيولّدوا «تعارض مزامنة» على صفوف متطابقة:
 *  1. `jsonb` بيرجّع مفاتيح الأوبجكت بترتيب مختلف عن اللي كتبناه.
 *  2. PostgREST بيرجّع `numeric` **كنص** ("103.00") والتاريخ كنص ISO، والجهاز
 *     شايل رقم (103). المقارنة النصية كانت تشوفهم مختلفين → الصف يتختم
 *     `updatedAt` جديد ويتعلّم «مستني رفع» → تعارض كاذب كل دورة.
 */
function normDeep(v: unknown): unknown {
  // null وundefined نفس الحالة: الحقل الغايب = الحقل الفاضي
  if (v === undefined || v === null) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : String(v)
  if (typeof v === 'string') {
    const t = v.trim()
    // نص رقمي = نفس الرقم ("103.00" = 103 = "103")
    if (t !== '' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t)
    return v
  }
  // مصفوفة فاضية = الحقل الغايب (jsonb بيرجّع [] أو بيشيل الحقل)
  if (Array.isArray(v)) return v.length ? v.map(normDeep) : null
  // التاريخ بيتقارن بنص ISO — الجهاز شايل Date والسحابة نص
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(o).sort()) {
      const n = normDeep(o[k])
      // مفتاح قيمته فاضية = مفتاح مش موجود (jsonb بيشيل/بيرجّع null)
      if (n !== null) out[k] = n
    }
    return out
  }
  return v
}

/** بصمة صف: ترتيب مفاتيح ثابت + أنواع موحّدة */
export function stableStr(v: unknown): string {
  try {
    return JSON.stringify(normDeep(v))
  } catch {
    return String(v)
  }
}

/** نفس القيم؟ (بغض النظر عن ترتيب المفاتيح أو نوع الرقم) */
export function sameValue(a: unknown, b: unknown): boolean {
  return stableStr(a) === stableStr(b)
}

/** SEC6: أي حقل اسمه بيدل على سرّ — قيمته ماتخرجش في أي log أو سجل */
const SECRET_FIELD = /password|passcode|pin|token|secret|key|hash|otp|totp|credential|salt/i

/** القيمة الآمنة للعرض: الأسرار بتتحول لنص ثابت، الاسم بس هو اللي يظهر */
export function safeValue(field: string, value: unknown): unknown {
  if (SECRET_FIELD.test(field)) return '[حقل حساس]'
  if (typeof value === 'string' && /\$2[aby]\$|pbkdf2\$|^[A-Za-z0-9_-]{32,}$/.test(value)) return '[حقل حساس]'
  return value
}

/**
 * SEC6/469: الحقول دي **مش بتتقارن خالص** — لا في البصمة ولا في الـdiff.
 * `passwordHash` محليًا `undefined` وسحابيًا هاش، فكل مقارنة كانت تلاقي «فرق»
 * → ختم `updatedAt` + سطر تعارض كل دورة. المقارنة على البيانات بس.
 */
export const NO_COMPARE_FIELD = /^(passwordHash|pinHash|password|pin|passcode|token|refreshToken|apiKey|secret)$/i

/** أول حقل مختلف بين صفين — للتشخيص (تتبّع التعارض) */
export function firstDiff(
  local: Record<string, unknown> | undefined,
  remote: Record<string, unknown> | undefined,
  skip: Set<string> = new Set()
): { field: string; local: unknown; remote: unknown } | null {
  const a = local || {}
  const b = remote || {}
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort()
  for (const k of keys) {
    if (skip.has(k) || NO_COMPARE_FIELD.test(k)) continue
    if (!sameValue(a[k], b[k])) return { field: k, local: safeValue(k, a[k]), remote: safeValue(k, b[k]) }
  }
  return null
}
