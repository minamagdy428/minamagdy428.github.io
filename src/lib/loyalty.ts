import type { Business, Customer, LoyaltyConfig, PointsTxn } from './types'

/**
 * الولاء: النقطة لازم يكون لها قيمة معلومة وحد أعلى للصرف.
 * الافتراضي بيحافظ على السلوك القديم في الكسب (1 نقطة لكل 10 من العملة)
 * وقيمة النقطة = 1 من العملة، بس بقى فيه سقف ومنع صرف أكتر من الرصيد.
 */
export const DEFAULT_LOYALTY: LoyaltyConfig = {
  earnRate: 0.1,
  pointValue: 1,
  maxRedeemPercent: 100,
  minRedeemPoints: 0
}

export function loyaltyOf(business?: Pick<Business, 'loyalty'> | null): LoyaltyConfig {
  const l: Partial<LoyaltyConfig> = business?.loyalty || {}
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d)
  return {
    earnRate: num(l.earnRate, DEFAULT_LOYALTY.earnRate),
    pointValue: num(l.pointValue, DEFAULT_LOYALTY.pointValue),
    maxRedeemPercent: Math.min(100, num(l.maxRedeemPercent, DEFAULT_LOYALTY.maxRedeemPercent)),
    minRedeemPoints: num(l.minRedeemPoints, DEFAULT_LOYALTY.minRedeemPoints)
  }
}

/** النقاط اللي العميل بيكسبها على مبلغ */
export function pointsEarned(amount: number, cfg: LoyaltyConfig): number {
  if (!(amount > 0) || !(cfg.earnRate > 0)) return 0
  return Math.floor(amount * cfg.earnRate)
}

/** قيمة عدد نقاط بالعملة */
export function pointsValue(points: number, cfg: LoyaltyConfig): number {
  if (!(points > 0) || !(cfg.pointValue > 0)) return 0
  return Math.round(points * cfg.pointValue * 100) / 100
}

/** عدد النقاط المطلوب لمبلغ (بالتقريب لأعلى — النقطة الكاملة) */
export function pointsForAmount(amount: number, cfg: LoyaltyConfig): number {
  if (!(amount > 0) || !(cfg.pointValue > 0)) return 0
  return Math.ceil(Math.round((amount / cfg.pointValue) * 1000) / 1000)
}

/**
 * أقصى مبلغ يتغطى بالنقاط: الرصيد الفعلي، وسقف نسبة من الفاتورة، وأقل عدد نقاط للصرف.
 * بيرجّع 0 لو مفيش عميل أو مفيش رصيد أو الصرف مش مسموح.
 */
export function maxRedeemAmount(customer: Pick<Customer, 'points'> | undefined | null, total: number, cfg: LoyaltyConfig): number {
  if (!customer || !(cfg.pointValue > 0) || !(total > 0)) return 0
  const byBalance = pointsValue(Math.max(0, customer.points || 0), cfg)
  const byPercent = Math.round(((total * cfg.maxRedeemPercent) / 100) * 100) / 100
  let max = Math.min(byBalance, byPercent)
  if (cfg.minRedeemPoints > 0 && (customer.points || 0) < cfg.minRedeemPoints) max = 0
  return Math.max(0, Math.round(max * 100) / 100)
}

export const POINTS_TXN_LABEL: Record<PointsTxn['kind'], string> = {
  earn: 'كسب نقاط',
  redeem: 'صرف نقاط',
  reverse: 'عكس نقاط',
  adjust: 'تعديل يدوي'
}
