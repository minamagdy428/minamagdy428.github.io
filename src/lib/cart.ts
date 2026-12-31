export type TaxMode = 'none' | 'inclusive' | 'exclusive'
export type Totals = { subtotal: number; discount: number; tax: number; total: number; taxable: number; inclusive: boolean; mode: TaxMode }

/** Reads the tax mode, falling back to the old taxRate/taxInclusive pair. */
export function taxModeOf(b?: { taxMode?: TaxMode; taxRate?: number; taxInclusive?: boolean }): TaxMode {
  const rate = Number(b?.taxRate) || 0
  // a rate with no mode is a half-saved setting, not "no tax": an account with
  // 15% must actually charge 15%. Choosing "no tax" clears the rate itself.
  if (b?.taxMode && b.taxMode !== 'none') return b.taxMode
  if (rate <= 0) return 'none'
  return b?.taxInclusive ? 'inclusive' : 'exclusive'
}

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100

/**
 * One place for cart maths so the POS screen and the stored invoice can never
 * disagree. When prices already include tax the tax is pulled out of the price,
 * otherwise it is added on top.
 */
export function cartTotals(opts: {
  linesTotal: number
  discountType?: 'percent' | 'fixed' | null
  discountValue?: number
  tip?: number
  taxRate: number
  taxInclusive?: boolean
  taxMode?: TaxMode
}): Totals {
  const subtotal = r2(Math.max(0, opts.linesTotal))
  // الخصم/الإكرامية: ممنوع سالب — السالب كان بيزوّد الإجمالي بدل ما ينقصه
  const dv = Math.max(0, Number(opts.discountValue) || 0)
  const discount =
    opts.discountType === 'percent'
      ? r2(subtotal * (Math.min(100, dv) / 100))
      : opts.discountType === 'fixed'
        ? r2(Math.min(subtotal, dv))
        : 0
  const taxable = r2(Math.max(0, subtotal - discount))
  const mode: TaxMode = opts.taxMode || (opts.taxInclusive ? 'inclusive' : 'exclusive')
  const rate = mode === 'none' ? 0 : (Number(opts.taxRate) || 0) / 100
  const tip = Math.max(0, r2(Number(opts.tip) || 0))
  if (rate === 0) {
    // no tax: the price is the total, nothing is added and nothing is pulled out
    return { subtotal, discount, tax: 0, total: r2(taxable + tip), taxable, inclusive: false, mode: 'none' }
  }
  if (mode === 'inclusive') {
    const tax = r2(taxable - taxable / (1 + rate))
    return { subtotal, discount, tax, total: r2(taxable + tip), taxable, inclusive: true, mode }
  }
  const tax = r2(taxable * rate)
  return { subtotal, discount, tax, total: r2(taxable + tax + tip), taxable, inclusive: false, mode }
}
