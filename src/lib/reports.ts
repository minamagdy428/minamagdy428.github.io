import type { Report, ReportAction, Sale, User } from './types'

/**
 * سلسلة الاعتماد في التسلسل الإداري.
 * بنمشي من الشخص لفوق على `reportsTo` لحد آخر واحد، والمالك هو آخر خطوة.
 * (نفس منطق `chainOf` في lib/chain.ts، بس بيرجع IDs بس — أسرع للاستخدام في الستور.)
 */
export function approverChain(userId: string, users: User[]): string[] {
  const map = new Map(users.map((u) => [u.id, u]))
  const out: string[] = []
  const seen = new Set<string>([userId])
  let cur = map.get(userId)
  while (cur?.reportsTo) {
    const next = map.get(cur.reportsTo)
    if (!next || seen.has(next.id)) break
    seen.add(next.id)
    out.push(next.id)
    cur = next
  }
  return out
}

/** أول واحد في السلسلة لسه ماعتمدش — ده اللي التقرير واقف عنده */
export function nextApprover(report: Report, users: User[]): string | undefined {
  const done = new Set(report.trail.filter((t) => t.action === 'approve' || t.action === 'self-approve').map((t) => t.userId))
  return approverChain(report.submittedBy, users).find((id) => !done.has(id))
}

/** هل الشخص ده يقدر يعتمد/يرجّع التقرير دلوقتي؟ والمالك يقدر يعتمد نفسه في آخر خطوة بس */
export function decisionFor(report: Report, user: User, users: User[]): 'approve' | 'self-approve' | null {
  if (report.status !== 'pending') return null
  const isOwner = user.role === 'owner' || user.isPlatformOwner
  // قدّم التقرير بنفسه: المالك يقدر يعتمد نفسه — لما يبقى هو الخطوة الحالية أو
  // لما ميبقاش في السلسلة حد تاني (مالوش مدير). أي دور تاني: لأ.
  if (report.submittedBy === user.id) {
    if (!isOwner) return null
    if (report.step && report.step !== user.id) return null
    return 'self-approve'
  }
  if (!report.step || report.step !== user.id) return null
  return 'approve'
}

/** تطبيق قرار على التقرير — بيرجع نسخة جديدة (مفيش تعديل في المكان) */
export function applyDecision(report: Report, user: User, users: User[], action: Exclude<ReportAction, 'submit'>, note?: string): Report {
  const at = new Date().toISOString()
  const trail = [...report.trail, { userId: user.id, at, action, note: note || undefined }]
  if (action === 'return') {
    return { ...report, status: 'returned', step: undefined, trail, note: note || report.note, updatedAt: at }
  }
  const next = nextApprover({ ...report, trail }, users)
  if (!next) {
    return { ...report, status: 'closed', step: undefined, trail, updatedAt: at }
  }
  return { ...report, status: 'pending', step: next, trail, updatedAt: at }
}

/** إجماليات الوردية — لقطة وقت التقديم، مش أرقام بتتحسب تاني */
export function totalsOfShift(
  shift: { id: string; openingCash: number; closingCash?: number; expectedCash?: number; difference?: number },
  sales: Sale[]
): Report['totals'] {
  const r2 = (n: number) => Math.round(n * 100) / 100
  let cash = 0
  let card = 0
  let total = 0
  let refunds = 0
  let discount = 0
  for (const s of sales) {
    if (s.shiftId !== shift.id || s.status === 'held') continue
    const pays = s.payments || []
    for (const p of pays) {
      const amt = Number(p.amount) || 0
      if (p.method === 'cash') cash += amt
      else card += amt
    }
    total += Number(s.total) || 0
    discount += Number(s.discount || 0) || 0
    refunds += Number(s.refundedAmount || 0) || 0
  }
  return {
    sales: r2(total),
    cash: r2(cash),
    card: r2(card),
    refunds: r2(refunds),
    expenses: 0,
    purchases: 0,
    discount: r2(discount),
    difference: r2(Number(shift.difference) || 0)
  }
}
