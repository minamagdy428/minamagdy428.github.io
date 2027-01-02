'use client'
import { refundStateOf } from '@/lib/refunds'
import { NO_COMPARE_FIELD, sameValue, stableStr } from '@/lib/stable'
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Appointment,
  Branch,
  Business,
  CartLine,
  Category,
  Customer,
  OrderType,
  Permission,
  PointsTxn,
  Product,
  Sale,
  Tables,
  TableName,
  User
} from '@/lib/types'
import { accentRamp, isHexAccent } from '@/lib/color'
import { isRtl } from '@/i18n'
import { writeLocale } from '@/i18n/useT'
import { migrateDeviceBranches, migrateProductBranchStock, migrateStockByBranch, seedMap, withBranchDelta } from '@/lib/stock-scope'
import { PERMISSIONS } from '@/lib/types'
import { emptySeed } from '@/lib/seed-base'
import { expectedCashOf } from '@/lib/metrics'
import { clearUnsynced } from '@/lib/unsynced'
import { SEQ_PER_DEVICE, composeSaleNumber, getDeviceCode, markIssued, resolveDeviceCode } from '@/lib/device-code'
import { AUDIT_LOCAL_CAP, compactStorage, highestKnownNumber, reserveNumberBlock, bootstrapPull, commitPullCursor, capAuditLog, getTombstones, isRowPending, markDeleted, markLocalEdit, mergeLocalOnlyRows, clearAllLocalEdits, pendingEditCount, pendingEditKeys, pendingEditsSummary, purgeSecretFields, quarantineSummary, saveLastSync } from '@/lib/sync'
import { mergeDocs } from '@/lib/merge-docs'
import { approverChain, totalsOfShift } from '@/lib/reports'
import { branchScopeIds, can as canAccess, missingBranch } from '@/lib/access'
import { wouldCycle } from '@/lib/chain'
import { sellingBlocked } from '@/lib/trial'
import { checkPassword } from '@/lib/password'
import { buildReceipt, etaConfigured, etaDrain, etaEnqueue, etaNextNumber, etaPrevUuid } from '@/lib/eta'
import { hashPassword, isHashed, needsHashing, verifyPassword } from '@/lib/passwords'
import { DEMO_DATA_KEY, exitDemo, isDemo } from '@/lib/demo-mode'
import { GENESIS_PIH, canonicalInvoice, chainHash, invoiceUuid } from '@/lib/zatca-chain'
import { idbFallback, kvClaimNumber, kvClaimSaleNumber, kvGet, kvMergeSet, kvReleaseNumber, kvSet, kvSetNumberFloor, outboxAdd, outboxDelete, outboxList } from '@/lib/db'
import { addDays, dateKey, hhmmToMinutes, minutesToHHMM, setDateLocale, sum, timeKey, uid } from '@/lib/utils'
import { defaultWeekHours, isSlotFree, servicesDuration, servicesPrice } from '@/lib/booking'
import { cartTotals, taxModeOf } from '@/lib/cart'
import { loyaltyOf, maxRedeemAmount, pointsEarned, pointsForAmount, pointsValue } from '@/lib/loyalty'
import {
  abortActiveSync,
  beginSyncAbort,
  endSyncAbort,
  traceFlush,
  traceMark,
  checkCloud,
  getClaimCode,
  getCloudCfg,
  joinWithCode,
  getSession as getCloudSession,
  setCloudCfg,
  signIn as cloudSignInApi,
  signUp as cloudSignUpApi,
  signOutCloud,
  saveSession as restoreCloudSession,
  resetSnapshots,
  lastSyncResult,
  lastSyncError,
  syncNow,
  staffRestore,
  isDeletedAccount,
  setDeletedAccounts,
  fetchAllRows,
  fetchEntityRows,
  myCloudKeys,
  findMyAccounts,
  amIPlatformAdmin,
  deviceId,
  type CloudCfg,
  type SyncStatus
} from '@/lib/sync'

/**
 * قايمة الحسابات الممسوحة، متخزنة دقيقة واحدة: كل الأجهزة بتقراها، وأي جهاز
 * عنده نسخة قديمة من حساب ممسوح بيمسحها محليًا ويمتنع عن رفعها.
 */
let deletedCache: { at: number; keys: string[] } = { at: 0, keys: [] }
/** بيمنع إعادة محاولة استرجاع الموظف أكتر من مرة في نفس محاولة الدخول */
let staffTried = false
async function loadDeletedAccounts(force = false): Promise<string[]> {
  const fresh = Date.now() - deletedCache.at < 60_000
  if (!force && fresh) return deletedCache.keys
  const keys = await fetchDeletedAccounts()
  deletedCache = { at: Date.now(), keys }
  return keys
}

/** Accounts the platform deleted on this device: signing in has to say so. */
function deletedAccountFor(email: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    const list = JSON.parse(localStorage.getItem('mkp-deleted-accounts') || '[]') as { emails?: string[] }[]
    const clean = email.trim().toLowerCase()
    return list.some((row) => (row.emails || []).map((e) => String(e).toLowerCase()).includes(clean))
  } catch {
    return false
  }
}
import { fetchDeletedAccounts, platformListAccounts } from '@/lib/public-site'

/**
 * بيانات وضع العرض — بتتحمّل وقت الحاجة بس. كانت متستوردة استاتيك في الستور،
 * فكل حساب حقيقي (وكل صفحة) كان بينزّل ٧٠ كيلو بيانات تجريبية مابيستخدمهاش.
 */
async function demoSeed(): Promise<Tables | null> {
  if (!isDemo()) return null
  try {
    const mod = await import('@/lib/seed')
    return mod.buildSeed()
  } catch {
    return null
  }
}

const DATA_KEY = 'mkp.data.v1'

/**
 * Data saved by an older build can miss newer collections (rolePresets, platform.availableLocales, ...).
 * Merge whatever was stored on top of a fresh seed so a returning browser never crashes on a missing key.
 */
function mergeStored(stored: Partial<Tables>, base?: Tables): Tables {
  // وضع العرض بياخد بيانات العرض؛ الحساب الحقيقي بيبدأ فاضي (مفيش حساب جاهز ولا بيزنس وهمي)
  const seed = base || emptySeed()
  const merged: Tables = { ...seed, ...(stored as Tables) }
  merged.platform = { ...seed.platform, ...(stored.platform || {}) }
  // Arabic names for the default plans (older saved data still holds the English ones).
  const planNames: Record<string, string> = { Starter: 'باقة مجانية', Growth: 'باقة نمو', Pro: 'باقة احترافية' }
  merged.platform.plans = (merged.platform.plans || []).map((p) => (planNames[p.name] ? { ...p, name: planNames[p.name] } : p))
  // v2: every language is on by default platform-wide; older saved data predates that.
  if ((stored.platform?.localesVersion ?? 1) < 2) {
    merged.platform.availableLocales = seed.platform.availableLocales
    merged.platform.localesVersion = 2
  }
  for (const key of Object.keys(seed) as (keyof Tables)[]) {
    if (merged[key] === undefined || merged[key] === null) (merged as never as Record<string, unknown>)[key as string] = seed[key]
  }
  // One template per role: an account created before the templates existed must
  // not keep an odd permission set. Applied on every load, so data pulled from
  // the cloud is normalised too.
  const managerPerms = [
    'pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments',
    'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'staff'
  ] as never[]
  const cashierPerms = ['pos', 'discounts', 'customers'] as never[]
  merged.users = (merged.users || seed.users).map((u) => {
    if (u.isPlatformOwner || u.role === 'owner') return { ...u, permissions: u.permissions || [] }
    return { ...u, permissions: u.role === 'manager' ? managerPerms : cashierPerms }
  })
  merged.businesses = (merged.businesses || seed.businesses).map((b) =>
    b.approval === 'pending' && b.active !== false ? { ...b, approval: 'approved' as const } : b
  )
  // two devices can create the same staff email offline: keep one account per
  // email (the newest) so a login can never match the wrong person
  const byEmail = new Map<string, (typeof merged.users)[number]>()
  merged.users.forEach((u) => {
    const key = String(u.email || '').toLowerCase()
    if (!key) return
    const seen = byEmail.get(key)
    if (!seen || String(u.createdAt || '') > String(seen.createdAt || '')) byEmail.set(key, u)
  })
  merged.users = merged.users.filter((u) => {
    const key = String(u.email || '').toLowerCase()
    return !key || byEmail.get(key)?.id === u.id
  })
  // 518: تواريخ ناقصة في صفوف قديمة (فواتير/ورديات/جلسات) كانت بتوقّع الشاشات
  // لأن التنسيق بيقرا `getTime` على undefined. بنملأ الغايب من أقرب حقل تاريخ
  // موجود (أو وقت التحميل) — من غير ما نغيّر أي رقم أو مبلغ حقيقي.
  // 551: سجلات محلية متضخمة (diagnostics 11,260 · auditLog 9,905) كانت بتتلف في
  // كل diff/merge وتاكل ~24 ثانية شغل محلي في الدورة. السقوف بقت صريحة.
  merged.diagnostics = (merged.diagnostics || []).slice(0, 200)
  // 548: سجل التدقيق بيتحفظ بحد 5,000 صف مش 500 — السقف القديم كان بيقص
  // الصفوف اللي بتنزل من السيرفر فورًا، فالجهاز الجديد يفضل على نفس العدد.
  merged.auditLog = (merged.auditLog || []).slice(0, AUDIT_LOCAL_CAP)
  const nowIso = new Date().toISOString()
  const repaired: Record<string, number> = {}
  const bump = (k: string) => {
    repaired[k] = (repaired[k] || 0) + 1
  }
  merged.sales = (merged.sales || []).map((x) => {
    const at = String(x.at || (x as { createdAt?: string }).createdAt || '') || nowIso
    if (!x.at) bump('sales.at')
    const refunds = (x.refunds || []).map((r) => (r.at ? r : { ...r, at }))
    return { ...x, at, ...(refunds.length ? { refunds } : {}) }
  })
  merged.shifts = (merged.shifts || []).map((x) => {
    const openedAt = String((x as { openedAt?: string }).openedAt || (x as { at?: string }).at || (x as { createdAt?: string }).createdAt || '') || nowIso
    if (!(x as { openedAt?: string }).openedAt) bump('shifts.openedAt')
    return { ...x, openedAt }
  })
  merged.sessions = (merged.sessions || []).map((x) => {
    const startedAt = String((x as { startedAt?: string }).startedAt || (x as { createdAt?: string }).createdAt || '') || nowIso
    if (!(x as { startedAt?: string }).startedAt) bump('sessions.startedAt')
    return { ...x, startedAt }
  })
  if (Object.keys(repaired).length) {
    try {
      localStorage.setItem('mkp-dates-repair', JSON.stringify({ at: nowIso, fixed: repaired }))
    } catch {
      /* ignore */
    }
  }
  // أمان: علامة «لازم يغيّر الباسورد» بتتحط في مسار التحميل (قبل الهاش) —
  // شوف markLegacyDefaultPasswords تحت.
  return merged
}
const SESSION_KEY = 'mkp.session'
const BIZ_KEY = 'mkp.business'
const OPENED_KEY = 'mkp.opened'
const BRANCH_KEY = 'mkp.branch'

/** 452: الفرع بيتحفظ للتاب الحالي (sessionStorage) وبيتسجل كآخر اختيار
 *  للتابات الجديدة (localStorage) — التابات مابيغيّروش فرع بعض. */
function saveBranchId(id: string) {
  // 452: التاب الحالي
  try {
    sessionStorage.setItem(BRANCH_KEY, id)
  } catch {
    /* ignore */
  }
  // 457: و«آخر اختيار» للتابات الجديدة. كان هنا نداء لنفس الدالة (تكرار لا نهائي
  // بيتمسك في catch) فـlocalStorage **عمره ما اتكتب** — أي تاب جديد كان بيفتح على
  // الفرع الأول (الرئيسي) والبيعة تتحفظ على فرع غلط.
  try {
    localStorage.setItem(BRANCH_KEY, id)
  } catch {
    /* ignore */
  }
}

export interface CheckoutInput {
  lines: CartLine[]
  orderType: OrderType
  tableId?: string
  customerId?: string
  discountType: 'none' | 'percent' | 'fixed'
  discountValue: number
  couponCode?: string
  tip: number
  payments: { method: Sale['payments'][number]['method']; amount: number }[]
  note?: string
  status?: 'paid' | 'held' | 'partial'
  source?: 'pos' | 'qr' | 'booking'
  branchId?: string
  /** T8: فاتورة معلّقة بترجع للدفع — نفس الصف ونفس الرقم، مش فاتورة جديدة */
  resumeId?: string
  /** 448: رقم اتخصّص ذرّيًا قبل البيع — الطباعة لازم تطابق اللي اتحفظ */
  numberOverride?: number
  /** 463: خصم فوق الحد لازم اعتماد مدير + سبب */
  discountApprovedBy?: string
  discountReason?: string
}

interface Ctx {
  ready: boolean
  data: Tables
  user: User | null
  business: Business | null
  branch: Branch | null
  businesses: Business[]
  branches: Branch[]
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string; choices?: { key: string; name: string }[] }>
  restoreFromCloud: (email: string, password: string, onlyKey?: string) => Promise<{ ok: boolean; error?: string; choices?: { key: string; name: string }[] }>
  loginWithPin: (pin: string) => Promise<{ ok: boolean; error?: string; name?: string }>
  importCloudAccount: (cloudKey: string) => Promise<{ ok: boolean; error?: string; businessId?: string }>
  logout: () => void
  switchBusiness: (id: string) => void
  createBusiness: (input: {
    name: string
    type: Business['type']
    accountNumber: string
    phone?: string
    address?: string
    branchName?: string
    currency?: string
    defaultLocale?: string
    taxRate?: number
    maxBranches?: number
    maxUsers?: number
    maxBrands?: number
    plan?: string
  }) => { ok: boolean; error?: string; id?: string }
  setBusinessActive: (id: string, active: boolean) => void
  /** activates a waiting account and puts its site live when it already has a menu */
  approveAndPublish: (id: string) => Promise<{ ok: boolean; published: boolean }>
  /** Remove a whole business account from this device: the business, every row
   *  that belongs to it, and the people whose only business it was. */
  deleteBusinessAccount: (id: string) => void
  /** the same for every account still waiting for approval */
  approveAllPending: () => Promise<{ count: number; published: number }>
  createBusinessOwner: (businessId: string, input: { name: string; email: string; password: string }) => { ok: boolean; error?: string }
  onlineToSale: (payload: {
    customerName?: string
    phone?: string
    address?: string
    note?: string
    lines?: { productId: string; name: string; price: number; qty: number }[]
    mode?: string
    total?: number
    payment?: Sale['payment']
  }) => Sale | null
  registerBusiness: (input: {
    ownerName: string
    businessName: string
    phone: string
    email: string
    password: string
    currency: string
    locale?: string
  }) => Promise<{ ok: boolean; error?: string }>
  setBusinessModules: (id: string, modules: string[]) => void
  setBusinessPlan: (id: string, plan: string) => void
  updatePlatform: (patch: Partial<Tables['platform']>) => void
  savePreset: (preset: Tables['rolePresets'][number]) => void
  deletePreset: (id: string) => void
  setSubscription: (id: string, start: string, end: string, plan?: string) => void
  setTheme: (theme: { mode: 'dark' | 'light' | 'auto'; accent: string }) => void
  setLocale: (locale: string) => void
  setBusinessLocales: (id: string, locales: string[]) => void
  setBusinessLimits: (id: string, limits: { maxBranches?: number; maxUsers?: number; maxBrands?: number }) => void
  persistMany: (patch: Partial<Tables>) => void
  setBusinessFlags: (id: string, flags: { menuEnabled?: boolean; onlineOrdering?: boolean }) => void
  setPlatformLocales: (locales: string[]) => void
  switchBranch: (id: string) => void
  /** الصلاحية على فرع: من غير فرع = في أي فرع، وبالفرع = في الفرع ده تحديدًا */
  can: (perm: Permission, branchId?: string | null) => boolean
  /** الفروع اللي المستخدم شايفها — 'all' أو قائمة IDs (من نطاقات الوصول) */
  myBranchIds: string[] | 'all'
  rows: <T extends { businessId?: string; id: string }>(table: TableName) => T[]
  insert: <T extends { id: string }>(table: TableName, row: T) => void
  /** 467: تحديث جماعي في كتابة واحدة — بيرجع عدد الصفوف اللي اتغيرت فعلًا */
  bulkUpdate: (table: TableName, patches: { id: string; patch: Record<string, unknown> }[]) => number
  /** 460: تحصيل المتبقي على فاتورة مدفوعة جزئيًا — دفعة جديدة، مش تعديل القديمة */
  collectRemaining: (saleId: string, method: string, amount?: number) => number
  update: <T extends { id: string }>(table: TableName, id: string, patch: Partial<T>) => void
  remove: (table: TableName, id: string) => void
  checkout: (input: CheckoutInput) => Sale
  refundSale: (saleId: string, reason?: string, amount?: number, approvedBy?: string) => void
  changeOwnPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>
  voidSale: (saleId: string, reason?: string, approvedBy?: string) => void
  setStaffPin: (pin: string) => Promise<{ ok: boolean; error?: string }>
  hasStaffPin: () => boolean
  checkManager: (secret: string) => Promise<boolean>
  checkManagerWho: (secret: string) => Promise<string | null>
  resumeHeld: (saleId: string) => void
  deleteHeld: (saleId: string) => void
  nextSaleNumber: (branchId?: string) => number
  /** 448: احجز رقم الفاتورة قبل الحفظ — التبويبات بتتشارك العدّاد في معاملة واحدة */
  claimSaleNumber: (branchId?: string) => Promise<number>
  /** 500: ترجيع رقم اتحجز وماحصلتش بيعة — مفيش فجوات من غير فاتورة */
  releaseSaleNumber: (n: number) => void
  /** 502: حالة بلوك الأرقام الحالي — للعرض في الإعدادات */
  currentBlock: () => { from: number; to: number; next: number } | null
  /** 473: إعادة تحميل كل البيانات من السحابة (خطة نجاة لأي جهاز فاضي) */
  reloadFromCloud: () => Promise<{ ok: boolean; rows: number; applied: number; error?: string }>
  /** 473: لسه بنسحب بيانات الحساب من السحابة — الوييزارد مايظهرش قبلها */
  booting: boolean
  /** 473.4: السحابة **أكدت** إن الحساب فاضي — الوييزارد بيظهر بس ساعتها */
  cloudEmpty: boolean
  /** 483: تحذير تخزين (localStorage أو المستند قرب حد المتصفح) — فاضي = مفيش تحذير */
  storageWarn: string
  /** 451: تأكيد إن الفاتورة اتكتبت فعلًا قبل طباعة الإيصال */
  confirmSaved: (saleId: string) => Promise<boolean>
  openShift: (openingCash: number, note?: string) => void
  closeShift: (closingCash: number, note?: string) => void
  currentShift: () => Tables['shifts'][number] | null
  adjustStock: (productId: string, type: 'in' | 'out' | 'adjust', qty: number, reason?: string) => void
  /** P0-1: جرد مواد المخزون الخام — يعدّل رصيد المادة نفسها ويسجّل حركة */
  adjustStockItem: (itemId: string, newQty: number, reason?: string) => { ok: boolean; delta?: number }
  /** تحويل مخزون بين فرعين: خصم من المصدر وإضافة للهدف في عملية واحدة */
  transferStock: (input: { fromBranchId: string; toBranchId: string; lines: { productId: string; qty: number }[] }) => { ok: boolean; error?: string }
  /** تسجيل هالك: بيخصم من الرصيد ويسجل الحركة بقيمتها */
  wasteStock: (input: { kind: 'product' | 'item'; id: string; qty: number; reason: string }) => void
  receivePO: (poId: string) => void
  checkInMember: (memberId: string) => { ok: boolean; error?: string }
  startSession: (deviceId: string, customerName?: string) => void
  endSession: (sessionId: string) => Sale | null
  bookAppointment: (input: {
    branchId: string
    serviceIds: string[]
    staffId: string
    chairNo: number
    date: string
    start: string
    customerName: string
    phone?: string
    customerId?: string
    source?: 'pos' | 'online'
    note?: string
  }) => { ok: boolean; error?: string; appointment?: Appointment }
  online: boolean
  pendingCount: number
  flushOutbox: () => Promise<number>
  demoNotice: boolean
  ackDemoNotice: () => void
  resetDemo: () => void
  reload: () => Promise<void>
  cloud: {
    configured: boolean
    email: string | null
    status: SyncStatus
    lastSync: string
    error: string
    synced: number
    joinCode: string
  }
  setCloud: (cfg: CloudCfg | null) => Promise<{ ok: boolean; error?: string }>
  cloudSignIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>
  cloudSignUp: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>
  cloudSignOut: () => void
  cloudSync: () => Promise<{ ok: boolean; error?: string }>
  /** re-uploads every row of this business to the cloud */
  forceUpload: () => Promise<{ ok: boolean; error?: string }>
  cloudJoin: (code: string) => Promise<{ ok: boolean; error?: string }>
  alerts: { id: string; kind: string; title: string; body: string; at: string }[]
}

/**
 * Which shop a person lands on when they sign in. The platform owner lands on
 * their OWN shop — never on a customer account that happens to be on the device
 * — and everyone else lands on a shop they belong to. The stored "last key" is
 * deliberately ignored: it is a device hint, not an identity.
 */
/**
 * The account a platform owner calls their own shop, decided from the cloud's
 * member lists: the account where they are the ONLY member. Falls back to the
 * oldest account they hold. The answer is stored on the user record so it never
 * has to be guessed again — and it never comes from the device's last key.
 */
async function resolveHomeAccount(me: User, keys: { cloud_key: string; members: string[] }[]): Promise<string> {
  const mine = keys.filter((a) => (a.members || []).map((m) => String(m).toLowerCase()).includes((me.email || '').toLowerCase()))
  if (!mine.length) return ''
  const solo = mine.filter((a) => (a.members || []).length === 1)
  if (!solo.length) return ''
  return [...solo].sort((a, b) => a.cloud_key.localeCompare(b.cloud_key))[0].cloud_key
}

/** Accounts the owner opened from the panel just to manage them. */
function openedAccounts(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPENED_KEY) || '[]') as string[]
  } catch {
    return []
  }
}

function markOpened(accountNumber: string) {
  const list = openedAccounts()
  const key = accountNumber.toUpperCase()
  if (!list.includes(key)) localStorage.setItem(OPENED_KEY, JSON.stringify([...list, key]))
}

function homeBusinessFor(list: Business[], me: User): Business | undefined {
  if (!me.isPlatformOwner) return list.find((b) => (me.businessIds || []).includes(b.id))
  const opened = openedAccounts()
  // a customer account opened for management is never the owner's home, and an
  // account with no creation date is treated as the newest so it can't win by
  // accident
  const real = list.filter(
    (b) => !b.imported && !opened.includes(String(b.accountNumber || '').toUpperCase())
  )
  const pool = real.length ? real : list.filter((b) => !b.imported)
  const fallback = pool.length ? pool : list
  const oldest = [...fallback].sort(
    (a, b) => String(a.createdAt || '9999').localeCompare(String(b.createdAt || '9999'))
  )[0]
  return oldest || fallback.find((b) => b.ownerId === me.id) || list[0]
}

