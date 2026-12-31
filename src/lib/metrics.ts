/**
 * 353/354/355: تعريف واحد لكل رقم مبيعات في النظام.
 *
 * كل شاشة كانت بتعرّف «المبيعات» بطريقتها، فالنتيجة أرقام مختلفة لنفس اليوم.
 * من هنا ورايح أي شاشة تجيب أرقامها من الدوال دي، وممنوع أي `sum(s.total)`
 * محلي في صفحة.
 *
 * المصطلحات:
 *  - Gross      = مجموع إجمالي الفواتير بدون بقشيش (أصناف + ضريبة) — كل الحالات
 *  - Refunds    = مجموع `refundedAmount` بدون نصيب البقشيش
 *  - Net        = Gross − Refunds  (وده اللي يدخل الأستاذ كإيراد)
 *  - Tips       = البقشيش − نصيبه من المرتجعات (التزام على المطعم، مش إيراد)
 *  - Collected  = Net − المتبقي غير المدفوع + Tips
 */
import type { Sale } from './types'

type SaleLike = Pick<Sale, 'total' | 'tip' | 'status'> & {
  refundedAmount?: number
  payments?: { amount: number; method?: string }[]
}

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100

/** نصيب البقشيش من مبلغ معيّن على فاتورة (بالنسبة لإجماليها) */
const tipShare = (s: SaleLike, amount: number) => {
  const total = Number(s.total) || 0
  const tip = Number(s.tip) || 0
  if (!total || !tip) return 0
  return r2((tip / total) * amount)
}

/** الفواتير اللي بتتحسب: كل حاجة ما عدا المعلّقة (held) */
const live = (sales: SaleLike[]) => sales.filter((s) => s.status !== 'held')

export function gross(sales: SaleLike[]): number {
  return r2(live(sales).reduce((a, s) => a + (Number(s.total) || 0) - (Number(s.tip) || 0), 0))
}

export function refunds(sales: SaleLike[]): number {
  return r2(
    live(sales).reduce((a, s) => {
      const refunded = Number(s.refundedAmount || 0)
      if (refunded <= 0) return a
      return a + refunded - tipShare(s, refunded)
    }, 0)
  )
}

export function net(sales: SaleLike[]): number {
  return r2(gross(sales) - refunds(sales))
}

export function tips(sales: SaleLike[]): number {
  return r2(
    live(sales).reduce((a, s) => {
      const tip = Number(s.tip) || 0
      const refunded = Number(s.refundedAmount || 0)
      return a + tip - (refunded > 0 ? tipShare(s, refunded) : 0)
    }, 0)
  )
}

/** المدفوع فعليًا على الفاتورة (بحد أقصى إجماليها) */
const paidOf = (s: SaleLike) => {
  const paid = (s.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
  return Math.min(paid, Number(s.total) || 0)
}

export function unpaid(sales: SaleLike[]): number {
  return r2(
    live(sales).reduce((a, s) => {
      const due = Math.max(0, (Number(s.total) || 0) - paidOf(s) - (Number(s.refundedAmount) || 0))
      return a + due
    }, 0)
  )
}

export function collected(sales: SaleLike[]): number {
  return r2(net(sales) - unpaid(sales) + tips(sales))
}

/** كل الأرقام مرة واحدة — أي شاشة تعرض أكتر من رقم تستخدم دي */
export function salesMetrics(sales: SaleLike[]) {
  const g = gross(sales)
  const rf = refunds(sales)
  const n = r2(g - rf)
  const t = tips(sales)
  const u = unpaid(sales)
  return {
    count: live(sales).length,
    gross: g,
    refunds: rf,
    net: n,
    tips: t,
    unpaid: u,
    collected: r2(n - u + t)
  }
}

type LineLike = { qty?: number; cost?: number }

/**
 * 358: تكلفة المبيعات (COGS) — من التكلفة **المحفوظة على سطر الفاتورة وقت البيع**،
 * مش محسوبة بأثر رجعي (لو التكلفة اتغيرت بعدين الفواتير القديمة ماتتأثرش).
 * أي سطر تكلفته صفر/مفقودة بيتحسب «غير معروفة» — مش صفر، عشان الربح مايبقاش كدب.
 */
export function cogs(sales: (SaleLike & { lines?: LineLike[] })[]): number {
  return r2(
    live(sales).reduce(
      (a, s) => a + (s.lines || []).reduce((x, l) => x + (Number(l.cost) || 0) * (Number(l.qty) || 0), 0),
      0
    )
  )
}

/** عدد سطور الفواتير اللي تكلفتها مش معروفة (صفر أو مفقودة) */
export function unknownCostLines(sales: (SaleLike & { lines?: LineLike[] })[]): number {
  return live(sales).reduce(
    (a, s) => a + (s.lines || []).filter((l) => !(Number(l.cost) > 0) && (Number(l.qty) || 0) > 0).length,
    0
  )
}

/** الربح الإجمالي = صافي المبيعات − التكلفة، والهامش % */
export function profitOf(sales: (SaleLike & { lines?: LineLike[] })[]) {
  const n = net(sales)
  const c = cogs(sales)
  const p = r2(n - c)
  return { net: n, cogs: c, profit: p, margin: n > 0 ? r2((p / n) * 100) : 0, unknown: unknownCostLines(sales) }
}

type CashSaleLike = {
  shiftId?: string
  status?: string
  total: number
  payments?: { method: string; amount: number }[]
  refundedAmount?: number
}

/**
 * 362: مصدر واحد لـ«المتوقع في الدرج». الديالوج والحفظ والتقرير لازم يقرأوا من هنا.
 * المتوقع = افتتاحي + (مدفوع كاش − فكة) − مرتجع نقدي (+ إيداع − سحب لو اتحسبوا لاحقًا).
 */
export function expectedCashOf(shift: { id: string; openingCash: number }, sales: CashSaleLike[]): number {
  const r2 = (n: number) => Math.round(n * 100) / 100
  let expected = Number(shift.openingCash) || 0
  for (const s of sales) {
    if (s.shiftId !== shift.id) continue
    if (s.status === 'held') continue
    const pays = s.payments || []
    const cash = pays.filter((p) => p.method === 'cash').reduce((a, p) => a + (Number(p.amount) || 0), 0)
    const paid = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0)
    // الفكة اللي رجعت للعميل مابتقعدش في الدرج
    const change = Math.max(0, Math.min(cash, r2(paid - s.total)))
    const netIn = r2(cash - change)
    const refund = Number(s.refundedAmount || 0) || (s.status === 'refunded' || s.status === 'void' ? s.total : 0)
    expected += netIn - Math.min(netIn, refund)
  }
  return r2(expected)
}
