import type { User } from './types'

/**
 * التسلسل الإداري: كل مستخدم ليه `reportsTo` — اللي بيرفعله تقريره.
 * الشجرة بتقف عند مالك البيزنس أو عند اللي مالوش مدير.
 * كل الدوال هنا pure وبتشتغل على نفس قائمة المستخدمين اللي الشاشة شايفاها.
 */

export function byId(users: User[]): Map<string, User> {
  const m = new Map<string, User>()
  for (const u of users) m.set(u.id, u)
  return m
}

/** سلسلة الرفع من المستخدم لحد أعلى واحد: [المستخدم، مديره، مدير مديره، ...] */
export function chainOf(users: User[], id: string): User[] {
  const map = byId(users)
  const out: User[] = []
  const seen = new Set<string>()
  let cur = map.get(id)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    out.push(cur)
    const next = cur.reportsTo ? map.get(cur.reportsTo) : undefined
    // مدير من بيزنس تاني أو مستخدم مش موجود = السلسلة بتقف هنا
    if (!next || !next.businessIds.some((b) => cur!.businessIds.includes(b))) break
    cur = next
  }
  return out
}

/** هل الإسناد ده بيعمل دائرة؟ (A→B→A) — بنمشي لفوق من المدير المقترح */
export function wouldCycle(users: User[], userId: string, managerId?: string | null): boolean {
  if (!managerId) return false
  if (managerId === userId) return true
  const map = byId(users)
  const seen = new Set<string>()
  let cur = map.get(managerId)
  while (cur) {
    if (cur.id === userId) return true
    if (seen.has(cur.id)) return false
    seen.add(cur.id)
    cur = cur.reportsTo ? map.get(cur.reportsTo) : undefined
  }
  return false
}

/** اللي بيرفعوا للمدير ده مباشرة */
export function subordinates(users: User[], managerId: string): User[] {
  return users.filter((u) => u.reportsTo === managerId)
}

/** كل اللي تحت المدير ده (مباشر وغير مباشر) — بيستخدم في منع الدوائر في القائمة */
export function descendants(users: User[], managerId: string): User[] {
  const out: User[] = []
  const seen = new Set<string>([managerId])
  let level = subordinates(users, managerId)
  while (level.length) {
    const next: User[] = []
    for (const u of level) {
      if (seen.has(u.id)) continue
      seen.add(u.id)
      out.push(u)
      next.push(...subordinates(users, u.id))
    }
    level = next
  }
  return out
}

export type ChainLevel = 'branch-manager' | 'top-manager' | 'accountant' | 'owner'

export type ChainStep = { level: ChainLevel; label: string; ok: boolean; who?: string }

/**
 * خطوات الاعتماد في سلسلة الشخص: مدير الفرع → مدير أعلى → محاسب → المالك.
 * المحاسب = اللي معاه صلاحية التقارير ومش مدير (زي ما الأدوار الحالية).
 */
export function approvalSteps(users: User[], id: string): ChainStep[] {
  const chain = chainOf(users, id).slice(1) // من غير الشخص نفسه
  const manager = chain.find((u) => u.role === 'manager')
  const topManager = chain.filter((u) => u.role === 'manager')[1]
  const accountant = chain.find((u) => u.role !== 'manager' && u.role !== 'owner' && (u.permissions || []).includes('reports'))
  const owner = chain.find((u) => u.role === 'owner')
  return [
    { level: 'branch-manager', label: 'مدير الفرع', ok: !!manager, who: manager?.name },
    { level: 'top-manager', label: 'مدير أعلى', ok: !!topManager, who: topManager?.name },
    { level: 'accountant', label: 'محاسب', ok: !!accountant, who: accountant?.name },
    { level: 'owner', label: 'المالك', ok: !!owner, who: owner?.name }
  ]
}

export type ChainIssue = { id: string; kind: 'cycle' | 'orphan' | 'self'; text: string }

/** مشاكل السلسلة: دائرة · مدير مش موجود/بيزنس تاني · الشخص بيرفع لنفسه */
export function chainIssues(users: User[]): ChainIssue[] {
  const map = byId(users)
  const out: ChainIssue[] = []
  for (const u of users) {
    if (!u.reportsTo) continue
    if (u.reportsTo === u.id) {
      out.push({ id: u.id, kind: 'self', text: `${u.name}: بيرفع لنفسه` })
      continue
    }
    const mgr = map.get(u.reportsTo)
    if (!mgr || !mgr.businessIds.some((b) => u.businessIds.includes(b))) {
      out.push({ id: u.id, kind: 'orphan', text: `${u.name}: المدير مش موجود في نفس النشاط` })
      continue
    }
    if (wouldCycle(users, u.id, u.reportsTo)) out.push({ id: u.id, kind: 'cycle', text: `${u.name}: سلسلة دائرية` })
  }
  return out
}
