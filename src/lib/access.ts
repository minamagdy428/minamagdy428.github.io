import type { Branch, BranchGrant, Permission, Role, User } from './types'

/**
 * نطاق «كل الفروع» — بيغطي الفروع الحالية وأي فرع يتضاف بعدين.
 * مستخدم عنده النطاق ده بيشوف كل فروع البيزنس من غير ما نعدّل صفوفه.
 */
export const ALL_BRANCHES = 'all' as const

/** دور المستخدم جوه نطاق فرع معيّن — أو null لو الفرع مش في نطاقه */
export type BranchRole = { branchId: string; role: Role }

/**
 * نطاقات المستخدم. المصدر الجديد `branchGrants`، والقديم (`role` + `permissions` +
 * `branchIds`) بيتحوّل لنطاقات تلقائيًا — فالبيانات اللي اتسجلت قبل التحديث
 * بتشتغل زي ما هي من غير أي ترحيل يدوي.
 *
 * `branchGrants: []` معناها «مفيش وصول خالص» — مش «كل الفروع».
 */
export function grantsOf(user: User | null | undefined): BranchGrant[] {
  if (!user) return []
  const list = user.branchGrants
  if (Array.isArray(list)) return list.filter((g) => g && !!g.branchId)
  const role = user.role
  const permissions = user.permissions || []
  const ids = user.branchIds || []
  if (ids.length) return ids.map((id) => ({ branchId: id, role, permissions }))
  return [{ branchId: ALL_BRANCHES, role, permissions }]
}

/** هل المستخدم ده مالوش أي نطاق؟ (مستخدم من غير فرع = ميتعملش) */
export function missingBranch(user: User | null | undefined): boolean {
  if (!user) return true
  if (user.isPlatformOwner) return false
  return grantsOf(user).length === 0
}

/** هل المستخدم شايف كل الفروع؟ (مالك المنصة · مالك البيزنس · نطاق «كل الفروع») */
export function seesAllBranches(user: User | null | undefined): boolean {
  if (!user) return false
  if (user.isPlatformOwner || user.role === 'owner') return true
  return grantsOf(user).some((g) => g.branchId === ALL_BRANCHES || g.role === 'owner')
}

/**
 * الفروع اللي المستخدم شايفها: 'all' أو قائمة IDs.
 * الفروع المختارة بالاسم وبس — الفرع اللي اتشال من البيزنس مابيدخلش.
 */
export function branchScopeIds(user: User | null | undefined, branches: Branch[]): string[] | 'all' {
  if (!user) return []
  if (seesAllBranches(user)) return ALL_BRANCHES
  const ids = new Set<string>()
  for (const g of grantsOf(user)) {
    if (g.branchId === ALL_BRANCHES) return ALL_BRANCHES
    ids.add(g.branchId)
  }
  return branches.filter((b) => ids.has(b.id)).map((b) => b.id)
}

/** هل الفرع ده داخل نطاق المستخدم؟ (من غير فرع = سؤال «عنده أي وصول؟») */
export function hasBranchAccess(user: User | null | undefined, branchId?: string | null): boolean {
  if (!user) return false
  if (seesAllBranches(user)) return true
  const grants = grantsOf(user)
  if (!branchId) return grants.length > 0
  return grants.some((g) => g.branchId === ALL_BRANCHES || g.branchId === branchId)
}

/**
 * الصلاحية على فرع: نفس الاسم اللي الشاشات بتنادي عليه.
 * من غير `branchId` = «عنده الصلاحية في أي فرع؟» (للقوائم والأزرار العامة).
 * وبـ`branchId` = «عنده الصلاحية في الفرع ده تحديدًا؟».
 */
export function can(user: User | null | undefined, perm: Permission, branchId?: string | null): boolean {
  if (!user) return false
  if (user.isPlatformOwner) return true
  for (const g of grantsOf(user)) {
    if (branchId && g.branchId !== ALL_BRANCHES && g.branchId !== branchId) continue
    if (g.role === 'owner') return true
    if ((g.permissions || []).includes(perm)) return true
  }
  return false
}

/** دور المستخدم في فرع: بيستخدم في الترقية والتسلسل (مين بيرفع لمين) */
export function roleIn(user: User | null | undefined, branchId?: string | null): Role | null {
  if (!user) return null
  if (user.isPlatformOwner) return 'owner'
  const grants = grantsOf(user)
  const hit = branchId ? grants.find((g) => g.branchId === ALL_BRANCHES || g.branchId === branchId) : grants[0]
  return hit ? hit.role : null
}

/** الفروع اللي المستخدم يقدر ياخد فيها صلاحية معيّنة — لتحديد فرع الوردية الافتراضي */
export function branchesWith(user: User | null | undefined, perm: Permission, branches: Branch[]): string[] {
  if (!user) return []
  if (seesAllBranches(user)) return branches.map((b) => b.id)
  const ids = new Set<string>()
  for (const g of grantsOf(user)) {
    if (g.branchId === ALL_BRANCHES) return branches.map((b) => b.id)
    if (g.role === 'owner' || (g.permissions || []).includes(perm)) ids.add(g.branchId)
  }
  return branches.filter((b) => ids.has(b.id)).map((b) => b.id)
}

/**
 * سجل مالوش فرع (قديم أو مشترك) بيتحسب في كل الفروع — نفس قاعدة `inBranch`.
 * السجل اللي ليه فرع بيتشال لو الفرع برّه النطاق.
 */
export function inScope(scope: string[] | 'all', branchId?: string | null): boolean {
  if (scope === 'all') return true
  if (!branchId) return true
  return scope.includes(branchId)
}

/** نسخة السجل اللي بتنزل على الجهاز: السجل من غير فرع بيفضل (مشترك)، والباقي بيتفلتر */
export function keepRow(scope: string[] | 'all', row: { branchId?: string | null }): boolean {
  if (scope === 'all') return true
  const b = row?.branchId
  if (!b) return true
  return scope.includes(b)
}
