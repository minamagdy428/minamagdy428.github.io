// الهيكل الثابت لأي حساب: إعدادات المنصة وقوالب الصلاحيات.
//
// ليه الملف ده موجود لوحده: الحساب الحقيقي مش محتاج ولا صف من بيانات العرض،
// وكان بيحمّلها كلها (٧٠ كيلو) في كل صفحة لأن `emptySeed()` كانت بتتنادى
// `buildSeed()` الأول. دلوقتي البيانات التجريبية لوحدها في `seed.ts` وبتتحمّل
// وقت الحاجة بس، وده بيوصل لكل حساب.
import type { RolePreset, Tables } from './types'
import { PERMISSIONS } from './types'

const allPerms = PERMISSIONS.map((p) => p.key)

export const rolePresets: RolePreset[] = [
  { id: 'rp_owner', name: 'مالك', base: 'owner', system: true, permissions: allPerms },
  { id: 'rp_manager', name: 'مدير', base: 'manager', system: true, permissions: ['pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments', 'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'accounting', 'online', 'staff'] },
  { id: 'rp_supervisor', name: 'مشرف', base: 'manager', system: true, permissions: ['pos', 'discounts', 'refunds', 'products', 'tables', 'appointments', 'customers', 'reports', 'accounting', 'online'] },
  { id: 'rp_accountant', name: 'محاسب', base: 'manager', system: true, permissions: ['reports', 'accounting', 'suppliers', 'inventory'] },
  { id: 'rp_cashier', name: 'كاشير', base: 'cashier', system: true, permissions: ['pos', 'discounts', 'customers'] },
  { id: 'rp_waiter', name: 'ويتر / صالة', base: 'cashier', system: true, permissions: ['pos', 'tables'] },
  { id: 'rp_storekeeper', name: 'أمين مخزن', base: 'cashier', system: true, permissions: ['inventory', 'products'] },
  { id: 'rp_marketing', name: 'مسؤول تسويق', base: 'cashier', system: true, permissions: ['marketing', 'customers'] }
]

export const platform = {
  availableLocales: ['ar', 'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'tr', 'ur', 'hi', 'ru', 'zh', 'ja', 'ko', 'id'],
  localesVersion: 2,
  currency: 'EGP',
  taxRate: 14,
  plans: [
    { id: 'pl_starter', name: 'باقة مجانية', price: 0, maxBranches: 1, maxUsers: 2, modules: ['pos', 'products', 'reports'] },
    // 369: التوصيل باقة نمو · ملك الدفع احترافية · KDS تابع للكاشير (pos)
    { id: 'pl_growth', name: 'باقة نمو', price: 499, maxBranches: 3, maxUsers: 10, modules: ['pos', 'tables', 'delivery', 'products', 'inventory', 'customers', 'reports', 'qr'] },
    { id: 'pl_pro', name: 'الباقة الاحترافية', price: 1000, maxBranches: 20, maxUsers: 50, modules: ['pos', 'tables', 'delivery', 'pay', 'appointments', 'memberships', 'sessions', 'products', 'inventory', 'customers', 'marketing', 'reports', 'qr'] }
  ],
  templates: [
    { id: 'tpl_restaurant', name: 'قالب مطعم', note: 'أصناف + طاولات + منيو QR' },
    { id: 'tpl_salon', name: 'قالب صالون', note: 'خدمات + مواعيد + كراسي' },
    { id: 'tpl_gym', name: 'قالب جيم', note: 'اشتراكات + حصص يومية' },
    { id: 'tpl_play', name: 'قالب بلايستيشن', note: 'أجهزة + جلسات بالوقت' }
  ]
}

/**
 * كل مجموعة لازم تكون موجودة في `Tables` — الحساب الحقيقي بيبدأ من هنا، فلو
 * حد ضاف مجموعة جديدة في `Tables` ونساها هنا، الـtype check بيقف هنا بدل ما
 * الشاشة تقع على `undefined` في المتصفح.
 */
const SHAPE: Record<Exclude<keyof Tables, 'diagnostics'>, true> = {
  users: true,
  businesses: true,
  branches: true,
  brands: true,
  categories: true,
  products: true,
  modifierGroups: true,
  combos: true,
  customers: true,
  suppliers: true,
  expenses: true,
  sales: true,
  paymentAccounts: true,
  paymentTxns: true,
  shifts: true,
  stockMoves: true,
  purchaseOrders: true,
  tables: true,
  tableSections: true,
  reservations: true,
  waitlist: true,
  appointments: true,
  plans: true,
  members: true,
  checkIns: true,
  devices: true,
  sessions: true,
  coupons: true,
  pointsTxns: true,
  manualEntries: true,
  auditLog: true,
  purchaseInvoices: true,
  alerts: true,
  rolePresets: true,
  priceLists: true,
  wholesaleOrders: true,
  workShifts: true,
  attendance: true,
  advances: true,
  payroll: true,
  stockItems: true,
  stockCategories: true,
  recipes: true,
  platform: true
}

/**
 * بيانات البداية لحساب حقيقي: **من غير أي حساب أو بيزنس جاهز**.
 * الـseed فيه حساب مالك المنصة وبيزنس «مثال» — دول بتوع وضع العرض بس.
 * أي متصفح جديد كان بياخد نسخة منهم في البيانات الحقيقية، يعني أي حد يعرف
 * الباسورد الافتراضي يقدر يدخل كمالك المنصة، وبيزنس وهمي بيقعد في حساباته.
 */
export function emptySeed(): Tables {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(SHAPE)) out[key] = []
  // قوالب الصلاحيات وإعدادات المنصة مش بيانات عرض — أي حساب محتاجهم
  out.rolePresets = rolePresets
  out.platform = platform
  return out as unknown as Tables
}
