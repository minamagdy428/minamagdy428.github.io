/**
 * 461: مصدر واحد لأرقام الاسترجاع.
 *
 * `refunds[]` هي الحقيقة — كل رقم تاني (المرتجع، المتبقي، الحالة) بيتشتق منها.
 * الفاتورة القديمة اللي مالهاش `refunds[]` بترجع لـ`refundedAmount` المخزّن.
 */
type RefundRow = { amount?: number }
type SaleLike = { total?: number; refunds?: RefundRow[]; refundedAmount?: number }

const r2 = (n: number) => Math.round(n * 100) / 100

/** إجمالي المرتجع على الفاتورة (مجموع الحركات، مش آخر حركة) */
export function refundedOf(sale: SaleLike): number {
  if (Array.isArray(sale.refunds)) return r2(sale.refunds.reduce((s, x) => s + (Number(x?.amount) || 0), 0))
  return r2(Number(sale.refundedAmount) || 0)
}

/** المتبقي القابل للاسترجاع */
export function remainingOf(sale: SaleLike): number {
  return r2(Math.max(0, (Number(sale.total) || 0) - refundedOf(sale)))
}

/** الحالة المشتقة: refunded لما المتبقي صفر · partially_refunded لو فيه مرتجع · paid لو مفيش */
export function refundStateOf(sale: SaleLike): { refunded: number; remaining: number; status: 'paid' | 'partially_refunded' | 'refunded' } {
  const refunded = refundedOf(sale)
  const remaining = remainingOf(sale)
  const status = remaining <= 0.005 && refunded > 0 ? 'refunded' : refunded > 0 ? 'partially_refunded' : 'paid'
  return { refunded, remaining, status }
}
