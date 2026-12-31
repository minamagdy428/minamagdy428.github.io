import type { Branch, Product, StockItem } from './types'

/**
 * رصيد المخزون بقى لكل فرع.
 *
 * القاعدة: الصنف اللي عنده `stockByBranch` بيتقرأ منه، والصنف القديم اللي لسه
 * مالوش خريطة بيتحسب رصيده على فرعه (أو الفرع الرئيسي بعد الترحيل).
 */
export function qtyAt(item: StockItem, branchId?: string | null, mainBranchId?: string | null): number {
  const map = item.stockByBranch
  if (map && Object.keys(map).length) {
    if (!branchId) return Object.values(map).reduce((a, n) => a + (Number(n) || 0), 0)
    return Number(map[branchId] || 0)
  }
  // لسه ما اترحّلش: الرصيد القديم بيتحسب على فرعه، وأي فرع تاني = صفر
  if (!branchId) return Number(item.qty) || 0
  const owner = item.branchId || mainBranchId
  return !owner || owner === branchId ? Number(item.qty) || 0 : 0
}

/** نفس القاعدة للمنتج: `branchStock` هو المصدر، والقديم `stock` fallback. */
export function productQtyAt(p: Product, branchId?: string | null, mainBranchId?: string | null): number {
  const map = p.branchStock
  if (map && Object.keys(map).length) {
    if (!branchId) return Object.values(map).reduce((a, n) => a + (Number(n) || 0), 0)
    return Number(map[branchId] || 0)
  }
  if (!branchId) return Number(p.stock) || 0
  // من غير خريطة: الرصيد القديم على الفرع الرئيسي بس، وأي فرع تاني صفر
  return !mainBranchId || mainBranchId === branchId ? Number(p.stock) || 0 : 0
}

/**
 * هل الصنف متاح في الفرع ده أصلًا؟ الصنف اللي ليه خريطة أرصدة ومفيش له رصيد
 * مسجّل على الفرع مايتحسبش «تحت الحد الأدنى» ولا «خلص» في الفرع ده.
 */
export function carriedAt(record: { branchStock?: Record<string, number>; stockByBranch?: Record<string, number> }, branchId?: string | null): boolean {
  const map = record.branchStock || record.stockByBranch
  if (!map || !Object.keys(map).length) return true
  if (!branchId) return true
  return Object.prototype.hasOwnProperty.call(map, branchId)
}

/**
 * قبل أول حركة على سجل لسه مالوش خريطة أرصدة: بنبدأ من رصيده القديم
 * على فرعه (أو الفرع اللي الحركة بتحصل فيه) — من غير كده أول حركة كانت
 * بتكتب الرصيد = كمية الحركة بس وتضيّع الرصيد القديم.
 */
export function seedMap(
  map: Record<string, number> | undefined,
  legacyQty: number,
  _movementBranchId?: string | null,
  recordBranchId?: string | null,
  mainBranchId?: string | null
): Record<string, number> {
  if (map && Object.keys(map).length) return map
  // الرصيد القديم ملك فرعه (أو الفرع الرئيسي) — مش فرع الحركة، وإلا الحركة
  // على فرع تاني كانت بتنقل رصيد الفرع الأول معاها
  const owner = recordBranchId || mainBranchId
  if (!owner) return {}
  return { [owner]: Number(legacyQty) || 0 }
}

/** يرجّع خريطة الرصيد بعد خصم/إضافة كمية على فرع واحد، مع منع السالب. */
export function withBranchDelta(map: Record<string, number> | undefined, branchId: string, delta: number): Record<string, number> {
  const next = { ...(map || {}) }
  next[branchId] = Math.max(0, Math.round(((Number(next[branchId]) || 0) + delta) * 1000) / 1000)
  return next
}

export type StockMigrationReport = {
  /** عدد الأصناف اللي اترحّلت */
  moved: number
  /** أصناف اتسابت زي ما هي (مفيش فرع معروف) */
  skipped: number
  /** إجمالي الرصيد قبل وبعد — لازم يكونوا متساويين */
  totalBefore: number
  totalAfter: number
}

/**
 * ترحيل غير مدمّر: كل رصيد حالي بيتحوّل لرصيد الفرع الرئيسي.
 * - الصنف اللي عنده `stockByBranch` مابيتلمسش (idempotent).
 * - الصنف اللي مفيش له فرع معروف بيتساب زي ما هو (مفيش تخمين).
 */
export function migrateStockByBranch(items: StockItem[], branches: Branch[]): { items: StockItem[]; report: StockMigrationReport } {
  const totalBefore = items.reduce((a, i) => a + (Number(i.qty) || 0), 0)
  let moved = 0
  let skipped = 0
  const next = items.map((i) => {
    if (i.stockByBranch && Object.keys(i.stockByBranch).length) return i
    const main =
      i.branchId ||
      branches.find((b) => b.businessId === i.businessId && b.active !== false)?.id ||
      branches.find((b) => b.businessId === i.businessId)?.id
    if (!main) {
      skipped += 1
      return i
    }
    moved += 1
    return { ...i, stockByBranch: { [main]: Number(i.qty) || 0 } }
  })
  const totalAfter = next.reduce((a, i) => a + Object.values(i.stockByBranch || {}).reduce((x, n) => x + (Number(n) || 0), 0) || (i.stockByBranch ? 0 : Number(i.qty) || 0), 0)
  return { items: next, report: { moved, skipped, totalBefore, totalAfter } }
}

/** ترحيل أرصدة المنتجات للفرع الرئيسي (idempotent، ومايلمسش اللي ليه branchStock). */
export function migrateProductBranchStock(products: Product[], branches: Branch[]): { products: Product[]; moved: number; skipped: number; totalBefore: number; totalAfter: number } {
  const totalBefore = products.reduce((a, p) => a + (Number(p.stock) || 0), 0)
  let moved = 0
  let skipped = 0
  const next = products.map((p) => {
    if (p.branchStock && Object.keys(p.branchStock).length) return p
    const main =
      branches.find((b) => b.businessId === p.businessId && b.active !== false)?.id || branches.find((b) => b.businessId === p.businessId)?.id
    if (!main) {
      skipped += 1
      return p
    }
    moved += 1
    return { ...p, branchStock: { [main]: Number(p.stock) || 0 } }
  })
  const totalAfter = next.reduce(
    (a, p) => a + (p.branchStock && Object.keys(p.branchStock).length ? Object.values(p.branchStock).reduce((x, n) => x + (Number(n) || 0), 0) : Number(p.stock) || 0),
    0
  )
  return { products: next, moved, skipped, totalBefore, totalAfter }
}

/** تعيين الأجهزة القديمة (اللي مالهاش فرع) للفرع الرئيسي — نفس قواعد الترحيل. */
export function migrateDeviceBranches<T extends { id: string; businessId: string; branchId?: string }>(
  devices: T[],
  branches: Branch[]
): { devices: T[]; moved: number; skipped: number } {
  let moved = 0
  let skipped = 0
  const next = devices.map((d) => {
    if (d.branchId) return d
    const main = branches.find((b) => b.businessId === d.businessId && b.active !== false)?.id || branches.find((b) => b.businessId === d.businessId)?.id
    if (!main) {
      skipped += 1
      return d
    }
    moved += 1
    return { ...d, branchId: main }
  })
  return { devices: next, moved, skipped }
}
