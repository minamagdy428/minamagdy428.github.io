// Deterministic demo data for the "مثال" account: one business that exercises every module.
import type { Brand, Branch, Business, RolePreset, User } from '../types'
import { PERMISSIONS } from '../types'
import { defaultWeekHours } from '../booking'

export const BIZ = 'biz_example'
export const B1 = 'br_ex_main'
export const B2 = 'br_ex_nasr'
export const B3 = 'br_ex_tag'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const rand = rng(20261228)
export const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]
export const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
export const money = (n: number) => Math.round(n * 100) / 100
export const iso = (d: Date) => d.toISOString()
export const now = new Date()
export const daysAgo = (n: number, h = 12, m = 0) => {
  const d = new Date(now)
  d.setDate(d.getDate() - n)
  d.setHours(h, m, 0, 0)
  return iso(d)
}
export const daysAhead = (n: number, h = 12, m = 0) => daysAgo(-n, h, m)
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayKey = dayKey(now)
export const dateAfter = (days: number) => {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  return dayKey(d)
}

const hours = (open = '10:00', close = '23:00', friday = '13:00') => {
  const w = defaultWeekHours(open, close)
  if (w['5']) w['5'] = { open: friday, close, closed: false }
  return w
}

export const businesses: Business[] = [
  {
    id: BIZ,
    accountNumber: 'MK-1001',
    name: 'مثال',
    type: 'restaurant',
    slug: 'example',
    phone: '+20 100 123 4567',
    address: '12 شارع الجيش — المعادي، القاهرة',
    whatsapp: '+201001234567',
    email: 'hello@example.test',
    currency: 'EGP',
    taxRate: 14,
    taxInclusive: false,
    taxMode: 'exclusive' as const,
    taxNumber: '512-345-678',
    commercialRegister: 'CR-2024-9911',
    receiptFooter: 'شكرًا لزيارتكم مثال — نتشرف بخدمتكم تاني',
    menuEnabled: true,
    onlineOrdering: true,
    ownerId: 'u_owner',
    active: true,
    plan: 'pl_pro',
    modules: ['pos', 'tables', 'appointments', 'memberships', 'sessions', 'products', 'inventory', 'customers', 'marketing', 'suppliers', 'reports', 'staff', 'settings', 'qr'],
    subscriptionStart: daysAgo(60).slice(0, 10),
    subscriptionEnd: dateAfter(305),
    maxBranches: 3,
    maxUsers: 8,
    maxBrands: 2,
    enabledLocales: ['ar', 'en', 'de', 'fr'],
    defaultLocale: 'ar',
    createdAt: daysAgo(120)
  }
]

export const branches: Branch[] = [
  { id: B1, businessId: BIZ, brandId: 'brd_main', name: 'الفرع الرئيسي — المعادي', address: '12 شارع الجيش، المعادي', phone: '+20 100 123 4567', chairs: 4, hours: hours(), active: true },
  { id: B2, businessId: BIZ, brandId: 'brd_express', name: 'فرع مدينة نصر', address: '8 شارع عباس العقاد، مدينة نصر', phone: '+20 100 765 4321', chairs: 3, hours: hours('11:00', '23:30'), active: true },
  { id: B3, businessId: BIZ, brandId: 'brd_main', name: 'فرع التجمع الخامس', address: 'داون تاون مول، التجمع', phone: '+20 100 555 1212', chairs: 2, hours: hours('12:00', '00:00'), active: true }
]

export const brands: Brand[] = [
  { id: 'brd_main', businessId: BIZ, name: 'مثال', primaryColor: '#dcaa45', secondaryColor: '#111827', receiptFooter: 'مثال — المذاق الأصلي', active: true },
  { id: 'brd_express', businessId: BIZ, name: 'مثال إكسبريس', primaryColor: '#10b981', secondaryColor: '#0f172a', receiptFooter: 'مثال إكسبريس — سريع وطازة', active: true }
]

const allPerms = PERMISSIONS.map((p) => p.key)

