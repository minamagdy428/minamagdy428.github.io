/**
 * 345: أي كيان محتاج صلاحية إيه في السحابة — نسخة من `entity_perms` اللي في
 * الداتابيز. الكاشير مالوش دعوة يرفع `users` ولا `businesses`، ولو حاول
 * السيرفر بيرفض (403) والواجهة كانت بتطلع بانر إنذار كاذب إن «المزامنة فيها
 * مشكلة». دلوقتي الكيانات اللي مش من صلاحيته بتتشال من طابور الرفع من الأصل.
 */
export const ENTITY_PERM: Record<string, string> = {
  accounts: 'accounting.manage',
  attendance: 'hr.manage',
  branches: 'settings.manage',
  businesses: 'settings.manage',
  categories: 'menu.manage',
  customers: 'pos',
  employees: 'hr.manage',
  expenses: 'expenses.manage',
  inventory: 'inventory.manage',
  journalEntries: 'accounting.manage',
  memberships: 'memberships.manage',
  modifierGroups: 'menu.manage',
  payments: 'pos',
  products: 'menu.manage',
  purchases: 'inventory.manage',
  recipes: 'menu.manage',
  rolePresets: 'users.manage',
  sales: 'pos',
  // التقرير بيتولد من تقفيل الوردية، فالكاشير لازم يقدر يرفعه (مش صلاحية التقارير)
  reports: 'pos',
  shifts: 'pos',
  suppliers: 'inventory.manage',
  tables: 'pos',
  taxSettings: 'settings.manage',
  users: 'users.manage'
}

/**
 * الكيانات اللي لو رفعها فشل، البيع نفسه بيتأثر — بس دي اللي تستاهل بانر.
 * أي كيان تاني (زي `users`) بيتشال من الطابور أو بيفشل بصمت.
 */
export const SALES_CRITICAL = [
  'sales',
  'payments',
  'paymentTxns',
  'paymentAccounts',
  'stockMoves',
  'shifts',
  'customers',
  'products',
  'stockItems',
  'categories',
  'tables'
]

export const isSalesCritical = (entity: string) => SALES_CRITICAL.includes(entity)
