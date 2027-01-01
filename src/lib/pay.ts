import type { ID, PaymentAccount, PaymentTxn, PurchaseOrder, Sale } from './types'

/** الطرق الثلاثة الافتراضية اللي كل حساب بيبدأ بيها */
export const DEFAULT_PAY_METHODS: { name: string; kind: PaymentAccount['kind'] }[] = [
  { name: 'كاش', kind: 'cash' },
  { name: 'إنستا بي', kind: 'instapay' },
  { name: 'محفظة كديفولت', kind: 'wallet' }
]

/** طرق جاهزة اختيارية لحساب برّه مصر — تسجيل بس، مفيش ربط بأي بنك أو بوابة */
export const OPTIONAL_PAY_METHODS: { name: string; kind: PaymentAccount['kind']; region: string }[] = [
  { name: 'STC Pay', kind: 'wallet', region: 'السعودية' },
  { name: 'مدى', kind: 'card', region: 'السعودية' },
  { name: 'Apple Pay', kind: 'card', region: 'الخليج' },
  { name: 'تحويل بنكي', kind: 'bank', region: 'كل الحسابات' }
]

export const PAY_KINDS: { key: PaymentAccount['kind']; label: string }[] = [
  { key: 'cash', label: 'كاش' },
  { key: 'instapay', label: 'إنستا بي' },
  { key: 'wallet', label: 'محفظة' },
  { key: 'card', label: 'بطاقة' },
  { key: 'bank', label: 'تحويل بنكي' },
  { key: 'other', label: 'أخرى' }
]

export function kindLabel(kind: PaymentAccount['kind']): string {
  return PAY_KINDS.find((k) => k.key === kind)?.label || 'أخرى'
}

/** الطرق اللي لسه مش موجودة في الحساب، من الافتراضية والاختيارية */
export function missingMethods(existing: PaymentAccount[]) {
  const names = new Set(existing.map((m) => m.name.trim()))
  return [...DEFAULT_PAY_METHODS.map((m) => ({ ...m, region: '' })), ...OPTIONAL_PAY_METHODS].filter((m) => !names.has(m.name))
}

export function makeMethod(businessId: ID, m: { name: string; kind: PaymentAccount['kind'] }, id: string, system = false): PaymentAccount {
  return { id, businessId, name: m.name, kind: m.kind, active: true, system }
}

/** إجمالي المدفوع على فاتورة بيع: دفعات الكاشير الأصلية + معاملات ملك الدفع المرتبطة */
export function salePaid(sale: Sale, txns: PaymentTxn[]): number {
  const base = (sale.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
  return base + txnsPaid(sale.id, txns)
}

export function purchasePaid(po: PurchaseOrder, txns: PaymentTxn[]): number {
  const base = (po.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
  return base + txnsPaid(po.id, txns)
}

export function txnsPaid(invoiceId: string, txns: PaymentTxn[]): number {
  return txns
    .filter((t) => t.invoiceId === invoiceId && t.status === 'done')
    .reduce((a, t) => a + (t.direction === 'in' ? t.amount : -t.amount), 0)
}

export type PayState = 'paid' | 'partial' | 'unpaid' | 'over'

export function payState(total: number, paid: number): PayState {
  if (paid <= 0) return 'unpaid'
  if (paid + 0.009 >= total) return paid > total + 0.009 ? 'over' : 'paid'
  return 'partial'
}

export const PAY_STATE_LABEL: Record<PayState, string> = {
  paid: 'مدفوعة',
  partial: 'مدفوعة جزئيًا',
  unpaid: 'غير مدفوعة',
  over: 'مدفوعة بزيادة'
}

export const PAY_STATE_TONE: Record<PayState, string> = {
  paid: 'mint',
  partial: 'gold',
  unpaid: 'coral',
  over: 'sky'
}

/**
 * 341: المدفوع والباقي بعد أي استرجاع — **مصدر واحد** للكارت والإيصال.
 * المدفوع = اللي اتطبّق على الفاتورة (بحد أقصى إجماليها) ناقص المرتجع.
 * الباقي = الإجمالي − المرتجع − المدفوع (عمره ما بيبقى سالب).
 */
export function settlement(
  sale: { total: number; refundedAmount?: number },
  paidTotal: number
): { paid: number; remaining: number; refunded: number } {
  const round = (n: number) => Math.round(n * 100) / 100
  const refunded = round(Math.min(sale.refundedAmount || 0, sale.total))
  const applied = Math.min(paidTotal, sale.total)
  const paid = round(Math.max(0, applied - refunded))
  const remaining = round(Math.max(0, sale.total - refunded - paid))
  return { paid, remaining, refunded }
}

/**
 * 351: حالة الاسترجاع **منفصلة تمامًا** عن حالة الدفع.
 * `status: 'partial'` معناها «مدفوعة جزئيًا» (فلوس ناقصة)، ومش معناها مرتجع.
 * المرتجع مصدره `refundedAmount` (أو `status: 'refunded'` للصفوف القديمة).
 */
export type RefundState = 'refunded' | 'partially_refunded' | null

export function refundState(sale: { status?: string; total: number; refundedAmount?: number }): RefundState {
  const refunded = Number(sale.refundedAmount || 0)
  if (refunded <= 0.005) return sale.status === 'refunded' ? 'refunded' : null
  return refunded >= sale.total - 0.005 ? 'refunded' : 'partially_refunded'
}

export const isRefunded = (sale: { status?: string; total: number; refundedAmount?: number }) => refundState(sale) !== null
