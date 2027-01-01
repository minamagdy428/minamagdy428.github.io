/**
 * 440: دمج وثيقة البيانات **على مستوى السجل**.
 *
 * قبل كده كل تبويب كان بيكتب الوثيقة كلها فوق التانية (last write wins)، فتبويب
 * قديم كان بيمسح فواتير اتعملت في تبويب تاني. الدمج هنا بياخد **اتحاد** الصفوف
 * (id) ولو الصف موجود في الاتنين بياخد الأحدث بختم `__mt`/`updatedAt`.
 * الحذف بيتم بس بالـtombstone (صف اتمسح بفعل المستخدم).
 */
const stampOf = (row: Record<string, unknown> | null | undefined): string => {
  if (!row) return ''
  const mt = (row.__mt || {}) as Record<string, string>
  let max = ''
  for (const k of Object.keys(mt)) if (mt[k] > max) max = mt[k]
  const own = String(row.updatedAt || row.__sat || row.at || row.createdAt || '')
  return own > max ? own : max
}

export function mergeDocs<T extends object>(
  base: T | null | undefined,
  incoming: T,
  deleted: Record<string, Record<string, true>> = {}
): T {
  if (!base) return incoming
  const out = { ...incoming } as Record<string, unknown>
  const before = base as unknown as Record<string, unknown>
  for (const table of Object.keys(before)) {
    const rows = before[table]
    if (!Array.isArray(rows)) continue
    const inc = out[table]
    if (!Array.isArray(inc)) {
      out[table] = rows
      continue
    }
    const tombs = deleted[table] || {}
    const byId = new Map<string, Record<string, unknown>>()
    const loose: Record<string, unknown>[] = []
    for (const row of inc as Record<string, unknown>[]) {
      const id = String((row as { id?: string })?.id || '')
      if (!id) {
        loose.push(row)
        continue
      }
      if (tombs[id]) continue
      byId.set(id, row)
    }
    for (const row of rows as Record<string, unknown>[]) {
      const id = String((row as { id?: string })?.id || '')
      if (!id) continue
      if (tombs[id]) continue
      const mine = byId.get(id)
      if (!mine) {
        byId.set(id, row)
        continue
      }
      // الصف الأحدث هو اللي يكسب
      if (stampOf(row) > stampOf(mine)) byId.set(id, row)
    }
    out[table] = [...byId.values(), ...loose]
  }
  return out as T
}
