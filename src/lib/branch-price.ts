import type { ID, Product } from './types'

/**
 * 360: سعر وإتاحة لكل فرع.
 * - السعر: سعر الفرع لو موجود، وإلا السعر العام.
 * - الإتاحة: قيمة الفرع لو موجودة، وإلا `active` العام.
 * الفاتورة القديمة بتحتفظ بسعرها لأن السعر بيتخزن في سطر الفاتورة وقت البيع.
 */
export function priceAt(p: { price: number; branchPrices?: Record<ID, number> }, branchId?: ID | null): number {
  if (!branchId) return Number(p.price) || 0
  const v = p.branchPrices?.[branchId]
  return typeof v === 'number' && !Number.isNaN(v) ? v : Number(p.price) || 0
}

export function hasBranchPrice(p: { branchPrices?: Record<ID, number> }, branchId?: ID | null): boolean {
  if (!branchId) return false
  const v = p.branchPrices?.[branchId]
  return typeof v === 'number' && !Number.isNaN(v)
}

export function availableAt(
  p: { active: boolean; branchAvailability?: Record<ID, boolean> },
  branchId?: ID | null
): boolean {
  if (!branchId) return p.active !== false
  const v = p.branchAvailability?.[branchId]
  return typeof v === 'boolean' ? v : p.active !== false
}