/** One template per role: the same role always gets the same permissions. */
const MANAGER_PERMS = ['pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments', 'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'staff'] as never[]
const CASHIER_PERMS = ['pos', 'discounts', 'customers'] as never[]

export const users: User[] = [
  {
    // مفيش باسورد معروف في الكود: الدخول لحساب العرض بيحصل من زرار «افتح الحساب التجريبي»
    // (جلسة جاهزة)، وأي حساب حقيقي بيبقى له باسورده اللي اتعمل بيه
    id: 'u_owner', name: 'مينا شحاتة', email: 'minafoodics@gmail.com', role: 'owner',
    businessIds: [BIZ], branchIds: [B1, B2, B3], permissions: allPerms, phone: '+20 121 178 9332',
    // الحساب التجريبي مالك **نشاطه** بس — مش مالك منصة: ممنوع يفتح /admin
    // أو يشوف بيانات أنشطة تانية (كان isPlatformOwner: true = ثغرة صلاحيات)
    active: true, isPlatformOwner: false, presetId: 'rp_owner', locale: 'ar', createdAt: daysAgo(120)
  },
  {
    id: 'u_manager', name: 'هشام عبد الله', email: 'manager@minakingpos.app', password: 'Manager@2026', role: 'manager',
    businessIds: [BIZ], branchIds: [B1, B2, B3],
    permissions: ['pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments', 'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'staff'],
    phone: '+20 100 111 2222', active: true, isPlatformOwner: false, presetId: 'rp_manager', locale: 'ar', createdAt: daysAgo(110)
  },
  {
    id: 'u_cashier', name: 'إبراهيم فتحي', email: 'cashier@minakingpos.app', password: 'Cashier@2026', role: 'cashier',
    businessIds: [BIZ], branchIds: [B1], permissions: ['pos', 'customers', 'discounts'],
    phone: '+20 100 222 3333', active: true, isPlatformOwner: false, presetId: 'rp_cashier', locale: 'ar', createdAt: daysAgo(95)
  },
  {
    id: 'u_waiter', name: 'أحمد سيد', email: 'waiter@minakingpos.app', password: 'Waiter@2026', role: 'cashier',
    businessIds: [BIZ], branchIds: [B1, B2], permissions: ['pos', 'tables', 'customers'],
    phone: '+20 100 333 4444', active: true, isPlatformOwner: false, presetId: 'rp_waiter', locale: 'ar', createdAt: daysAgo(90)
  },
  {
    id: 'u_accountant', name: 'سارة مصطفى', email: 'accountant@minakingpos.app', password: 'Account@2026', role: 'manager',
    businessIds: [BIZ], branchIds: [B1, B2, B3], permissions: ['reports', 'suppliers', 'inventory', 'customers'],
    phone: '+20 100 444 5555', active: true, isPlatformOwner: false, presetId: 'rp_accountant', locale: 'ar', createdAt: daysAgo(80)
  },
  {
    id: 'u_store', name: 'كريم الشريف', email: 'store@minakingpos.app', password: 'Store@2026', role: 'cashier',
    businessIds: [BIZ], branchIds: [B1, B2], permissions: ['inventory', 'products'],
    phone: '+20 100 555 6666', active: true, isPlatformOwner: false, presetId: 'rp_storekeeper', locale: 'ar', createdAt: daysAgo(75)
  },
  {
    id: 'u_marketing', name: 'نهى فتحي', email: 'marketing@minakingpos.app', password: 'Market@2026', role: 'cashier',
    businessIds: [BIZ], branchIds: [B1], permissions: ['marketing', 'customers', 'reports'],
    phone: '+20 100 666 7777', active: true, isPlatformOwner: false, presetId: 'rp_marketing', locale: 'en', createdAt: daysAgo(70)
  },
  {
    id: 'u_supervisor', name: 'يوسف عادل', email: 'supervisor@minakingpos.app', password: 'Super@2026', role: 'manager',
    businessIds: [BIZ], branchIds: [B1, B3],
    permissions: MANAGER_PERMS,
    phone: '+20 100 777 8888', active: true, isPlatformOwner: false, presetId: 'rp_supervisor', locale: 'ar', createdAt: daysAgo(60)
  }
]

export const rolePresets: RolePreset[] = [
  { id: 'rp_owner', name: 'مالك', base: 'owner', system: true, permissions: allPerms },
  { id: 'rp_manager', name: 'مدير', base: 'manager', system: true, permissions: ['pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments', 'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'staff'] },
  { id: 'rp_supervisor', name: 'مشرف', base: 'manager', system: true, permissions: ['pos', 'discounts', 'refunds', 'products', 'tables', 'appointments', 'customers', 'reports'] },
  { id: 'rp_accountant', name: 'محاسب', base: 'manager', system: true, permissions: ['reports', 'suppliers', 'inventory'] },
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
