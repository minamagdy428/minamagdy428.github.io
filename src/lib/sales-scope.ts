import type { Sale } from './types'

/**
 * مصدر واحد لحساب «الفواتير المحسوبة» في كل الشاشات.
 * الفاتورة المحسوبة = مدفوعة أو مدفوعة جزئيًا (فلوس اتحصّلت فعلًا).
 * المعلّقة والملغاة والمرتجعة بالكامل ليها سطور لوحدها.
 */
export const COUNTED_STATUSES: Sale['status'][] = ['paid', 'partial']

export type SalesScope = {
  businessId: string
  /** فرع واحد، أو null/undefined = كل الفروع */
  branchId?: string | null
  from?: Date | null
  to?: Date | null
  statuses?: Sale['status'][]
}

export function scopedSales(sales: Sale[], scope: SalesScope): Sale[] {
  const statuses = scope.statuses || COUNTED_STATUSES
  return sales.filter((s) => {
    if (s.businessId !== scope.businessId) return false
    if (!statuses.includes(s.status)) return false
    // الفرع: نفس القاعدة في كل الشاشات (فاتورة من غير فرع بتتحسب في كل الفروع)
    if (scope.branchId && s.branchId && s.branchId !== scope.branchId) return false
    const at = +new Date(s.at)
    if (scope.from && at < +scope.from) return false
    if (scope.to && at > +scope.to) return false
    return true
  })
}

/**
 * قاعدة الفرع الواحدة لكل حاجة: لو مفيش فرع مختار يبقى كل الفروع،
 * ولو السجل مالوش فرع بيتحسب في كل الفروع (نفس قاعدة الفواتير).
 */
export function inBranch(branchId?: string | null, recordBranchId?: string | null): boolean {
  if (!branchId) return true
  return !recordBranchId || recordBranchId === branchId
}

/** إجمالي المحسوب بدون التايبس (التايبس ليه سطر لوحده) */
export function revenueOf(list: Sale[]): number {
  return Math.round(list.reduce((a, s) => a + (s.total - (s.tip || 0)), 0) * 100) / 100
}
