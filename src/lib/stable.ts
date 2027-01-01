/**
 * 455: مقارنة صفوف بترتيب مفاتيح ثابت.
 *
 * Postgres `jsonb` بيرجّع مفاتيح الأوبجكت **مرتبة بطريقته** (الأقصر الأول ثم
 * أبجديًا)، فصف راجع من السحابة بيبقى نفس القيم بترتيب مفاتيح مختلف.
 * `JSON.stringify` بيحسّها «مختلفة» → الصف بيتعلّم متعدّل، `updatedAt` بيتغيّر
 * على فواتير قديمة، و«تعارض مزامنة» بيتسجل على صفوف مش متعارضة أصلًا.
 */
function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep)
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(o).sort()) out[k] = sortDeep(o[k])
    return out
  }
  return v
}

/** بصمة/مقارنة مستقلة عن ترتيب المفاتيح — نفس القيم = نفس النص دائمًا. */
export function stableStr(v: unknown): string {
  try {
    return JSON.stringify(sortDeep(v))
  } catch {
    return String(v)
  }
}

/** نفس القيم؟ (مش بنفس الترتيب بالضرورة) */
export function sameValue(a: unknown, b: unknown): boolean {
  return stableStr(a) === stableStr(b)
}
