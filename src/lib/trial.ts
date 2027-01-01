// 366: التجربة 15 يوم — مصدر واحد لحساب نهايتها، والبيع بيتقفل بعدها بس.
export type TrialLike = { trialEndsAt?: string; createdAt?: string }

/** آخر لحظة في التجربة (ms). 0 يعني مفيش تجربة معروفة. */
export function trialEndOf(b?: TrialLike | null): number {
  if (!b) return 0
  if (b.trialEndsAt) {
    const t = new Date(b.trialEndsAt).getTime()
    if (!Number.isNaN(t)) return t
  }
  if (b.createdAt) {
    const t = new Date(b.createdAt).getTime()
    if (!Number.isNaN(t)) return t + 15 * 86400000
  }
  return 0
}

/** الأيام الفاضلة — 0 معناها منتهية (مش «فاضل 0 يوم» وشغال). */
export function trialDaysLeftOf(b?: TrialLike | null, now = Date.now()): number {
  const end = trialEndOf(b)
  if (!end) return 0
  const ms = end - now
  if (ms <= 0) return 0
  return Math.ceil(ms / 86400000)
}

export function trialExpired(b?: TrialLike | null, now = Date.now()): boolean {
  const end = trialEndOf(b)
  return !!end && now >= end
}

/** صيغة الجمع الصح: 1 يوم · يومين · 3–10 أيام · 11+ يوم */
export function trialDaysLabel(n: number): string {
  if (n <= 0) return '0 يوم'
  if (n === 1) return 'يوم واحد'
  if (n === 2) return 'يومين'
  if (n <= 10) return `${n} أيام`
  return `${n} يوم`
}

export type SubLike = TrialLike & { approval?: string; subscriptionEnd?: string }

/** الحساب مشترك فعليًا: مفعّل من المنصة واشتراكه لسه مفتوح */
export function hasActiveSubscription(b?: SubLike | null, now = Date.now()): boolean {
  if (!b || b.approval !== 'approved' || !b.subscriptionEnd) return false
  const end = new Date(b.subscriptionEnd).getTime()
  return !Number.isNaN(end) && end > now
}

/**
 * 377: بوابة البيع — مصدر واحد يستخدمه الكاشير و`checkout` والـlayout.
 * الترتيب: اشتراك مفعّل → مفتوح · وإلا تجربة لسه ماشية → مفتوح · وإلا مقفول.
 * (قبل كده كانت بتقرا trialEndsAt بس، فعميل دفع فضل مقفول.)
 */
export function sellingBlocked(b?: SubLike | null, now = Date.now()): boolean {
  if (!b) return false
  if (hasActiveSubscription(b, now)) return false
  return trialExpired(b, now)
}