const AppCtx = createContext<Ctx | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [data, setData] = useState<Tables>(() => emptySeed())
  // تنبيه الديمو (مرة واحدة في الجلسة) — أي كتابة في الديمو للعرض بس
  const [demoNotice, setDemoNotice] = useState(() => {
    if (typeof window === 'undefined' || !isDemo()) return false
    // التحذير بيفضل ظاهر لحد ما المستخدم يدوس «فهمت» (مرة واحدة في الجلسة)
    return sessionStorage.getItem('mkp-demo-notice') === '1' && sessionStorage.getItem('mkp-demo-ack') !== '1'
  })
  const [userId, setUserId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? localStorage.getItem(SESSION_KEY) : null
  )
  const [businessId, setBusinessId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? localStorage.getItem(BIZ_KEY) : null
  )
  // 452: الفرع المختار **حالة لكل تاب**. كان في localStorage، فالتاب التاني
  // بيغيّر فرع التاب الأول، وبيعة في تاب تتسجل على فرع تاب تاني.
  const [branchId, setBranchId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      return sessionStorage.getItem(BRANCH_KEY) || localStorage.getItem(BRANCH_KEY)
    } catch {
      return localStorage.getItem(BRANCH_KEY)
    }
  })
  const [online, setOnline] = useState(true)
  const [pendingCount, setPendingCount] = useState(0)
  const [cloud, setCloudState] = useState<{
    configured: boolean
    email: string | null
    status: SyncStatus
    lastSync: string
    error: string
    synced: number
  }>({ configured: false, email: null, status: 'off', lastSync: '', error: '', synced: 0, joinCode: '' })
  const loaded = useRef(false)

  /**
   * 502: عدّاد «في الانتظار» بيتحسب من مصدر واحد (تعديلات محلية + طابور الرفع)
   * وبيتحدّث كل 10 ثواني — قبل كده كان بيتظبط في مسارات مختلفة، وأي مسار ناقص
   * كان بيسيب البانر ظاهر بقيمة قديمة.
   */
  useEffect(() => {
    if (!ready) return
    let alive = true
    const tick = async () => {
      if (!alive) return
      const ops = await outboxList().catch(() => [])
      const n = pendingEditCount() + ops.length
      setPendingCount((prev) => (prev === n ? prev : n))
    }
    void tick()
    const id = setInterval(tick, 10_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [ready])

  // ---- load ----
  useEffect(() => {
    let alive = true
    // 500: لو التحميل علّق (IndexedDB مقفول، شبكة ساكتة، كتابة كبيرة)، الشاشة
    // مايفضلش على «جاري التحميل…» للأبد — بنفتح بعد 8 ثواني بالبيانات المتاحة.
    const watchdog = setTimeout(() => {
      if (alive) setReady(true)
    }, 8000)
    ;(async () => {
      try {
      const KEY = isDemo() ? DEMO_DATA_KEY : DATA_KEY
      // البذرة بتحسب مرة واحدة للتحميل كله: بيانات العرض في الديمو، وهيكل فاضي في الحساب الحقيقي
      const seed = (await demoSeed()) || emptySeed()
      let stored = await kvGet<Tables>(KEY)
      if (!alive) return
      // one-time migration: drop the old seeded theme so everyone starts on the
      // platform default (light + blue). After this, a person's own choice sticks.
      const THEME_MIG = 'mkp-theme-default-v2'
      if (stored && !localStorage.getItem(THEME_MIG)) {
        stored.businesses = stored.businesses.map((b) => ({ ...b, theme: undefined }))
        stored.users = stored.users.map((u) => ({ ...u, theme: undefined }))
        await kvSet(KEY, stored)
        localStorage.setItem(THEME_MIG, '1')
      }
      // one-time migration: one template per role, and accounts that were already
      // switched on are not left waiting in the approval queue
      const ROLE_MIG = 'mkp-role-templates-v1'
      if (stored && !localStorage.getItem(ROLE_MIG)) {
        const managerPerms = [
          'pos', 'discounts', 'refunds', 'products', 'inventory', 'tables', 'appointments',
          'memberships', 'sessions', 'customers', 'marketing', 'suppliers', 'reports', 'staff'
        ] as never[]
        const cashierPerms = ['pos', 'discounts', 'customers'] as never[]
        stored.users = (stored.users || []).map((u) =>
          u.isPlatformOwner || u.role === 'owner'
            ? u
            : { ...u, permissions: (u.role === 'manager' ? managerPerms : cashierPerms) }
        )
        stored.businesses = (stored.businesses || []).map((b) =>
          b.approval === 'pending' && b.active !== false ? { ...b, approval: 'approved' as const } : b
        )
        await kvSet(KEY, stored)
        localStorage.setItem(ROLE_MIG, '1')
      }
      // 497: «المحاسبي» بقت صلاحية مستقلة عن «التقارير» — أي حساب أو قالب كان
      // بيفتح المحاسبي بصلاحية التقارير بياخدها هنا، وإلا الشاشة تتقفل عليه
      // بعد التحديث من غير سبب مفهوم.
      const ACC_MIG = 'mkp-accounting-perm-v1'
      if (stored && !localStorage.getItem(ACC_MIG)) {
        const addAcc = (perms: unknown): never[] | null => {
          const list = (Array.isArray(perms) ? perms : []) as string[]
          if (!list.includes('reports') || list.includes('accounting')) return null
          return [...list, 'accounting'] as never[]
        }
        let changed = false
        stored.users = (stored.users || []).map((u) => {
          if (u.isPlatformOwner || u.role === 'owner') return u
          const next = addAcc(u.permissions)
          if (next) changed = true
          return next ? { ...u, permissions: next } : u
        })
        stored.rolePresets = (stored.rolePresets || []).map((r) => {
          const next = addAcc(r.permissions)
          if (next) changed = true
          return next ? { ...r, permissions: next } : r
        })
        // 499: الكتابة الكاملة (ميجابايتات) مش بتتعمل غير لما يكون فيه تغيير فعلي
        if (changed) await kvSet(KEY, stored)
        localStorage.setItem(ACC_MIG, '1')
      }
      // 498: «الأونلاين» بقت صلاحية لوحدها — أي حد كان بيفتحها بصلاحية
      // «المنتجات» بياخدها هنا، وإلا الشاشة تتقفل عليه بعد التحديث.
      const ONL_MIG = 'mkp-online-perm-v1'
      if (stored && !localStorage.getItem(ONL_MIG)) {
        const addOnl = (perms: unknown): never[] | null => {
          const list = (Array.isArray(perms) ? perms : []) as string[]
          if (!list.includes('products') || list.includes('online')) return null
          return [...list, 'online'] as never[]
        }
        let changedOnl = false
        stored.users = (stored.users || []).map((u) => {
          if (u.isPlatformOwner || u.role === 'owner') return u
          const next = addOnl(u.permissions)
          if (next) changedOnl = true
          return next ? { ...u, permissions: next } : u
        })
        stored.rolePresets = (stored.rolePresets || []).map((r) => {
          const next = addOnl(r.permissions)
          if (next) changedOnl = true
          return next ? { ...r, permissions: next } : r
        })
        if (changedOnl) await kvSet(KEY, stored)
        localStorage.setItem(ONL_MIG, '1')
      }
      // 369: استحقاقات الموديولات بقت من تعريف الباقات — التوصيل لنمو، باي لاحترافية
      const PLAN_MIG = 'mkp-plan-modules-v2'
      if (stored && !localStorage.getItem(PLAN_MIG)) {
        const mods: Record<string, string[]> = {
          pl_starter: ['pos', 'products', 'reports'],
          pl_growth: ['pos', 'tables', 'delivery', 'products', 'inventory', 'customers', 'reports', 'qr'],
          pl_pro: ['pos', 'tables', 'delivery', 'pay', 'appointments', 'memberships', 'sessions', 'products', 'inventory', 'customers', 'marketing', 'reports', 'qr']
        }
        if (stored.platform?.plans?.length) {
          stored.platform.plans = stored.platform.plans.map((p) => (mods[p.id] ? { ...p, modules: mods[p.id] } : p))
          await kvSet(KEY, stored)
        }
        localStorage.setItem(PLAN_MIG, '1')
      }
      // ترحيل المخزون والأجهزة للفروع: الرصيد الحالي بيتحوّل لرصيد الفرع الرئيسي،
      // والجهاز اللي مالوش فرع بيتعيّن للرئيسي. idempotent ومابيلمسش اللي ليه فرع.
      const STOCK_MIG = 'mkp-stock-branch-v1'
      const PROD_MIG = 'mkp-stock-branch-v2'
      const DEV_MIG = 'mkp-stock-branch-v3'
      if (!localStorage.getItem(STOCK_MIG) || !localStorage.getItem(PROD_MIG) || !localStorage.getItem(DEV_MIG)) {
        // الترحيل بيمشي على البيانات اللي هتتفتح فعلًا — حتى أول مرة (ديمو/حساب جديد)
        if (!stored) stored = seed
        const stock = migrateStockByBranch((stored.stockItems || []) as never[], stored.branches || [])
        const prods = migrateProductBranchStock((stored.products || []) as never[], stored.branches || [])
        const dev = migrateDeviceBranches(
          (stored.devices || []) as unknown as { id: string; businessId: string; branchId?: string }[],
          stored.branches || []
        )
        stored.stockItems = stock.items as never
        stored.products = prods.products as never
        stored.devices = dev.devices as never
        // الجلسات القديمة: فرعها من جهازها، وإلا الفرع الرئيسي
        const devBranch = new Map(dev.devices.map((d) => [d.id, d.branchId]))
        stored.sessions = (stored.sessions || []).map((sn) => {
          if (sn.branchId) return sn
          const fromDevice = devBranch.get(sn.deviceId)
          const main = fromDevice || stored.branches?.find((b) => b.businessId === sn.businessId && b.active !== false)?.id
          return main ? { ...sn, branchId: main } : sn
        }) as never
        await kvSet(KEY, stored)
        localStorage.setItem(STOCK_MIG, '1')
        localStorage.setItem(PROD_MIG, '1')
        localStorage.setItem(DEV_MIG, '1')
        localStorage.setItem(
          'mkp-stock-mig-report',
          JSON.stringify({
            items: stock.report,
            products: { moved: prods.moved, skipped: prods.skipped, totalBefore: prods.totalBefore, totalAfter: prods.totalAfter },
            devices: dev.moved,
            devicesSkipped: dev.skipped,
            at: new Date().toISOString()
          })
        )
      }
      if (stored && stored.businesses?.length) setData(mergeStored(stored, seed))
      else {
        setData(seed)
        await kvSet(KEY, seed)
      }
      // SEC6: تنضيف أي أثر لهاش باسورد اتكتب في السجل قبل الإصلاح (مرة واحدة)
      if (stored && !localStorage.getItem('mkp-audit-scrub-v1')) {
        const SECRET = /\$2[aby]\$[^\s"']+|pbkdf2\$[^\s"']+/g
        const scrub = (v: unknown) =>
          typeof v === 'string' ? v.replace(SECRET, '[حقل حساس]').replace(/passwordHash[^,·]*/gi, 'passwordHash [حقل حساس]') : v
        stored.auditLog = (stored.auditLog || [])
          .filter((r) => !(/passwordHash|pinHash/i.test(String(r.extra || '')) && /تعارض مزامنة/.test(String(r.action || ''))))
          .map((r) => ({
          ...r,
          target: scrub(r.target) as string,
          extra: scrub(r.extra) as string
        })) as never
        await kvSet(KEY, stored)
        localStorage.setItem('mkp-audit-scrub-v1', '1')
      }
      const s = localStorage.getItem(SESSION_KEY)
      if (s) setUserId(s)
      const b = localStorage.getItem(BIZ_KEY)
      if (b) setBusinessId(b)
      const br = localStorage.getItem(BRANCH_KEY)
      if (br) setBranchId(br)
      setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
      const ops = await outboxList()
      setPendingCount(ops.length)
      loaded.current = true
      } catch (err) {
        // 331: أي استثناء في التحميل كان بيسيب التطبيق على «جاري التحميل» للأبد
        console.error('Mina King POS load failed:', err)
        try {
          // 485: **ممنوع** نكتب بذرة فوق مستند موجود — ده كان بيمسح بيانات الجهاز
          // لو حصل استثناء في التحميل. البذرة تفضل في الذاكرة لحد ما التحميل ينجح.
          const fallback = (await demoSeed()) || emptySeed()
          setData(fallback)
        } catch {
          /* the app still has to open */
        }
      } finally {
        clearTimeout(watchdog)
        setReady(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  // ---- cloud bootstrap ----
  useEffect(() => {
    const cfg = getCloudCfg()
    const ses = getCloudSession()
    setCloudState((c) => ({
      ...c,
      configured: !!cfg,
      email: ses?.email || null,
      status: cfg ? (ses ? 'idle' : 'signed-out') : 'off'
    }))
  }, [])

  // ---- persist ----
  // every mutation reads the newest snapshot, so two calls in the same tick
  // (create business → create its owner) can't overwrite each other
  const dataRef = useRef<Tables>(data)
  // نطاق فروع الجهاز — بيتحسب من نطاقات المستخدم وبيتمرر للسحب والرفع (undefined = مفيش فلترة)
  const branchScopeRef = useRef<string[] | 'all'>('all')
  /**
   * نطاق فروع الجهاز. لو الفروع مش متسجلة على الجهاز لسه (دخول أول مرة) بناخد
   * الفروع المعلنة على المستخدم نفسه. ومن غير أي فرع معروف = مفيش فلترة
   * (أحسن من جهاز فاضي مالوش بيانات).
   */
  const scopeFor = (u: User | null): string[] | 'all' => {
    const resolved = branchScopeIds(u, dataRef.current.branches)
    if (resolved === 'all') return 'all'
    if (resolved.length) return resolved
    const declared = (u?.branchIds || []).filter(Boolean)
    return declared.length ? declared : 'all'
  }
  // 388: تعديل الإعدادات (بيانات النشاط/الفرع/البراند/الضريبة/ETA…) بيترفع فورًا،
  // مش بعد 2.5 ثانية — النافذة دي كانت كفاية إن سحب يغطي التعديل قبل رفعه.
  const urgentSync = useRef(false)
  // 388: الرفع الفاشل بيعيد لوحده بـbackoff — من غير ما المستخدم يعمل refresh
  const syncRetry = useRef(0)
  const syncRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 484: محاولة ربط تلقائي واحدة لكل جلسة عند رفض 403
  const relinkTried = useRef(false)
  const SETTINGS_TABLES = ['businesses', 'branches', 'brands']
  dataRef.current = data
  /**
   * 398: الختم **جوه طبقة الحفظ** مش في كل شاشة.
   * أي صف اتغيرت حقوله بياخد `__mt` للحقول اللي اختلفت بس، وأي صف جديد بياخد
   * طوابع لكل حقوله. كده أي مسار حفظ — قديم أو جديد — بيدخل المزامنة صح،
   * والحقل اللي ماتلمسش مايتبعتش ولا يمسح قيمة أحدث.
   */
  const stampChanges = (prev: Tables, next: Tables): Tables => {
    const at = new Date().toISOString()
    const out = { ...next } as unknown as Record<string, Record<string, unknown>[]>
    const before = prev as unknown as Record<string, Record<string, unknown>[]>
    const SKIP = new Set(['__mt', 'updatedAt', 'createdAt', '__sat', '__rev', 'passwordHash', 'pinHash', 'password', 'pin'])
    for (const table of Object.keys(out)) {
      const rows = out[table]
      if (!Array.isArray(rows)) continue
      const old = Array.isArray(before[table]) ? before[table] : []
      const byId = new Map(old.map((r) => [String((r as { id?: string }).id || ''), r]))
      out[table] = rows.map((row) => {
        const id = String((row as { id?: string })?.id || '')
        if (!id) return row
        const prevRow = byId.get(id)
        // 461: صف راجع من السحابة (معاه `updatedAt`/`__sat`) ومش موجود محليًا =
        // صف متزامن، مش تعديل محلي. كان بيتختم `updatedAt` + يتعلّم «مستني رفع»
        // مع كل دخول، فكل دورة مزامنة تبعتها بتسجل تعارض جديد (345 تعارض).
        if (!prevRow && ((row as { updatedAt?: string }).updatedAt || (row as { __sat?: string }).__sat)) return row
        const mt: Record<string, string> = { ...((row as { __mt?: Record<string, string> })?.__mt || {}) }
        let changed = false
        for (const k of Object.keys(row as Record<string, unknown>)) {
          if (SKIP.has(k)) continue
          // 455: مقارنة مش حساسة لترتيب المفاتيح — صف راجع من jsonb مش «متغيّر»
          if (prevRow && sameValue((row as Record<string, unknown>)[k], (prevRow as Record<string, unknown>)[k])) continue
          mt[k] = at
          changed = true
        }
        if (!changed) return row
        markLocalEdit(table, id)
        if (SETTINGS_TABLES.includes(table)) urgentSync.current = true
        return { ...(row as Record<string, unknown>), updatedAt: at, __mt: mt }
      }) as never
    }
    return out as unknown as Tables
  }

  /**
   * 440: آخر نسخة من الوثيقة على القرص (IDB). بنقراها ونحدّثها باستمرار عشان أي
   * كتابة تدمج مع اللي التبويبات التانية كتبته بدل ما تمسحه.
   */
  const storedRef = useRef<Tables | null>(null)
  const docChannel = useRef<BroadcastChannel | null>(null)
  const refreshStored = async () => {
    try {
      const disk = await kvGet<Tables>(isDemo() ? DEMO_DATA_KEY : DATA_KEY)
      if (disk) storedRef.current = disk
    } catch {
      /* ignore */
    }
  }

  /**
   * 456 (P0): نسخة الدورة بتيجي من لقطة وقت بدايتها. أي صف اتعمل/اتعدّل محليًا في
   * نص الدورة (وبالتالي لسه ما اترفعش) بيضيع لو أخدنا نسخة الدورة زي ما هي.
   * الدالة بترجّع نسخة الدورة + الصفوف المحلية اللي **لسه مستنية رفع** بس —
   * مش كل الصفوف الغايبة، عشان صف محذوف في السحابة مايرجعش تاني.
   */
  const keepUnsynced = (fromRound: Tables, local: Tables): Tables => {
    const out = { ...fromRound } as unknown as Record<string, unknown[]>
    const mine = local as unknown as Record<string, unknown[]>
    const tombs = getTombstones()
    // 466: سجل العمليات مش «صف معلّق» — بيتاخد **اتحاد** النسختين (الأحدث 300).
    // قبل كده كان بيتستبدل بنسخة الدورة، فسجل 829 صف بقى صف واحد.
    {
      const a = (Array.isArray(out.auditLog) ? out.auditLog : []) as { id?: string; at?: string }[]
      const b = (Array.isArray(mine.auditLog) ? mine.auditLog : []) as { id?: string; at?: string }[]
      const byId = new Map<string, unknown>()
      for (const r of [...b, ...a]) {
        const id = String((r as { id?: string })?.id || '')
        if (!id) continue
        const prev = byId.get(id) as { at?: string } | undefined
        if (!prev || String((r as { at?: string }).at || '') >= String(prev.at || '')) byId.set(id, r)
      }
      out.auditLog = [...byId.values()].sort((x, y) =>
        String((y as { at?: string }).at || '').localeCompare(String((x as { at?: string }).at || ''))
      ).slice(0, 300)
    }
    for (const table of Object.keys(mine)) {
      if (!Array.isArray(mine[table])) continue
      const round = (Array.isArray(out[table]) ? out[table] : []) as { id?: string }[]
      const have = new Set(round.map((r) => String(r?.id || '')))
      const tombsFor = tombs[table] || {}
      const extra = (mine[table] as { id?: string }[]).filter((r) => {
        const id = String(r?.id || '')
        return !!id && !have.has(id) && !tombsFor[id] && isRowPending(table, id)
      })
      if (extra.length) out[table] = [...round, ...extra]
    }
    return out as unknown as Tables
  }

  /**
   * 464: تطبيق مستند جاي من السحابة **من غير أي ختم**. `persist` بيمر على
   * `stampChanges` اللي بيقارن كل صف بالحالة السابقة — وقت الدخول/الدورة الحالة
   * السابقة ممكن تكون فاضية أو أقدم، فكل صف بيتحسب «اتغيّر» ويتختم `updatedAt`
   * جديد. النتيجة كانت: كل دخول = ختم جماعي + تعارض مزامنة في كل دورة.
   * الدالة دي بتحدّث الحالة والقرص بدمج، بدون أي كتابة على الصفوف نفسها.
   */
  const applyRemote = (next: Tables) => {
    dataRef.current = next
    storedRef.current = next
    setData(next)
    kvMergeSet(
      isDemo() ? DEMO_DATA_KEY : DATA_KEY,
      {
        ...next,
        users: next.users.map((u) => ({ ...u, passwordHash: undefined, password: undefined }))
      },
      (stored, incoming) => mergeDocs(stored as Tables | null, incoming as Tables, getTombstones())
    )
  }

  /**
   * 473 (P0): مطعم بيقوم فاضي. لو المستند المحلي فاضي (جهاز جديد · تخزين متمسوح ·
   * متصفح تاني) بنسحب **كل** الصفوف من السحابة قبل أي قرار «نشاط جديد».
   */
  const reloadFromCloud = async (): Promise<{ ok: boolean; rows: number; applied: number; existing?: number; rejected?: number; error?: string }> => {
    const biz = business || dataRef.current.businesses[0]
    if (!biz) return { ok: false, rows: 0, applied: 0, error: 'no-account' }
    const key = biz.accountNumber
    if (!key) return { ok: false, rows: 0, applied: 0, error: 'no-cloud-key' }
    try {
      // 485: أي شغل محلي لسه مرفوعش بيترفع **قبل** أي سحب/استبدال. لو فشل
      // بيتعزل ويتبعت اسمه للمستخدم — ممنوع يتمسح أو يتغطى.
      if (pendingEditCount() > 0) {
        await runSync(true).catch(() => null)
      }
      const res = await bootstrapPull(dataRef.current, key, branchScopeRef.current)
      if (res.tables) applySyncResult(res.tables)
      commitPullCursor(Number(res.cursor) || 0)
      audit('إعادة تحميل من السحابة', `${key} · ${res.rows} صف`, res.applied ? `${res.applied} اتطبّق` : 'مفيش جديد')
      saveLastSync({
        at: new Date().toISOString(),
        kind: 'pull',
        ok: true,
        rows: res.rows,
        added: res.applied,
        existing: res.existing,
        tombstoned: (res as unknown as { tombstoned?: string[] }).tombstoned,
        keptLocal: res.keptLocal,
        foreign: res.foreign
      })
      return { ok: true, rows: res.rows, applied: res.applied, existing: res.existing, rejected: res.rejected }
    } catch (e) {
      const msg = String((e as Error)?.message || e)
      return { ok: false, rows: 0, applied: 0, error: msg }
    }
  }

  /**
   * 476 (P0): جهازين أوفلاين ممكن ياخدوا نفس رقم الفاتورة. الحارس المحلي مش
   * شايف التاني، فالتكرار بيوصل السحابة. هنا بنعيد ترقيم **اللي اتسجل بعدين**
   * لأعلى رقم متاح، وبنكتب سطر سجل بالرقم القديم والجديد — مفيش حذف ومفيش تكرار.
   */
  const dedupeSaleNumbers = (t: Tables): Tables => {
    const sales = t.sales || []
    if (sales.length < 2) return t
    const maxOf = new Map<string, number>()
    for (const s of sales) {
      const b = s.businessId || ''
      maxOf.set(b, Math.max(maxOf.get(b) || 0, Number(s.number) || 0))
    }
    const used = new Map<string, Set<number>>()
    // 484: الفاتورة اللي اترفعت رقمها **ثابت للأبد**. إعادة الترقيم للسطور
    // المحلية اللي لسه مرفوعتش بس، ولو الاتنين مرفوعين بنسيبها ونسجل التعارض.
    const ordered = [...sales].sort((a, b) => {
      const as = a.synced === false ? 1 : 0
      const bs = b.synced === false ? 1 : 0
      if (as !== bs) return bs - as // غير المرفوعة الأول = اللي يتغير
      return String(a.createdAt || a.at || '').localeCompare(String(b.createdAt || b.at || ''))
    })
    const renumbered: { id: string; from: number; to: number }[] = []
    const fixed = new Map<string, number>()
    for (const s of ordered) {
      const b = s.businessId || ''
      const set = used.get(b) || new Set<number>()
      used.set(b, set)
      let n = Number(s.number) || 0
      if (n > 0 && set.has(n) && s.synced === false) {
        const next = (maxOf.get(b) || 0) + 1
        maxOf.set(b, next)
        renumbered.push({ id: s.id, from: n, to: next })
        fixed.set(s.id, next)
        n = next
      }
      if (n > 0) set.add(n)
    }
    if (!renumbered.length) return t
    const rows = renumbered.map((r) => ({
      id: 'aud-renum-' + r.id + '-' + Math.random().toString(36).slice(2, 6),
      businessId: sales.find((x) => x.id === r.id)?.businessId || '',
      at: new Date().toISOString(),
      who: 'المزامنة',
      action: 'إعادة ترقيم بسبب تعارض مزامنة',
      target: '#' + r.from + ' → #' + r.to,
      extra: 'فاتورة ' + r.id
    }))
    return {
      ...t,
      // 491: الرقم الجديد لازم **يتحفظ ويتدفع** — قبل كده كان بيتغير في الذاكرة بس،
      // فالسحابة تفضل بالأرقام القديمة وكل جهاز يعمل سحب يرجع يشوفها.
      sales: sales.map((s) =>
        fixed.has(s.id) ? { ...s, number: fixed.get(s.id) as number, synced: false, updatedAt: new Date().toISOString() } : s
      ),
      auditLog: [...rows, ...(t.auditLog || [])] as Tables['auditLog']
    }
  }

  /** 466: تطبيق نتيجة دورة مزامنة — كل مسار جاي من السحابة يمر من هنا */
  const applySyncResult = (round: Tables) => {
    const keep = dataRef.current
    const before = (keep.sales || []).map((x) => x.id + ':' + x.number).join('|')
    const merged = dedupeSaleNumbers(keepUnsynced(round, keep))
    const after = (merged.sales || []).map((x) => x.id + ':' + x.number).join('|')
    // 491: الترقيم بيحصل **بعد** الرفع، فلازم رفع تاني — من غيره السحابة تفضل
    // بالأرقام القديمة وكل جهاز يعمل سحب يرجع يشوفها.
    // 522: إعادة الرفع بعد الترقيم بتمر بنفس التبريد — دورة واحدة، مش حلقة
    if (before !== after) setTimeout(() => void runSync(true), 600)
    // 486: فحص تكرار بعد الدمج — لو رقمين متطابقين والاتنين مرفوعين، ده خطأ دمج
    // بيتسجل في سجل التشخيص بدل ما يظهر للمستخدم كأنه سليم
    try {
      const seen = new Map<string, number>()
      for (const s of merged.sales || []) {
        const k = (s.businessId || '') + '#' + String(s.number)
        seen.set(k, (seen.get(k) || 0) + 1)
      }
      const dup = [...seen.entries()].filter(([, n]) => n > 1)
      if (dup.length) console.error('[sync] duplicate sale numbers after merge', dup.slice(0, 5))
    } catch {
      /* ignore */
    }
    if (merged.sales.length < keep.sales.length) {
      audit('مزامنة حاولت تقلل عدد الفواتير', `${keep.sales.length} ← ${merged.sales.length}`, 'اتمنع — الفواتير المحلية اتسابت')
      merged.sales = keep.sales
    }
    // سجل العمليات: صفوف التعارض اللي اتولدت في الدورة دي بتتحفظ مع المستند
    applyRemote(merged)
  }

  const sizeTick = useRef(0)
  const persist = (next: Tables) => {
    // 349: أي persist بيتنادى بنسخة بيانات قديمة (منيو/فواتير) مايمسحش سجل
    // العمليات اللي اتكتب بعده — السجل بياخد أحدث نسخة دايمًا
    const liveLog = dataRef.current?.auditLog
    if (liveLog && (!next.auditLog || next.auditLog.length < liveLog.length)) {
      next = { ...next, auditLog: liveLog }
    }
    // 410: السجل محليًا آخر 300 سطر بس — النسخة الكاملة على السيرفر
    if (Array.isArray(next.auditLog) && next.auditLog.length > 300) {
      next = { ...next, auditLog: capAuditLog(next.auditLog as unknown as Record<string, unknown>[]) as unknown as Tables['auditLog'] }
    }
    next = stampChanges(dataRef.current, next)
    // 440: الدمج على مستوى السجل — مفيش صف مدفوع يختفي بسبب تبويب تاني
    next = mergeDocs(storedRef.current, next, getTombstones())
    storedRef.current = next
    dataRef.current = next
    setData(next)
    // 401: مفيش أي أثر لكلمة السر على القرص — لا نص ولا هاش
    const onDisk = {
      ...next,
      users: next.users.map((u) => ({ ...u, passwordHash: undefined, password: undefined }))
    }
    // 440/443: الدمج والكتابة في معاملة واحدة — مفيش تبويب يمسح شغل التبويب التاني
    kvMergeSet(isDemo() ? DEMO_DATA_KEY : DATA_KEY, onDisk, (stored, incoming) =>
      mergeDocs(stored as Tables | null, incoming as Tables, getTombstones())
    )
      .then(() => {
        try {
          docChannel.current?.postMessage('changed')
        } catch {
          /* ignore */
        }
      })
      .catch((e) => {
        // 504: فشل الكتابة على القرص مايتسيبش يطلع كخطأ خام للمستخدم — بيتقال
        // بالعربي ويتسجل في التشخيص، والتحذير يظهر في كل الشاشات.
        setStorageWarn('البيانات بتتحفظ على الجهاز بس — السعة محدودة، ونزّل نسخة احتياطية من الإعدادات دلوقتي.')
        try {
          console.error('[storage] write failed', e)
        } catch {
          /* ignore */
        }
      })
    // 483: حد المتصفح ~5 ميجا. بنحذّر المالك عند 3 ميجا **قبل** ما الحفظ يفشل،
    // وبنقول السبب لو التطبيق وقع على localStorage بدل IndexedDB.
    // 504: الوقوع على localStorage يبان فورًا، مش كل 10 كتابات
    if (idbFallback && !storageWarn)
      setStorageWarn('التخزين على الجهاز ده محدود (المتصفح رفض IndexedDB) — البيانات بتتحفظ في مساحة أصغر، ونزّل نسخة احتياطية كل يوم.')
    sizeTick.current += 1
    if (sizeTick.current % 10 === 1) {
      try {
        const size = JSON.stringify(onDisk).length
        if (size > 3_000_000) {
          const mb = Math.round(size / 100_000) / 10
          // 495: الرقم اللي بيتقال لازم يكون حقيقي. قبل كده كانت الرسالة بتقول
          // «من ~5 ميجا» وبتطلع مع 5.9 — رقم أكبر من الحد اللي بتدّعي إنه الحد.
          // بنسأل المتصفح عن السعة الحقيقية، ولو ماعندهاش بنقول الحجم بس.
          setStorageWarn(
            `البيانات على الجهاز وصلت ${mb} ميجا — نزّل نسخة احتياطية من الإعدادات، ومتسيبش الجهاز من غير نسخة.`
          )
          void (async () => {
            try {
              const est = await navigator.storage?.estimate?.()
              const quota = Number(est?.quota) || 0
              if (quota <= 0) return
              const used = Number(est?.usage) || size
              const u = Math.round(used / 100_000) / 10
              const q = Math.round(quota / 100_000) / 10
              setStorageWarn(
                `البيانات على الجهاز ${u} ميجا من ${q} ميجا المتاحة للمتصفح — نزّل نسخة احتياطية من الإعدادات، ومتسيبش الجهاز من غير نسخة.`
              )
            } catch {
              /* ignore */
            }
          })()
        }
        else if (idbFallback)
          setStorageWarn('التخزين على الجهاز ده محدود (المتصفح رفض IndexedDB) — البيانات بتتحفظ في مساحة أصغر، ونزّل نسخة احتياطية كل يوم.')
        else if (storageWarn) setStorageWarn('')
      } catch {
        /* ignore */
      }
    }
    // أول تعديل في الديمو: تنبيه مرة واحدة إن اللي بيحصل للعرض بس
    if (isDemo() && typeof window !== 'undefined' && !sessionStorage.getItem('mkp-demo-notice')) {
      sessionStorage.setItem('mkp-demo-notice', '1')
      setDemoNotice(true)
    }
  }

  // 467: الشاشات تقدر تسجل عملية في السجل من غير ما تكرر منطق الـaudit
  useEffect(() => {
    ;(window as unknown as { __mkpAudit?: (a: string, b: string, c?: string) => void }).__mkpAudit = audit
  }, [])

  const user = useMemo(() => data.users.find((u) => u.id === userId) || null, [data.users, userId])
  const businesses = useMemo(() => {
    if (!user) return []
    if (user.isPlatformOwner) return data.businesses
    // a pending account still owns its business: it can set things up, just not sell
    return data.businesses.filter((b) => user.businessIds.includes(b.id) && (b.active !== false || b.approval === 'pending'))
  }, [data.businesses, user])
  const business = useMemo(() => {
    const chosen = data.businesses.find((b) => b.id === businessId)
    // the platform owner switches between accounts: as long as the chosen account
    // exists in the data, it stays the active one — never fall back to another
    // shop, because every write goes to whichever account is active
    if (chosen && (user?.isPlatformOwner || businesses.some((b) => b.id === chosen.id))) return chosen
    return businesses.find((b) => b.id === businessId) || businesses[0] || null
  }, [businesses, businessId, data.businesses, user?.isPlatformOwner])
  const branches = useMemo(
    () => (business ? data.branches.filter((b) => b.businessId === business.id) : []),
    [data.branches, business]
  )
  const branch = useMemo(() => branches.find((b) => b.id === branchId) || branches[0] || null, [branches, branchId])

  useEffect(() => {
    // 400: تنضيف لمرة واحدة — أي هاش/توكن اتخزن في كاش المزامنة قبل الإصلاح
    purgeSecretFields()
    // 554: نشيل نسخة السحابة القديمة من التخزين ونقصّ اللقطة — كانت 4.9MB من 5
    compactStorage()
  }, [])

  // 412: الدور والصلاحيات **من السيرفر** عند كل تحميل — تغيير `mkp.session` في
  // devtools مابقاش يفتح شاشات: السيرفر بيقول العضو ده إيه.
  const roleChecked = useRef(false)
  useEffect(() => {
    if (roleChecked.current || !user || isDemo()) return
    const key = business?.accountNumber || ''
    if (!key || !getCloudCfg()) return
    roleChecked.current = true
    void (async () => {
      try {
        const { myMember } = await import('@/lib/sync')
        const m = await myMember(key)
        if (!m) return
        const role = (m.role as User['role']) || user.role
        const perms = Array.isArray(m.perms) ? (m.perms as User['permissions']) : user.permissions
        if (role === user.role && perms.join(',') === user.permissions.join(',')) return
        persist({
          ...dataRef.current,
          users: dataRef.current.users.map((u) => (u.id === user.id ? { ...u, role, permissions: perms } : u))
        })
      } catch {
        /* offline: the cached role stays */
      }
    })
  }, [user, business?.accountNumber])

  useEffect(() => {
    // platform branding is the default for everyone who has not picked their own theme
    const platformTheme = {
      mode: (data.platform?.brandMode || 'light') as 'dark' | 'light' | 'auto',
      accent: data.platform?.brandAccent || 'blue'
    }
    // 394: **اللون مصدره صف النشاط** (بيتزامن ويظهر على الفاتورة)، والوضع تفضيل.
    // قبل كده `user?.theme` كان بيغلب، فأي لون محفوظ على صف النشاط ماكانش بيترسم
    // أبدًا — والقيمة القديمة تفضل ظاهرة بعد أي reload.
    const t = {
      mode: (user?.theme?.mode || business?.theme?.mode || platformTheme.mode) as 'dark' | 'light' | 'auto',
      accent: business?.theme?.accent || platformTheme.accent
    }
    const apply = () => {
      const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      // 394: الوضع تفضيل الجهاز ده، واللون هوية النشاط
      let deviceMode: string | null = null
      try {
        deviceMode = localStorage.getItem('mkp-device-theme')
      } catch {
        deviceMode = null
      }
      const mode = deviceMode === 'dark' || deviceMode === 'light' || deviceMode === 'auto' ? deviceMode : t.mode
      const resolved = mode === 'auto' ? (sysDark ? 'dark' : 'light') : mode
      const root = document.documentElement
      root.dataset.theme = resolved
      const loc = user?.locale || business?.defaultLocale || 'ar'
      root.lang = loc
      root.dir = isRtl(loc) ? 'rtl' : 'ltr'
      // every date/time on screen follows the same language as the page
      setDateLocale(loc)
      const accent = t.accent || 'gold'
      const ramp = isHexAccent(accent) ? accentRamp(accent, resolved) : null
      if (ramp) {
        Object.entries(ramp).forEach(([k, v]) => root.style.setProperty(k, v))
        // 394: اللون نفسه كمتغيّر جاهز — أي عنصر يقدر يستخدمه مباشرة
        root.style.setProperty('--accent', accent)
        root.dataset.accent = 'custom'
      } else {
        ;['--gold-200', '--gold-300', '--gold-400', '--gold-500', '--gold-600', '--gold-700', '--accent'].forEach((k) =>
          root.style.removeProperty(k)
        )
        root.dataset.accent = accent
      }
    }
    apply()
    if (t.mode === 'auto') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', apply)
      return () => mq.removeEventListener('change', apply)
    }
  }, [user?.theme, business?.theme, user?.locale, business?.defaultLocale, data.platform?.brandMode, data.platform?.brandAccent])

  useEffect(() => {
    // nothing here may run before the saved data is loaded: until then `data` is
    // only the seed, and the seed's first shop would overwrite the account the
    // person actually picked (that is how a reload kept jumping back to MK-1001)
    if (!ready) return
    // the active account is the one the person picked. Only move away from it
    // when it no longer exists on this device — never silently fall back to
    // another shop, because every write follows the active account
    if (!businessId) {
      if (business) {
        setBusinessId(business.id)
        localStorage.setItem(BIZ_KEY, business.id)
      }
      return
    }
    const exists = data.businesses.some((b) => b.id === businessId)
    if (!exists && business) {
      setBusinessId(business.id)
      localStorage.setItem(BIZ_KEY, business.id)
    }
  }, [business, businessId, data.businesses, ready])
  useEffect(() => {
    if (branch && branchId !== branch.id) {
      setBranchId(branch.id)
      saveBranchId(branch.id)
    }
  }, [branch, branchId])

  // ---- online/offline ----
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const cloudKeyOf = (biz = business) => (biz ? biz.accountNumber : '')

  /** Turns a raw Postgres/PostgREST failure into something a shop owner can read. */
  const friendlyCloudError = (msg: string, status?: number): string => {
    // 333: الرفع المرفوض لازم يتقال صريح — التعديل محفوظ على الجهاز بس
    if (status === 403 || /row-level security|42501|permission denied/i.test(msg))
      return 'مش مسموح لك ترفع التعديلات دي — كلّم صاحب المطعم. التعديلات اتحفظت على الجهاز ولسه مش مرفوعة.'
    if (/need-join-code/i.test(msg))
      return 'النشاط ده متزامن من جهاز تاني — من الإعدادات ← البيانات والمزامنة اكتب رقم الحساب (MK-…) أو كود الربط.'
    if (/account-deleted/i.test(msg)) return 'الحساب ده اتمسح نهائيًا من المنصة — البيانات المحلية اتشالت ومش هتترفع تاني.'
    if (/signed-out/i.test(msg)) return 'محتاج تسجيل دخول للسحابة من الإعدادات ← البيانات والمزامنة.'
    if (/fetch|network|Failed to fetch/i.test(msg)) return 'النت قطع — هحاول تاني أول ما يرجع.'
    return msg
  }

  const runSyncUnlocked = async (silent = false): Promise<{ ok: boolean; error?: string }> => {
    // 520: أي محاولة مزامنة بتسيب أثر على القرص بوقتها — حتى لو وقفت قبل ما
    // تبدأ. قبل كده النداء اللي بيرجع بدري (ديمو/مفيش جلسة/مفيش نشاط) ماكانش
    // بيكتب `mkp-last-sync-result`، فالواجهة تبان كأن الزرار ماعملش حاجة.
    const stop = (error: string) => {
      saveLastSync({ at: new Date().toISOString(), kind: 'push', ok: false, pushed: 0, error })
      if (!silent) setCloudState((c) => ({ ...c, status: 'error', error }))
      return { ok: false, error }
    }
    // الديمو معزول تمامًا: مفيش أي رفع للسحابة ولا سحب
    if (isDemo()) return stop('demo-mode')
    const cfg = getCloudCfg()
    if (!cfg) return stop('cloud-not-configured')
    if (!getCloudSession()) return stop('signed-out')
    if (!business) return stop('no-business')
    // never push another account's business: after a switch the store can still
    // point at the previous shop for a moment, and its rows would be refused
    if (user && !user.isPlatformOwner && !user.businessIds.includes(business.id)) {
      return { ok: false, error: 'not-your-business' }
    }
    // حساب ممسوح نهائيًا: الجهاز ده بيمسح نسخته ومش بيرفع أي صف ليه تاني
    try {
      setDeletedAccounts(await loadDeletedAccounts())
    } catch {
      /* offline: the cached list still applies */
    }
    if (isDeletedAccount(cloudKeyOf(business))) {
      deleteBusinessAccount(business.id)
      setCloudState((c) => ({ ...c, status: 'error', error: 'account-deleted' }))
      return { ok: false, error: 'account-deleted' }
    }
    if (!silent) setCloudState((c) => ({ ...c, status: 'syncing', error: '' }))
    try {
      // 345: منع رفع كيانات مش من صلاحية المستخدم (زي users للكاشير)
      // 388: الحالة من المصدر وقت الدفع نفسه — مش من closure الرندر، وإلا تعديل
      // اتعمل بعد بداية الدورة يتحسب غلط ويتمسح
      const res = await syncNow(dataRef.current, business.id, cloudKeyOf(business), (perm) => can(perm as never), branchScopeRef.current)
      syncRetry.current = 0
      /**
       * 555: **كود الجهاز بيتظبط لوحده بعد المزامنة.** جهاز جديد بيشوف أرقام
       * الفواتير اللي وصلته: لو كوده مستخدم من جهاز تاني وهو لسه ما أصدرش،
       * بياخد أول كود فاضي ويبلغ. لو أصدر، بيفضل على كوده (ممنوع إعادة ترقيم).
       */
      try {
        const numbers = (dataRef.current.sales || []).map((x) => Number(x.number) || 0)
        const picked = resolveDeviceCode(numbers)
        if (picked.changed) diag('الجهاز', 'code-assigned', `كود الجهاز = ${picked.code}`)
        if (picked.warn) diag('الجهاز', 'code-conflict', `كود الجهاز ${picked.code} مستخدم على جهاز تاني`)
      } catch {
        /* الكود مش حرج للدورة */
      }
      // 569: دورة ناجحة بالكامل (مفيش صف مرفوض/معزول/متخطّى) = **مفيش حاجة معلّقة**.
      // العلامات القديمة كانت بتفضل في `mkp-local-edits` فعدّاد «معلّق» يفضل
      // 187 صف ثابت في كل دورة، والبانية تقول «بيتزامن» للأبد.
      if (!(res.quarantined?.length || res.blocked?.length || res.refused?.length)) {
        clearAllLocalEdits()
      }
      // 529: الدفعة لو كان فيها مفاتيح مكررة لازم تبان في التشخيص — دي كانت
      // بترفض الدفعة كلها (21000) والرفع يفضل صفر
      if (res.deduped) diag('مزامنة', 'deduped', `${res.deduped} مفتاح مكرر اتشال قبل الإرسال`)
      saveLastSync({
        at: new Date().toISOString(),
        byEntity: res.byEntity,
        kind: 'push',
        ok: !(res.quarantined?.length),
        outOfScope: res.outOfScope || 0,
        pushed: res.pushed,
        quarantined: res.quarantined,
        foreign: res.foreign,
        keptLocal: res.keptLocal,
        blocked: res.blocked?.length || 0,
        pendingKeys: pendingEditKeys(),
        error: res.quarantined?.length ? `السيرفر رفض ${res.quarantined.length} صف` : undefined
      })
      if (res.tables) {
        // the pull was computed from a snapshot taken before this round: keep any
        // account/branch added meanwhile, otherwise a sync silently drops the
        // account the owner just opened and every later write lands elsewhere
        // 456 (P0): الدورة بتبدأ من نسخة وقت بدايتها، وأي بيعة بتتعمل في نص الدورة
        // كانت بتضيع — الكود كان بيكتب نسخة الدورة على القرص بـ`kvSet` (استبدال)،
        // والصف الجديد مش موجود فيها. وكان بيرجّع النشاط والفرع بس.
        // دلوقتي: دمج **كل** الجداول (صف موجود محليًا وماوصلش للسحابة يفضل)،
        // وكتابة دمجية بدون ختم `updatedAt` (الصفوف الراجعة من السيرفر مش تعديل محلي).
        applySyncResult(res.tables)
      }
      // 473.2: المؤشر بيتثبّت بعد ما الصفوف بقت على القرص، مش قبلها
      commitPullCursor(Number(res.cursor) || 0)
      // 516: صف بايظ مايعديش بالسكوت — بيتسجل باسمه ويتقال للمستخدم
      if (res.repaired?.length) {
        diag('حقول بايظة اتصلحت', `${res.repaired.length} صف`, res.repaired.slice(0, 5).map((r) => `${r.entity}.${r.id}: ${r.fields.join(',')}`).join(' · '))
      }
      if (res.keptLocal?.length) {
        diag('صفوف محلية محفوظة', `${res.keptLocal.length} صف`, res.keptLocal.slice(0, 6).map((k) => `${k.entity}.${k.id}`).join(' · '))
      }
      if (res.blocked?.length) {
        // 494: صفوف مش بتترفع من الجهاز ده — لازم تبان بسببها، مش تفضل الطابور معلّق
        const scoped = res.blocked.filter((b) => b.reason === 'scope').length
        const perm = res.blocked.filter((b) => b.reason === 'perm').length
        const entities = Array.from(new Set(res.blocked.filter((b) => b.reason === 'perm').map((b) => b.entity))).slice(0, 4)
        const parts: string[] = []
        if (scoped) parts.push(`${scoped} ${'صف فرعه برّه نطاق جهازك'}`)
        if (perm) parts.push(`${perm} ${'كيان مش من صلاحيتك'} (${entities.join(' · ')})`)
        const msg = `${res.blocked.length} ${'صف مستني ومش بيترفع من الجهاز ده'}: ${parts.join(' · ')} — ${'البيانات محفوظة على الجهاز، وبتترفع من جهاز أو حساب صلاحيته تغطي الفرع ده'}`
        diag('صفوف مش بتترفع', `${res.blocked.length} صف`, res.blocked.slice(0, 6).map((b) => `${b.entity}.${b.id} (${b.reason})`).join(' · '))
        setCloudState((c) => ({ ...c, status: 'error', error: msg }))
      }
      if (res.foreign?.length) {
        diag('صفوف نشاط تاني', `${res.foreign.length} صف`, res.foreign.slice(0, 6).map((f) => `${f.entity}.${f.id} → ${f.businessId}`).join(' · '))
      }
      if (res.quarantined?.length) {
        const f = res.quarantined[0]
        const sum = quarantineSummary()
        diag('صف مرفوض من السيرفر', `${f.entity}.${f.row_id}`, `HTTP ${f.status} · ${res.quarantined.length} صف معزول في الدورة دي · إجمالي العزل ${sum.total} (آخر 10 دقايق: ${sum.recent}) · ${f.message}`)
        setCloudState((c) => ({
          ...c,
          status: 'error',
          error: `السيرفر رفض ${res.quarantined.length} صف (${f.entity} / ${f.row_id}) — اتحفظ على الجهاز واتخطى، وباقي البيانات اترفعت.`
        }))
      }
      const n = res.pushed + res.applied
      // 494: الحالة بعد الدورة بتتحسب من الطابور الحقيقي — مش «صفر» على طول.
      // الصفوف اللي فضلت معلّقة بتتسمى بالكيان، وسبب الرفض بيتقال.
      const outboxLeft = (await outboxList().catch(() => [])).length
      const stillPending = pendingEditCount() + outboxLeft
      const dirty = pendingEditsSummary()
      const refused = res.refused || []
      const stuckText = dirty.map((d) => `${d.entity}: ${d.count}`).join(' · ')
      const why = refused.length ? `${'كيانات فشل رفعها'}: ${refused.join(' · ')}` : ''
      setCloudState((c) => ({
        ...c,
        joinCode: getClaimCode(cloudKeyOf(business)),
        status: stillPending && !clean ? 'pending' : 'ok',
        lastSync: new Date().toISOString(),
        error: stillPending
          ? `${stillPending} ${'تعديل لسه معلّق على الجهاز بعد الرفع'} (${stuckText})${why ? ' — ' + why : ''}`
          : '',
        synced: c.synced + n
      }))
      setPendingCount(stillPending)
      // 494: اللافتة «معلّق» بتتشال لما مفيش حاجة معلّقة فعلًا — قبل كده كانت
      // بتفضل ظاهرة للأبد لو الدورة رجعت بخطأ مرة واحدة.
      // 502: دورة نضيفة = مفيش حاجة معلّقة فعلًا. العلامات القديمة بتتشال،
      // وإلا البانر «بيتزامن — فيه صفوف لسه مرفوعتش» يفضل ظاهر بعد النجاح.
      const clean = !res.refused?.length && !res.quarantined?.length && !res.blocked?.length
      if (clean) clearAllLocalEdits()
      if (!stillPending || clean) clearUnsynced()
      localStorage.setItem('mkp-last-sync', new Date().toISOString())
      // an approved shop with a menu goes live by itself, once
      if (business.approval === 'approved' && business.active !== false && business.site?.published === undefined) {
        void publishSiteIfReady(business.id)
      }
      return { ok: true }
    } catch (e) {
      const err = e as Error & { status?: number; refused?: string[] }
      const raw = String(err?.message || err).slice(0, 200)
      const refused = Array.isArray(err?.refused) ? err.refused : []
      // T20: رفض صلاحيات لحساب جديد = الـself-heal شغال. الرسالة لازم تكون
      // صادقة ومطمنة («بيتم الرفع») — «مش مسموح لك» بقت للحالة اللي بيفشل فيها فعلًا.
      const rlsNow = err?.status === 403 || /row-level security|42501|permission denied/i.test(raw)
      // 484: 403 (RLS) مش «بيتم التجهيز» — معناه السيرفر رفض الجهاز ده، والرسالة
      // القديمة كانت بتطمّن من غير ما تحصل حاجة، فالشغل يفضل على الجهاز من غير
      // إنذار. دلوقتي: نحاول نربط الجهاز تاني **أوتوماتيك مرة واحدة**، ولو فشل
      // نقول السبب الحقيقي واللي يعمله المستخدم.
      let relinkNote = ''
      if (rlsNow && !relinkTried.current && business) {
        relinkTried.current = true
        try {
          const key = cloudKeyOf(business)
          const joined = await joinWithCode(key, getClaimCode(key) || '').catch(() => false)
          relinkNote = joined
            ? 'السيرفر رفض الرفع (403 — صلاحية الجهاز) — جربت أربط الجهاز تاني، بجرّب الرفع حالًا.'
            : 'السيرفر رفض الرفع (403 — صلاحية الجهاز). الربط التلقائي مانفعش: اضغط «اربط الجهاز» برقم الحساب، أو اطلع وادخل تاني.'
          if (joined) {
            if (syncRetryTimer.current) clearTimeout(syncRetryTimer.current)
            syncRetryTimer.current = setTimeout(() => {
              relinkTried.current = false
              void runSync(true)
            }, 1500)
          }
        } catch {
          relinkNote = 'السيرفر رفض الرفع (403 — صلاحية الجهاز). اضغط «اربط الجهاز» أو اطلع وادخل تاني.'
        }
      }
      const msg = rlsNow
        ? relinkNote || 'السيرفر رفض الرفع (403 — صلاحية الجهاز). اضغط «اربط الجهاز» أو اطلع وادخل تاني.'
        : refused.length
          ? // 454: «مش مسموح لك بـsales» كانت بتطلع للمالك وهو مش عارف يعمل إيه،
            // وبعد 30 ثانية كل الصفوف كانت مرفوعة فعلًا. الرفض المؤقت بيتصلح
            // بإعادة المحاولة، فالرسالة بقت مطمنة وصادقة ومابتنكرش إن فيه تأخير.
            'فيه صفوف لسه بتتزامن — محفوظة على الجهاز وهتترفع لوحدها خلال ثواني.'
          : friendlyCloudError(raw, err?.status)
      // 528: نص الخطأ الحقيقي بيتسجل زي ما السيرفر قاله (كود + رسالة) — عشان
      // يبان في التشخيص بدل «فشل» مبهمة
      diag('مزامنة', 'push-failed', String(raw).slice(0, 300))
      // 533: حتى في الفشل، النتيجة بتحمل byEntity/deduped/pushed الجزئية
      const partial = (err as Error & { partial?: Record<string, unknown> })?.partial || {}
      saveLastSync({
        at: new Date().toISOString(),
        kind: 'push',
        ok: false,
        pushed: Number(partial.pushed) || 0,
        byEntity: (partial.byEntity as Record<string, number>) || undefined,
        deduped: Number(partial.deduped) || 0,
        blocked: Number(partial.blocked) || 0,
        error: String(raw).slice(0, 300)
      })
      setCloudState((c) => ({ ...c, status: raw === 'signed-out' ? 'signed-out' : 'error', error: msg }))
      // 528: **مفيش إعادة محاولة تلقائية في حلقة.** محاولة واحدة، وبعدها الدورة
      // الجاية (تعديل جديد أو الدورة الدورية كل 45 ثانية). قبل كده كان فيه
      // backoff 5s→60s بيشتغل للأبد فوق فشل مستمر — ده اللي ضرب السيرفر.
      return { ok: false, error: msg }
    }
  }

  const flushOutbox = async (): Promise<number> => {
    const ops = await outboxList()
    if (!ops.length) return 0
    const cfg = getCloudCfg()
    if (cfg && getCloudSession()) {
      const r = await runSync(true)
      if (r.ok) {
        for (const op of ops) if (op.id != null) await outboxDelete(op.id)
        // 502: العدّاد اللي البانر بيتحسب منه لازم يتصفّر — قبل كده كان
        // الطابور يتفضّى والرقم يفضل واقف، فالبانر «بيتزامن» مايتشالش أبدًا.
        const left = await outboxList()
        setPendingCount(left.length)
        return ops.length
      }
      return 0
    }
    return 0
  }

  /**
   * 494: دورة مزامنة واحدة في المرة. كل تعديل كان بيفتح دورة، والدورة البطيئة
   * (15–30 ثانية على السيرفر الحالي) كانت بتخلي عشرات الدورات تتراكب على نفس
   * الصفوف — 48 طلب في ضغطة واحدة. دلوقتي: لو فيه دورة شغالة، الطلب الجديد
   * بيتسجل ويتنفّذ مرة واحدة بعدها.
   */
  const syncInFlight = useRef<Promise<{ ok: boolean; error?: string }> | null>(null)
  // 522: الحلقة اللي كانت بتضرب السيرفر — كل تعديل في `data` بيفتح دورة، والدورة
  // بتغيّر `data`، فدورة تانية... 55 طلب في 12 ثانية. الحل: دورة واحدة في المرة،
  // تبريد بين الدورات التلقائية، سقف فشل متتالي، ومهلة قاطعة بترجّع نتيجة.
  const lastAutoSyncAt = useRef(0)
  const autoFailStreak = useRef(0)
  const AUTO_COOLDOWN_MS = 12_000
  const AUTO_MAX_FAILS = 3
  const SYNC_TIMEOUT_MS = 25_000
  const runSync = async (silent = false): Promise<{ ok: boolean; error?: string }> => {
    // 502: لو فيه دورة شغالة، النداء الجديد **بيستنى نتيجتها الحقيقية** بدل ما
    // يرجّع «تم» على طول.
    if (syncInFlight.current) return syncInFlight.current
    if (silent) {
      // 522: تبريد + سقف فشل — مفيش إعادة محاولة في حلقة
      if (Date.now() - lastAutoSyncAt.current < AUTO_COOLDOWN_MS) return { ok: false, error: 'cooldown' }
      if (autoFailStreak.current >= AUTO_MAX_FAILS) return { ok: false, error: 'paused-after-failures' }
    } else {
      autoFailStreak.current = 0
    }
    lastAutoSyncAt.current = Date.now()
    const p = (async () => {
      const ctrl = beginSyncAbort()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        // 548: **مش بنلغي الطلبات.** الإلغاء بيسيب أقفال على السيرفر، وكل كتابة
        // بعده تعلّق. بنسجل التتبّع ونسيب الدورة تخلص بمهلتها (30 ثانية للكتابة)،
        // والواجهة بتقول «الدورة جارية» لحد ما ترجع بنتيجة.
        traceMark('timeout')
        traceFlush({ timedOut: true })
      }, SYNC_TIMEOUT_MS)
      try {
        const before = lastSyncResult()
        const r = await runSyncUnlocked(silent)
        const after = lastSyncResult()
        if (r.ok) {
          autoFailStreak.current = 0
        } else {
          autoFailStreak.current += 1
          // 531: **ممنوع نكتب فوق نتيجة الدورة.** قبل كده المسار ده كان بيكتب
          // كائن فقير (pushed:0 + «timeout») ويمسح byEntity/deduped وكود السيرفر،
          // فالمراجع مايشوفش السبب أبدًا. بنكتب بس لو الدورة نفسها ماكتبتش حاجة.
          if (after?.at === before?.at) {
            const reason = timedOut ? `timeout ${SYNC_TIMEOUT_MS / 1000}s — ${r.error || ''}`.trim() : r.error || 'فشل'
            saveLastSync({ at: new Date().toISOString(), kind: 'push', ok: false, pushed: 0, error: reason })
            diag('مزامنة', timedOut ? 'timeout' : 'failed', String(reason).slice(0, 300))
          }
        }
        return r
      } finally {
        clearTimeout(timer)
        endSyncAbort(ctrl)
        syncInFlight.current = null
      }
    })()
    syncInFlight.current = p
    return p
  }

  const setCloud = async (cfg: CloudCfg | null) => {
    setCloudCfg(cfg)
    if (!cfg) {
      setCloudState({ configured: false, email: null, status: 'off', lastSync: '', error: '', synced: 0, joinCode: '' })
      return { ok: true }
    }
    const check = await checkCloud(cfg)
    setCloudState((c) => ({ ...c, configured: check.ok, error: check.ok ? '' : check.error || 'cloud-error' }))
    return check.ok ? { ok: true } : { ok: false, error: check.error }
  }

  const cloudSignIn = async (email: string, password: string) => {
    try {
      const ses = await cloudSignInApi(email, password)
      setCloudState((c) => ({ ...c, configured: true, email: ses.email, status: 'idle', error: '' }))
      const r = await runSync(true)
      // 522: دخول «نجح» والمزامنة فشلت = رسالة كاذبة. الحالة الحقيقية بتترجع.
      if (!r.ok) diag('دخول المزامنة', email, `الرفع/السحب فشل: ${String(r.error || '').slice(0, 120)}`)
      return { ok: r.ok, error: r.error }
    } catch (e) {
      const msg = String((e as Error)?.message || e).slice(0, 160)
      diag('دخول المزامنة', email, msg)
      setCloudState((c) => ({ ...c, status: 'signed-out', error: msg }))
      return { ok: false, error: msg }
    }
  }

  const cloudSignUp = async (email: string, password: string) => {
    try {
      const ses = await cloudSignUpApi(email, password)
      setCloudState((c) => ({ ...c, configured: true, email: ses.email, status: 'idle', error: '' }))
      const r = await runSync(true)
      return { ok: true, error: r.ok ? undefined : r.error }
    } catch (e) {
      const msg = String((e as Error)?.message || e).slice(0, 160)
      setCloudState((c) => ({ ...c, status: 'signed-out', error: msg }))
      return { ok: false, error: msg }
    }
  }

  const cloudJoin = async (code: string) => {
    if (!business) return { ok: false, error: 'no-business' }
    try {
      // an account number means "this is my shop, opened on another device":
      // the server matches it to the owner's email, so no code is needed
      const typed = String(code || '').replace(/\s/g, '').toUpperCase()
      if (/^MK-?\d+$/.test(typed)) {
        const key = typed.startsWith('MK-') ? typed : 'MK-' + typed.slice(2)
        const joined = await joinWithCode(key, '').catch(() => false)
        if (!joined) return { ok: false, error: 'account-not-mine' }
        const r = await importCloudAccount(key)
        return { ok: r.ok, error: r.error }
      }
      const ok = await joinWithCode(cloudKeyOf(business), code)
      if (!ok) return { ok: false, error: 'code-wrong' }
      // 334: الانضمام نجح على السيرفر — الحالة لازم تتحدث من رد join_cloud نفسه،
      // مش من نجاح الـpush. فشل الرفع (403) مش معناه «مش مربوط».
      const ses = getCloudSession()
      setCloudState((c) => ({
        ...c,
        configured: true,
        email: ses?.email || c.email,
        joinCode: getClaimCode(cloudKeyOf(business)),
        error: ''
      }))
      const r = await runSync(true)
      if (r.ok) setCloudState((c) => ({ ...c, status: pendingEditCount() ? 'pending' : 'ok', lastSync: new Date().toISOString(), error: '' }))
      return { ok: true, error: r.ok ? undefined : r.error }
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message || e).slice(0, 120) }
    }
  }

  const cloudSignOut = () => {
    signOutCloud()
    setCloudState((c) => ({ ...c, email: null, status: getCloudCfg() ? 'signed-out' : 'off', lastSync: '', error: '' }))
  }

  // a device that already holds a cloud session must sync the moment the app
  // opens, otherwise the dashboard claims the sync was never set up
  const bootSynced = useRef(false)
  useEffect(() => {
    if (bootSynced.current) return
    if (!ready || !user || !business) return
    if (!cloud.configured || !cloud.email) return
    bootSynced.current = true
    runSync(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, business?.id, cloud.configured, cloud.email])

  // 563: فحص ترتيب السلسلة عند الفتح — لو مكسورة بنعيد ترتيبها بالزمن مرة واحدة
  const chainChecked = useRef(false)
  useEffect(() => {
    if (chainChecked.current) return
    if (!ready || !business) return
    const list = (dataRef.current.sales || []).filter((x) => x.businessId === business.id && x.zatcaChain)
    if (list.length < 2) {
      chainChecked.current = true
      return
    }
    const docs = list
      .map((x) => ({ icv: Number(x.icv) || 0, pih: x.zatcaChain?.pih || '', hash: x.zatcaChain?.hash || '' }))
      .sort((a, b) => a.icv - b.icv)
    let broken = false
    for (let i = 1; i < docs.length; i++) {
      if (docs[i].pih && docs[i].hash && docs[i].pih !== docs[i - 1].hash) broken = true
    }
    chainChecked.current = true
    if (broken) {
      diag('ZATCA', 'chain-broken', `${docs.length} مستند — فحص للمراجعة`)
      /**
       * 572: **ممنوع إصلاح الماضي بإعادة ترقيم.** المستندات الصادرة اللي اتغيّر
       * رقمها قبل الإصلاح بتتسجل في تحذير للمراجعة (`mkp-zatca-warning`) —
       * ما بتتعالجش بإعادة كتابة تاريخ صادر.
       */
      try {
        const bad = list
          .filter((x) => x.zatcaChain)
          .map((x) => ({ number: Number(x.number) || 0, icv: Number(x.icv) || 0, at: x.zatcaChain?.at || x.at, hash: (x.zatcaChain?.hash || '').slice(0, 8) }))
          .sort((a, b) => a.at.localeCompare(b.at))
        localStorage.setItem(
          'mkp-zatca-warning',
          JSON.stringify({
            at: new Date().toISOString(),
            message: 'سلسلة ZATCA فيها كسر — مستندات صادرة برقم/هاش غير متسلسل. للمراجعة، ومش هتتعاد ترقيمها.',
            docs: bad.slice(0, 30)
          })
        )
      } catch {
        /* ignore */
      }
      // المستندات اللي **بلا** ICV بس هي اللي بتتسلسل؛ الصادر مقفول
      rebuildZatcaChain()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, business?.id])

  // push local edits shortly after they happen (settings changes go out at once)
  useEffect(() => {
    if (!cloud.configured || !cloud.email || !business) return
    // 522: الدورة بتتفتح لما يكون فيه **شغل محلي مستني رفع**، مش لمجرد إن
    // `data` اتغيرت — وإلا كل دورة تفتح دورة (الحلقة اللي ضربت السيرفر)
    if (!pendingEditCount()) return
    const urgent = urgentSync.current
    urgentSync.current = false
    const t = setTimeout(() => {
      runSync(true)
    }, urgent ? 300 : 2500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cloud.configured, cloud.email, business?.id])

  // keep pulling other devices' changes while the app is open
  useEffect(() => {
    // 485: المزامنة الدورية كانت مربوطة بحالة React (`cloud.configured`/`email`)
    // اللي بتفضل فاضية على جهاز فقد جلسته — فالجهاز كان يرفع مرة ومايسحبش تاني.
    // الشرط بقى **وجود جلسة السحابة نفسها**، ومعاه تشخيص مرئي لكل دورة.
    if (!business) return
    /**
     * 553: **جهاز جديد لازم يزامن لوحده من غير ما حد يلمس حاجة.** كان فيه
     * شرطين بيوقفوا أول دورة: `navigator.onLine` (بيرجع false في أول تحميل على
     * بعض الأجهزة) والانتظار 45 ثانية لحد أول محاولة. دلوقتي: محاولة فورية،
     * وإعادة كل **60 ثانية**، وحدث `online` بيشغّل دورة على طول، ومحاولة سريعة
     * كل 5 ثواني طول ما الجهاز لسه فاضي (أول تحميل) لحد أول سحب ناجح.
     */
    let fastTimer: ReturnType<typeof setInterval> | null = null
    const tick = () => {
      if (!getCloudSession()) return
      void runSync(true)
    }
    const t = setInterval(tick, 60_000)
    const onVis = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') tick()
    }
    if (typeof window !== 'undefined') window.addEventListener('online', tick)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
    // أول تحميل: الجهاز فاضي → نحاول بسرعة لحد ما البيانات تيجي
    const isEmpty = !(dataRef.current?.sales || []).length && !(dataRef.current?.products || []).length
    if (isEmpty) {
      fastTimer = setInterval(() => {
        if (!(dataRef.current?.sales || []).length && !(dataRef.current?.products || []).length) tick()
        else if (fastTimer) {
          clearInterval(fastTimer)
          fastTimer = null
        }
      }, 5_000)
    }
    tick()
    return () => {
      clearInterval(t)
      if (fastTimer) clearInterval(fastTimer)
      if (typeof window !== 'undefined') window.removeEventListener('online', tick)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id])

  useEffect(() => {
    if (online && pendingCount > 0) flushOutbox()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  // ---- auth ----
  /**
   * A device that has never seen this account: sign in to the cloud with the
   * same email and password, then rebuild the shop(s) that belong to this
   * person. Never guesses: one shop restores straight away, several are offered
   * as a choice, the platform owner gets everything.
   */
  /**
   * جهاز نضيف + حساب اتعمل من لوحة المنصة (مالوش مستخدم Supabase): السيرفر
   * بيتحقق من الباسورد وبيرجّع الصفوف، وبعدها الدخول بيكمل على المسار المحلي
   * العادي (نفس التحقق بالهاش).
   */
  const restoreStaffFromServer = async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const clean = email.trim().toLowerCase()
    const res = await staffRestore(clean, password).catch(() => null)
    if (!res || !res.ok) {
      if (res?.error === 'bad-password') return { ok: false, error: 'الباسورد مش صح — جرّب تاني' }
      if (res?.error === 'legacy-hash')
        return { ok: false, error: 'الحساب ده محتاج إعادة تعيين باسورد من المالك قبل ما يدخل من جهاز جديد.' }
      return { ok: false, error: 'الإيميل ده مش مسجل — سجّل حساب جديد' }
    }
    const rows = res.rows || {}
    const base = emptySeed()
    const tables: Tables = { ...base }
    const anyT = tables as unknown as Record<string, unknown[]>
    Object.keys(rows).forEach((entity) => {
      anyT[entity] = rows[entity]
    })
    const biz = (rows.businesses || [])[0] as unknown as Business | undefined
    if (biz) {
      // the cloud key is the account number the device will sync with
      ;(tables.businesses || []).forEach((b) => {
        if (b.id === biz.id) b.accountNumber = res.cloudKey || b.accountNumber
      })
    }
    // السيرفر رجّع صفوف من غير صف المستخدم: الدخول كان بيكتب جلسة وبعدها
    // الصفحة ترجع /login من غير أي سبب — دلوقتي بنقولها صريح
    const restored = (tables.users || []).some((u) => (u.email || '').toLowerCase() === clean)
    if (!restored) return { ok: false, error: 'الحساب ده لسه مظبوطش على السيرفر — كلّم مالك المنصة يفعّله ويرفع بياناته تاني' }
    // 456/464: الدخول بيدمج مع اللي على القرص (مش استبدال) — بيعة اتعملت قبل
    // الدخول بثانية مايضيعش، والصفوف القديمة **مايتغيّرش `updatedAt` بتاعها**
    // لمجرد الدخول (applyRemote مابتمشيش على stampChanges).
    applyRemote(mergeDocs(tables, dataRef.current, getTombstones()) as Tables)
    // 468: نجاح الدخول من غير صف مستخدم على الجهاز = رجوع صامت لـ/login.
    // بنتحقق من الصف نفسه وبنسيب سبب واضح بدل ما الشاشة تلف في السكوت.
    const landed = (dataRef.current.users || []).some((u) => (u.email || '').toLowerCase() === clean)
    if (!landed)
      return { ok: false, error: 'الدخول نجح على السيرفر بس صف المستخدم مش موجود على الجهاز — جرّب تاني، ولو اتكرر كلّم مالك المنصة (كود: user-row-missing)' }
    // 401: السيرفر تحقق من الباسورد في المحاولة دي — الدخول التالي على نفس
    // المحاولة مايعيدش التحقق محليًا (ومفيش هاش على الجهاز أصلًا)
    serverVerifiedEmail = clean
    {
      const who = dataRef.current.users.find((u) => (u.email || '').toLowerCase() === clean)
      audit(
        'تسجيل دخول',
        clean,
        undefined,
        who?.businessIds?.[0],
        who ? `${who.name} (${who.email})` : clean
      )
    }
    return { ok: true }
  }

  const restoreFromCloud = async (
    email: string,
    password: string,
    onlyKey?: string
  ): Promise<{ ok: boolean; error?: string; choices?: { key: string; name: string }[] }> => {
    const clean = email.trim().toLowerCase()
    try {
      try {
        await cloudSignInApi(clean, password)
      } catch {
        return { ok: false, error: 'الباسورد مش صح — جرّب تاني' }
      }
      let keys = await myCloudKeys()
      if (!keys.length) {
        // no membership row on this account yet: the server knows which shops
        // carry this email, and joining one needs no code
        const owned = await findMyAccounts()
        for (const k of owned) {
          // eslint-disable-next-line no-await-in-loop
          await joinWithCode(k, getClaimCode(k) || '').catch(() => false)
        }
        if (owned.length) keys = owned.map((k) => ({ cloud_key: k, email: clean }))
      }
      if (!keys.length) {
        return {
          ok: false,
          error: deletedAccountFor(clean)
            ? 'الحساب ده اتحذف — كلّم مالك المنصة'
            : 'الإيميل ده مش مسجل — سجّل حساب جديد'
        }
      }
      const isAdmin = await amIPlatformAdmin()
      const candidates: { key: string; rows: Record<string, Record<string, unknown>[]>; biz: Business }[] = []
      let readFailed = false
      let missingBusiness = false
      for (const k of keys) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const rows = await fetchAllRows(k.cloud_key)
          // 394: لو صف النشاط مش في القراءة الكبيرة (بتتقطع عند 5000 صف) بنجيبه لوحده
          let bizRow = (rows.businesses || [])[0]
          if (!bizRow) {
            const one = await fetchEntityRows(k.cloud_key, 'businesses')
            if (one.length) {
              bizRow = one[0] as Record<string, unknown>
              rows.businesses = one as Record<string, unknown>[]
            }
          }
          // 410: نفس الحكاية لصف المستخدم — القراءة الكبيرة ممكن تكون اتقطعت،
          // وساعتها كنا بنولّد صف مستخدم جديد بدل صف السيرفر (والدور يبقى غلط).
          const hasMe = (rows.users || []).some((r) => String((r as { email?: string }).email || '').toLowerCase() === clean)
          if (!hasMe) {
            const us = await fetchEntityRows(k.cloud_key, 'users')
            if (us.length) rows.users = [...(rows.users || []), ...us]
          }
          // an account that signed up but never finished its first upload has no
          // business row yet: fall back to the copy on this device so the person
          // can still sign in instead of being told the email is not registered
          const local = dataRef.current.businesses.find(
            (b) => (b.accountNumber || '').toUpperCase() === k.cloud_key.toUpperCase()
          )
          // 409: تشخيص ظاهر — كل عضوية وعدد صفوفها وقرارها
          const rowCount = Object.values(rows || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
          if (typeof window !== 'undefined')
            console.log('[login] membership', k.cloud_key, 'rows', rowCount, 'biz', !!bizRow, 'local', !!local)
          if (!bizRow && !local) {
            if (rowCount > 0) {
              const stub = await fetchEntityRows(k.cloud_key, 'businesses')
              // 410: ممنوع نولّد صف نشاط وهمي — يا صف السيرفر يا خطأ صريح
              if (stub.length)
                candidates.push({ key: k.cloud_key, rows, biz: stub[0] as unknown as Business })
              else missingBusiness = true
            }
            continue
          }
          candidates.push({
            key: k.cloud_key,
            rows,
            biz:
              bizRow && local && String((bizRow as { id?: string }).id || '') !== local.id
                ? // the platform had to write a placeholder row for this account: keep
                  // the person's own business and take only the platform's state from it
                  {
                    ...local,
                    accountNumber: k.cloud_key,
                    approval: ((bizRow as { approval?: string }).approval || local.approval) as Business['approval'],
                    active: ((bizRow as { active?: boolean }).active ?? local.active) as boolean
                  }
                : bizRow
                  ? { ...(bizRow as unknown as Business), accountNumber: k.cloud_key }
                  : { ...local!, accountNumber: k.cloud_key }
          })
        } catch (e) {
          // 409: فشل قراءة حساب = مش «الحساب فاضي»
          readFailed = true
          if (typeof window !== 'undefined') console.log('[login] read failed', k.cloud_key, String((e as Error)?.message || e).slice(0, 80))
        }
      }
      // 409: الإيميل ده اتعمله auth وله عضوية، بس الحساب مالوش صفوف — ده **مش**
      // «الإيميل مش مسجل». بنقول الحقيقة بدل ما نروح لـstaff_restore ونقول مش مسجل.
      if (!candidates.length)
        return {
          ok: false,
          error: readFailed ? 'read-failed' : missingBusiness ? 'no-business-row' : 'empty-account'
        }
      if (!isAdmin && !onlyKey && candidates.length > 1) {
        return {
          ok: false,
          choices: candidates.map((c) => ({ key: c.key, name: c.biz.name || c.key }))
        }
      }
      const picked = onlyKey ? candidates.filter((c) => c.key === onlyKey) : []
      const chosen = isAdmin ? candidates : picked.length ? picked : [candidates[0]]
      const base = emptySeed()
      const tables: Tables = { ...base }
      const anyTables = tables as unknown as Record<string, unknown[]>
      const allBranches: Branch[] = []
      const allBiz: Business[] = []
      chosen.forEach((c) => {
        Object.keys(c.rows).forEach((entity) => {
          if (entity === 'businesses' || entity === 'users') return
          anyTables[entity] = [...(anyTables[entity] || []), ...c.rows[entity]]
        })
        allBiz.push(c.biz)
        ;(c.rows.branches || []).forEach((b) => allBranches.push(b as unknown as Branch))
      })
      // 409: الصف المحلي مالوش علاقة بالحساب المختار (كان ممكن يكون عضوية تانية
      // بنفس الإيميل) — بنقبله بس لو بينتمي للنشاط المختار فعلًا.
      const chosenIds = allBiz.map((b) => b.id)
      const known = dataRef.current.users.find(
        (u) => (u.email || '').toLowerCase() === clean && (u.businessIds || []).some((id) => chosenIds.includes(id))
      )
      // 325: اسم المستخدم من صف المستخدم في السحابة — مش اسم النشاط.
      // (قبل كده الفاتورة كانت بتطبع «الكاشير: <اسم المطعم>»)
      const cloudMe = chosen
        .map((c) => (c.rows.users || []).find((row) => String((row as { email?: string }).email || '').toLowerCase() === clean))
        .find(Boolean) as { name?: string } | undefined
      // 348: لو مفيش صف مستخدم مطابق للإيميل، الدور بيتحدد من إيميل مالك النشاط
      // نفسه — مش «أول بيزنس» ولا «أول صف owner». اللي مش مالك بيدخل بصلاحيات
      // محدودة وبعدها الجلسة بتتصحح من `my_member` على السيرفر.
      const bizOwnerEmail = String((allBiz[0] as { email?: string } | undefined)?.email || '').toLowerCase()
      const looksOwner = isAdmin || (!!bizOwnerEmail && bizOwnerEmail === clean)
      const owner: User = {
        // 348: الهوية من صف المستخدم المطابق للإيميل/uid — **عمره** ما ياخد
        // id المالك لمجرد إنه أول بيزنس، وإلا الكاشير يبقى مالك أول دخول
        id: known?.id || ((cloudMe as { id?: string } | undefined)?.id as string) || uid('u'),
        name: (known?.name || cloudMe?.name || clean.split('@')[0] || clean) as string,
        email: clean,
        password,
        // 325: الدور من صف المستخدم في السحابة — كاشير بيدخل على جهاز جديد
        // مايتحولش «صاحب النشاط» ويشوف لينكات المالك
        role:
          (isAdmin ? 'owner' : ((cloudMe as { role?: string } | undefined)?.role as User['role'])) ||
          (looksOwner ? 'owner' : 'cashier'),
        locale: allBiz[0]?.defaultLocale || 'ar',
        localeExplicit: false,
        businessIds: allBiz.map((b) => b.id),
        branchIds: allBranches.map((b) => b.id),
        permissions:
          Array.isArray((cloudMe as { permissions?: string[] } | undefined)?.permissions) &&
          ((cloudMe as { permissions?: string[] }).permissions as string[]).length
            ? ((cloudMe as { permissions?: string[] }).permissions as User['permissions'])
            : (isAdmin || (cloudMe as { role?: string } | undefined)?.role === 'owner' || (!(cloudMe as { role?: string } | undefined)?.role && looksOwner)
                ? PERMISSIONS.map((x) => x.key)
                : []),
        active: true,
        isPlatformOwner: isAdmin,
        createdAt: new Date().toISOString()
      }
      // staff accounts come with the account, otherwise a cashier can never sign
      // in on another device
      const staffRows: User[] = []
      chosen.forEach((c) => {
        ;(c.rows.users || []).forEach((row) => {
          const u = row as unknown as User
          if (!u || !u.id || u.isPlatformOwner) return
          if (String(u.email || '').toLowerCase() === clean) return
          if (!staffRows.some((x) => x.id === u.id)) staffRows.push(u)
        })
      })
      // 485 (P0): الصفوف المحلية اللي لسه مرفوعتش بتتحفظ قبل أي كتابة — الدخول
      // كان بيمسح فاتورة اتعملت واترفض رفعها (#3537).
      const keepRes = mergeLocalOnlyRows(tables, dataRef.current)
      if (keepRes.kept.length) {
        diag(
          'صفوف محلية محفوظة',
          `${keepRes.kept.length} صف`,
          keepRes.kept.slice(0, 6).map((k) => `${k.entity}.${k.id}`).join(' · ')
        )
      }
      const next: Tables = {
        ...keepRes.tables,
        businesses: allBiz,
        branches: allBranches.length ? allBranches : base.branches.slice(0, 1),
        users: [owner, ...staffRows.filter((u) => u.id !== owner.id)]
      }
      persist(next)
      setUserId(owner.id)
      localStorage.setItem(SESSION_KEY, owner.id)
      if (isAdmin) {
        try {
          const accounts = await platformListAccounts()
          const home = await resolveHomeAccount(owner, accounts)
          if (home) owner.homeAccount = home
        } catch {
          /* offline: the local rule below decides */
        }
      }
      const rememberedBiz = owner.homeAccount
        ? allBiz.find((b) => (b.accountNumber || '').toUpperCase() === owner.homeAccount!.toUpperCase())
        : undefined
      const homeBiz = rememberedBiz || homeBusinessFor(allBiz, owner) || allBiz[0]
      setBusinessId(homeBiz.id)
      localStorage.setItem(BIZ_KEY, homeBiz.id)
      const br = next.branches.find((b) => b.businessId === homeBiz.id)
      if (br) {
        setBranchId(br.id)
        saveBranchId(br.id)
      }
      setCloudState((c) => ({
        ...c,
        configured: true,
        email: clean,
        status: pendingEditCount() ? 'pending' : 'ok',
        error: '',
        lastSync: new Date().toISOString(),
        synced: 0
      }))
      {
        const who = dataRef.current.users.find((u) => (u.email || '').toLowerCase() === clean)
        audit('تسجيل دخول', clean, undefined, who?.businessIds?.[0], who ? `${who.name} (${who.email})` : clean, true)
      }
      return { ok: true }
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message || e).slice(0, 120) }
    }
  }

  /**
   * Platform owner on a device that has never held a customer account: pull that
   * account down from the cloud so the panel can actually manage it. The cloud
   * key is the account number; nothing is invented, the rows are the shop's own.
   */
  const importCloudAccount: Ctx['importCloudAccount'] = async (cloudKey) => {
    const key = String(cloudKey || '').trim().toUpperCase()
    if (!key) return { ok: false, error: 'رقم الحساب فاضي' }
    try {
      const rows = await fetchAllRows(key)
      const bizRow = (rows.businesses || [])[0] as Record<string, unknown> | undefined
      if (!bizRow) return { ok: false, error: 'الحساب لسه مرفعش بياناته للسحابة' }
      const biz = { ...(bizRow as unknown as Business), accountNumber: key, imported: true }
      const current = dataRef.current
      const next: Tables = { ...current }
      const anyNext = next as unknown as Record<string, Record<string, unknown>[]>
      Object.keys(rows).forEach((entity) => {
        if (entity === 'users') return
        const bucket = anyNext[entity]
        if (!Array.isArray(bucket)) return
        rows[entity].forEach((row) => {
          const id = String((row as { id?: string }).id || '')
          if (!id) return
          const i = bucket.findIndex((x) => String((x as { id?: string }).id) === id)
          if (i >= 0) bucket[i] = row
          else bucket.push(row)
        })
      })
      const bi = next.businesses.findIndex((b) => b.id === biz.id)
      next.businesses = bi >= 0 ? next.businesses.map((b) => (b.id === biz.id ? { ...b, ...biz } : b)) : [...next.businesses, biz]
      if (!next.branches.some((b) => b.businessId === biz.id)) {
        next.branches = [
          { id: uid('br'), businessId: biz.id, name: 'الفرع الرئيسي', chairs: 0, hours: defaultWeekHours(), active: true },
          ...next.branches
        ]
      }
      if (userId) {
        next.users = next.users.map((u) =>
          u.id === userId ? { ...u, businessIds: Array.from(new Set([...(u.businessIds || []), biz.id])) } : u
        )
      }
      persist(next)
      // opening an account for management is a session action only: it must never
      // change which account this person calls home
      markOpened(key)
      switchBusiness(biz.id)
      const check = dataRef.current.businesses.find((b) => b.id === biz.id)
      if (!check) return { ok: false, error: 'الحساب ماسجلش على الجهاز — جرّب تاني' }
      // wait for the write to land: the owner usually opens another screen right
      // away, and a half-saved account would send that screen's writes elsewhere
      await kvSet(isDemo() ? DEMO_DATA_KEY : DATA_KEY, dataRef.current)
      return { ok: true, businessId: biz.id }
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message || e).slice(0, 120) }
    }
  }

  // 401: إيميل اتأكد على السيرفر في نفس محاولة الدخول
  let serverVerifiedEmail: string | null = null

  const login: Ctx['login'] = async (email, password) => {
    staffTried = false
    // a real account never lives in the demo store: leave the demo properly and
    // read the real data back, otherwise a real login says "email not registered"
    if (isDemo()) {
      await exitDemo()
      const real = await kvGet<Tables>(DATA_KEY)
      if (real) {
        dataRef.current = real
        setData(real)
      }
    }
    // brute-force guard: 5 wrong tries lock the browser for 60 seconds
    const LOCK_KEY = 'mkp-login-lock'
    const lockRaw = typeof window !== 'undefined' ? localStorage.getItem(LOCK_KEY) : null
    const lock = lockRaw ? (JSON.parse(lockRaw) as { tries: number; until: number }) : { tries: 0, until: 0 }
    if (lock.until > Date.now()) {
      const secs = Math.ceil((lock.until - Date.now()) / 1000)
      return { ok: false, error: `محاولات كتير غلط — استنى ${secs} ثانية وجرّب تاني` }
    }
    const fail = () => {
      const tries = lock.tries + 1
      const next = tries >= 5 ? { tries: 0, until: Date.now() + 60_000 } : { tries, until: 0 }
      if (typeof window !== 'undefined') localStorage.setItem(LOCK_KEY, JSON.stringify(next))
      return tries >= 5 ? { ok: false as const, error: 'محاولات كتير غلط — الحساب مقفول دقيقة' } : null
    }
    const cur = dataRef.current
    // الحساب غير المفعّل بيدخل برضه: الشاشة بتقول له إنه مستني تفعيل،
    // بدل ما الدخول يبقى «الإيميل مش مسجل» أو يرجع /login من غير رسالة
    // 445: دخول حقيقي = مفيش ديمو. بنشيل أي أثر للعرض التجريبي عشان مايظهرش
    // شريط «وضع الديمو» ولا نشاط «مثال» فوق حساب حقيقي
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('mkp-demo')
        localStorage.removeItem('mkp-demo-saved')
      } catch {
        /* ignore */
      }
    }
    const found = cur.users.find((u) => (u.email || '').toLowerCase() === email.trim().toLowerCase())
    if (!found) {
      // an account the platform deleted on this device says so, before anything
      // else is tried: signing in must never end with a silent nothing
      if (deletedAccountFor(email)) return { ok: false, error: 'الحساب ده اتحذف — كلّم مالك المنصة' }
      // maybe this account lives on another device: rebuild it from the cloud
      if (getCloudCfg()) {
        let r: { ok: boolean; error?: string; choices?: { key: string; name: string }[] }
        try {
          r = await restoreFromCloud(email, password)
        } catch (e) {
          r = { ok: false, error: 'مش قادر أوصل للسحابة — جرّب تاني: ' + String((e as Error)?.message || e).slice(0, 60) }
        }
        if (r.ok) {
          const u = dataRef.current.users.find((x) => (x.email || '').toLowerCase() === String(email || '').toLowerCase())
          audit('تسجيل دخول', String(email || ''), undefined, u?.businessIds?.[0], u ? `${u.name} (${u.email})` : String(email || ''), true)
          return { ok: true }
        }
        if (r.choices) return { ok: false, error: 'choose-business', choices: r.choices } as never
        // حساب اتعمل من لوحة المنصة مالوش مستخدم Supabase: السيرفر بيتحقق
        // من الباسورد وبيجيب الصفوف، وبعدها نعيد المحاولة محليًا
        // 409: `staff_restore` للتحقق من باسورد حساب **موجود على السيرفر** بس.
        // مش بنروحه لحساب فاضي/شبكة واقعة — وإلا الرسالة تبقى «الإيميل مش مسجل» غلط.
        // 418: حساب على السيرفر مالوش مستخدم Supabase auth بيرجع من auth
        // «الباسورد مش صح» وهو صح — لازم نسأل `staff_restore` قبل أي رسالة.
        const canAskStaff = r.error !== 'read-failed' && r.error !== 'empty-account' && r.error !== 'no-business-row'
        if (canAskStaff && !staffTried) {
          staffTried = true
          const sr = await restoreStaffFromServer(email, password)
          if (sr.ok) return login(email, password)
          return { ok: false, error: sr.error || r.error }
        }
        if (r.error === 'read-failed')
          return { ok: false, error: 'مش قادر أحمّل حسابك — جرّب تاني بعد شوية (كود: read-failed)' }
        if (r.error === 'no-business-row')
          return { ok: false, error: 'الحساب ده فيه بيانات بس صف النشاط مش موجود على السيرفر — كلّم مالك المنصة (كود: no-business-row)' }
        if (r.error === 'empty-account')
          return { ok: false, error: 'الإيميل ده متسجل بس النشاط لسه مرفعش أي بيانات — افتحه من الجهاز اللي عليه البيانات أو كلّم مالك المنصة (كود: empty-account)' }
        if (r.error) return { ok: false, error: r.error }
      }
      // جهاز مش عارف السيرفر أصلًا: رسالة تقول الحقيقة بدل «الإيميل مش مسجل»
      if (!getCloudCfg())
        return fail() || { ok: false, error: 'الجهاز ده مش عارف السيرفر — اضبط إعدادات السحابة من الإعدادات' }
      return (
        fail() || {
          ok: false,
          error: deletedAccountFor(email)
            ? 'الحساب ده اتحذف — كلّم مالك المنصة'
            : 'الإيميل ده مش مسجل — سجّل حساب جديد'
        }
      )
    }
    // 403: السيرفر هو اللي بيتحقق من الباسورد — حتى لو الصف المحلي مفيهوش هاش
    // (اتشال بعد تسجيل الخروج أو بعد تنضيف 400). المحلي fallback أوفلاين بس،
    // وممنوع تظهر رسالة «اعمل إعادة تعيين» لحد كتب باسورد صح.
    let passOk = false
    let netFail = false
    if (serverVerifiedEmail && serverVerifiedEmail === (found.email || '').toLowerCase()) {
      passOk = true
      serverVerifiedEmail = null
    }
    const online = typeof navigator === 'undefined' || navigator.onLine
    if (!passOk && getCloudCfg() && found.email && online) {
      try {
        const r = await restoreFromCloud(found.email, password)
        if (r.ok) passOk = true
      } catch {
        netFail = true
      }
      if (!passOk && !netFail && !staffTried) {
        staffTried = true
        const sr = await restoreStaffFromServer(found.email, password)
        if (sr.ok) return login(email, password)
      }
    }
    if (!passOk) {
      if (!online || netFail) {
        // أوفلاين: الهاش المحلي (لو موجود) هو الوسيلة الوحيدة
        if (found.passwordHash && (await verifyPassword(password, found.passwordHash))) passOk = true
        else
          return fail() || {
            ok: false,
            error: 'مفيش نت — ادخل بالـPIN، أو جرّب تاني لما الشبكة ترجع'
          }
      } else {
        return fail() || { ok: false, error: 'كلمة المرور غير صحيحة' }
      }
    }
    // 401: مفيش أي أثر لكلمة السر على الجهاز — لا نص ولا هاش
    if (found.passwordHash || found.password) {
      persist({
        ...cur,
        users: cur.users.map((u) => (u.id === found.id ? { ...u, passwordHash: undefined, password: undefined } : u))
      })
      found.passwordHash = undefined
      found.password = undefined
    }
    if (typeof window !== 'undefined') localStorage.removeItem(LOCK_KEY)
    // مستخدم من غير فرع = حساب ناقص: مابيدخلش، والرسالة تقول السبب
    if (!found.isPlatformOwner && missingBranch(found)) {
      return { ok: false, error: 'مفيش فرع متسجل للحساب ده — لازم يتحدد فرع واحد على الأقل قبل الدخول' }
    }
    // 529 (دفعة الأجهزة): هوية الجهاز — لو المتصفح ده مربوط بجهاز في الفرع بنحدّث
    // مين داخل وآخر نشاط، ولو الجهاز اتفصل الدخول منه مرفوض برسالة مفهومة.
    {
      const myDevice = deviceId()
      const bound = cur.branches
        .flatMap((b) => (b.terminals || []).map((tm) => ({ b, tm })))
        .find(({ tm }) => !!tm.deviceId && tm.deviceId === myDevice)
      if (bound?.tm.revokedAt) {
        return { ok: false, error: 'الجهاز ده اتفصل من الإعدادات — كلّم المدير يرجّعه الأول' }
      }
      if (bound) {
        const now = new Date().toISOString()
        persist({
          ...cur,
          branches: cur.branches.map((b) =>
            b.id === bound.b.id
              ? {
                  ...b,
                  terminals: (b.terminals || []).map((tm) =>
                    tm.id === bound.tm.id ? { ...tm, userId: found.id, signedInAt: now, lastSeenAt: now } : tm
                  )
                }
              : b
          )
        })
      }
    }
    // نطاق السحب للجهاز ده من أول لحظة: الكاشير ماينزّلش غير فروعه
    branchScopeRef.current = scopeFor(found)
    if (!found.locale || !found.localeExplicit) {
      // the account's language comes from the account itself: what was chosen at
      // signup, else the business language, else Arabic — never the browser
      const bizLoc = cur.businesses.find((b) => found.businessIds.includes(b.id))?.defaultLocale
      // a language picked on the sign-in screen wins over the business default,
      // so the switch the person just used is the one they land in
      const picked = typeof window !== 'undefined' ? localStorage.getItem('mkp-locale-picked') : null
      const pref = picked || bizLoc || 'ar'
      if (found.locale !== pref) {
        found.locale = pref
        persist({ ...cur, users: cur.users.map((u) => (u.id === found.id ? { ...u, locale: pref } : u)) })
      }
    }
    if (!found.isPlatformOwner) {
      const own = cur.businesses.filter((b) => found.businessIds.includes(b.id))
      const usable = own.filter(
        (b) =>
          b.approval === 'pending' ||
          (b.active !== false && (!b.subscriptionEnd || new Date(b.subscriptionEnd) >= new Date(dateKey())))
      )
      if (own.length > 0 && usable.length === 0) {
        const anySuspended = own.some((b) => b.active === false)
        return { ok: false, error: anySuspended ? 'الحساب موقوف — كلّم إدارة المنصة' : 'اشتراك الحساب منتهي — كلّم إدارة المنصة للتجديد' }
      }
    }
    // the session is marked only after the cloud link below: marking it first
    // makes the login screen jump to the dashboard and cut the link off
    // The cloud session belongs to the account that is signing in: a session
    // left by another account on this device is replaced, never reused, so the
    // owner never sees someone else's email under their shop.
    if (getCloudCfg()) {
      setCloudState((c) => ({ ...c, configured: true, status: 'syncing', error: '' }))
      const keep = getCloudSession()
      const sameAccount = !!keep && (keep.email || '').toLowerCase() === found.email.toLowerCase()
      const own = dataRef.current.businesses.find((b) => found.businessIds.includes(b.id))
      const ok = (email: string | null, pushed: number) =>
        setCloudState((c) => ({
          ...c,
          configured: true,
          email,
          status: pendingEditCount() ? 'pending' : 'ok',
          error: '',
          lastSync: new Date().toISOString(),
          synced: pushed
        }))
      await (async () => {
        if (!own) {
          ok(sameAccount ? keep!.email : null, 0)
          return
        }
        // 1) this device already holds this very account's session
        if (sameAccount) {
          try {
            const res = await syncNow(dataRef.current, own.id, own.accountNumber, undefined, branchScopeRef.current)
            if (res.tables) applySyncResult(res.tables)
            commitPullCursor(Number(res.cursor) || 0)
            ok(keep!.email, res.pushed)
            return
          } catch {
            /* fall through to a fresh sign-in */
          }
        }
        // 2) sign the cloud in as the account that is logging in
        let ses = null as Awaited<ReturnType<typeof cloudSignInApi>> | null
        try {
          try {
            ses = await cloudSignInApi(found.email, password)
          } catch {
            ses = await cloudSignUpApi(found.email, password)
          }
        } catch (err) {
          // the cloud sign-in itself failed: drop any other account's session so
          // the owner never sees someone else's email, and say what happened
          if (sameAccount && keep) restoreCloudSession(keep)
          else signOutCloud()
          const msg = String((err as Error)?.message || err || 'cloud-signin-failed').slice(0, 160)
          setCloudState((c) => ({
            ...c,
            configured: true,
            email: sameAccount && keep ? keep.email : null,
            status: sameAccount && keep ? 'ok' : 'signed-out',
            error: msg
          }))
          return
        }
        // the session is good: a sync failure below must not throw it away
        setCloudState((c) => ({ ...c, configured: true, email: ses?.email || found.email, status: 'syncing', error: '' }))
        try {
          const res = await syncNow(dataRef.current, own.id, own.accountNumber, undefined, branchScopeRef.current)
          if (res.tables) applySyncResult(res.tables)
          ok(ses?.email || found.email, res.pushed)
        } catch (err) {
          const raw = String((err as Error)?.message || err).slice(0, 200)
          setCloudState((c) => ({
            ...c,
            configured: true,
            email: ses?.email || found.email,
            status: 'error',
            error: friendlyCloudError(raw, (err as { status?: number })?.status)
          }))
        }
      })()
    }
    setUserId(found.id)
    localStorage.setItem(SESSION_KEY, found.id)
    localStorage.setItem('mkp-last-login-' + found.id, new Date().toISOString())
    // الدور والصلاحيات من السيرفر: الكاشير بيدخل كاشير، مش صاحب النشاط
    void (async () => {
      try {
        const own = dataRef.current.businesses.find((b) => found.businessIds.includes(b.id))
        const { myMember, findMyAccounts } = await import('@/lib/sync')
        // الرقم ممكن يكون ناقص على جهاز مش مربوط: السيرفر بيعرف حسابات الإيميل ده
        let key = own?.accountNumber || ''
        if (!key) {
          const keys = await findMyAccounts().catch(() => [] as string[])
          key = keys[0] || ''
        }
        if (!key) return
        const m = await myMember(key)
        if (!m) return
        const role = (m.role as User['role']) || found.role
        const perms = Array.isArray(m.perms) ? (m.perms as never[]) : null
        if (!perms || (role === found.role && perms.join(',') === found.permissions.join(','))) return
        persist({
          ...dataRef.current,
          users: dataRef.current.users.map((u) => (u.id === found.id ? { ...u, role, permissions: perms } : u))
        })
      } catch {
        /* offline: the local row stays */
      }
    })
    // the account is decided from identity every single time: the stored
    // "mkp.business" value is a device hint and is never read here
    if (found.isPlatformOwner && getCloudCfg()) {
      try {
        const accounts = await platformListAccounts()
        const home = await resolveHomeAccount(found, accounts)
        const local = dataRef.current.businesses.find((b) => (b.accountNumber || '').toUpperCase() === home.toUpperCase())
        if (local) {
          found.homeAccount = local.accountNumber
          persist({ ...dataRef.current, users: dataRef.current.users.map((u) => (u.id === found.id ? { ...u, homeAccount: local.accountNumber } : u)) })
        } else if (found.homeAccount) {
          found.homeAccount = undefined
          persist({ ...dataRef.current, users: dataRef.current.users.map((u) => (u.id === found.id ? { ...u, homeAccount: undefined } : u)) })
        }
      } catch {
        /* offline: fall back to the local rule below */
      }
    }
    const remembered = found.homeAccount
      ? dataRef.current.businesses.find((b) => (b.accountNumber || '').toUpperCase() === found.homeAccount!.toUpperCase())
      : undefined
    const firstBiz = remembered || homeBusinessFor(dataRef.current.businesses, found)
    if (firstBiz) {
      setBusinessId(firstBiz.id)
      localStorage.setItem(BIZ_KEY, firstBiz.id)
      const br = dataRef.current.branches.find((b) => b.businessId === firstBiz.id)
      if (br) {
        setBranchId(br.id)
        saveBranchId(br.id)
      }
    }
    return { ok: true }
  }

  /** 380: دخول سريع للكاشير بـPIN — التحقق على السيرفر، والجلسة محلية على الجهاز */
  const loginWithPin: Ctx['loginWithPin'] = async (pin) => {
    const live = dataRef.current
    const lastKey = (() => {
      try {
        return localStorage.getItem(BIZ_KEY) || ''
      } catch {
        return ''
      }
    })()
    const biz = live.businesses.find((b) => b.id === lastKey) || live.businesses[0]
    if (!biz) return { ok: false, error: 'مفيش حساب على الجهاز ده — سجّل الدخول بالإيميل مرة واحدة الأول' }
    const { pinLogin } = await import('@/lib/pin-login')
    const cleanPin = String(pin || '').trim()
    // 401: أوفلاين = التحقق من مُحقِّق الجهاز (مفيش هاش كلمة سر على الجهاز)
    const offlineCheck = async (): Promise<{ id: string } | null> => {
      for (const u of live.users) {
        if (u.active === false) continue
        // eslint-disable-next-line no-await-in-loop
        if (await checkPinVerifier(u.id, cleanPin)) return { id: u.id }
      }
      return null
    }
    const offlineUser = typeof navigator !== 'undefined' && !navigator.onLine ? await offlineCheck() : null
    if (offlineUser) {
      const u = live.users.find((x) => x.id === offlineUser.id)!
      const own = live.businesses.find((b) => (u.businessIds || []).includes(b.id)) || biz
      setUserId(u.id)
      localStorage.setItem(SESSION_KEY, u.id)
      setBusinessId(own.id)
      localStorage.setItem(BIZ_KEY, own.id)
      return { ok: true, name: u.name }
    }
    const r = await pinLogin(cloudKeyOf(biz), cleanPin, deviceId())
    if (!r.ok) {
      // 382: رسالة واحدة عامة + وقت الانتظار، من غير ما نقول إذا كان فيه حساب بالـPIN ده
      if (r.error === 'locked') return { ok: false, error: 'PIN غلط — جرّب بعد ' + (r.lockedMinutes || 15) + ' دقيقة' }
      if (r.error === 'no-match') return { ok: false, error: 'PIN غلط — جرّب تاني' }
      // شبكة وقعت: جرّب مُحقِّق الجهاز قبل ما نقول محتاج نت
      const fallback = await offlineCheck()
      if (fallback) {
        const u = live.users.find((x) => x.id === fallback.id)!
        const own = live.businesses.find((b) => (u.businessIds || []).includes(b.id)) || biz
        setUserId(u.id)
        localStorage.setItem(SESSION_KEY, u.id)
        setBusinessId(own.id)
        localStorage.setItem(BIZ_KEY, own.id)
        return { ok: true, name: u.name }
      }
      return { ok: false, error: 'التحقق من الـPIN محتاج نت — جرّب الدخول بالإيميل' }
    }
    const u = live.users.find((x) => (x.email || '').toLowerCase() === String(r.email).toLowerCase())
    if (!u) return { ok: false, error: 'الموظف مش موجود على الجهاز ده — سجّل الدخول بالإيميل مرة' }
    if (u.active === false) return { ok: false, error: 'حساب الموظف موقوف' }
    const own = live.businesses.find((b) => (u.businessIds || []).includes(b.id)) || biz
    setUserId(u.id)
    localStorage.setItem(SESSION_KEY, u.id)
    setBusinessId(own.id)
    localStorage.setItem(BIZ_KEY, own.id)
    const br = live.branches.find((b) => b.businessId === own.id && (u.branchIds || []).includes(b.id))
    if (br) {
      setBranchId(br.id)
      saveBranchId(br.id)
    }
    return { ok: true, name: u.name }
  }

  const logout = () => {
    audit('تسجيل خروج', (dataRef.current.users.find((u) => u.id === userId)?.email || '—') as string)
    // 448: revoke the cloud session on the server before dropping it locally
    signOutCloud()
    setUserId(null)
    localStorage.removeItem(SESSION_KEY)
    // a signed-out device must not keep the previous session's app shell: drop
    // the cached bundle and the worker so the next sign-in starts on the current
    // build instead of whatever was cached weeks ago
    void (async () => {
      try {
        if (typeof caches !== 'undefined') {
          const keys = await caches.keys()
          await Promise.all(keys.map((k) => caches.delete(k)))
        }
        if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
          const regs = await navigator.serviceWorker.getRegistrations()
          await Promise.all(regs.map((r) => r.unregister()))
        }
      } catch {
        /* private mode or no worker support */
      }
    })()
  }

  const switchBusiness = (id: string) => {
    setBusinessId(id)
    localStorage.setItem(BIZ_KEY, id)
    const br = dataRef.current.branches.find((b) => b.businessId === id)
    if (br) {
      setBranchId(br.id)
      saveBranchId(br.id)
    }
  }


  // ---- platform owner: business accounts ----
/**
 * Names the app writes into a brand-new account follow the account's language,
 * so an English signup never starts with an Arabic branch name or receipt line.
 */
function defaultBranchName(locale?: string): string {
  if (!locale || locale === 'ar') return 'الفرع الرئيسي'
  if (locale === 'de') return 'Hauptfiliale'
  if (locale === 'fr') return 'Succursale principale'
  return 'Main branch'
}

function defaultReceiptFooter(locale: string | undefined, name: string): string {
  if (!locale || locale === 'ar') return `شكراً لزيارتكم ${name}`
  if (locale === 'de') return `Danke für Ihren Besuch bei ${name}`
  if (locale === 'fr') return `Merci de votre visite chez ${name}`
  return `Thank you for visiting ${name}`
}

  const createBusiness: Ctx['createBusiness'] = (input) => {
    if (!user?.isPlatformOwner) return { ok: false, error: 'إنشاء الحسابات متاح لمالك المنصة فقط' }
    if (isDemo()) return { ok: false, error: 'وضع الديمو: الحسابات اللي بتتعمل هنا مش بتتحفظ — اخرج من الديمو (Exit demo) الأول.' }
    const data = dataRef.current
    const name = input.name.trim()
    const accountNumber = input.accountNumber.trim().toUpperCase()
    if (!name) return { ok: false, error: 'اكتب اسم النشاط' }
    if (!/^MK-[0-9]{3,6}$/.test(accountNumber)) return { ok: false, error: 'رقم الحساب لازم يكون بصيغة MK-1234' }
    if (data.businesses.some((b) => b.accountNumber.toUpperCase() === accountNumber)) return { ok: false, error: 'رقم الحساب مستخدم بالفعل' }
    const id = uid('biz')
    // 525: slug لاتيني — العربي بيتلخبط في اللينكات والـQR
    const slugBase =
      name
        .replace(/[^A-Za-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 20)
        .toLowerCase() || 'shop'
    const biz: Business = {
      id,
      accountNumber,
      name,
      type: input.type,
      slug: `${slugBase}-${accountNumber.replace(/[^0-9]/g, '')}`,
      phone: input.phone,
      address: input.address,
      currency: input.currency || 'EGP',
      defaultLocale: input.defaultLocale || 'ar',
      taxRate: input.taxRate ?? 0,
      taxInclusive: false,
      taxMode: 'none',
      // a new business starts with the platform identity until it uploads its own
      logo: data.platform?.brandLogo || undefined,
      receiptFooter: defaultReceiptFooter(input.defaultLocale, name),
      menuEnabled: true,
      onlineOrdering: false,
      // the owner user is created right after this call and takes the account
      ownerId: '',
      // an account the platform owner creates is live at once — no approval step
      active: true,
      approval: 'approved' as const,
      plan: input.plan || undefined,
      maxBranches: input.maxBranches && input.maxBranches > 0 ? input.maxBranches : 1,
      maxUsers: input.maxUsers && input.maxUsers > 0 ? input.maxUsers : 5,
      maxBrands: input.maxBrands && input.maxBrands > 0 ? input.maxBrands : 1,
      createdAt: new Date().toISOString()
    }
    const br: Branch = {
      id: uid('br'),
      businessId: id,
      name: input.branchName?.trim() || defaultBranchName(input.defaultLocale),
      chairs: input.type === 'salon' ? 3 : 0,
      hours: defaultWeekHours(),
      active: true
    }
    const nextTables = { ...data, businesses: [biz, ...data.businesses], branches: [br, ...data.branches] }
    persist(nextTables)
    switchBusiness(id)
    // the account's site and inbox live in the cloud: create its copy now, not
    // the first time somebody remembers to sync
    if (getCloudCfg() && getCloudSession()) {
      void (async () => {
        try {
          await syncNow(nextTables, id, accountNumber, undefined, branchScopeRef.current)
        } catch {
          /* stays local until the next sync */
        }
      })()
    }
    return { ok: true, id }
  }


  const createBusinessOwner: Ctx['createBusinessOwner'] = (businessId, input) => {
    if (!user?.isPlatformOwner) return { ok: false, error: 'إضافة مالك البيزنس متاح لمالك المنصة فقط' }
    if (isDemo()) return { ok: false, error: 'وضع الديمو: المستخدمين اللي بيتعملوا هنا مش بيتحفظوا — اخرج من الديمو (Exit demo) الأول.' }
    const data = dataRef.current
    const name = input.name.trim()
    const email = input.email.trim().toLowerCase()
    if (!name) return { ok: false, error: 'اكتب اسم المالك' }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'بريد غير صحيح' }
    if (input.password.trim().length < 6) return { ok: false, error: 'الباسورد 6 حروف على الأقل' }
    if (data.users.some((u) => u.email.toLowerCase() === email)) return { ok: false, error: 'البريد مستخدم بالفعل' }
    const brs = data.branches.filter((b) => b.businessId === businessId)
    const u: User = {
      id: uid('u'),
      name,
      email,
      password: input.password,
      role: 'owner',
      businessIds: [businessId],
      branchIds: brs.map((b) => b.id),
      permissions: PERMISSIONS.map((p) => p.key),
      active: true,
      isPlatformOwner: false,
      createdAt: new Date().toISOString()
    }
    persist({
      ...data,
      users: [...data.users, u],
      businesses: data.businesses.map((b) => (b.id === businessId ? { ...b, ownerId: u.id, email } : b))
    })
    return { ok: true }
  }


  /** Older website orders keep the phone at the start of the note. */
  const phoneFromNote = (note?: string): string => {
    const first = String(note || '').split('·')[0].trim()
    return /^[0-9+\s-]{7,}$/.test(first) ? first : ''
  }

  /** Turns an order that came from the public site into a real invoice. */
  const onlineToSale: Ctx['onlineToSale'] = (payload) => {
    if (!business) return null
    const live = dataRef.current
    const items = payload.lines || []
    if (!items.length) return null
    const lines: CartLine[] = items.map((l) => {
      const p = live.products.find((x) => x.id === l.productId)
      return {
        id: uid('line'),
        productId: l.productId,
        name: l.name || p?.name || 'صنف',
        price: Number(l.price) || 0,
        cost: p?.cost || 0,
        qty: Number(l.qty) || 1,
        mods: [],
        trackStock: p?.trackStock
      }
    })
    const linesTotal = lines.reduce((a, l) => a + l.price * l.qty, 0)
    // طلب بلا قيمة مالهوش فاتورة: كان بيدخل بفاتورة صفر
    if (!(linesTotal > 0) && !(Number(payload.total) > 0)) return null
    const t = cartTotals({
      linesTotal,
      discountType: null,
      discountValue: 0,
      tip: 0,
      taxRate: business.taxRate || 0,
      taxMode: taxModeOf(business)
    })
    // 555: من اللحظة دي الجهاز «أصدر» — كوده مايتغيّرش تلقائيًا بعد كده
    markIssued()
    const sale: Sale = {
      id: uid('sale'),
      businessId: business.id,
      branchId: branch?.id,
      number: nextSaleNumber(branch?.id),
      at: new Date().toISOString(),
      lines,
      subtotal: t.subtotal,
      discount: 0,
      discountType: 'none',
      discountValue: 0,
      tax: t.tax,
      tip: 0,
      total: Math.round((Number(payload.total) || t.total) * 100) / 100,
      orderType: payload.mode === 'delivery' ? 'delivery' : 'takeaway',
      // طلب متحصّل بيدخل الفاتورة مدفوع بطريقته وبرقم عمليته — التحويل مايضيّعش الدفع
      payments:
        payload.payment && payload.payment.status === 'paid'
          ? [{ method: payload.payment.method, amount: Math.round((Number(payload.total) || t.total) * 100) / 100 }]
          : [],
      staffId: 'online',
      staffName: 'طلب أونلاين',
      customerName: payload.customerName || '',
      note: payload.note || '',
      status: payload.payment && payload.payment.status === 'paid' ? 'paid' : 'held',
      refundedAmount: 0,
      source: 'online',
      synced: false,
      shiftId: currentShift()?.id,
      createdAt: new Date().toISOString(),
      payment: payload.payment
    }
    // a website order is a real customer: keep one record per phone so repeat
    // buyers show up under العملاء with their visits and spend
    const phone = (payload.phone || '').trim() || phoneFromNote(payload.note)
    let customerId: string | undefined
    let customers = live.customers
    if (phone) {
      const digits = phone.replace(/\D/g, '')
      const match = customers.find(
        (c) => c.businessId === business.id && (c.phone || '').replace(/\D/g, '') === digits
      )
      if (match) {
        customerId = match.id
        customers = customers.map((c) =>
          c.id === match.id
            ? {
                ...c,
                name: c.name || payload.customerName || c.name,
                address: (payload.address || '').trim() || c.address,
                visits: (c.visits || 0) + 1,
                totalSpent: Math.round(((c.totalSpent || 0) + sale.total) * 100) / 100,
                lastVisit: sale.at
              }
            : c
        )
      } else {
        customerId = uid('c')
        customers = [
          {
            id: customerId,
            businessId: business.id,
            name: payload.customerName?.trim() || 'عميل أونلاين',
            phone,
            address: (payload.address || '').trim() || undefined,
            points: 0,
            balance: 0,
            visits: 1,
            totalSpent: sale.total,
            lastVisit: sale.at,
            tags: ['أونلاين'],
            createdAt: sale.at
          },
          ...customers
        ]
      }
      sale.customerId = customerId
      sale.customerName = payload.customerName?.trim() || sale.customerName
    }
    audit('تحويل طلب أونلاين لفاتورة', '#' + sale.number, payload.customerName || '')
    persist({ ...live, customers, sales: [sale, ...live.sales] })
    return sale
  }

  /** Self-serve signup: business + first branch + owner account, then sign in. */
  const registerBusiness: Ctx['registerBusiness'] = async (input) => {
    // الديمو بيانات وهمية مش بتتحفظ: أي حساب بيتعمل وهو في الديمو بيضيع،
    // فبنمنعه برسالة واضحة بدل ما المستخدم يفتكر إنه عمل حساب
    if (isDemo())
      return {
        ok: false,
        error: 'انت في وضع الديمو — الحسابات اللي بتتعمل هنا مش بتتحفظ. اخرج من الديمو (Exit demo) الأول وبعدين اعمل حسابك.'
      }
    if (typeof window !== 'undefined') localStorage.removeItem('mkp-demo')
    const data = dataRef.current
    const email = input.email.trim().toLowerCase()
    const name = input.businessName.trim()
    if (!name) return { ok: false, error: 'اكتب اسم المطعم أو النشاط' }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'بريد غير صحيح' }
    if (data.users.some((u) => u.email.toLowerCase() === email)) return { ok: false, error: 'البريد مستخدم بالفعل — جرّب تدخل بيه' }
    if (!checkPassword(input.password).ok) return { ok: false, error: 'الباسورد 8 حروف على الأقل، فيهم حرف ورقم' }
    const localUsed = data.businesses
      .map((b) => Number((b.accountNumber || '').replace(/[^0-9]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0)
    // numbers already used in the cloud count too: two devices must never mint
    // the same account number for two different businesses
    let cloudUsed: number[] = []
    try {
      const { fetchUsedAccountNumbers } = await import('@/lib/public-site')
      cloudUsed = await fetchUsedAccountNumbers()
    } catch {
      /* offline: fall back to the numbers on this device */
    }
    const used = [...localUsed, ...cloudUsed]
    const next = (used.length ? Math.max(...used) : 1000) + 1
    const accountNumber = `MK-${next}`
    const bizId = uid('biz')
    const brId = uid('br')
    const biz: Business = {
      id: bizId,
      accountNumber,
      name,
      type: 'restaurant',
      slug: `${(name.replace(/[^A-Za-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 20).toLowerCase() || 'shop')}-${next}`,
      phone: input.phone,
      // the owner's email is the key that lets them back in from any device
      email,
      address: '',
      currency: input.currency || 'EGP',
      defaultLocale: input.locale || 'ar',
      // a new business starts with NO tax: the owner sets it themselves
      taxRate: 0,
      taxInclusive: false,
      taxMode: 'none',
      logo: data.platform?.brandLogo || undefined,
      receiptFooter: defaultReceiptFooter(input.locale, name),
      menuEnabled: true,
      onlineOrdering: false,
      approval: 'pending',
      ownerId: uid('u'),
      // 360: الحساب الجديد بيبيع من أول دقيقة — تجربة 15 يوم، والتفعيل اليدوي
      // بقى للتمديد/الترقية مش شرط للبيع
      active: true,
      trialEndsAt: new Date(Date.now() + 15 * 86400000).toISOString(),
      // 367: التجربة أسخى من الباقة المجانية — فرعين و3 مستخدمين
      maxBranches: 2,
      maxUsers: 3,
      maxBrands: 1,
      createdAt: new Date().toISOString()
    }
    const br: Branch = {
      id: brId,
      businessId: bizId,
      name: defaultBranchName(input.locale),
      chairs: 0,
      hours: defaultWeekHours(),
      active: true
    }
    const owner: User = {
      id: biz.ownerId,
      name: input.ownerName.trim() || name,
      email,
      password: input.password,
      role: 'owner',
      locale: input.locale || 'ar',
      localeExplicit: true,
      businessIds: [bizId],
      branchIds: [brId],
      permissions: PERMISSIONS.map((x) => x.key),
      active: true,
      isPlatformOwner: false,
      createdAt: new Date().toISOString()
    }
    // 368: المنيو مايبدأش فاضي — 4 تصنيفات افتراضية قابلة للتعديل والحذف
    const defaultCats: Category[] = ['مشروبات', 'أكل', 'حلويات', 'إضافات'].map((name, i) => ({
      id: uid('cat'),
      businessId: bizId,
      name,
      sort: i
    }))
    persist({
      ...data,
      businesses: [biz, ...data.businesses],
      branches: [br, ...data.branches],
      users: [...data.users, owner],
      categories: [...(data.categories || []), ...defaultCats]
    })
    setUserId(owner.id)
    localStorage.setItem(SESSION_KEY, owner.id)
    localStorage.setItem('mkp-last-login-' + owner.id, new Date().toISOString())
    setBusinessId(bizId)
    localStorage.setItem(BIZ_KEY, bizId)
    setBranchId(brId)
    saveBranchId(brId)
    // a self-registered account has to own its cloud key from minute one,
    // otherwise its public site and online orders land in a place it can't read
    try {
      const cfg = getCloudCfg()
      if (cfg) {
        try {
          await cloudSignUpApi(email, input.password)
        } catch {
          await cloudSignInApi(email, input.password)
        }
        let tablesNow: Tables = { ...data, businesses: [biz, ...data.businesses], branches: [br, ...data.branches], users: [...data.users, owner], categories: [...(data.categories || []), ...defaultCats] }
        let key = accountNumber
        let res = null as Awaited<ReturnType<typeof syncNow>> | null
        for (let attempt = 0; attempt < 3 && !res; attempt++) {
          try {
            res = await syncNow(tablesNow, bizId, key, undefined, branchScopeRef.current)
          } catch (err) {
            const msg = String((err as Error)?.message || err)
            if (/need-join-code/i.test(msg)) {
              // the number is already taken in the cloud (a shop whose first upload
              // never landed leaves no row behind): take the next free one
              key = 'MK-' + (Number(key.replace(/[^0-9]/g, '')) + 1)
              tablesNow = {
                ...tablesNow,
                businesses: tablesNow.businesses.map((b) => (b.id === bizId ? { ...b, accountNumber: key } : b))
              }
              persist(tablesNow)
              continue
            }
            if (/row-level security|42501/i.test(msg) && attempt < 2) {
              // membership can be one step behind a fresh session: re-join, then retry
              await joinWithCode(key, getClaimCode(key) || '').catch(() => false)
              continue
            }
            throw err
          }
        }
        if (!res) throw new Error('sync-failed')
        // mark the cloud as live for this device: without it the dashboard keeps
        // warning that sync was never set up, and later edits are never pushed
        const ses = getCloudSession()
        setCloudState((c) => ({
          ...c,
          configured: true,
          email: ses?.email || email,
          status: pendingEditCount() ? 'pending' : 'ok',
          error: '',
          lastSync: new Date().toISOString(),
          synced: res.pushed,
          joinCode: getClaimCode(key)
        }))
      }
    } catch {
      /* offline signup: the account still works locally, sync can be linked later */
    }
    return { ok: true }
  }


  const setBusinessModules: Ctx['setBusinessModules'] = (id, modules) => {
    if (!user?.isPlatformOwner) return
    persist({ ...data, businesses: data.businesses.map((b) => (b.id === id ? { ...b, modules } : b)) })
  }

  const setBusinessPlan: Ctx['setBusinessPlan'] = (id, plan) => {
    if (!user?.isPlatformOwner) return
    const def = data.platform?.plans.find((p) => p.id === plan)
    persist({
      ...data,
      businesses: data.businesses.map((b) =>
        b.id === id
          ? {
              ...b,
              plan,
              modules: def ? def.modules : b.modules,
              maxBranches: def ? def.maxBranches : b.maxBranches,
              maxUsers: def ? def.maxUsers : b.maxUsers,
              maxBrands: def ? (def as never as { maxBrands?: number }).maxBrands || b.maxBrands : b.maxBrands
            }
          : b
      )
    })
  }

  const savePreset: Ctx['savePreset'] = (preset) => {
    const exists = data.rolePresets.some((p) => p.id === preset.id)
    persist({
      ...data,
      rolePresets: exists ? data.rolePresets.map((p) => (p.id === preset.id ? preset : p)) : [...data.rolePresets, preset]
    })
  }

  const deletePreset: Ctx['deletePreset'] = (id) => {
    persist({ ...data, rolePresets: data.rolePresets.filter((p) => p.id !== id) })
  }

  const setSubscription: Ctx['setSubscription'] = (id, start, end, plan) => {
    if (!user?.isPlatformOwner) return
    persist({
      ...data,
      businesses: data.businesses.map((b) =>
        b.id === id ? { ...b, subscriptionStart: start, subscriptionEnd: end, active: true, ...(plan !== undefined ? { plan } : {}) } : b
      )
    })
  }

  // 394: لون البراند جزء من **هوية النشاط** → بيتزامن على صف النشاط.
  // الوضع (غامق/فاتح) تفضيل شخصي للجهاز ده → محلي بس ومش بيتزامن.
  const setTheme: Ctx['setTheme'] = (theme) => {
    try {
      localStorage.setItem('mkp-device-theme', theme.mode)
    } catch {
      /* ignore */
    }
    if (!business) return
    const cur = (business.theme || {}) as { mode?: string; accent?: string }
    // 394: اللون بيتحفظ على صف النشاط (بيتزامن)، والوضع على الجهاز بس.
    if ((cur.accent || 'gold') !== theme.accent || cur.mode) {
      update('businesses', business.id, { theme: { accent: theme.accent } } as never)
    }
    // تفضيل المستخدم القديم (user.theme) مايفضلش يغلب لون النشاط
    if (user?.theme && (user.theme as { accent?: string }).accent) {
      persist({
        ...dataRef.current,
        users: dataRef.current.users.map((u) => (u.id === user.id ? ({ ...u, theme: { mode: theme.mode } } as User) : u))
      })
    }
  }

  const setLocale: Ctx['setLocale'] = (locale) => {
    if (user)
      persist({
        ...data,
        users: data.users.map((u) => (u.id === user.id ? { ...u, locale, localeExplicit: true } : u))
      })
  }

  const setBusinessFlags: Ctx['setBusinessFlags'] = (id, flags) => {
    persist({ ...data, businesses: data.businesses.map((b) => (b.id === id ? { ...b, ...flags } : b)) })
  }

  const persistMany: Ctx['persistMany'] = (patch) => {
    persist({ ...data, ...patch })
  }

  const setBusinessLimits: Ctx['setBusinessLimits'] = (id, limits) => {
    persist({ ...data, businesses: data.businesses.map((b) => (b.id === id ? { ...b, ...limits } : b)) })
  }

  const setBusinessLocales: Ctx['setBusinessLocales'] = (id, locales) => {
    persist({ ...data, businesses: data.businesses.map((b) => (b.id === id ? { ...b, enabledLocales: locales } : b)) })
  }

  const setPlatformLocales: Ctx['setPlatformLocales'] = (locales) => {
    persist({ ...data, platform: { ...data.platform, availableLocales: locales } })
  }

  const updatePlatform: Ctx['updatePlatform'] = (patch) => {
    if (!user?.isPlatformOwner) return
    persist({ ...data, platform: { ...data.platform, ...patch } })
  }

  /** Puts the site live for one business if it has something to show. */
  const publishSiteIfReady = async (id: string): Promise<boolean> => {
    const d = dataRef.current
    const b = d.businesses.find((x) => x.id === id)
    if (!b) return false
    const hasMenu = d.products.some((p) => p.businessId === id && p.active)
    if (!hasMenu) return false
    const site = { delivery: true, pickup: true, deliveryFee: 0, minOrder: 0, showHours: true, ...(b.site || {}) }
    persist({
      ...d,
      businesses: d.businesses.map((x) => (x.id === id ? { ...x, site: { ...site, published: true } } : x))
    })
    try {
      const { setSitePublished } = await import('@/lib/public-site')
      await setSitePublished(b.accountNumber, true)
      return true
    } catch {
      /* the local flag is set: the next sync publishes it */
      return false
    }
  }

  const setBusinessActive: Ctx['setBusinessActive'] = (id, active) => {
    if (!user?.isPlatformOwner) return
    // switching an account on also takes it out of the "waiting for approval" queue
    persist({
      ...data,
      businesses: data.businesses.map((b) =>
        b.id === id ? { ...b, active, ...(active ? { approval: 'approved' as const } : {}) } : b
      )
    })
    if (active) {
      const biz = dataRef.current.businesses.find((b) => b.id === id)
      void (async () => {
        try {
          const { platformSetActive, platformPublish } = await import('@/lib/public-site')
          if (biz) {
            await platformSetActive(biz.accountNumber, true)
            await platformPublish(biz.accountNumber, true)
          }
        } catch {
          /* the local change stands; cloud follows on the next sync */
        }
      })()
      void publishSiteIfReady(id)
    } else {
      const biz = dataRef.current.businesses.find((b) => b.id === id)
      if (biz) {
        void (async () => {
          try {
            const { platformSetActive } = await import('@/lib/public-site')
            await platformSetActive(biz.accountNumber, false)
          } catch {
            /* local only */
          }
        })()
      }
    }
  }

  const approveAndPublish: Ctx['approveAndPublish'] = async (id) => {
    if (!user?.isPlatformOwner) return { ok: false, published: false }
    const biz = dataRef.current.businesses.find((b) => b.id === id)
    persist({
      ...dataRef.current,
      businesses: dataRef.current.businesses.map((b) =>
        b.id === id ? { ...b, active: true, approval: 'approved' as const } : b
      )
    })
    // the platform acts on the customer's own cloud copy, not just this device
    let published = false
    if (biz) {
      try {
        const { platformActivateAndPublish } = await import('@/lib/public-site')
        const r = await platformActivateAndPublish(biz.accountNumber, biz.name)
        published = r === 'activated-published'
      } catch {
        published = await publishSiteIfReady(id)
      }
    }
    return { ok: true, published }
  }

  const approveAllPending: Ctx['approveAllPending'] = async () => {
    if (!user?.isPlatformOwner) return { count: 0, published: 0 }
    const waiting = dataRef.current.businesses.filter((b) => b.approval === 'pending')
    if (!waiting.length) return { count: 0, published: 0 }
    persist({
      ...dataRef.current,
      businesses: dataRef.current.businesses.map((b) =>
        b.approval === 'pending' ? { ...b, active: true, approval: 'approved' as const } : b
      )
    })
    let published = 0
    for (const b of waiting) {
      try {
        const { platformActivateAndPublish } = await import('@/lib/public-site')
        // eslint-disable-next-line no-await-in-loop
        const r = await platformActivateAndPublish(b.accountNumber)
        if (r === 'activated-published') published += 1
      } catch {
        /* offline: the local flag is already set and syncs later */
      }
    }
    return { count: waiting.length, published }
  }

  const switchBranch = (id: string) => {
    // فرع برّه نطاق المستخدم مابيتفتحش حتى لو الكود نداه
    const scope = branchScopeIds(user, dataRef.current.branches)
    if (scope !== 'all' && !scope.includes(id)) return
    setBranchId(id)
    saveBranchId(id)
  }

  const can: Ctx['can'] = (perm, branchId) => canAccess(user, perm, branchId)
  /** نطاق الفروع: من `branchGrants` لو موجودة، وإلا من الحقول القديمة */
  const myBranchIds = branchScopeIds(user, data.branches.filter((b) => !business || b.businessId === business.id))
  if (user) branchScopeRef.current = scopeFor(user)

  const rows: Ctx['rows'] = <T extends { businessId?: string; id: string }>(table: TableName) => {
    const all = (data[table] as unknown as T[]) || []
    if (!business) return all
    return all.filter((r) => !r.businessId || r.businessId === business.id)
  }

  /** Arabic labels so the audit log says what happened, not which table changed. */
  const TABLE_LABEL: Record<string, string> = {
    products: 'صنف',
    branches: 'فرع',
    businesses: 'بيانات النشاط',
    users: 'مستخدم',
    customers: 'عميل',
    categories: 'تصنيف',
    expenses: 'مصروف',
    stockItems: 'مادة مخزون',
    members: 'عضو',
    plans: 'باقة',
    coupons: 'كوبون',
    tables: 'طاولة',
    devices: 'جهاز',
    reservations: 'حجز',
    appointments: 'موعد',
    sessions: 'جلسة',
    shifts: 'وردية',
    advances: 'سلفة',
    payroll: 'مرتب'
  }
  const label = (table: string, row?: { name?: string; number?: number }) =>
    `${TABLE_LABEL[table] || table}${row?.name ? ': ' + row.name : row?.number ? ' #' + row.number : ''}`

  /** رتبة الدور — ممنوع حد يدي دور أعلى من دوره أو صلاحية مش عنده */
  const ROLE_RANK: Record<string, number> = { owner: 3, manager: 2, cashier: 1, staff: 0 }
  const mayGrantUser = (candidate: {
    role?: string
    permissions?: string[]
    isPlatformOwner?: boolean
    branchGrants?: { role: string; permissions: string[] }[]
  }) => {
    if (!user) return false
    if (user.isPlatformOwner || user.role === 'owner') return true
    if (candidate.isPlatformOwner) return false
    const mine = ROLE_RANK[user.role] ?? 0
    const theirs = ROLE_RANK[candidate.role || 'staff'] ?? 0
    if (theirs > mine) return false
    if (!(candidate.permissions || []).every((p) => user.permissions.includes(p as never))) return false
    // نطاقات الفرع: كل نطاق بيعدي نفس الحارس — وإلا حد يدي دور أعلى على فرع معيّن
    for (const g of candidate.branchGrants || []) {
      if ((ROLE_RANK[g.role] ?? 0) > mine) return false
      if (!(g.permissions || []).every((p) => user.permissions.includes(p as never))) return false
    }
    return true
  }

  const insert: Ctx['insert'] = (table, row) => {
    // تصعيد صلاحيات: حد يضيف مستخدم بصلاحيات أكبر من صلاحياته = رفض
    if (table === 'users' && !mayGrantUser(row as { role?: string; permissions?: string[] })) {
      audit('رفض إضافة مستخدم — صلاحيات أعلى من صلاحيات المنشئ', String((row as { email?: string }).email || ''))
      return
    }
    if (table === 'users') {
      const cand = row as unknown as { id?: string; reportsTo?: string; email?: string }
      if (cand.reportsTo && cand.id) {
        if (cand.reportsTo === cand.id || wouldCycle(dataRef.current.users, cand.id, cand.reportsTo)) {
          audit('رفض إسناد دائري في التسلسل', String(cand.email || cand.id), 'اتشال الإسناد بدل ما يعمل دائرة')
          row = { ...(row as Record<string, unknown>), reportsTo: undefined } as never
        }
      }
    }
    const live = dataRef.current
    // a browser that saved data before a table existed has no key for it: never spread undefined
    const all = (live[table] as unknown as { id: string }[] | undefined) || []
    audit('إضافة ' + label(table, row as { name?: string; number?: number }), String((row as { id: string }).id))
    const at = new Date().toISOString()
    if (SETTINGS_TABLES.includes(table)) urgentSync.current = true
    markLocalEdit(table, String((row as { id: string }).id))
    const mt: Record<string, string> = {}
    for (const k of Object.keys(row as Record<string, unknown>)) mt[k] = at
    const stamped = { ...(row as Record<string, unknown>), createdAt: (row as { createdAt?: string }).createdAt || at, updatedAt: at, __mt: mt }
    persist({ ...live, [table]: [stamped, ...all] } as Tables)
  }

  const bulkUpdate: Ctx['bulkUpdate'] = (table, patches) => {
    const live = dataRef.current
    const all = ((live[table] as unknown as { id: string }[]) || []).slice()
    if (!patches.length) return 0
    const at = new Date().toISOString()
    const byId = new Map(patches.map((p) => [p.id, p.patch]))
    let changed = 0
    const rows = all.map((row) => {
      const patch = byId.get(row.id)
      if (!patch) return row
      const before = row as unknown as Record<string, unknown>
      const mt: Record<string, string> = { ...((before.__mt as Record<string, string>) || {}) }
      let touched = false
      for (const k of Object.keys(patch)) {
        if (sameValue(before[k], patch[k])) continue
        mt[k] = at
        touched = true
      }
      if (!touched) return row
      changed += 1
      markLocalEdit(table, row.id)
      // سطر سجل لكل صف متأثر بالسعر القديم والجديد
      const oldPrice = Number(before.price)
      const newPrice = Number((patch as { price?: number }).price)
      if (Number.isFinite(oldPrice) && Number.isFinite(newPrice))
        audit('تعديل سعر', String((before as { name?: string }).name || row.id), `${oldPrice.toFixed(2)} → ${newPrice.toFixed(2)}`)
      return { ...before, ...patch, updatedAt: at, __mt: mt }
    }) as unknown as typeof all
    if (!changed) return 0
    if (SETTINGS_TABLES.includes(table)) urgentSync.current = true
    persist({ ...live, [table]: rows } as Tables)
    return changed
  }

  const update: Ctx['update'] = (table, id, patch) => {
    if (table === 'users') {
      const target = dataRef.current.users.find((u) => u.id === id)
      const merged = { ...(target || {}), ...(patch as Record<string, unknown>) }
      if (!mayGrantUser(merged as { role?: string; permissions?: string[] })) {
        audit('رفض تعديل مستخدم — صلاحيات أعلى من صلاحيات المنشئ', String((merged as { email?: string }).email || ''))
        return
      }
      // حارس التسلسل: أي حفظ بيغيّر «بيرفع لمين» بيتفحص هنا — مهما كان المسار
      // (شاشة الموظفين، النطاق المخصّص، لوحة المنصة، أي حاجة جديدة بعدين)
      const nextManager = (merged as { reportsTo?: string }).reportsTo
      if (nextManager) {
        const others = dataRef.current.users.filter((x) => x.id !== id)
        if (nextManager === id || wouldCycle(others, id, nextManager)) {
          audit('رفض إسناد دائري في التسلسل', String((merged as { email?: string }).email || id), 'اتشال الإسناد بدل ما يعمل دائرة')
          patch = { ...(patch as Record<string, unknown>), reportsTo: undefined } as never
        }
      }
    }
    const live = dataRef.current
    const all = (live[table] as unknown as { id: string }[] | undefined) || []
    const row = all.find((r) => r.id === id) as { name?: string; number?: number } | undefined
    audit('تعديل ' + label(table, row), String(id))
    // 388: وقت التعديل المحلي هو الحكم في المزامنة — بدون الطابع ده السحب
    // مايعرفش مين أحدث فيغطي على التعديل
    const at = new Date().toISOString()
    if (SETTINGS_TABLES.includes(table)) urgentSync.current = true
    markLocalEdit(table, String(id))
    // 390: طابع وقت **لكل حقل** اتغيّر — بيه بنحسم التعارض حقل بحقل
    const mt: Record<string, string> = { ...((all.find((r) => r.id === id) as { __mt?: Record<string, string> })?.__mt || {}) }
    for (const k of Object.keys(patch as Record<string, unknown>)) mt[k] = at
    persist({
      ...live,
      [table]: all.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: at, __mt: mt } : r))
    } as Tables)
  }

  /** Manager PIN: hashed locally, verified on the server too when cloud is on. */
  const pinKey = (uid?: string) => `mkp-pin-${business?.accountNumber || 'x'}-${uid || userId || 'x'}`

  /**
   * 401: **مُحقِّق PIN خاص بالجهاز** بدل أي هاش لكلمة سر.
   * salt عشوائي لكل جهاز + sha256(salt:pin) — الهاش ده مالوش أي استخدام بره
   * الجهاز ده، وإلغاء ربط الجهاز بيمسحه فالدخول الأوفلاين بيترفض.
   */
  const pinVerifierKey = (uid: string) => `mkp-pinver-${business?.accountNumber || 'x'}-${uid}`
  const sha256Hex = async (text: string) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  const savePinVerifier = async (uid: string, pin: string) => {
    const saltBytes = new Uint8Array(16)
    crypto.getRandomValues(saltBytes)
    const salt = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('')
    const v = await sha256Hex(`${salt}:${pin}`)
    localStorage.setItem(pinVerifierKey(uid), JSON.stringify({ salt, v, at: new Date().toISOString() }))
  }
  const checkPinVerifier = async (uid: string, pin: string): Promise<boolean> => {
    try {
      const raw = localStorage.getItem(pinVerifierKey(uid))
      if (!raw) return false
      const { salt, v } = JSON.parse(raw) as { salt: string; v: string }
      return (await sha256Hex(`${salt}:${pin}`)) === v
    } catch {
      return false
    }
  }
  const clearPinVerifiers = () => {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('mkp-pinver-')) localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }

  const hashPin = async (pin: string) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mkp:${pin}`))
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  const setStaffPin = async (pin: string): Promise<{ ok: boolean; error?: string }> => {
    if (!/^[0-9]{4,8}$/.test(pin)) return { ok: false, error: 'PIN لازم يكون من 4 لـ 8 أرقام' }
    if (typeof window === 'undefined') return { ok: false }
    // 401: مُحقِّق PIN خاص بالجهاز (salt عشوائي) — مش هاش كلمة السر
    if (userId) await savePinVerifier(userId, pin)
    localStorage.setItem(pinKey(), await hashPin(pin))
    // keep the server copy in sync when cloud sync is configured
    if (getCloudCfg() && getCloudSession() && business) {
      try {
        const s = getCloudSession() as { user?: { id?: string } }
        const uid = s?.user?.id
        if (uid) {
          const res = await fetch(`${getCloudCfg()!.url}/rest/v1/rpc/set_staff_pin`, {
            method: 'POST',
            headers: { apikey: getCloudCfg()!.key, Authorization: `Bearer ${getCloudSession()!.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_cloud_key: business.accountNumber, p_user_id: uid, p_pin: pin })
          })
          // 335: PIN محلي بس = PIN مش موجود على أي جهاز تاني. لازم نقول للمستخدم
          if (!res.ok) {
            const body = await res.text().catch(() => '')
            audit('ضبط PIN مدير', 'PIN', 'PIN اتحفظ على الجهاز بس — السيرفر رفض: ' + res.status + ' ' + body.slice(0, 120))
            return { ok: false, error: 'PIN اتحفظ على الجهاز ده بس — السيرفر رفضه (' + res.status + '). كلّم مالك النشاط يظبطه من حسابه.' }
          }
        }
      } catch {
        return { ok: false, error: 'PIN اتحفظ على الجهاز ده بس — مفيش اتصال بالسيرفر. جرّب تظبطه تاني والنت شغال.' }
      }
    }
    audit('ضبط PIN مدير', 'PIN', 'تم تحديث PIN الاعتماد')
    return { ok: true }
  }

  const hasStaffPin = () => (typeof window !== 'undefined' ? !!localStorage.getItem(pinKey()) : false)

  /** مين اعتمد؟ اسم المعتمِد من PIN مدير أو باسورده — بيتسجل على الفاتورة. */
  const lastApprover = { name: '' }
  const checkManagerWho = async (secret: string): Promise<string | null> => {
    const ok = await checkManager(secret)
    return ok ? lastApprover.name || 'اعتماد مدير' : null
  }

  /** A manager must approve voids/refunds: their PIN if set, otherwise their password. */
  const checkManager = async (secret: string): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    const stored = localStorage.getItem(pinKey())
    // a PIN that happens to be set must not close the password route: a manager
    // who forgot their PIN still has to be able to approve a refund
    if (stored && (await hashPin(secret.trim())) === stored) {
      const mePin = data.users.find((u) => u.id === userId)
      lastApprover.name = mePin?.name || ''
      return true
    }
    // 335: الـPIN متخزن على الجهاز بس، فجهاز تاني مش هيعرفه — بنسأل السيرفر
    const cfg = getCloudCfg()
    const ses = getCloudSession()
    if (cfg && ses && business && /^[0-9]{4,8}$/.test(secret.trim())) {
      try {
        const res = await fetch(`${cfg.url}/rest/v1/rpc/verify_staff_pin`, {
          method: 'POST',
          headers: { apikey: cfg.key, Authorization: `Bearer ${ses.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_cloud_key: business.accountNumber, p_pin: secret.trim() })
        })
        if (res.ok) {
          // 335: الدالة بترجع إيميل المعتمِد (أو uid) لو الـPIN بتاع مدير في النشاط
          const who = await res.json().catch(() => null)
          if (typeof who === 'string' && who) {
            const match = data.users.find((u) => (u.email || '').toLowerCase() === who.toLowerCase())
            lastApprover.name = match?.name || who
            return true
          }
        }
      } catch {
        /* offline: fall through to the password route */
      }
    }
    // any owner or manager of this business can approve, not only the signed-in user
    const me = data.users.find((u) => u.id === userId)
    if (!me) return false
    const bosses = data.users.filter(
      (u) =>
        u.active &&
        (u.isPlatformOwner ||
          u.role === 'owner' ||
          (u.role === 'manager' && u.businessIds.includes(business?.id || ''))) &&
        (!u.businessIds.length || u.businessIds.includes(business?.id || ''))
    )
    const typed = secret.trim()
    // 525: صاحب النشاط/المدير المسجّل بنفسه ليه الأولوية — سرّه هو اللي بيكتبه
    const self = [me, ...bosses.filter((b) => b.id !== me.id)]
    for (const b of self) {
      if (await verifyPassword(typed, b.passwordHash || b.password)) {
        lastApprover.name = b.name
        return true
      }
    }
    // 419: الباسورد مش على الجهاز (بقى على السيرفر بس) — بنسأل السيرفر بدل ما نقول «غلط»
    if (cfg && ses && business && typed) {
      try {
        const res = await fetch(`${cfg.url}/rest/v1/rpc/approve_check`, {
          method: 'POST',
          headers: { apikey: cfg.key, Authorization: `Bearer ${ses.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_cloud_key: business.accountNumber, p_secret: typed })
        })
        if (res.ok) {
          const who = await res.json().catch(() => null)
          if (typeof who === 'string' && who) {
            const match = data.users.find((u) => (u.email || '').toLowerCase() === who.toLowerCase())
            lastApprover.name = match?.name || who
            return true
          }
        }
      } catch {
        /* offline: الاعتماد محلي بس */
      }
    }
    return false
  }

  /**
   * مفيش باسورد يفضل نص صريح على الجهاز: أي صف قديم بيتحول لهاش بمجرد ما
   * المتصفح يقدر (crypto.subtle). بيشتغل مرة على التحميل ومرة بعد أي إضافة
   * مستخدم جديدة.
   */
  /**
   * أمان: الحساب المزروع القديم كان بباسورد معروف من الكود (`King@2026`).
   * مش بنحذف أي بيانات — بنعلّم الحساب إنه لازم يغيّر الباسورد قبل أي شغل،
   * والتحقق بيشتغل على النص الصريح أو على الهاش (قبل ما الهاش يتكتب).
   */
  const markLegacyDefaultPasswords = async () => {
    if (isDemo()) return 0
    const live = dataRef.current
    let n = 0
    const nextUsers = [] as typeof live.users
    for (const u of live.users) {
      // 513: الحارس بقى على **الباسورد الافتراضي نفسه** مش على إيميل شخصي —
      // ممنوع إيميل حقيقي يبقى مفتاح منطق في الكود، وأي حساب لسه على
      // الباسورد المعروف من المصدر لازم يتعلّم إنه يغيّره.
      if (u.mustChangePassword) {
        nextUsers.push(u)
        continue
      }
      const stillDefault =
        u.password === 'King@2026' || (!!u.passwordHash && (await verifyPassword('King@2026', u.passwordHash)))
      if (stillDefault) n++
      nextUsers.push(stillDefault ? { ...u, mustChangePassword: true } : u)
    }
    if (n) persist({ ...live, users: nextUsers })
    return n
  }

  const migratePasswords = async () => {
    const live = dataRef.current
    const pending = live.users.filter((u) => needsHashing(u as never))
    if (!pending.length) return 0
    const hashes = new Map<string, string>()
    for (const u of pending) hashes.set(u.id, await hashPassword(u.password as string))
    const next: Tables = {
      ...dataRef.current,
      users: dataRef.current.users.map((u) => (hashes.has(u.id) ? { ...u, passwordHash: hashes.get(u.id), password: undefined } : u))
    }
    persist(next)
    return pending.length
  }

  // أمان: علّم حساب الباسورد الافتراضي القديم قبل أي هاش، عشان شاشة التغيير الإجبارية
  /**
   * 430: تنضيف الأرقام المكررة اللي اتعملت قبل الإصلاح — الأقدم بيحتفظ برقمه
   * والأحدث (بنفس الرقم) بيتاخد رقم جديد بعد أقصى رقم، والحركة تتسجل في السجل.
   */
  const dedupeDone = useRef(false)
  useEffect(() => {
    if (dedupeDone.current || !data.sales.length || !business) return
    dedupeDone.current = true
    // 455: الرقم بيتقفل عند الحفظ. إعادة الترقيم كانت بتشتغل مع كل تحميل/مزامنة
    // فتغيّر أرقام إيصالات مطبوعة (٦ من ٧ في الجولة). بقت **مرة واحدة لكل نشاط**
    // وبعلامة محفوظة، وبعد كده مفيش أي إعادة ترقيم تلقائي.
    // العلامة محفوظة **على صف النشاط** (بتتزامن) مش على الجهاز — ترحيل اتعمل على
    // جهاز مايتكررش على جهاز تاني لنفس النشاط.
    if ((business as { renumberedAt?: string }).renumberedAt) return
    const live = dataRef.current
    const seen = new Set<number>()
    let max = live.sales.reduce((a, s) => Math.max(a, Number(s.number) || 0), 0)
    const ordered = [...live.sales].sort((a, b) => +new Date(a.at) - +new Date(b.at))
    const fixed = new Map<string, number>()
    for (const s of ordered) {
      const n = Number(s.number) || 0
      if (!seen.has(n)) {
        seen.add(n)
        continue
      }
      max += 1
      seen.add(max)
      fixed.set(s.id, max)
    }
    const stamp = new Date().toISOString()
    const markRenumbered = (live2: typeof live) => ({
      ...live2,
      businesses: live2.businesses.map((b) =>
        b.id === business.id ? ({ ...b, renumberedAt: stamp } as typeof b) : b
      )
    })
    if (!fixed.size) {
      // مفيش مكرر: بنسجل إن الترحيل اتعمل (نجح) عشان ميتكررش
      persist(markRenumbered(live))
      return
    }
    const pairs = [...fixed.entries()]
      .slice(0, 10)
      .map(([id, n]) => {
        const row = live.sales.find((x) => x.id === id)
        return (Number(row?.number) || 0) + '→' + n
      })
      .join(' · ')
    audit('تصحيح ترقيم فاتورة', [...fixed.keys()].length + ' فاتورة', 'رقم مكرر — ' + pairs)
    // الترحيل + علامة «اتعمل» في كتابة واحدة: العلامة ماتتحفظش غير مع نجاح الترحيل
    persist(
      markRenumbered({
        ...live,
        sales: live.sales.map((s) => (fixed.has(s.id) ? { ...s, number: fixed.get(s.id) as number } : s))
      })
    )
    try {
      localStorage.setItem(saleCounterKey(branch?.id), String(max))
    } catch {
      /* ignore */
    }
  }, [data.sales.length, business?.id])

  /**
   * 440: تبويبين على نفس المتصفح. كل كتابة بتبعت إشارة، والتاني بيقرا القرص
   * ويدمج — فالفواتير اللي اتعملت في تبويب بتظهر في التاني في نفس اللحظة.
   */
  useEffect(() => {
    void refreshStored()
    try {
      docChannel.current = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mkp-doc') : null
    } catch {
      docChannel.current = null
    }
    const pull = async () => {
      try {
        const disk = await kvGet<Tables>(isDemo() ? DEMO_DATA_KEY : DATA_KEY)
        if (!disk) return
        storedRef.current = disk
        const merged = mergeDocs(dataRef.current, disk, getTombstones())
        dataRef.current = merged
        setData(merged)
      } catch {
        /* ignore */
      }
    }
    const onMsg = () => {
      void pull()
    }
    docChannel.current?.addEventListener('message', onMsg)
    if (typeof window !== 'undefined') window.addEventListener('storage', onMsg)
    return () => {
      docChannel.current?.removeEventListener('message', onMsg)
      if (typeof window !== 'undefined') window.removeEventListener('storage', onMsg)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const legacyFlagDone = useRef(false)
  useEffect(() => {
    if (legacyFlagDone.current || !data.users.length) return
    legacyFlagDone.current = true
    void markLegacyDefaultPasswords()
  }, [data.users.length])

  const hashSweepDone = useRef(0)
  useEffect(() => {
    if (!data.users.length) return
    const pending = data.users.filter((u) => needsHashing(u as never)).length
    if (!pending || hashSweepDone.current === pending) return
    hashSweepDone.current = pending
    void migratePasswords()
  }, [data.users.length])

  const audit = (
    action: string,
    target: string,
    extra?: string,
    bizOverride?: string,
    whoOverride?: string,
    // 482: الدمج **للسطور المتطابق الناجح بس**. أي رفض/فشل/محاولة ممنوعة بتتسجل
    // كل مرة — سجل بيقول محاولة واحدة والواقع خمسة بيضرب أي مراجعة أمنية.
    dedupe = false
  ) => {
    if (typeof window === 'undefined') return
    const live = dataRef.current
    const me = live.users.find((u) => u.id === userId)
    // 470/478: سطر «تسجيل الدخول» كان بيتكتب قبل ما الجلسة تتجهّز فيطلع «—».
    // الهوية بتيجي من صاحب العملية نفسه، وممنوع «—» تتحفظ.
    const who = whoOverride || (me ? `${me.name} (${me.email})` : '')
    const at = new Date().toISOString()
    // 480: سطر واحد لكل عملية — تسجيل الدخول كان بيتكتب مرتين (مسار عادي + مسار
    // استرجاع السحابة) في نفس اللحظة، والعدّ في السجل بقى مضاعف.
    if (dedupe) {
      const last = (live.auditLog || [])[0] as { action?: string; target?: string; at?: string } | undefined
      if (last && last.action === action && last.target === target && last.at) {
        const gap = new Date(at).getTime() - new Date(last.at).getTime()
        if (gap >= 0 && gap < 3000) return
      }
    }
    try {
      // 349: السجل بيتزامن مع السحابة — مش localStorage بس، عشان أي مدير
      // يفتح من جهاز تاني يشوف مين عمل إيه
      // 480: السطر مايتسقطش لو النشاط مش متحدد — ده اللي خلّى تقفيل وردية يعدي
      // من غير أثر في السجل. بنكتبه على أول نشاط في المستند بدل ما نسكت.
      const bizId = bizOverride || business?.id || me?.businessIds?.[0] || (live.businesses || [])[0]?.id
      if (bizId) {
        const row = {
          id: 'aud-' + at.replace(/[^0-9]/g, '') + '-' + Math.random().toString(36).slice(2, 7),
          businessId: bizId,
          at,
          who,
          action,
          target,
          extra
        }
        const rows = [row, ...(live.auditLog || [])].slice(0, 2000)
        persist({ ...live, auditLog: rows })
      }
    } catch (e) {
      /**
       * 551: **ممنوع سطر تدقيق يضيع في السكوت.** لو الكتابة فشلت (مساحة/خطأ)
       * بنسجل الفشل نفسه في `mkp-audit-failures` — قبل كده كان `catch` فاضي
       * والسجل يقف من غير أي أثر.
       */
      try {
        const raw = localStorage.getItem('mkp-audit-failures')
        const list = raw ? (JSON.parse(raw) as { at: string; action: string; target: string; error: string }[]) : []
        list.unshift({ at, action, target, error: String((e as Error)?.message || e).slice(0, 200) })
        localStorage.setItem('mkp-audit-failures', JSON.stringify(list.slice(0, 20)))
      } catch {
        /* حتى التسجيل فشل — مفيش حاجة تانية نعملها */
      }
    }
    try {
      const raw = localStorage.getItem('mkp-audit')
      const list = raw ? (JSON.parse(raw) as { at: string; who: string; action: string; target: string; extra?: string }[]) : []
      list.unshift({ at, who, action, target, extra })
      localStorage.setItem('mkp-audit', JSON.stringify(list.slice(0, 300)))
    } catch {
      /* ignore */
    }
  }

  const deleteBusinessAccount: Ctx['deleteBusinessAccount'] = (id) => {
    const live = dataRef.current
    const next = { ...live } as unknown as Record<string, unknown>
    const removedUsers = live.users.filter(
      (u) => !u.isPlatformOwner && (u.businessIds || []).length > 0 && (u.businessIds || []).every((b) => b === id)
    )
    Object.keys(next).forEach((table) => {
      const rows = next[table]
      if (!Array.isArray(rows)) return
      next[table] = rows.filter((row) => {
        const r = row as { id?: string; businessId?: string }
        if (table === 'businesses') return r.id !== id
        if (table === 'users') return !removedUsers.some((u) => u.id === r.id)
        return r.businessId !== id
      })
    })
    audit('حذف حساب نهائيًا', `businesses:${id}`, `${removedUsers.length} مستخدم`)
    persist(next as unknown as Tables)
  }

  const remove: Ctx['remove'] = (table, id) => {
    const all = (data[table] as unknown as { id: string }[] | undefined) || []
    const row = all.find((r) => r.id === id) as
      | { name?: string; number?: number; icv?: number; zatcaChain?: { hash?: string } }
      | undefined
    /**
     * 558: **مستند صدر مايتمسحش.** أي صف عليه ICV أو هاش سلسلة بيتقفل على
     * الحذف (يتعمل له إلغاء/استرجاع بدل المسح)، والمحاولة تتسجل.
     */
    const issued = !!row && (Number(row.icv || 0) > 0 || !!row.zatcaChain?.hash)
    if (issued) {
      audit('رفض حذف مستند صدر', `${table}:${row?.number || id}`)
      return
    }
    // 375: الحذف اليدوي بس هو اللي بيترفع للسيرفر — بنسجله كـtombstone
    markDeleted(String(table), String(id))
    audit('حذف', `${table}:${row?.name || row?.number || id}`)
    persist({ ...data, [table]: all.filter((r) => r.id !== id) } as Tables)
  }

  // ---- sales ----
  /** Each branch keeps its own invoice sequence, starting from its own number. */
  /**
   * 430: رقم الفاتورة مايتكررش. قبل كده الرقم كان `max(numbers)+1` محليًا،
   * فتبويبين (أو جهازين) بياخدوا نفس الرقم. دلوقتي فيه **عدّاد تصاعدي** في
   * التخزين (بيشاركه كل تبويبات المتصفح) + أقصى رقم موجود، واللي أكبر هو الأساس.
   */
  // 442: العدّاد **لكل فرع** — كل فرع ليه سلسلته من `invoiceStart` بتاعه
  const saleCounterKey = (branchId?: string) => `mkp.lastSale.v2.${business?.id || 'none'}.${branchId || branch?.id || 'main'}`
  /** 451: الإيصال مايطلعش قبل ما الفاتورة تتأكد على القرص — رقم من غير صف
   *  معناه عميل دفع وإيصال برقم مش موجود في السجل. */
  const confirmSaved = async (saleId: string): Promise<boolean> => {
    const key = isDemo() ? DEMO_DATA_KEY : DATA_KEY
    const has = (doc: Tables | null | undefined) => !!doc?.sales?.some((x) => x.id === saleId)
    const first = await kvGet<Tables>(key).catch(() => undefined)
    if (has(first)) return true
    persist(dataRef.current)
    await new Promise((r) => setTimeout(r, 300))
    const again = await kvGet<Tables>(key).catch(() => undefined)
    return has(again)
  }

  /**
   * 488: بلوكات أرقام (100 رقم) — كل جهاز بيحجز بلوك من السحابة بحجز ذرّي
   * (قيد UNIQUE على sync_rows: أول واحد يكتب blk-<biz>-<n> بيكسب، والتاني 409).
   * بيرقّم جوه البلوك بالترتيب، ومبيحجزش بلوك جديد قبل ما يفضل 20 رقم.
   */
  /** 506: مفتاح تشغيل البلوكات — مقفول لحد ما يتختبر صح على أجهزة حقيقية */
  const BLOCKS_ENABLED = false
  const blockKey = () => `mkp.numblock.${business?.id || 'biz'}.${deviceId()}`
  const readBlock = (): { from: number; to: number; next: number } | null => {
    try {
      const raw = localStorage.getItem(blockKey())
      if (!raw) return null
      const b = JSON.parse(raw) as { from?: number; to?: number; next?: number }
      if (!b?.from || !b?.to || !b?.next) return null
      return { from: Number(b.from), to: Number(b.to), next: Number(b.next) }
    } catch {
      return null
    }
  }
  const writeBlock = (b: { from: number; to: number; next: number } | null) => {
    // 501: حالة البلوك بتتحفظ في **مكانين** (localStorage + IndexedDB) — لو
    // التخزين اتمسح/اتقفل، أول قراءة بعد reload لازم تلاقي البلوك مش تحسب واحد جديد.
    try {
      if (!b) localStorage.removeItem(blockKey())
      else localStorage.setItem(blockKey(), JSON.stringify(b))
    } catch {
      /* ignore */
    }
    void kvSet(blockKey(), b).catch(() => undefined)
  }
  const hydrateBlock = async (): Promise<{ from: number; to: number; next: number } | null> => {
    const local = readBlock()
    if (local) return local
    try {
      const stored = await kvGet<{ from?: number; to?: number; next?: number } | null>(blockKey())
      if (stored?.from && stored?.to && stored?.next) {
        const b = { from: Number(stored.from), to: Number(stored.to), next: Number(stored.next) }
        try {
          localStorage.setItem(blockKey(), JSON.stringify(b))
        } catch {
          /* ignore */
        }
        return b
      }
    } catch {
      /* ignore */
    }
    return null
  }
  /** 495: سطر تشخيص مرئي (مش console بس) — بيتقرا من سجل التشخيص في الإعدادات */
  const diag = (kind: string, target: string, detail?: string) => {
    try {
      const live = dataRef.current
      const rows = [{ id: 'dg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: new Date().toISOString(), kind, target, detail }, ...(live.diagnostics || [])].slice(0, 200) /* 551: ring buffer — سجل تشخيص بسقف 200 */
      persist({ ...live, diagnostics: rows })
    } catch {
      /* ignore */
    }
  }

  const reserveBlock = async (): Promise<{ from: number; to: number; next: number } | null> => {
    const biz = business?.id || 'biz'
    const key = cloudKeyOf(business)
    if (!key || !getCloudSession()) return null

    const idxKey = `mkp.numblock.idx.${biz}`
    let idx = 1
    try {
      idx = Number(localStorage.getItem(idxKey)) || 1
    } catch {
      idx = 1
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const n = idx + attempt
      // 494: البداية = max(أعلى رقم فاتورة في السحابة, أعلى to في البلوكات
      // المحجوزة, أعلى رقم محلي) + 1 — **مفيش أي ضرب في 100**، فالفجوة صفر.
      const cloudMax = await highestKnownNumber(key, biz).catch(() => 0)
      const localMax = (dataRef.current.sales || []).reduce((m, x) => Math.max(m, Number(x.number) || 0), 0)
      // 497: النطاق لازم يبقى **نظيف** — لو فيه أي رقم معروف جوه [from, from+99]
      // نرفع from بعده. أرخص بكتير من إصلاح رقم بعد الطباعة.
      const known = new Set<number>()
      for (const x of dataRef.current.sales || []) known.add(Number(x.number) || 0)
      // 498: البلوك الشغال الحالي جزء من الحساب — بلوك جديد يبدأ بعده
      const cur = readBlock()
      if (cur) known.add(cur.to)
      let from = Math.max(cloudMax, localMax, 1000) + 1
      let guard = 0
      while (guard < 200) {
        const clash = [...known].filter((v) => v >= from && v <= from + 99)
        if (!clash.length) break
        from = Math.max(...clash) + 1
        guard += 1
      }
      const to = from + 99
      // eslint-disable-next-line no-await-in-loop
      const res = await reserveNumberBlock(key, biz, from, to, n).catch(() => ({ ok: false, conflict: false }))
      if (res.ok) {
        try {
          localStorage.setItem(idxKey, String(n + 1))
        } catch {
          /* ignore */
        }
        const blk = { from, to, next: from }
        writeBlock(blk)
        console.info('[block] reserved', `blk-${biz}-${n}`, `${from}..${to}`)
        // 499: الحجز عملية حقيقية ونادرة (مرة كل 100 بيعة) — مكانها سجل العمليات
        // عشان تبان للمدير والمراجع، مش سجل تشخيص مخفي.
        diag('حجز بلوك أرقام', `blk-${biz}-${n}`, `${from}..${to}`)
        audit('حجز بلوك أرقام', `blk-${biz}-${n}`, `${from}..${to}`)
        return blk
      }
      if (!res.conflict) break
    }
    return null
  }

  /**
   * 500: الرقم بيتحرق **بس** لما فاتورة تتحفظ فعلًا. أي فشل بعد الحجز بيرجّع
   * الرقم للبلوك (طالما لسه آخر رقم اتاخد) — مفيش فجوات من غير فاتورة.
   */
  const releaseSaleNumber = (n: number) => {
    const blk = readBlock()
    // 509: كل ترجيع بيتسجل — الرقم اللي رجع والسبب، عشان الحرق يبان في ثانية
    diag('رقم الفاتورة', 'release', `released=${n} ${blk ? '' : '(بدون بلوك)'}`.trim())
    if (blk) {
      if (blk.next === n + 1) writeBlock({ ...blk, next: n })
      return
    }
    // 504: البلوكات مقفولة، فالرقم جاي من العدّاد المحلي — لازم يترجع منه
    const counterKey = `mkp.salenum.${business?.id || 'biz'}`
    void kvReleaseNumber(counterKey, n)
      .then((left) => diag('رقم الفاتورة', 'release-local', `released=${n} counter=${left}`))
      .catch(() => 0)
  }

  /** 503: حجز بلوك في الخلفية + تسجيل سبب الفشل في التشخيص (مش تخمين) */
  const ensureBlock = async () => {
    const blk = await hydrateBlock().catch(() => null)
    if (blk && blk.next <= blk.to) return blk
    const biz = business?.id || 'biz'
    const key = cloudKeyOf(business)
    if (!key) {
      diag('حجز البلوك فشل', biz, 'مفيش رقم حساب سحابي')
      return null
    }
    if (!getCloudSession()) {
      diag('حجز البلوك فشل', biz, 'مفيش جلسة سحابة — الترقيم من الأساس المحلي')
      return null
    }
    const fresh = await reserveBlock().catch((e) => {
      diag('حجز البلوك فشل', biz, String((e as Error)?.message || e))
      return null
    })
    if (!fresh) diag('حجز البلوك فشل', biz, 'السحابة رفضت الحجز (409/شبكة)')
    return fresh
  }

  const claimSaleNumber = async (branchId?: string): Promise<number> => {
    const b = branchId || branch?.id
    // 453: **رقم واحد لكل فاتورة على مستوى النشاط** — الترقيم لكل فرع خلّى
    // الرئيسي يدخل جوه نطاق الفرع الصغير (6 أرقام مكررة في الداتا والسحابة).
    // الرقم بيكمّل من أعلى رقم في النشاط كله، وأول فاتورة في نشاط جديد بتحترم
    // «أول رقم فاتورة» بتاع الفرع. الصفوف المكررة القديمة بيتصلح ترقيمها في
    // `dedupeDone` (بتحتفظ بكل الفواتير وتعيد ترقيم المكرر بس).
    const rows = dataRef.current.sales.filter((x) => x.businessId === business?.id)
    const start = rows.length ? 0 : Math.max(1000, nextSaleNumber(b) - 1)
    const counterKey = `mkp.salenum.${business?.id || 'biz'}`
    // 506: البلوكات **مقفولة دلوقتي** — الترقيم متسلسل من آخر رقم مستخدم فقط.
    // الحجز عمره ما نجح على أجهزة حقيقية وكان بيولّد فجوات بدون أي حماية.
    // الكود باقي زي ما هو؛ نرجّعه لما يتختبر صح.
    if (BLOCKS_ENABLED) {
      const blk = await hydrateBlock()
      if (!blk) void ensureBlock()
      if (blk && blk.next <= blk.to) {
        const n = blk.next
        writeBlock({ ...blk, next: n + 1 })
        // 498: الحجز **بس** لما يفضل 20 رقم أو أقل — البلوك بيتستهلك لآخره
        if (blk.to - n <= 20) void reserveBlock()
        return n
      }
      // 503: ممنوع البيعة تستنى الشبكة — الحجز بيحصل في الخلفية، والرقم هنا
      // من الأساس المحلي لو مفيش بلوك جاهز.

    }
    // 476 (P0): العدّاد اللي جوه IndexedDB بيرجع صفر على أي جهاز بياناته اتحفظت
    // في localStorage (الـfallback) — فكل فاتورة كانت تاخد رقم 1. الأساس بقى
    // **أعلى رقم محفوظ فعلاً في النشاط**، والعدّاد أرضية بتزيد بس.
    /**
     * 561: **التسلسل هنا هو تسلسل الجهاز** (العدّاد محلي على الجهاز)، والرقم
     * النهائي = `كود الجهاز × 1,000,000 + تسلسل`. قبل كده كان بيرجع التسلسل
     * الخام (3621) فجهازين كانوا بياخدوا نفس الرقم.
     */
    const code = getDeviceCode()
    const base = code * SEQ_PER_DEVICE
    const seqMax = rows.reduce((m, x) => {
      const n = Number(x.number) || 0
      return n >= base && n < base + SEQ_PER_DEVICE ? Math.max(m, n - base) : m
    }, 0)
    const claimed = await kvClaimSaleNumber(isDemo() ? DEMO_DATA_KEY : DATA_KEY, counterKey, business?.id || 'biz').catch(() => 0)
    const floor = Math.max(Number(claimed) || 0, seqMax + 1)
    // 509: العدّاد يتثبت على الرقم المستخدم بالظبط — `kvClaimNumber` بيزوّد
    // واحد فوق المطلوب، فكان بيحرق رقم مع كل بيعة (3524 · 3526 · 3528).
    if (floor > 1) await kvSetNumberFloor(counterKey, floor).catch(() => 0)
    const seq = start > 0 && floor <= start ? start + 1 : floor
    const composed = composeSaleNumber(code, seq)
    try {
      // 561: أثر للسطر اللي بيثبت إزاي الرقم اتولد — للقراءة من البيانات
      localStorage.setItem('mkp-last-sale-number', JSON.stringify({ at: new Date().toISOString(), code, seq, composed }))
    } catch {
      /* ignore */
    }
    return composed
  }

  // 524: أنشطة قديمة اتعملت قبل ما الـslug يتولد مالهاش slug — فصفحات
  // /menu/<slug> و /book/<slug> مش شغالة أصلًا. بنولّده مرة واحدة من الاسم ورقم الحساب.
  useEffect(() => {
    if (!ready || !business) return
    if (business.slug) return
    const digits = String(business.accountNumber || '').replace(/[^0-9]/g, '')
    if (!digits) return
    // 525: الـslug لاتيني بأرقام لاتينية — العربي بيتلخبط في الواتساب والـQR
    const ascii = String(business.name || '')
      .replace(/[^A-Za-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 20)
      .toLowerCase()
    const slug = `${ascii || 'shop'}-${digits}`
    try {
      update('businesses', business.id, { slug } as never)
      diag('رابط المنيو اتولد', slug, business.accountNumber || '')
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, business?.id, business?.slug])

  // 523: اللغة بتتكتب في التخزين عشان `useT` يقراها من غير ما يحمّل الستور
  useEffect(() => {
    const loc = user?.locale || business?.defaultLocale || 'ar'
    writeLocale(loc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.locale, business?.defaultLocale])

  // 521: آخر لوجو محفوظ — عشان مكوّن اللوجو مايحتاجش الستور
  useEffect(() => {
    try {
      const src = business?.logo || data?.platform?.brandLogo || ''
      if (src) localStorage.setItem('mkp-brand-logo', src)
      else localStorage.removeItem('mkp-brand-logo')
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.logo, data?.platform?.brandLogo])

  // 503: حجز بلوك الأرقام مرة واحدة عند فتح النظام (مش جوّه مسار البيعة)
  useEffect(() => {
    if (!ready || !user || !business) return
    void ensureBlock()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, business?.id])

  // 473: على جهاز فاضي، السحب الكامل بيحصل **قبل** أي تحويل لمعالج التأسيس
  const [booting, setBooting] = useState(true)
  const [cloudEmpty, setCloudEmpty] = useState(true)
  const [storageWarn, setStorageWarn] = useState('')
  const bootTried = useRef(false)
  useEffect(() => {
    if (!ready) return
    if (bootTried.current) return
    const biz = business
    if (!user || !biz) {
      setBooting(false)
      return
    }
    const empty = !data.products.some((p) => p.businessId === biz.id) && !data.sales.some((x) => x.businessId === biz.id)
    if (!empty) {
      bootTried.current = true
      setBooting(false)
      return
    }
    bootTried.current = true
    void (async () => {
      try {
        const r = await reloadFromCloud()
        // 473.4: قفل الوييزارد — بيظهر بس لو السحابة رجّعت صفر صف.
        // حساب موجود على السحابة ومستند فاضي = ممنوع «نشاط جديد».
        if (r.ok && r.rows > 0) setCloudEmpty(false)
      } finally {
        setBooting(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, business?.id])


  const nextSaleNumber = (branchId?: string) => {
    const live = dataRef.current
    const bid = branchId || branch?.id
    /**
     * 555: **سلسلة أرقام لكل جهاز.** الرقم = `كود الجهاز × 1,000,000 + تسلسل`.
     * قبل كده كل جهاز بيزوّد من عنده، فبيعتين على جهازين (حتى بفارق ثواني)
     * كانوا بياخدوا نفس الرقم — ومستندين ضريبيين بنفس الرقم.
     * الأرقام القديمة (أقل من 1,000,000) بتفضل زي ما هي، والجديدة بالشكل الجديد.
     */
    const code = getDeviceCode()
    const base = code * SEQ_PER_DEVICE
    const seriesNums = live.sales
      .filter((s) => s.businessId === business?.id)
      .map((s) => Number(s.number) || 0)
      .filter((n) => n >= base && n < base + SEQ_PER_DEVICE)
      .map((n) => n - base)
    const seriesKey = saleCounterKey(bid) + ':dev' + code
    let seriesCounter = 0
    try {
      seriesCounter = Number(localStorage.getItem(seriesKey)) || 0
    } catch {
      seriesCounter = 0
    }
    const seq = Math.max(seriesNums.length ? Math.max(...seriesNums) : 0, seriesCounter) + 1
    try {
      localStorage.setItem(seriesKey, String(seq))
    } catch {
      /* تخزين مقفول: بيمشي على max المحلي */
    }
    return composeSaleNumber(code, seq)
  }

  /** 555: السلسلة القديمة — محفوظة للمرجع بس، مفيش استخدام في التوليد */
  const legacyNextSaleNumber = (branchId?: string) => {
    const live = dataRef.current
    const bid = branchId || branch?.id
    const start = Math.max(1, Number(live.branches.find((b) => b.id === bid)?.invoiceStart) || 1001)
    // 442: سلسلة كل فرع لوحدها — الفاتورة اللي مالهاش فرع تتحسب على الفرع
    // الرئيسي (أول فرع) بس، مش على كل الفروع
    const mainBranchId = live.branches.find((b) => b.businessId === business?.id)?.id
    // 442: سلسلة الفرع = أرقامه **جوه نطاقه** (من invoiceStart لحد +999).
    // الأرقام القديمة اللي اتحطت غلط في سلسلة تانية ماينفعش تسحب سلسلة الفرع.
    const nums = live.sales
      .filter((s) => s.businessId === business?.id && (s.branchId || mainBranchId) === bid)
      .map((s) => Number(s.number) || 0)
      .filter((n) => n >= start && n < start + 1000)
    const maxLocal = nums.length ? Math.max(...nums, start - 1) : start - 1
    let counter = 0
    try {
      counter = Number(localStorage.getItem(saleCounterKey(bid))) || 0
    } catch {
      counter = 0
    }
    const next = Math.max(maxLocal, counter) + 1
    try {
      localStorage.setItem(saleCounterKey(bid), String(next))
    } catch {
      /* تخزين مقفول: بيمشي على max المحلي */
    }
    return next
  }

  const computeTotals = (lines: CartLine[], discountType: CheckoutInput['discountType'], discountValue: number, tip: number) => {
    const linesTotal = sum(lines.map((l) => (l.price + sum(l.mods.map((m) => m.price))) * l.qty))
    const t = cartTotals({
      linesTotal,
      discountType: discountType === 'percent' || discountType === 'fixed' ? discountType : null,
      discountValue,
      tip,
      taxRate: business?.taxRate || 0,
      taxMode: taxModeOf(business)
    })
    return { subtotal: t.subtotal, discount: t.discount, tax: t.tax, total: t.total }
  }

  const checkout: Ctx['checkout'] = (input) => {
    if (!business || !user) throw new Error('no session')
    // 366: التجربة خلصت؟ البيع بيتقفل — الشاشات بتفضل مفتوحة للعرض بس
    if (!user.isPlatformOwner && !isDemo() && sellingBlocked(business)) {
      throw new Error('تجربتك خلصت — كمّل الاشتراك عشان تكمّل بيع')
    }
    // 431: كوبون التصنيف بيتحسب على **أصناف التصنيف بس**، مش على السلة كلها.
    // الكاشير كان بيطبّق 15% على 133 (برجر + تشيز كيك) بدل 15% على 45.
    let effDiscountType = input.discountType
    let effDiscountValue = input.discountValue
    const couponForLines = input.couponCode
      ? data.coupons.find((c) => c.businessId === business.id && c.code === input.couponCode)
      : undefined
    if (couponForLines?.categoryId) {
      const catTotal =
        Math.round(
          sum(
            input.lines
              .filter((l) => data.products.find((p) => p.id === l.productId)?.categoryId === couponForLines.categoryId)
              .map((l) => (Number(l.price) + sum((l.mods || []).map((m) => Number(m.price) || 0))) * (Number(l.qty) || 0))
          ) * 100
        ) / 100
      effDiscountType = 'fixed'
      effDiscountValue =
        couponForLines.type === 'percent'
          ? Math.round(catTotal * (Math.min(100, Number(couponForLines.value) || 0) / 100) * 100) / 100
          : Math.min(catTotal, Number(couponForLines.value) || 0)
    }
    const { subtotal, discount, tax, total } = computeTotals(input.lines, effDiscountType, effDiscountValue, input.tip)
    const table = input.tableId ? data.tables.find((t) => t.id === input.tableId) : undefined
    // 438: طاولة واحدة = جلسة واحدة. ممنوع فتح جلسة تانية على نفس الطاولة
    if (table && input.status === 'held') {
      const open = data.sales.find(
        (x) => x.businessId === business.id && x.tableId === table.id && (x.status === 'held' || x.status === 'partial') && x.id !== input.resumeId
      )
      if (open) throw new Error('الطاولة دي فيها جلسة مفتوحة (# ' + open.number + ') — كمّلها أو اقفلها الأول')
    }
    const customer = input.customerId ? data.customers.find((c) => c.id === input.customerId) : undefined
    // 424: «على الحساب» = مديونية على العميل — لازم عميل، وبيتحسب على الحد الائتماني
    const accountAsked =
      Math.round(sum(input.payments.filter((p) => p.method === 'account').map((p) => p.amount)) * 100) / 100
    if (accountAsked > 0) {
      if (!customer) throw new Error('الدفع على الحساب محتاج عميل — اختار العميل الأول')
      const limit = Number((customer as { creditLimit?: number }).creditLimit || 0)
      const owed = Number(customer.balance || 0)
      if (limit > 0 && owed + accountAsked > limit + 0.005)
        throw new Error(
          `الحد الائتماني للعميل ${limit.toFixed(2)} — المستحق ${owed.toFixed(2)} والمطلوب ${accountAsked.toFixed(2)}`
        )
    }
    // 423: الكوبون المنتهي/بتاع عميل تاني مايتقبلش وقت الدفع كمان، مش في خانة الكود بس
    if (input.couponCode) {
      const cp = data.coupons.find((c) => c.businessId === business.id && c.code === input.couponCode)
      if (!cp) throw new Error('الكود مش صحيح — شيله قبل الدفع')
      if (cp.expiresAt && new Date(cp.expiresAt).getTime() < Date.now())
        throw new Error('الكوبون ده منتهي — شيله قبل الدفع')
      if (cp.customerId && cp.customerId !== customer?.id) throw new Error('الكوبون ده لعميل تاني — شيله قبل الدفع')
      // P0-7: حدود الاستخدام بتتحقق هنا كمان — الواجهة مش مصدر الحقيقة
      if (cp.maxUses && Number(cp.usedCount || 0) >= Number(cp.maxUses))
        throw new Error('الكوبون ده خلص — استُخدم ' + cp.maxUses + ' مرة (الحد الأقصى)')
      if (cp.perCustomer) {
        if (!customer) throw new Error('الكوبون ده مرة واحدة لكل عميل — اختار العميل الأول')
        const already = data.sales.some(
          (s) => s.businessId === business.id && (s.couponCode || '') === cp.code && s.customerId === customer.id && s.status !== 'void'
        )
        if (already) throw new Error('العميل ده استخدم الكوبون قبل كده — مرة واحدة لكل عميل')
      }
    }
    // 469: مفيش بيعة من غير وردية مفتوحة — فاتورة بـ`shiftId` فاضي = فلوس مش
    // تابعة لعهدة، ومش هتظهر في «المتوقع في الدرج». الإعداد الصريح للمالك بيلغي الشرط.
    if (input.status !== 'held' && !currentShift() && (business as { allowSaleWithoutShift?: boolean })?.allowSaleWithoutShift !== true) {
      throw new Error('مفيش وردية مفتوحة — افتح وردية الأول عشان العهدة النقدية تتسجل')
    }
    // T8: الفاتورة المعلّقة بتحتفظ برقمها — الاستئناف والدفع مابيعملوش رقم جديد
    const held = input.resumeId ? data.sales.find((x) => x.id === input.resumeId && (x.status === 'held' || x.status === 'partial')) : undefined
    // 430: لو الرقم محجوز لفاتورة تانية (تبويب/جهاز تاني) بنزوّد لحد أول رقم فاضي
    const mintSaleNumber = () => {
      // 443: قفل قصير في التخزين (بيشاركه كل التبويبات) قبل تخصيص الرقم
      const lockKey = `mkp.numlock.${business.id}`
      const t0 = Date.now()
      for (let i = 0; i < 40; i++) {
        let until = 0
        try {
          until = Number(localStorage.getItem(lockKey)) || 0
        } catch {
          until = 0
        }
        if (!until || until < Date.now()) {
          try {
            localStorage.setItem(lockKey, String(Date.now() + 1500))
          } catch {
            /* ignore */
          }
          break
        }
        if (Date.now() - t0 > 300) break
      }
      const taken = new Set(dataRef.current.sales.map((s) => Number(s.number) || 0))
      let n = nextSaleNumber(branch?.id)
      let guard = 0
      while (taken.has(n) && guard < 1000) {
        n += 1
        guard += 1
      }
      try {
        localStorage.setItem(saleCounterKey(branch?.id), String(n))
        localStorage.removeItem(`mkp.numlock.${business.id}`)
      } catch {
        /* ignore */
      }
      return n
    }
    /**
     * 487: عدّاد المستند (ICV) — على الجهاز نفسه، أرقام بس، +1 لكل مستند،
     * مبيتصفّرش ومبيتكررش. متسجل مع الفاتورة ومبيتلمسش بعد كده أبدًا.
     */
    const nextIcv = (): number => {
      const k = `mkp.icv.${business?.id || 'biz'}.${deviceId()}`
      let cur = 0
      try {
        cur = Number(localStorage.getItem(k)) || 0
      } catch {
        cur = 0
      }
      const next = Math.max(cur, highestLocalIcv()) + 1
      try {
        localStorage.setItem(k, String(next))
      } catch {
        /* تخزين مقفول: الرقم لسه صالح لهذه الفاتورة */
      }
      return next
    }
    const highestLocalIcv = (): number =>
      (dataRef.current.sales || []).reduce((m, x) => Math.max(m, Number(x.icv) || 0), 0)

    // 476 (P0): رقم الفاتورة مايتكررش أبدًا جوه نفس النشاط. لو الرقم جاي من
    // العدّاد ومستخدم قبل كده (جهازين/تبويبين/عدّاد اتصفّر) بنزوّد لحد أول رقم فاضي.
    const safeNumber = (n: number): number => {
      const used = new Set(
        (dataRef.current.sales || []).filter((x) => x.businessId === business?.id && x.id !== input.resumeId).map((x) => Number(x.number) || 0)
      )
      let v = Math.max(1, Math.round(Number(n) || 0))
      // 476: الأساس أعلى رقم موجود فعلًا — رقم أقل منه معناه تكرار/رجوع للصفر
      let maxExisting = 0
      used.forEach((x) => {
        if (x > maxExisting) maxExisting = x
      })
      if (maxExisting >= v) v = maxExisting + 1
      let guard = 0
      while (used.has(v) && guard < 5000) {
        v += 1
        guard += 1
      }
      return v
    }
    const sale: Sale = {
      id: held?.id || uid('sale'),
      businessId: business.id,
      branchId: input.branchId || branch?.id,
      number: (() => {
        const n = held?.number ?? safeNumber(input.numberOverride ?? mintSaleNumber())
        // 509: سطر تشخيص لكل بيعة — الرقم اللي اتاخد واللي اتحفظ (إثبات صفر حرق)
        diag('رقم الفاتورة', 'sale', `took=${n} saved=${n}`)
        return n
      })(),
      /**
       * 574: **الترقيم من السلسلة نفسها**: `max(ICV)+1` على المستندات (فواتير +
       * إشعارات)، مش من عدّاد الجهاز — العدّاد كان بيكمّل من 47 والسلسلة عند 2،
       * فتطلع فجوة وكسر. العدّاد لسه بيتقدم للحد الأدنى المطلوب.
       */
      icv: held?.icv ?? (() => {
        const chainMax = (dataRef.current.sales || []).reduce((m, x) => {
          const credits = (x.creditNotes || []).reduce((mm, c) => Math.max(mm, Number(c.icv) || 0), 0)
          return Math.max(m, Number(x.icv) || 0, credits)
        }, 0)
        return Math.max(nextIcv(), chainMax + 1)
      })(),
      at: new Date().toISOString(),
      lines: input.lines,
      subtotal,
      discount,
      discountType: effDiscountType,
      discountValue: effDiscountValue,
      // 478: سبب/معتمد الخصم بيتسجل بس لما فيه خصم فعلي — سبب من محاولة مرفوضة
      // كان بيتحفظ على فاتورة بدون خصم ويلخبط تقارير الخصومات
      discountReason: discount > 0.005 ? input.discountReason : undefined,
      discountApprovedBy: discount > 0.005 ? input.discountApprovedBy : undefined,
      couponCode: input.couponCode,
      tax,
      tip: input.tip,
      total,
      orderType: input.orderType,
      payments: input.payments,
      staffId: user.id,
      staffName: user.name,
      customerId: customer?.id,
      customerName: customer?.name,
      tableId: table?.id,
      tableName: table?.name,
      note: input.note,
      status: input.status || 'paid',
      // 518: UUID بيتولد مع الفاتورة نفسها — ثابت ومش بيتغير، والإيصال بيطبعه فورًا
      zatcaChain:
        input.status === 'held'
          ? undefined
          : {
              uuid: invoiceUuid(),
              hash: '',
              pih: '',
              icv: held?.icv ?? undefined,
              at: new Date().toISOString(),
              status: 'pending-certificate' as const
            },
      refundedAmount: 0,
      source: input.source || 'pos',
      synced: online,
      shiftId: currentShift()?.id,
      createdAt: new Date().toISOString()
    }

    // ---- الولاء: النقطة ليها قيمة، وممنوع صرف أكتر من الرصيد أو أكتر من سقف النسبة.
    // أي جزء من دفع «نقاط» فوق المسموح مايتسجلش كدفع — الفاتورة تفضل ناقصة بدل ما تبقى فلوس وهمية.
    const loy = loyaltyOf(business)
    const pointsAsked = Math.round(sum(sale.payments.filter((p) => p.method === 'points').map((p) => p.amount)) * 100) / 100
    let pointsUsed = 0
    let pointsPaidAmount = 0
    if (pointsAsked > 0 && customer) {
      const allowed = Math.min(pointsAsked, maxRedeemAmount(customer, sale.total, loy))
      pointsUsed = Math.min(customer.points, pointsForAmount(allowed, loy))
      pointsPaidAmount = Math.min(allowed, pointsValue(pointsUsed, loy))
      let left = pointsPaidAmount
      sale.payments = sale.payments.flatMap((pm) => {
        if (pm.method !== 'points') return [pm]
        const take = Math.round(Math.min(pm.amount, left) * 100) / 100
        left = Math.round((left - take) * 100) / 100
        return take > 0.009 ? [{ ...pm, amount: take }] : []
      })
    }
    const earnedPoints = customer ? pointsEarned(Math.max(0, sale.total - pointsPaidAmount), loy) : 0
    const pointsRows: PointsTxn[] = customer
      ? [
          ...(pointsUsed > 0
            ? [
                {
                  id: uid('pt'),
                  businessId: business.id,
                  customerId: customer.id,
                  at: sale.at,
                  kind: 'redeem' as const,
                  points: -pointsUsed,
                  balanceAfter: Math.max(0, customer.points - pointsUsed),
                  saleId: sale.id,
                  saleNumber: sale.number,
                  note: 'دفع جزء من الفاتورة بالنقاط',
                  staffName: user.name
                }
              ]
            : []),
          ...(earnedPoints > 0
            ? [
                {
                  id: uid('pt'),
                  businessId: business.id,
                  customerId: customer.id,
                  at: sale.at,
                  kind: 'earn' as const,
                  points: earnedPoints,
                  balanceAfter: Math.max(0, customer.points - pointsUsed + earnedPoints),
                  saleId: sale.id,
                  saleNumber: sale.number,
                  staffName: user.name
                }
              ]
            : [])
        ]
      : []

    const nextProducts = [...data.products]
    const nextStockItems = [...data.stockItems]
    const moves: Tables['stockMoves'] = []
    if (sale.status === 'paid') {
      // 517: خصم المخزون بالوصفة + تكلفة البيع (COGS).
      // - الخصم بيتحسب على **رصيد الفرع** (`stockByBranch`) اللي البيعة اتعملت فيه.
      // - مرة واحدة بس لكل فاتورة: لو فيه حركة `sale` بنفس `refId`، الخصم اتعمل خلاص.
      // - الصنف من غير وصفة **مش بيتخصمش** وبيتعلم `noRecipe` (مفيش تخمين مكونات).
      // - التكلفة بتتحسب من `cost` المكوّن × الكمية، وبتتحط على السطر وعلى الفاتورة.
      const soldBranch = input.branchId || branchId || branch?.id
      const already = data.stockMoves.some((m) => m.refId === sale.id && m.type === 'sale')
      // 519: الأصناف اللي ليها وصفة بتتخصم من مكوّناتها — ممنوع تتخصم كمان
      // كصنف كامل، وإلا الفاتورة تكتب حركتين لنفس البيعة
      const recipeCovered = new Set<string>()
      let cogs = 0
      if (!already) {
        for (const line of input.lines) {
          const recipe = data.recipes.filter((r) => r.ownerType === 'product' && r.ownerId === line.productId)
          if (!recipe.length) {
            line.noRecipe = true
            continue
          }
          recipeCovered.add(line.productId)
          let lineCost = 0
          for (const rl of recipe) {
            const i = nextStockItems.findIndex((x) => x.id === rl.stockItemId)
            if (i < 0) continue
            const used = Math.round(rl.qty * line.qty * 1000) / 1000
            const item = nextStockItems[i]
            // رصيد الفرع أولًا، ولو مفيش خريطة فروع بنستخدم الرصيد الكلي
            // 524: خريطة الفروع بتتعمل لو النشاط ليه فرع، حتى لو الصنف مالوش خريطة قبل كده
            const perBranch = soldBranch ? { ...(item.stockByBranch || {}) } : undefined
            if (perBranch && soldBranch) {
              const before = Number(perBranch[soldBranch] ?? 0)
              perBranch[soldBranch] = Math.round((before - used) * 1000) / 1000
            }
            nextStockItems[i] = {
              ...item,
              qty: Math.round((item.qty - used) * 1000) / 1000,
              ...(perBranch ? { stockByBranch: perBranch } : {})
            }
            lineCost += used * (Number(item.cost) || 0)
            moves.push({
              id: uid('mv'),
              businessId: business.id,
              branchId: soldBranch,
              productId: rl.stockItemId,
              itemId: rl.stockItemId,
              productName: item.name,
              type: 'sale',
              qty: -used,
              cost: Math.round(used * (Number(item.cost) || 0) * 100) / 100,
              at: sale.at,
              staffName: user.name,
              refId: sale.id
            })
          }
          line.cost = Math.round((lineCost / Math.max(1, line.qty)) * 100) / 100
          cogs += lineCost
        }
        if (cogs > 0) sale.cogs = Math.round(cogs * 100) / 100
      }
      for (const line of input.lines) {
        // 519: الصنف اللي ليه وصفة خلص خصمه من مكوّناته فوق — مفيش حركة تانية
        if (recipeCovered.has(line.productId)) continue
        const idx = nextProducts.findIndex((p) => p.id === line.productId)
        if (idx >= 0 && nextProducts[idx].trackStock) {
          const soldFrom = input.branchId || branchId || branch?.id
          const bs = nextProducts[idx].branchStock
          nextProducts[idx] = {
            ...nextProducts[idx],
            stock: nextProducts[idx].stock - line.qty,
            branchStock: soldFrom
              ? { ...(bs || {}), [soldFrom]: Math.max(0, (bs?.[soldFrom] ?? nextProducts[idx].stock) - line.qty) }
              : bs
          }
          // 519: حركة الصنف من غير وصفة لازم تبقى كاملة البيانات: فرع + تكلفة،
          // وإلا تطلع في التقارير من غير فرع وتلوّث سجل الحركات
          moves.push({
            id: uid('mv'),
            businessId: business.id,
            branchId: soldFrom,
            productId: line.productId,
            productName: line.name,
            type: 'sale',
            qty: -line.qty,
            cost: Math.round(line.qty * (Number(nextProducts[idx].cost) || 0) * 100) / 100,
            at: sale.at,
            staffName: user.name,
            refId: sale.id
          })
        }
      }
    }

    const nextTables = table
      ? data.tables.map((t) => {
          // الجلسة المفتوحة بتحجز الطاولة، والدفع بيفضاها
          if (t.id !== table.id) return t
          if (sale.status === 'paid' || sale.status === 'void') return { ...t, status: 'free' as const, saleId: undefined, seatedAt: undefined }
          if (sale.status === 'held') return { ...t, status: 'occupied' as const, saleId: sale.id, seatedAt: t.seatedAt || sale.at }
          return t
        })
      : data.tables

    const nextCustomers =
      sale.status === 'paid' && customer
        ? data.customers.map((c) =>
            c.id === customer.id
              ? {
                  ...c,
                  visits: (Number(c.visits) || 0) + 1,
                  totalSpent: Math.round((c.totalSpent + sale.total) * 100) / 100,
                  // 424: الجزء اللي على الحساب بيزوّد مديونية العميل
                  balance: Math.round((Number(c.balance || 0) + accountAsked) * 100) / 100,
                  lastVisit: sale.at,
                  // النقاط: الرصيد بينقص بقيمة اللي اتصرف، وبيكسب على المبلغ المدفوع فعلًا (مش على جزء النقاط)
                  points: Math.max(0, c.points + earnedPoints - pointsUsed)
                }
              : c
          )
        : data.customers

    const nextCoupons = input.couponCode
      ? data.coupons.map((c) => (c.code === input.couponCode ? { ...c, usedCount: c.usedCount + 1 } : c))
      : data.coupons

    persist({
      ...data,
      sales: [sale, ...dataRef.current.sales.filter((x) => x.id !== sale.id)],
      products: nextProducts,
      stockItems: nextStockItems,
      stockMoves: [...moves, ...data.stockMoves],
      tables: nextTables,
      customers: nextCustomers,
      coupons: nextCoupons,
      pointsTxns: [...pointsRows, ...(data.pointsTxns || [])]
    })

    // 518: سلسلة ZATCA — الهاش بيتحسب بعد الحفظ (SHA-256 غير متزامن) ويدخل فيه PIH
    // (هاش الفاتورة السابقة في نفس النشاط). لغاية ما شهادة العميل تتضاف، الحالة
    // بتفضل «معلّق — محتاج شهادة العميل»، ومفيش أي إرسال للهيئة.
    if (sale.zatcaChain && sale.status === 'paid') {
      const chainSale = sale
      void (async () => {
        try {
          /**
           * 573: **آخر مستند = أكبر ICV في السلسلة**، فاتورة أو إشعار دائن.
           * قبل كده كان بياخد آخر *فاتورة*، فالـPIH بتاع فاتورة جديدة يعدّي
           * إشعار الدائن اللي بينهم وتنكسر السلسلة.
           */
          const docs: { icv: number; hash: string }[] = []
          for (const x of dataRef.current.sales || []) {
            if (x.businessId !== business.id) continue
            if (x.zatcaChain?.hash && x.id !== chainSale.id) docs.push({ icv: Number(x.icv) || 0, hash: x.zatcaChain.hash })
            for (const c of x.creditNotes || []) if (c.hash) docs.push({ icv: Number(c.icv) || 0, hash: c.hash })
          }
          docs.sort((a, b) => b.icv - a.icv)
          const pih = docs[0]?.hash || GENESIS_PIH
          const hash = await chainHash(canonicalInvoice(chainSale, business.taxNumber || ''), pih)
          update('sales', chainSale.id, {
            zatcaChain: { ...chainSale.zatcaChain!, hash, pih, icv: chainSale.icv, status: 'pending-certificate' }
          })
          diag('ZATCA', 'chain', `icv=${chainSale.icv ?? ''} uuid=${chainSale.zatcaChain!.uuid.slice(0, 8)} pih=${pih.slice(0, 8)}`)
        } catch (e) {
          diag('ZATCA', 'chain-failed', String((e as Error)?.message || e))
        }
      })()
    }

    // 463: خصم فوق الحد بيتسجل بالسبب ومين وافق — ومين اللي خصم
    if (discount > 0) {
      const pctOfSub = subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0
      audit(
        'خصم على فاتورة',
        '#' + sale.number,
        `${discount.toFixed(2)} (${pctOfSub}%)${input.discountReason ? ' · ' + input.discountReason : ''}${input.discountApprovedBy ? ' · اعتماد: ' + input.discountApprovedBy : ''}`
      )
    }
    // 464: البيعة لازم تبان في سجل العمليات — مين باع، بكام، بأنهي طريقة، على أي فرع
    if (sale.status === 'paid' || sale.status === 'partial') {
      const payLabel = (sale.payments || []).map((x) => `${x.method} ${Number(x.amount || 0).toFixed(2)}`).join(' + ')
      audit(
        sale.status === 'partial' ? 'بيعة مدفوعة جزئيًا' : 'بيعة',
        '#' + sale.number,
        `${Number(sale.total || 0).toFixed(2)} · ${payLabel || 'بدون دفع'} · ${branch?.name || '—'}`
      )
    }
    if (!online && sale.status === 'paid') {
      outboxAdd({ type: 'sale', refId: sale.id, at: sale.at, tries: 0 }).then(async () => {
        setPendingCount((await outboxList()).length)
      })
    }
    // 359 (ETA): الإيصال بيتحفظ في طابور محلي — **مفيش أي شبكة على مسار البيع**،
    // ومفيش مفاتيح؟ الطابور بيمسك والبيع بيكمل عادي.
    if (sale.status === 'paid') {
      void (async () => {
        try {
          const brId = sale.branchId || branch?.id || 'main'
          // 379: الفاتورة الإلكترونية محتاجة بيانات ضريبية — غيابها بيوقف
          // **الإرسال للضرائب** بس، والبيع بيتم عادي ومسجل.
          const hasTax = !!((business as { taxNumber?: string })?.taxNumber || '').trim()
          const exemptTax = !!((business as { taxExemptCert?: string })?.taxExemptCert || '').trim()
          // 385: المحاكي بيوريك المسار كامل من غير مفاتيح حقيقية ومن غير رقم ضريبي
          const simMode = business?.eta?.simulator === true
          // 385: وضع «مش مفعّلة» = مفيش فاتورة إلكترونية خالص: مفيش إيصال ومفيش طابور
          if (!simMode && !etaConfigured(business?.eta)) return
          if (!hasTax && !exemptTax && !simMode) {
            localStorage.setItem(
              'mkp-eta-last-error',
              'الفاتورة الإلكترونية محتاجة الرقم الضريبي أو شهادة الإعفاء — البيعة اتحفظت والبيع شغال عادي'
            )
            // 379: تنبيه مرة واحدة بس — مش كل فاتورة ولا كل فتحة
            const live = dataRef.current
            const already = (live.alerts || []).some(
              (a) => a.businessId === business?.id && a.title === 'الفاتورة الإلكترونية محتاجة بيانات ضريبية'
            )
            if (!already) {
              persist({
                ...live,
                alerts: [
                  {
                    id: uid('alr'),
                    businessId: business?.id || '',
                    kind: 'system',
                    title: 'الفاتورة الإلكترونية محتاجة بيانات ضريبية',
                    body: 'البيع شغال عادي، لكن الإرسال للضرائب متوقف لحد ما تحط الرقم الضريبي أو شهادة الإعفاء من الإعدادات.',
                    at: new Date().toISOString(),
                    read: false
                  },
                  ...(live.alerts || [])
                ]
              } as Tables)
            }
            return
          }
          const doc = await buildReceipt({
            sale,
            business,
            cfg: business?.eta,
            branchCode: branch?.id || brId,
            receiptNumber: etaNextNumber(brId),
            previousUUID: etaPrevUuid(brId)
          })
          etaEnqueue({ branchId: brId, uuid: doc.uuid, receiptNumber: doc.receiptNumber, doc })
          void etaDrain(business?.eta)
        } catch (e) {
          // ETA عمرها ما توقف بيع — بس بنسجل سبب الفشل عشان يبان
          try {
            localStorage.setItem('mkp-eta-last-error', String((e as Error)?.message || e).slice(0, 300))
          } catch {
            /* ignore */
          }
        }
      })()
    }
    return sale
  }

  /** تغيير باسورد المستخدم الحالي — بيستخدم في شاشة التغيير الإجبارية كمان */
  const changeOwnPassword = async (newPassword: string): Promise<{ ok: boolean; error?: string }> => {
    const cur = dataRef.current
    const me = cur.users.find((u) => u.id === userId)
    if (!me) return { ok: false, error: 'مفيش مستخدم' }
    if (!checkPassword(newPassword).ok) return { ok: false, error: 'weak' }
    const hash = await hashPassword(newPassword)
    const next = cur.users.map((u) => (u.id === me.id ? { ...u, passwordHash: hash, password: undefined, mustChangePassword: false } : u))
    persist({ ...cur, users: next })
    audit('تغيير باسورد', me.email)
    return { ok: true }
  }

  /**
   * 556: **إشعار دائن** — مستند مستقل بسلسلته (UUID + ICV جديد + hash + PIH =
   * هاش الفاتورة الأصلية)، بمبلغ سالب، ومربوط بالفاتورة. بيتسجل من غير شهادة؛
   * الشهادة بتوقف **الإرسال** بس. الفاتورة الأصلية تفضل في السلسلة.
   */
  const makeCreditNote = (
    sale: { id: string; number: number; icv?: number; zatcaChain?: { hash?: string } },
    amount: number,
    reason: string,
    by: string
  ) => {
    /**
     * 558: **السلسلة خط واحد مرتب بالـICV.** الـPIH = هاش المستند اللي عنده أكبر
     * ICV (فاتورة **أو إشعار دائن**)، مش هاش الفاتورة الأصلية. قبل كده إشعار
     * على فاتورة قديمة كان بياخد هاش الفاتورة نفسها، فالسلسلة تنكسر.
     */
    const docs: { icv: number; hash: string }[] = []
    for (const x of dataRef.current.sales || []) {
      if (x.zatcaChain?.hash) docs.push({ icv: Number(x.icv) || 0, hash: x.zatcaChain.hash })
      for (const c of x.creditNotes || []) if (c.hash) docs.push({ icv: Number(c.icv) || 0, hash: c.hash })
    }
    const allIcv = docs.reduce((m, d) => Math.max(m, d.icv), 0)
    const lastHash = docs.slice().sort((a, b) => b.icv - a.icv)[0]?.hash || ''
    return {
      uuid: invoiceUuid(),
      icv: allIcv + 1,
      hash: '',
      pih: lastHash || GENESIS_PIH,
      at: new Date().toISOString(),
      amount: -Math.abs(Math.round(amount * 100) / 100),
      reason,
      by,
      status: 'pending-certificate' as const
    }
  }

  /** 556: هاش إشعار الدائن بيتحسب بعد الحفظ (SHA-256 غير متزامن) ويتكتب على المستند */
  /**
   * 563: **إعادة بناء السلسلة بالترتيب الزمني.** كل مستند (فاتورة أو إشعار) بياخد
   * ICV تصاعدي حسب وقت الإنشاء (الأقدم أصغر)، والهاش بيتحسب بعد الترتيب وPIH =
   * هاش اللي قبله. قبل كده الـbackfill كان بيدي الإشعار ICV 1 والفاتورة 45،
   * والسلسلة تنكسر. الدالة دي هي المصدر الوحيد لترقيم السلسلة.
   */
  const rebuildZatcaChain = () => {
    void (async () => {
      try {
        const biz = business?.id
        if (!biz) return
        const list = (dataRef.current.sales || []).filter(
          (x) => x.businessId === biz && (x.zatcaChain || (x.creditNotes || []).length)
        )
        type Doc = { saleId: string; kind: 'invoice' | 'credit'; at: string; uuid: string; amount: number; cnIndex?: number }
        const docs: Doc[] = []
        for (const x of list) {
          if (x.zatcaChain) docs.push({ saleId: x.id, kind: 'invoice', at: x.zatcaChain.at || x.at, uuid: x.zatcaChain.uuid, amount: x.total })
          ;(x.creditNotes || []).forEach((c, i) =>
            docs.push({ saleId: x.id, kind: 'credit', at: c.at, uuid: c.uuid, amount: c.amount, cnIndex: i })
          )
        }
        if (!docs.length) return
        // الأقدم الأول؛ ولو نفس اللحظة: الفاتورة قبل إشعارها
        docs.sort((a, b) => (a.at === b.at ? (a.kind === b.kind ? 0 : a.kind === 'invoice' ? -1 : 1) : a.at.localeCompare(b.at)))
        /**
         * 567: **المستند اللي ليه ICV مقفول للأبد.** في ZATCA رقم المستند وهاشه
         * ما يتغيّروش بعد الإصدار — إعادة ترقيم فاتورة اتطبع إيصالها = تضارب في
         * الإقرار الضريبي. الترتيب بيصلّح المستندات **اللي بلا ICV** بس،
         * والجديد بياخد `max(ICV)+1`.
         */
        const frozen = new Set<string>()
        for (const x of list) {
          if (x.zatcaChain && Number(x.icv) > 0) frozen.add(`i:${x.id}`)
          ;(x.creditNotes || []).forEach((c, i) => {
            if (Number(c.icv) > 0) frozen.add(`c:${x.id}:${i}`)
          })
        }
        let prev = GENESIS_PIH
        let icv = docs.reduce((m, d) => {
          const sale = list.find((x) => x.id === d.saleId)!
          const docIcv = d.kind === 'invoice' ? Number(sale.icv) || 0 : Number((sale.creditNotes || [])[d.cnIndex || 0]?.icv) || 0
          return Math.max(m, docIcv)
        }, 0)
        const saleUpdates = new Map<string, { icv: number; chain?: Record<string, unknown>; notes?: Record<string, unknown>[] }>()
        for (const d of docs) {
          const isFrozen = frozen.has(d.kind === 'invoice' ? `i:${d.saleId}` : `c:${d.saleId}:${d.cnIndex || 0}`)
          if (isFrozen) {
            // مقفول: هاشه ورقمه زي ما هما، وبنكمل السلسلة من هاشه
            const sale = list.find((x) => x.id === d.saleId)!
            const h = d.kind === 'invoice' ? sale.zatcaChain?.hash || '' : (sale.creditNotes || [])[d.cnIndex || 0]?.hash || ''
            if (h) prev = h
            continue
          }
          icv += 1
          // eslint-disable-next-line no-await-in-loop
          const hash = await chainHash(`${d.uuid}|${prev}|${d.amount.toFixed(2)}`, prev)
          const cur = saleUpdates.get(d.saleId) || { icv: 0 }
          const sale = list.find((x) => x.id === d.saleId)!
          if (d.kind === 'invoice') {
            cur.icv = icv
            cur.chain = { ...(sale.zatcaChain || {}), uuid: d.uuid, hash, pih: prev, icv, at: d.at, status: sale.zatcaChain?.status || 'pending-certificate' }
          } else {
            const notes = cur.notes || (sale.creditNotes || []).map((c) => ({ ...c }) as Record<string, unknown>)
            const idx = d.cnIndex ?? 0
            notes[idx] = { ...notes[idx], uuid: d.uuid, hash, pih: prev, icv }
            cur.notes = notes
          }
          saleUpdates.set(d.saleId, cur)
          prev = hash
        }
        let changed = 0
        for (const [saleId, u] of saleUpdates) {
          const sale = list.find((x) => x.id === saleId)
          if (!sale) continue
          const patch: Record<string, unknown> = {}
          if (u.icv && u.icv !== sale.icv) patch.icv = u.icv
          if (u.chain && JSON.stringify(u.chain) !== JSON.stringify(sale.zatcaChain)) patch.zatcaChain = u.chain
          if (u.notes && JSON.stringify(u.notes) !== JSON.stringify(sale.creditNotes)) patch.creditNotes = u.notes
          if (Object.keys(patch).length) {
            update('sales', saleId, patch as never)
            changed += 1
          }
        }
        if (changed) diag('ZATCA', 'chain-rebuilt', `${changed} فاتورة · ${docs.length} مستند`)
      } catch (e) {
        diag('ZATCA', 'chain-rebuild-failed', String((e as Error)?.message || e))
      }
    })()
  }

  const fillCreditHashes = (saleId: string) => {
    void (async () => {
      try {
        const sale = (dataRef.current.sales || []).find((x) => x.id === saleId)
        if (!sale) return
        /**
         * 561: **الفاتورة القديمة تتسلسل الأول.** فاتورة صادرة قبل تفعيل السلسلة
         * مالهاش `zatcaChain`؛ الإشعار عليها كان بيبدأ سلسلة جديدة (ICV 1 وPIH
         * أصفار). دلوقتي: الفاتورة تاخد ICV وهاش من السلسلة الحالية، وبعدها
         * الإشعار ياخد ICV + 1 وPIH = هاش فاتورته.
         */
        let saleChain = sale.zatcaChain
        if (!saleChain || !saleChain.hash) {
          const docs = (dataRef.current.sales || []).flatMap((x) => {
            const out: { icv: number; hash: string }[] = []
            if (x.id !== sale.id && x.zatcaChain?.hash) out.push({ icv: Number(x.icv) || 0, hash: x.zatcaChain.hash })
            for (const c of x.creditNotes || []) if (c.hash) out.push({ icv: Number(c.icv) || 0, hash: c.hash })
            return out
          })
          const top = docs.slice().sort((a, b) => b.icv - a.icv)[0]
          const pih = top?.hash || GENESIS_PIH
          const icv = sale.icv || (top?.icv || 0) + 1
          const uuid = saleChain?.uuid || invoiceUuid()
          const hash = await chainHash(canonicalInvoice({ ...sale, icv }, business?.taxNumber || ''), pih)
          saleChain = { uuid, hash, pih, icv, at: saleChain?.at || sale.at, status: 'pending-certificate' as const }
          update('sales', saleId, { icv, zatcaChain: saleChain })
          diag('ZATCA', 'chain-backfill', `#${sale.number} icv=${icv}`)
        }
        const notes = sale.creditNotes || []
        const out: NonNullable<typeof sale.creditNotes> = []
        let prevHash = saleChain.hash
        let prevIcv = Number(saleChain.icv) || 0
        for (const c of notes) {
          if (c.hash) {
            out.push(c)
            prevHash = c.hash
            prevIcv = Number(c.icv) || prevIcv
            continue
          }
          // 561: PIH = هاش المستند اللي قبله في السلسلة (فاتورة أو إشعار)
          const pih = c.pih && c.pih !== GENESIS_PIH ? c.pih : prevHash
          const icv = Number(c.icv) || prevIcv + 1
          // eslint-disable-next-line no-await-in-loop
          const hash = await chainHash(`${c.uuid}|${pih}|${c.amount.toFixed(2)}|${sale.number}`, pih)
          out.push({ ...c, pih, icv, hash })
          prevHash = hash
          prevIcv = icv
        }
        if (out.some((c, i) => c.hash !== notes[i]?.hash || c.pih !== notes[i]?.pih)) {
          update('sales', saleId, { creditNotes: out })
          diag('ZATCA', 'credit-note', `#${sale.number} ${out.length} إشعار`)
          // 563: وبعد ما المستندات كلها بقت موجودة، السلسلة تترتب بالزمن وتتحسب من الأول
          rebuildZatcaChain()
        }
      } catch (e) {
        diag('ZATCA', 'credit-note-failed', String((e as Error)?.message || e))
      }
    })()
  }

  const refundSale: Ctx['refundSale'] = (saleId, reason, amount, approvedBy) => {
    // صلاحية الاسترجاع: الحارس في الـstore كمان، مش الزر بس.
    // 335: كاشير معاه اعتماد مدير (PIN) مسموح — والاعتماد بيتسجل على الفاتورة.
    if (!can('refunds') && !approvedBy) return
    const sale = data.sales.find((s) => s.id === saleId)
    if (!sale) return
    const me = data.users.find((u) => u.id === userId)
    const who = me ? `${me.name} (${me.email})` : '—'
    // 459: الاسترجاع بيتراكم — الأساس هو **المتبقي** بعد المرتجعات السابقة، مش
    // إجمالي الفاتورة. قبل كده استرجاع تاني كان بيستبدل `refundedAmount` بدل ما
    // يزوّد عليه، فالفلوس كانت تتبلع بصمت والكاشير يشوف «تم».
    // 461: كل الأرقام من `refunds[]` — مش من حقل مخزّن ممكن يبقى «آخر حركة» بس
    const { refunded: already, remaining } = refundStateOf(sale)
    if (remaining <= 0.005) throw new Error(`الفاتورة #${sale.number} مسترجعة بالكامل — مفيش مبلغ متبقي`)
    const asked = amount === undefined ? remaining : Number(amount)
    // مبلغ غير صالح = مفيش استرجاع: مفيش clamp صامت لفلوس
    if (!Number.isFinite(asked) || asked <= 0) throw new Error('مبلغ الاسترجاع لازم يكون أكبر من صفر')
    if (asked > remaining + 0.005)
      throw new Error(`أقصى مبلغ يمكن استرجاعه ${remaining.toFixed(2)} — المتبقي بعد المرتجعات السابقة`)
    const refundAmount = Math.round(asked * 100) / 100
    const newRefunded = Math.round((already + refundAmount) * 100) / 100
    const fullyRefunded = newRefunded >= sale.total - 0.005
    audit('استرجاع فاتورة', `#${sale.number}`, `${refundAmount.toFixed(2)} — ${reason || 'من غير سبب'}`)
    const trail = {
      refundedBy: approvedBy ? approvedBy + ' (اعتماد مدير)' : who,
      refundedAt: new Date().toISOString(),
      voidReason: reason || sale.voidReason,
      refundReason: reason || ''
    }
    const nextProducts = data.products.map((p) => {
      const line = sale.lines.find((l) => l.productId === p.id)
      if (!line || !p.trackStock) return p
      return { ...p, stock: p.stock + line.qty }
    })
    // 420: المرتجع بيرجّع كمان **مواد الوصفة الخام** — مش الصنف الجاهز بس.
    // الجزء المسترجع بيتحسب بنسبة المبلغ المرتجع من الفاتورة (استرجاع كامل = كل المكونات).
    const backShare = sale.total > 0 ? refundAmount / sale.total : 1
    const refundMoves: Tables['stockMoves'] = []
    const nextItemsRefund = (data.stockItems || []).map((it) => {
      let back = 0
      for (const line of sale.lines) {
        for (const rl of data.recipes.filter(
          (r) => r.ownerType === 'product' && r.ownerId === line.productId && r.stockItemId === it.id
        ))
          back += rl.qty * line.qty
      }
      const qtyBack = Math.round(back * backShare * 1000) / 1000
      if (qtyBack <= 0) return it
      refundMoves.push({
        id: uid('mv'),
        businessId: business?.id || sale.businessId,
        // 524: حركة المرتجع لازم تتحمل فرع الفاتورة — من غيرها رصيد الفرع يفضل ناقص
        branchId: sale.branchId,
        productId: it.id,
        itemId: it.id,
        productName: it.name,
        type: 'refund',
        qty: qtyBack,
        reason: `مرتجع فاتورة #${sale.number}`,
        at: new Date().toISOString(),
        staffName: user?.name,
        refId: sale.id
      })
      // 517: الرصيد بيرجع على **فرع الفاتورة** كمان، مش الإجمالي بس
      const backBranch = sale.branchId
      // 524: الرجوع على فرع الفاتورة دايمًا — مش بس لو الصنف عنده خريطة فروع
      const perBranch = backBranch ? { ...(it.stockByBranch || {}) } : undefined
      if (perBranch && backBranch) {
        perBranch[backBranch] = Math.round((Number(perBranch[backBranch] ?? 0) + qtyBack) * 1000) / 1000
      }
      return {
        ...it,
        qty: Math.round((it.qty + qtyBack) * 1000) / 1000,
        ...(perBranch ? { stockByBranch: perBranch } : {})
      }
    })
    // عكس النقاط: اللي العميل كسبه على الفاتورة دي بيرجع بنسبة المبلغ المسترجع
    const cust = data.customers.find((c) => c.id === sale.customerId)
    const earnRow = (data.pointsTxns || []).find((t) => t.saleId === sale.id && t.kind === 'earn' && t.points > 0)
    const reversePoints =
      cust && earnRow && sale.total > 0 ? Math.min(cust.points, Math.round(earnRow.points * (refundAmount / sale.total))) : 0
    const reverseRow: PointsTxn | null =
      cust && reversePoints > 0
        ? {
            id: uid('pt'),
            businessId: business?.id || sale.businessId,
            customerId: cust.id,
            at: new Date().toISOString(),
            kind: 'reverse',
            points: -reversePoints,
            balanceAfter: Math.max(0, cust.points - reversePoints),
            saleId: sale.id,
            saleNumber: sale.number,
            note: 'عكس نقاط بعد استرجاع',
            staffName: user?.name
          }
        : null
    persist({
      ...data,
      products: nextProducts,
      stockItems: nextItemsRefund,
      stockMoves: [...refundMoves, ...data.stockMoves],
      sales: data.sales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              // 351: الاسترجاع الجزئي مايغيّرش حالة الدفع — الفاتورة تفضل
              // «مدفوعة»/«مدفوعة جزئيًا» والمرتجع ليه حالته الخاصة
              ...trail,
              status: fullyRefunded ? 'refunded' : s.status === 'refunded' ? 'refunded' : s.status,
              refundStatus: fullyRefunded ? 'refunded' : 'partially_refunded',
              refundedAmount: newRefunded,
              refundReason: reason || s.note,
              refunds: [
                ...(s.refunds || []),
                { at: new Date().toISOString(), amount: refundAmount, reason: reason || '', by: trail.refundedBy }
              ],
              // 556: إشعار دائن مستقل — الفاتورة الأصلية تفضل في السلسلة
              creditNotes: [...(s.creditNotes || []), makeCreditNote(s, refundAmount, reason || '', trail.refundedBy)]
            }
          : s
      ),
      customers: data.customers.map((c) =>
        c.id === sale.customerId
          ? {
              ...c,
              totalSpent: Math.max(0, Math.round((c.totalSpent - sale.total) * 100) / 100),
              points: Math.max(0, c.points - reversePoints)
            }
          : c
      ),
      pointsTxns: reverseRow ? [reverseRow, ...(data.pointsTxns || [])] : data.pointsTxns
    })
    fillCreditHashes(saleId)
  }

  const collectRemaining: Ctx['collectRemaining'] = (saleId, method, amount) => {
    const sale = dataRef.current.sales.find((s) => s.id === saleId)
    if (!sale) throw new Error('الفاتورة مش موجودة')
    if (sale.status === 'void') throw new Error('الفاتورة ملغية — مفيش مبلغ للتحصيل')
    const paid = (sale.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
    const remaining = Math.round((Number(sale.total) - paid) * 100) / 100
    if (remaining <= 0.005) throw new Error('الفاتورة محصّلة بالكامل — مفيش متبقي')
    const asked = amount === undefined ? remaining : Number(amount)
    if (!Number.isFinite(asked) || asked <= 0) throw new Error('اكتب مبلغ أكبر من صفر')
    if (asked > remaining + 0.005) throw new Error(`أقصى مبلغ يمكن تحصيله ${remaining.toFixed(2)}`)
    const got = Math.round(asked * 100) / 100
    const after = Math.round((paid + got) * 100) / 100
    const full = after >= Number(sale.total) - 0.005
    const live = dataRef.current
    audit('تحصيل متبقي', '#' + sale.number, `${got.toFixed(2)} · ${method} · متبقي بعدها ${Math.max(0, Math.round((Number(sale.total) - after) * 100) / 100).toFixed(2)}`)
    persist({
      ...live,
      sales: live.sales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              // 460: دفعة **جديدة** — الدفعات القديمة ماتتلمسش
              payments: [...(s.payments || []), { method: method as Sale['payments'][number]['method'], amount: got }],
              status: full ? 'paid' : s.status,
              refundStatus: s.refundStatus
            }
          : s
      )
    })
    return got
  }

  const voidSale: Ctx['voidSale'] = (saleId, reason, approvedBy) => {
    if (!can('refunds') && !approvedBy) return
    const sale = data.sales.find((s) => s.id === saleId)
    if (!sale) return
    const me = data.users.find((u) => u.id === userId)
    const who = me ? `${me.name} (${me.email})` : '—'
    audit('إلغاء فاتورة', `#${sale.number}`, reason || 'من غير سبب')
    // 420: الإلغاء كمان بيرجّع مواد الوصفة — نفس منطق الاسترجاع الكامل
    const voidMoves: Tables['stockMoves'] = []
    const voidItems = (data.stockItems || []).map((it) => {
      let back = 0
      for (const line of sale.lines) {
        for (const rl of data.recipes.filter(
          (r) => r.ownerType === 'product' && r.ownerId === line.productId && r.stockItemId === it.id
        ))
          back += rl.qty * line.qty
      }
      const qtyBack = Math.round(back * 1000) / 1000
      if (qtyBack <= 0) return it
      voidMoves.push({
        id: uid('mv'),
        businessId: business?.id || sale.businessId,
        // 524: نفس قاعدة المرتجع — الفرع اللي فيه الفاتورة
        branchId: sale.branchId,
        productId: it.id,
        itemId: it.id,
        productName: it.name,
        type: 'refund',
        qty: qtyBack,
        reason: `إلغاء فاتورة #${sale.number}`,
        at: new Date().toISOString(),
        staffName: user?.name,
        refId: sale.id
      })
      // 517: الرصيد بيرجع على **فرع الفاتورة** كمان، مش الإجمالي بس
      const backBranch = sale.branchId
      // 524: الرجوع على فرع الفاتورة دايمًا — مش بس لو الصنف عنده خريطة فروع
      const perBranch = backBranch ? { ...(it.stockByBranch || {}) } : undefined
      if (perBranch && backBranch) {
        perBranch[backBranch] = Math.round((Number(perBranch[backBranch] ?? 0) + qtyBack) * 1000) / 1000
      }
      return {
        ...it,
        qty: Math.round((it.qty + qtyBack) * 1000) / 1000,
        ...(perBranch ? { stockByBranch: perBranch } : {})
      }
    })
    persist({
      ...data,
      products: data.products.map((p) => {
        const line = sale.lines.find((l) => l.productId === p.id)
        return line && p.trackStock ? { ...p, stock: p.stock + line.qty } : p
      }),
      stockItems: voidItems,
      stockMoves: [...voidMoves, ...data.stockMoves],
      sales: data.sales.map((s) =>
        s.id === saleId
          ? {
              ...s,
              status: 'void',
              refundedAmount: 0,
              voidReason: reason || '',
              voidedBy: who,
              voidedAt: new Date().toISOString(),
              // 556: إلغاء الفاتورة = إشعار دائن بكامل المبلغ — مش شيلها من السلسلة
              creditNotes: [...(s.creditNotes || []), makeCreditNote(s, s.total, reason || 'إلغاء فاتورة', who)]
            }
          : s
      )
    })
    fillCreditHashes(saleId)
  }

  const resumeHeld: Ctx['resumeHeld'] = (saleId) => {
    // callers read the held sale themselves; this removes it after resuming
    persist({ ...data, sales: data.sales.filter((s) => s.id !== saleId) })
  }
  const deleteHeld = resumeHeld

  // ---- shifts ----
  const currentShift = () => {
    if (!user) return null
    const live = dataRef.current
    // 476: الدرج بيتقفل على الفرع المختار في الهيدر. قبل كده «ورديتي» كانت
    // بترجع وردية فرع تاني، والكارت يعرضها وتقفيلها يكتب الكاش المعدود على
    // درج الفرع الغلط.
    const sameBranch = (s: { branchId?: string }) => !branch?.id || !s.branchId || s.branchId === branch.id
    const own = live.shifts.find((s) => s.businessId === business?.id && s.staffId === user.id && s.status === 'open' && sameBranch(s))
    if (own) return own
    // a drawer already open on this branch is the drawer the cashier sells into,
    // even when a colleague opened it
    return (
      live.shifts.find(
        (s) => s.businessId === business?.id && s.status === 'open' && sameBranch(s)
      ) || null
    )
  }

  const openShift: Ctx['openShift'] = (openingCash, note) => {
    if (!business || !user) return
    // 472: وردية واحدة لكل (فرع + جهاز) — الدرج واحد، ووريتين مفتوحتين على نفس
    // الدرج بتخلّي «المتوقع» ناقص والفرق النقدي بلا معنى.
    {
      const brId = branch?.id
      const mine = (dataRef.current.shifts || []).filter(
        (x) => x.businessId === business.id && x.status === 'open' && (x.branchId || '') === (brId || '')
      )
      const other = mine.find((x) => x.staffId !== user.id)
      if (mine.length) {
        throw new Error(
          other
            ? `فيه وردية مفتوحة على الفرع ده باسم ${other.staffName} — لازم تتقفل الأول (كلّم المدير لو مش بتاعتك)`
            : 'فيه وردية مفتوحة على الفرع ده — اقفلها الأول قبل ما تفتح واحدة جديدة'
        )
      }
    }
    // 468: نقدية البداية جزء من العهدة — قيمة مش صالحة = مفيش فتح وردية
    if (!Number.isFinite(Number(openingCash)) || Number(openingCash) < 0) return
    const shift: Tables['shifts'][number] = {
      id: uid('shift'),
      businessId: business.id,
      branchId: branch?.id,
      staffId: user.id,
      staffName: user.name,
      openedAt: new Date().toISOString(),
      openedBy: user.id,
      openedByName: user.name,
      deviceId: (() => {
        try {
          return localStorage.getItem('mkp-device-id') || ''
        } catch {
          return ''
        }
      })(),
      openingCash,
      note,
      status: 'open'
    }
    audit('فتح وردية', shift.id, `نقدية بداية ${openingCash}`)
    persist({ ...data, shifts: [shift, ...data.shifts] })
  }

  const closeShift: Ctx['closeShift'] = (closingCash, note) => {
    // 502: التقفيل من غير عدد كاش حقيقي ممنوع — الفرق بالسالب كان بيطلع رقم
    // مضلّل في تقرير الوردية
    if (!Number.isFinite(Number(closingCash))) throw new Error('اكتب عدد الكاش المعدود قبل تقفيل الوردية')
    const shift = currentShift()
    if (!shift) return
    // 476: حارس أخير — ممنوع تقفيل وردية فرع مش اللي في الهيدر
    if (branch?.id && shift.branchId && shift.branchId !== branch.id) {
      throw new Error('الوردية دي على فرع تاني — غيّر الفرع من الهيدر الأول قبل ما تقفلها')
    }
    // 470: الكاشير يقفل ورديته هو بس — وردية حد تاني مش بتتقفل من حسابه
    const owner = user?.isPlatformOwner || user?.role === 'owner' || user?.role === 'manager'
    if (shift.staffId && user && shift.staffId !== user.id && !owner) throw new Error('الوردية دي مفتوحة على اسم موظف تاني — ماليهاش تقفيل من حسابك')
    // 362: نفس دالة المتوقع اللي الديالوج بيعرضها — ممنوع رقمين مختلفين لنفس الوردية
    const expected = expectedCashOf(shift, data.sales)
    const now = new Date().toISOString()
    const diff = Math.round((closingCash - expected) * 100) / 100
    const closedShift = {
      ...shift,
      closedAt: now,
      closedBy: user?.id,
      closedByName: user?.name,
      closingCash,
      expectedCash: Math.round(expected * 100) / 100,
      difference: diff,
      note: note || shift.note,
      status: 'closed' as const
    }
    // 8أ: تقفيل الوردية بيقدّم تقرير تلقائي في التسلسل الإداري (لقطة أرقام وقت التقديم)
    const chain = user ? approverChain(user.id, data.users) : []
    // السلسلة لازم تنتهي عند المالك دايمًا: مفيش مدير = الخطوة المالك نفسه
    const ownerId = data.users.find((u) => u.role === 'owner' && u.active && u.businessIds.includes(shift.businessId))?.id
    const report = {
      id: uid('rep'),
      businessId: shift.businessId,
      branchId: shift.branchId || branch?.id || '',
      kind: 'shift-close' as const,
      periodFrom: shift.openedAt,
      periodTo: now,
      shiftId: shift.id,
      submittedBy: user?.id || shift.staffId,
      submittedAt: now,
      totals: totalsOfShift(closedShift, data.sales),
      status: 'pending' as const,
      step: chain[0] || ownerId,
      trail: [{ userId: user?.id || shift.staffId, at: now, action: 'submit' as const, note: note || undefined }],
      updatedAt: now
    }
    persist({
      ...data,
      shifts: data.shifts.map((s) => (s.id === shift.id ? closedShift : s)),
      reports: [...(data.reports || []), report]
    })
    audit(
      'تقديم تقرير وردية',
      report.id,
      chain.length ? `مستني اعتماد ${data.users.find((u) => u.id === chain[0])?.name || chain[0]}` : 'مفيش سلسلة — مستني مالك النشاط'
    )
    audit('تقفيل وردية', shift.id, `متوقع ${expected} · معدود ${closingCash} · فرق ${Math.round((closingCash - expected) * 100) / 100}`)
  }

  // ---- inventory ----
  const adjustStock: Ctx['adjustStock'] = (productId, type, qty, reason) => {
    const p = data.products.find((x) => x.id === productId)
    if (!p || !business || !user) return
    const delta = type === 'adjust' ? qty - p.stock : type === 'in' ? qty : -qty
    persist({
      ...data,
      products: data.products.map((x) =>
        x.id === productId
          ? {
              ...x,
              stock: Math.max(0, x.stock + delta),
              // الرصيد بيتحرك على فرع الحركة، والإجمالي القديم بيتحدّث معاه
              branchStock: withBranchDelta(seedMap(x.branchStock, x.stock, branch?.id, null, data.branches.find((b) => b.businessId === x.businessId)?.id), branch?.id || '', delta),
              trackStock: true
            }
          : x
      ),
      stockMoves: [
        {
          id: uid('mv'),
          businessId: business.id,
          productId,
          productName: p.name,
          type,
          qty: delta,
          reason,
          at: new Date().toISOString(),
          staffName: user.name
        },
        ...data.stockMoves
      ]
    })
  }

  const transferStock: Ctx['transferStock'] = ({ fromBranchId, toBranchId, lines }) => {
    if (!business || !user) return { ok: false, error: 'no-business' }
    if (fromBranchId === toBranchId) return { ok: false, error: 'same-branch' }
    const clean = lines.filter((l) => l.productId && l.qty > 0)
    if (!clean.length) return { ok: false, error: 'no-lines' }
    // the source must actually hold the quantity before anything moves
    for (const l of clean) {
      const p = data.products.find((x) => x.id === l.productId)
      if (!p) return { ok: false, error: 'missing-item' }
      const have = p.branchStock?.[fromBranchId] ?? p.stock
      if (have + 0.0001 < l.qty) return { ok: false, error: `short:${p.name}` }
    }
    const transferId = uid('tr')
    const at = new Date().toISOString()
    const products = data.products.map((p) => {
      const line = clean.find((l) => l.productId === p.id)
      if (!line) return p
      const bs = { ...(p.branchStock || {}) }
      const have = bs[fromBranchId] ?? p.stock
      bs[fromBranchId] = Math.max(0, have - line.qty)
      bs[toBranchId] = Math.round(((bs[toBranchId] ?? 0) + line.qty) * 1000) / 1000
      return { ...p, branchStock: bs, trackStock: true }
    })
    const moves = clean.flatMap((l) => {
      const p = data.products.find((x) => x.id === l.productId)!
      return [
        {
          id: uid('mv'),
          businessId: business.id,
          branchId: fromBranchId,
          fromBranchId,
          toBranchId,
          productId: p.id,
          productName: p.name,
          type: 'transfer' as const,
          qty: -l.qty,
          reason: 'transfer',
          at,
          staffName: user.name,
          refId: transferId
        },
        {
          id: uid('mv'),
          businessId: business.id,
          branchId: toBranchId,
          fromBranchId,
          toBranchId,
          productId: p.id,
          productName: p.name,
          type: 'transfer' as const,
          qty: l.qty,
          reason: 'transfer',
          at,
          staffName: user.name,
          refId: transferId
        }
      ]
    })
    // 322: التحويل بيعمل قيدين — بين الفروع في الاتجاهين، فمفيش فرع بياخد
    // أو يخسر مخزون في الدفاتر من غير طرف مقابل
    const transferValue =
      Math.round(
        clean.reduce((a, l) => {
          const p = data.products.find((x) => x.id === l.productId)
          return a + l.qty * (Number(p?.cost) || 0)
        }, 0) * 100
      ) / 100
    const entries =
      transferValue > 0
        ? [
            {
              id: uid('man'),
              businessId: business.id,
              branchId: fromBranchId,
              at,
              desc: `تحويل مخزون لفرع تاني (#${transferId.slice(-4)})`,
              ref: transferId,
              lines: [
                { code: '1250', debit: transferValue, credit: 0 },
                { code: '1200', debit: 0, credit: transferValue }
              ],
              createdAt: at
            },
            {
              id: uid('man'),
              businessId: business.id,
              branchId: toBranchId,
              at,
              desc: `تحويل مخزون من فرع تاني (#${transferId.slice(-4)})`,
              ref: transferId,
              lines: [
                { code: '1200', debit: transferValue, credit: 0 },
                { code: '1250', debit: 0, credit: transferValue }
              ],
              createdAt: at
            }
          ]
        : []
    persist({
      ...data,
      products,
      stockMoves: [...moves, ...data.stockMoves],
      manualEntries: [...entries, ...(data.manualEntries || [])]
    })
    return { ok: true }
  }

  const wasteStock: Ctx['wasteStock'] = ({ kind, id, qty, reason }) => {
    if (!business || !user || !(qty > 0)) return
    const at = new Date().toISOString()
    if (kind === 'product') {
      const p = data.products.find((x) => x.id === id)
      if (!p) return
      persist({
        ...data,
        products: data.products.map((x) =>
          x.id === id
            ? {
                ...x,
                stock: Math.max(0, x.stock - qty),
                branchStock: withBranchDelta(seedMap(x.branchStock, x.stock, branch?.id, null, data.branches.find((b) => b.businessId === x.businessId)?.id), branch?.id || '', -qty),
                trackStock: true
              }
            : x
        ),
        stockMoves: [
          {
            id: uid('mv'),
            businessId: business.id,
            branchId: branch?.id,
            productId: p.id,
            productName: p.name,
            type: 'waste' as const,
            qty: -qty,
            cost: Math.round(qty * (p.cost || 0) * 100) / 100,
            reason,
            at,
            staffName: user.name
          },
          ...data.stockMoves
        ]
      })
      return
    }
    const item = (data.stockItems || []).find((x) => x.id === id)
    if (!item) return
    persist({
      ...data,
      stockItems: (data.stockItems || []).map((x) =>
        x.id === id
          ? {
              ...x,
              qty: Math.max(0, x.qty - qty),
              stockByBranch: withBranchDelta(seedMap(x.stockByBranch, x.qty, branch?.id, x.branchId, data.branches.find((b) => b.businessId === x.businessId)?.id), branch?.id || x.branchId || '', -qty)
            }
          : x
      ),
      stockMoves: [
        {
          id: uid('mv'),
          businessId: business.id,
          branchId: branch?.id,
          productId: item.id,
          itemId: item.id,
          productName: item.name,
          type: 'waste' as const,
          qty: -qty,
          cost: Math.round(qty * (item.cost || 0) * 100) / 100,
          reason,
          at,
          staffName: user.name
        },
        ...data.stockMoves
      ]
    })
  }

  /**
   * P0-1 (مراجعة مينا): الجرد كان بينادي `adjustStock` اللي بتدوّر على **صنف** في
   * جدول المنتجات، واللي مبعوت هو id مادة خام ⇒ مفيش حاجة بتتعدل ومفيش رسالة.
   * الدالة دي بتعدّل رصيد المادة نفسها (`stockItems`) وتسجّل حركة «جرد» بالفرق.
   */
  const adjustStockItem: Ctx['adjustStockItem'] = (itemId, newQty, reason) => {
    if (!business || !user) return { ok: false }
    const item = (data.stockItems || []).find((x) => x.id === itemId)
    if (!item) return { ok: false }
    const target = Math.max(0, Math.round(newQty * 1000) / 1000)
    const delta = Math.round((target - item.qty) * 1000) / 1000
    if (!delta) return { ok: true, delta: 0 }
    persist({
      ...data,
      stockItems: (data.stockItems || []).map((x) =>
        x.id === itemId
          ? {
              ...x,
              qty: target,
              stockByBranch: withBranchDelta(
                seedMap(x.stockByBranch, x.qty, branch?.id, x.branchId, data.branches.find((b) => b.businessId === x.businessId)?.id),
                branch?.id || x.branchId || '',
                delta
              )
            }
          : x
      ),
      stockMoves: [
        {
          id: uid('mv'),
          businessId: business.id,
          branchId: branch?.id,
          productId: item.id,
          itemId: item.id,
          productName: item.name,
          type: 'adjust' as const,
          qty: delta,
          cost: Math.round(delta * (item.cost || 0) * 100) / 100,
          reason: reason || 'جرد',
          at: new Date().toISOString(),
          staffName: user.name
        },
        ...data.stockMoves
      ]
    })
    return { ok: true, delta }
  }

  const receivePO: Ctx['receivePO'] = (poId) => {
    const po = data.purchaseOrders.find((p) => p.id === poId)
    if (!po) return
    if (po.status === 'received') return
    // الاستلام بيروح لرصيد الفرع اللي الشاشة بتقرا منه، مش للرقم القديم
    const atBranch = (po as { branchId?: string }).branchId || branch?.id || ''
    const at = new Date().toISOString()
    const reason = `أمر شراء #${po.number}`
    const mainBranchId = data.branches.find((b) => b.businessId === po.businessId && b.active !== false)?.id
    const net = Math.round(po.lines.reduce((a, l) => a + l.qty * (Number(l.cost) || 0), 0) * 100) / 100
    const itemIds = new Set((data.stockItems || []).map((i) => i.id))
    const productLines = po.lines.filter((l) => !itemIds.has(l.productId))
    const itemLines = po.lines.filter((l) => itemIds.has(l.productId))
    persist({
      ...data,
      purchaseOrders: data.purchaseOrders.map((p) => (p.id === poId ? { ...p, status: 'received' } : p)),
      products: data.products.map((p) => {
        const line = productLines.find((l) => l.productId === p.id)
        return line
          ? {
              ...p,
              stock: p.stock + line.qty,
              branchStock: atBranch ? withBranchDelta(seedMap(p.branchStock, p.stock, atBranch, null, mainBranchId), atBranch, line.qty) : p.branchStock,
              trackStock: true
            }
          : p
      }),
      stockItems: (data.stockItems || []).map((i) => {
        const line = itemLines.find((l) => l.productId === i.id)
        return line
          ? {
              ...i,
              qty: i.qty + line.qty,
              // 421: استلام مواد خام بيحدّث متوسط التكلفة المرجّح (مش الرقم القديم)
              cost:
                i.qty + line.qty > 0 && Number(line.cost) > 0
                  ? Math.round(((i.qty * (Number(i.cost) || 0) + line.qty * Number(line.cost)) / (i.qty + line.qty)) * 1000) /
                    1000
                  : i.cost,
              stockByBranch: atBranch
                ? withBranchDelta(seedMap(i.stockByBranch, i.qty, atBranch, i.branchId, mainBranchId), atBranch, line.qty)
                : i.stockByBranch
            }
          : i
      }),
      // مفيش حركة مخزون من غير قيد: الاستلام بيعمل فاتورة شراء على الحساب
      // (مدين 1200 المخزون / دائن 2020 ذمم الموردين) فالمخزون مش بيرفع حقوق الملكية
      purchaseInvoices: [
        {
          id: uid('pinv'),
          businessId: po.businessId,
          branchId: atBranch || undefined,
          at,
          supplierName: po.supplierName || 'مورد',
          number: String(po.number),
          net,
          taxRate: 0,
          tax: 0,
          total: net,
          debitCode: '1200',
          paidBy: 'account' as const,
          note: `أمر شراء #${po.number}`,
          createdAt: at
        },
        ...(data.purchaseInvoices || [])
      ],
      stockMoves: [
        ...po.lines.map((l) => ({
          id: uid('mv'),
          businessId: po.businessId,
          branchId: atBranch || undefined,
          productId: l.productId,
          ...(itemIds.has(l.productId) ? { itemId: l.productId } : {}),
          productName: l.name,
          type: 'receive' as const,
          qty: l.qty,
          reason,
          at,
          staffName: user?.name,
          refId: po.id
        })),
        ...data.stockMoves
      ]
    })
  }

  // ---- memberships ----
  const checkInMember: Ctx['checkInMember'] = (memberId) => {
    const member = data.members.find((m) => m.id === memberId)
    if (!member) return { ok: false, error: 'العضو غير موجود' }
    if (member.status === 'frozen') return { ok: false, error: 'العضوية موقوفة' }
    if (new Date(member.endDate) < new Date(dateKey())) return { ok: false, error: 'العضوية منتهية' }
    const plan = data.plans.find((p) => p.id === member.planId)
    if (plan?.quotaPerDay) {
      const today = dateKey()
      const used = data.checkIns.filter((c) => c.memberId === memberId && dateKey(c.at) === today).length
      if (used >= plan.quotaPerDay) {
        // محاولة مرفوضة بتتسجل — عشان تبان في سجل العمليات مش تختفي في توست
        audit('رفض حضور — حصة اليوم خلصت', `${member.name} (${used}/${plan.quotaPerDay})`)
        return { ok: false, error: `حد اليوم خلص — العضو استخدم حصته النهاردة (${used}/${plan.quotaPerDay} · ${plan.quotaLabel || ''})` }
      }
    }
    insert('checkIns', { id: uid('ci'), businessId: member.businessId, memberId, memberName: member.name, at: new Date().toISOString() })
    return { ok: true }
  }

  // ---- sessions ----
  const startSession: Ctx['startSession'] = (deviceId, customerName) => {
    const device = data.devices.find((d) => d.id === deviceId)
    if (!device || !business) return
    const guest = (customerName || '').trim() || undefined
    const session: Tables['sessions'][number] = {
      id: uid('ss'),
      businessId: business.id,
      // الفرع بيتسجل مع الجلسة: الأرقام بعد كده بتتحسب على فرعها
      branchId: device.branchId || branch?.id,
      deviceId,
      deviceName: device.name,
      customerName: guest,
      startedAt: new Date().toISOString(),
      hourlyRate: device.hourlyRate,
      status: 'running'
    }
    persist({
      ...data,
      sessions: [session, ...data.sessions],
      devices: data.devices.map((d) => (d.id === deviceId ? { ...d, status: 'busy', sessionId: session.id } : d))
    })
  }

  const endSession: Ctx['endSession'] = (sessionId) => {
    const session = data.sessions.find((s) => s.id === sessionId)
    if (!session || !business || !user) return null
    const minutes = Math.max(1, Math.round((Date.now() - new Date(session.startedAt).getTime()) / 60000))
    const total = Math.round((minutes / 60) * session.hourlyRate * 100) / 100
    const sale: Sale = {
      id: uid('sale'),
      businessId: business.id,
      branchId: branch?.id,
      number: nextSaleNumber(branch?.id),
      at: new Date().toISOString(),
      lines: [
        {
          id: uid('ln'),
          productId: session.deviceId,
          name: `جلسة ${session.deviceName} — ${minutes} دقيقة`,
          price: total,
          cost: 0,
          qty: 1,
          mods: []
        }
      ],
      subtotal: total,
      discount: 0,
      discountType: 'none',
      discountValue: 0,
      tax: 0,
      tip: 0,
      total,
      orderType: 'dine-in',
      payments: [{ method: 'cash', amount: total }],
      staffId: user.id,
      staffName: user.name,
      status: 'paid',
      refundedAmount: 0,
      source: 'pos',
      synced: online,
      createdAt: new Date().toISOString()
    }
    persist({
      ...data,
      sales: [sale, ...data.sales],
      sessions: data.sessions.map((s) =>
        s.id === sessionId ? { ...s, endedAt: sale.at, total, saleId: sale.id, status: 'closed' } : s
      ),
      devices: data.devices.map((d) => (d.sessionId === sessionId ? { ...d, status: 'free', sessionId: undefined } : d))
    })
    return sale
  }

  // ---- appointments ----
  const bookAppointment: Ctx['bookAppointment'] = (input) => {
    const br = data.branches.find((b) => b.id === input.branchId)
    if (!br) return { ok: false, error: 'الفرع غير موجود' }
    if (!input.serviceIds.length) return { ok: false, error: 'اختر خدمة واحدة على الأقل' }
    const duration = servicesDuration(data.products, input.serviceIds)
    const free = isSlotFree({
      branch: br,
      date: input.date,
      start: input.start,
      durationMin: duration,
      appointments: data.appointments,
      staffId: input.staffId,
      chairNo: input.chairNo
    })
    if (!free) return { ok: false, error: 'الميعاد غير متاح — تعارض في الكرسي أو الموظف أو خارج مواعيد العمل' }
    const staff = data.users.find((u) => u.id === input.staffId)
    const appt: Appointment = {
      id: uid('ap'),
      businessId: br.businessId,
      branchId: br.id,
      serviceIds: input.serviceIds,
      serviceNames: input.serviceIds
        .map((id) => data.products.find((p) => p.id === id)?.name || '')
        .filter(Boolean)
        .join(' + '),
      staffId: input.staffId,
      staffName: staff?.name || '',
      chairNo: input.chairNo,
      customerId: input.customerId,
      customerName: input.customerName,
      phone: input.phone,
      date: input.date,
      start: input.start,
      end: minutesToHHMM(hhmmToMinutes(input.start) + duration),
      durationMin: duration,
      status: 'booked',
      price: servicesPrice(data.products, input.serviceIds),
      source: input.source || 'pos',
      note: input.note,
      createdAt: new Date().toISOString()
    }
    insert('appointments', appt)
    return { ok: true, appointment: appt }
  }

  const reload = async () => {
    const stored = await kvGet<Tables>(DATA_KEY)
    const base = (await demoSeed()) || emptySeed()
    if (stored && stored.businesses?.length) setData(mergeStored(stored, base))
    const ops = await outboxList()
    setPendingCount(ops.length)
  }

  const resetDemo = async () => {
    const seed = (await demoSeed()) || emptySeed()
    persist(seed)
    setBusinessId(seed.businesses[0].id)
    setBranchId(seed.branches[0].id)
    localStorage.setItem(BIZ_KEY, seed.businesses[0].id)
    saveBranchId(seed.branches[0].id)
  }

  // ---- alerts ----
  const alerts = useMemo(() => {
    if (!business) return []
    const out: { id: string; kind: string; title: string; body: string; at: string }[] = []
    const tomorrow = dateKey(addDays(new Date(), 1))
    const bdays = data.customers.filter((c) => c.businessId === business.id && c.birthday && c.birthday.slice(5) === tomorrow.slice(5))
    if (bdays.length)
      out.push({
        id: 'birthday',
        kind: 'birthday',
        title: `عندك ${bdays.length} عميل عيد ميلادهم بكرة`,
        body: bdays.map((c) => c.name).join('، '),
        at: new Date().toISOString()
      })
    const expiring = data.members.filter(
      (m) => m.businessId === business.id && m.status === 'active' && new Date(m.endDate) <= addDays(new Date(), 7)
    )
    if (expiring.length)
      out.push({
        id: 'expiry',
        kind: 'expiry',
        title: `${expiring.length} اشتراك قرب ينتهي`,
        body: expiring.map((m) => `${m.name} (${m.endDate})`).join('، '),
        at: new Date().toISOString()
      })
    const low = data.products.filter((p) => p.businessId === business.id && p.trackStock && p.stock <= p.lowStock)
    if (low.length)
      out.push({
        id: 'lowstock',
        kind: 'lowstock',
        title: `${low.length} صنف وصل للحد الأدنى`,
        body: low.map((p) => `${p.name} (${p.stock})`).join('، '),
        at: new Date().toISOString()
      })
    return out
  }, [data, business])

  const value: Ctx = {
    ready,
    data,
    user,
    business,
    branch,
    businesses,
    branches,
    login,
    logout,
    switchBusiness,
    createBusiness,
    createBusinessOwner,
    registerBusiness,
    onlineToSale,
    setBusinessModules,
    setBusinessPlan,
    updatePlatform,
    setSubscription,
    savePreset,
    deletePreset,
    setTheme,
    setLocale,
    setBusinessLocales,
    setBusinessLimits,
    persistMany,
    setBusinessFlags,
    setPlatformLocales,
    setBusinessActive,
    approveAndPublish,
    deleteBusinessAccount,
    approveAllPending,
    switchBranch,
    can,
    myBranchIds,
    rows,
    insert,
    bulkUpdate,
    collectRemaining,
    update,
    remove,
    checkout,
    refundSale,
    changeOwnPassword,
    voidSale,
    setStaffPin,
    hasStaffPin,
    checkManager,
    checkManagerWho,
    resumeHeld,
    deleteHeld,
    nextSaleNumber,
    claimSaleNumber,
    releaseSaleNumber,
    currentBlock: readBlock,
    reloadFromCloud,
    booting,
    cloudEmpty,
    storageWarn,
    confirmSaved,
    openShift,
    closeShift,
    currentShift,
    adjustStock,
    adjustStockItem,
    wasteStock,
    transferStock,
    receivePO,
    checkInMember,
    startSession,
    endSession,
    bookAppointment,
    online,
    pendingCount,
    flushOutbox,
    demoNotice,
    ackDemoNotice: () => {
      if (typeof window !== 'undefined') sessionStorage.setItem('mkp-demo-ack', '1')
      setDemoNotice(false)
    },
    resetDemo,
    reload,
    cloud,
    setCloud,
    cloudSignIn,
    cloudSignUp,
    cloudSignOut,
    restoreFromCloud,
    loginWithPin,
    importCloudAccount,
    cloudSync: () => runSync(false),
  forceUpload: async () => {
    // the menu lives on this device but never reached the cloud: send it again
    resetSnapshots()
    return runSync(false)
  },
    cloudJoin,
    alerts
  }

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export function useApp(): Ctx {
  const ctx = useContext(AppCtx)
  if (!ctx) throw new Error('useApp outside provider')
  return ctx
}
