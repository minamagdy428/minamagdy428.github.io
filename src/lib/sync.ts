/**
 * Cloud sync (Supabase REST + Auth, free tier).
 *
 * Model: local-first. IndexedDB stays the source of truth on the device; this
 * layer mirrors every row to `sync_rows` in Supabase and pulls other devices'
 * changes. Rows are scoped by `cloud_key` (the business account number, e.g.
 * MK-1001) and guarded by RLS through `sync_members`.
 *
 * No SDK: plain fetch, so the static bundle stays small.
 */
import { NO_COMPARE_FIELD, firstDiff, sameValue, stableStr } from '@/lib/stable'
import type { AuditRow, Tables } from './types'
import { ENTITY_PERM } from './entity-perms'
import { keepRow } from './access'

/**
 * نطاق فروع الجهاز: قائمة IDs أو 'all'. undefined = مفيش فلترة (سلوك ما قبل النطاقات).
 * الفلترة بتتم على **الصفوف اللي بتنزل** وعلى **الصفوف اللي بتطلع** كمان.
 */
export type BranchScope = string[] | 'all' | undefined


const CFG_KEY = 'mkp-cloud-cfg'
const SESSION_KEY = 'mkp-cloud-session'
const STATE_KEY = 'mkp-sync-state'
const SNAP_KEY = 'mkp-sync-snap'
const DEVICE_KEY = 'mkp-device-id'

export type CloudCfg = { url: string; key: string }
export type CloudSession = {
  access_token: string
  refresh_token: string
  expires_at: number
  user_id: string
  email: string
}
export type SyncState = {
  lastPull: string
  lastPush: string
  cloudKey: string
  lastMoney?: string
  /** 510: مؤشر السحب = rev من السيرفر (مش وقت جهاز) */
  lastRev?: number
  /** 546: مؤشر سحب سجل التدقيق — منفصل عشان حجمه مايبطّأش باقي السحب */
  lastAuditRev?: number
}
export type SyncStatus = 'off' | 'signed-out' | 'idle' | 'syncing' | 'ok' | 'pending' | 'error'

/** Entities mirrored to the cloud (every table whose rows carry businessId, plus businesses). */
/**
 * 537: `auditLog` رجع للمزامنة، بس **بالفرق وسقف 50 صف في الدورة**. سجل التدقيق
 * دليل «مين عمل إيه» ولازم يعيش في السحابة (جهاز يضيع = السجل يضيع)، لكن
 * رفعه كامل كل دورة كان 9,898 صف من 10,037 = timeout دايم. القديم بيترفع على
 * دفعات على مدى دورات، والجديد بيطلع في أول دورة.
 */
export const ENTITIES = [
  'businesses',
  'branches',
  'users',
  'categories',
  'products',
  'modifierGroups',
  'combos',
  'customers',
  'suppliers',
  'expenses',
  'sales',
  'paymentAccounts',
  'paymentTxns',
  'auditLog',
  'shifts',
  'reports',
  'stockMoves',
  'purchaseOrders',
  'tables',
  'tableSections',
  'brands',
  'reservations',
  'waitlist',
  'appointments',
  'plans',
  'members',
  'checkIns',
  'devices',
  'sessions',
  'coupons',
  'alerts',
  'rolePresets',
  'priceLists',
  'wholesaleOrders',
  'workShifts',
  'attendance',
  'advances',
  'payroll',
  'stockItems',
  'stockCategories',
  'recipes'
]

/** 502: الكيانات اللي بتتزامن فعلًا — أي جدول برّه القايمة (زي diagnostics) مش «صف معلّق» */
const SYNC_ENTITY_SET: Set<string> = new Set<string>(ENTITIES)

type Entity = (typeof ENTITIES)[number]

const envUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
const envKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()

/**
 * 401: جهاز نضيف (تخزين ممسوح) كان مالوش أي إعداد سحابة، فالدخول كان بيقول
 * «الإيميل ده مش مسجل» بدل ما يسأل السيرفر. المفتاح العام (publishable/anon)
 * مصمم يتشحن في العميل ومحمي بـRLS — ومفتاح الإدارة (service_role) **ممنوع**
 * يتواجد هنا. أي إعداد محفوظ على الجهاز بيكسب على الافتراضي ده.
 */
const DEFAULT_CLOUD: CloudCfg = {
  url: 'https://zvtpnnigyqcruayeujuz.supabase.co',
  key: 'sb_publishable_F9SR8ccgR2Nh0UKBw2JlYQ_30yjii67'
}

function defaultCloud(): CloudCfg | null {
  if (envUrl && envKey) return { url: envUrl.replace(/\/+$/, ''), key: envKey }
  return DEFAULT_CLOUD
}

export function getCloudCfg(): CloudCfg | null {
  if (typeof window === 'undefined') return defaultCloud()
  try {
    const raw = localStorage.getItem(CFG_KEY)
    if (raw) {
      const c = JSON.parse(raw) as CloudCfg
      if (c.url && c.key) return { url: c.url.replace(/\/+$/, ''), key: c.key }
    }
  } catch {
    /* ignore */
  }
  return defaultCloud()
}

export function setCloudCfg(cfg: CloudCfg | null) {
  if (typeof window === 'undefined') return
  if (!cfg || !cfg.url || !cfg.key) localStorage.removeItem(CFG_KEY)
  else localStorage.setItem(CFG_KEY, JSON.stringify({ url: cfg.url.replace(/\/+$/, ''), key: cfg.key }))
}

export function getSession(): CloudSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as CloudSession) : null
  } catch {
    return null
  }
}

export function saveSession(s: CloudSession | null) {
  if (typeof window === 'undefined') return
  if (!s) localStorage.removeItem(SESSION_KEY)
  else localStorage.setItem(SESSION_KEY, JSON.stringify(s))
}

export function getState(): SyncState {
  if (typeof window === 'undefined') return { lastPull: '', lastPush: '', cloudKey: '' }
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (raw) return JSON.parse(raw) as SyncState
  } catch {
    /* ignore */
  }
  return { lastPull: '', lastPush: '', cloudKey: '' }
}

/**
 * 554 (P0): **الكتابة على التخزين ممنوع توقف المزامنة.** الجهاز وصل 4,978KB من
 * 5,000 فـ`setItem` رماها `QuotaExceededError`، والدورة كلها فشلت (`ok:false`,
 * `pushed:0`) — يعني الجهاز وقف يستقبل ويبعت خالص.
 * `safeSet` بتحاول، ولو المساحة خلصت بتفضّي أكبر مفتاح (لقطة السحابة) وتعيد
 * المحاولة، وترجّع false بدل ما ترمي — والذاكرة تفضل فيها النسخة الصح.
 */
export function safeSet(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    // المساحة خلصت: نشيل أكبر مفتاح مش حرج (لقطة السحابة) ونجرّب تاني
    try {
      if (key !== REMOTE_KEY) localStorage.removeItem(REMOTE_KEY)
      localStorage.setItem(key, value)
      return true
    } catch {
      try {
        // محاولة أخيرة: نصفّر اللقطة (بترجع تتكوّن من السحب الجاي)
        localStorage.removeItem(SNAP_KEY)
        localStorage.setItem(key, value)
        return true
      } catch {
        if (typeof console !== 'undefined') console.warn('sync: storage full, write skipped', key)
        return false
      }
    }
  }
}

function setState(s: SyncState) {
  if (typeof window === 'undefined') return
  safeSet(STATE_KEY, JSON.stringify(s))
}

function getSnap(): Record<string, Record<string, string>> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(SNAP_KEY)
    return raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {}
  } catch {
    return {}
  }
}

function setSnap(s: Record<string, Record<string, string>>) {
  if (typeof window === 'undefined') return
  /**
   * 554 (P0): اللقطة (بصمة كل صف) كانت 2.13MB لوحدها. دلوقتي بيتخزن **آخر
   * 200 صف لكل كيان بس** — الصفوف اللي برّه السقف بتتبعت تاني مرة واحدة بعد
   * إعادة التحميل (رفع idempotent، مش ضياع بيانات)، والمقابل إن الحجم يفضل صغير.
   */
  const pruned: Record<string, Record<string, string>> = {}
  for (const [entity, rows] of Object.entries(s)) {
    const keys = Object.keys(rows)
    const keep = keys.length > 200 ? keys.slice(-200) : keys
    pruned[entity] = {}
    for (const k of keep) pruned[entity][k] = rows[k]
  }
  safeSet(SNAP_KEY, JSON.stringify(pruned))
}

/**
 * 554: تنضيف لمرة واحدة عند التحميل — نشيل نسخة السحابة القديمة من التخزين
 * (كانت 2.96MB) ونقصّ اللقطة. من غير كده الجهاز يفضل على حد الـ5MB.
 */
export function compactStorage() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(REMOTE_KEY)
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem(SNAP_KEY)
    if (raw && raw.length > 400_000) {
      const s = JSON.parse(raw) as Record<string, Record<string, string>>
      setSnap(s)
    }
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem('mkp-audit')
  } catch {
    /* ignore */
  }
}

export function deviceId(): string {
  if (typeof window === 'undefined') return 'server'
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

// ---------------------------------------------------------------- auth
async function authCall<T>(path: string, body: unknown, cfg: CloudCfg): Promise<T> {
  // 545: نداءات المصادقة كانت خارج التتبّع — وهي أول من يتهم في أي تعليق
  const t0 = Date.now()
  const entry = { method: 'POST', path: `/auth/v1/${String(path).split('?')[0]}`, ms: -1, stage: currentStage, status: 0 }
  try {
    netLog.push(entry)
  } catch {
    /* ignore */
  }
  let res: Response
  // 546: نداء المصادقة كان **بلا مهلة** — تحديث التوكن المعلّق كان بيسيب كل
  // نداءات الدورة مستنية للأبد (وده اللي ظهر «طلب من غير رد» في التتبّع).
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8_000)
  try {
    res = await fetch(`${cfg.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    })
  } catch (e) {
    entry.ms = Date.now() - t0
    entry.status = 0
    throw e
  } finally {
    clearTimeout(timer)
  }
  entry.ms = Date.now() - t0
  entry.status = res.status
  const text = await res.text()
  const json = text ? JSON.parse(text) : {}
  if (!res.ok) {
    const msg = (json && (json.msg || json.error_description || json.error || json.message)) || `HTTP ${res.status}`
    throw new Error(String(msg))
  }
  return json as T
}

type AuthReply = { access_token: string; refresh_token: string; expires_in: number; user?: { id: string; email?: string } }

export async function signIn(email: string, password: string): Promise<CloudSession> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  const r = await authCall<AuthReply>('token?grant_type=password', { email, password }, cfg)
  const s: CloudSession = {
    access_token: r.access_token,
    refresh_token: r.refresh_token,
    expires_at: Date.now() + (r.expires_in || 3600) * 1000,
    user_id: r.user?.id || '',
    email: r.user?.email || email
  }
  saveSession(s)
  return s
}

export async function signUp(email: string, password: string): Promise<CloudSession> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  const r = await authCall<AuthReply>('signup', { email, password }, cfg)
  if (!r.access_token) throw new Error('confirm-email')
  const s: CloudSession = {
    access_token: r.access_token,
    refresh_token: r.refresh_token,
    expires_at: Date.now() + (r.expires_in || 3600) * 1000,
    user_id: r.user?.id || '',
    email: r.user?.email || email
  }
  saveSession(s)
  return s
}

let refreshInFlight: Promise<string> | null = null
let refreshFailedAt = 0

async function accessToken(): Promise<string> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  const s = getSession()
  if (!s) throw new Error('signed-out')
  if (s.expires_at - 60_000 > Date.now()) return s.access_token
  // 546: تجديد واحد فقط في المرة، ومفيش إعادة محاولة لمدة دقيقة بعد فشل —
  // قبل كده كل نداء كان بيعمل refresh لوحده، والبطء كان بيتضاعف
  if (refreshFailedAt && Date.now() - refreshFailedAt < 60_000) throw new Error('signed-out')
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = (async () => {
  try {
    const r = await authCall<AuthReply>('token?grant_type=refresh_token', { refresh_token: s.refresh_token }, cfg)
    const next: CloudSession = {
      ...s,
      access_token: r.access_token,
      refresh_token: r.refresh_token || s.refresh_token,
      expires_at: Date.now() + (r.expires_in || 3600) * 1000
    }
    saveSession(next)
    refreshFailedAt = 0
    return next.access_token
  } catch {
    refreshFailedAt = Date.now()
    saveSession(null)
    throw new Error('signed-out')
  } finally {
    refreshInFlight = null
  }
  })()
  return refreshInFlight
}

export function signOutCloud() {
  // 448: sign-out must kill the session on the server, not only in this browser.
  // A copied access/refresh token used to keep working after the person signed out.
  try {
    const ses = getSession()
    const cfg = getCloudCfg()
    if (cfg?.url && ses?.access_token) {
      void fetch(`${cfg.url}/auth/v1/logout`, {
        method: 'POST',
        keepalive: true,
        headers: { apikey: cfg.key, Authorization: `Bearer ${ses.access_token}` }
      }).catch(() => undefined)
    }
  } catch {
    /* never block a sign-out on the network */
  }
  saveSession(null)
  setState({ lastPull: '', lastPush: '', cloudKey: '' })
}

// ---------------------------------------------------------------- rest
/**
 * 526: إلغاء الدورة الجارية — الحلقة كانت بتتولد من إن دورة «بتتقفل» بالمهلة
 * وبتسيب الطلب شغال، فدورة تانية تبدأ فوقه على نفس الصفوف (409 وتكرار بلا نهاية).
 * دلوقتي المهلة **بتلغي** الطلب فعلًا، والدورة تنتهي بخطأ حقيقي مكتوب.
 */
let activeSyncAbort: AbortController | null = null
export function beginSyncAbort(): AbortController {
  activeSyncAbort = new AbortController()
  return activeSyncAbort
}
export function endSyncAbort(c: AbortController | null) {
  if (activeSyncAbort === c) activeSyncAbort = null
}
export function abortActiveSync() {
  try {
    activeSyncAbort?.abort()
  } catch {
    /* ignore */
  }
}

/**
 * 559: صفوف لازم تتعلم «مستني رفع» بعد السحب — بتتجمّع وبتتكتب مرة واحدة.
 * قبل كده كل صف كان بيعمل كتابة localStorage لوحده، والسحب وصل 11.7 ثانية.
 */
let pullKeepDirty: { entity: string; id: string }[] = []

let netActive = 0
const netQueue: (() => void)[] = []
async function netGate(): Promise<void> {
  if (netActive < 2) {
    netActive += 1
    return
  }
  // 550: الطابور مالوش يعلّق لوحده — لو نداء قبله اتعلق، بنكمل بعد 20 ثانية
  // بدل ما كل الطلبات تستنى للأبد (وده كان بيحوّل تعليق واحد لتعليق دورة كاملة)
  await new Promise<void>((resolve) => {
    let done = false
    const t = setTimeout(() => {
      if (!done) {
        done = true
        netActive = Math.max(0, netActive - 1)
        resolve()
      }
    }, 20_000)
    netQueue.push(() => {
      if (done) return
      done = true
      clearTimeout(t)
      resolve()
    })
  })
  netActive += 1
}
function netRelease() {
  netActive = Math.max(0, netActive - 1)
  const next = netQueue.shift()
  if (next) next()
}

async function rest<T>(path: string, init: RequestInit = {}, timeoutMs = 45_000): Promise<T> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  // 546: المدخل بيتسجل **قبل** انتظار التوكن كمان — التعليق كان في التجديد،
  // والمدة كانت بتظهر كأنها «طلب من غير رد» بلا اسم
  const netStart0 = Date.now()
  const netEntry0: { method: string; path: string; ms: number; stage: string; status?: number } = {
    method: String(init.method || 'GET').toUpperCase(),
    path: String(path).split('?')[0],
    ms: -1,
    stage: currentStage
  }
  try {
    netLog.push(netEntry0)
    if (netLog.length > 60) netLog = netLog.slice(-40)
  } catch {
    /* ignore */
  }
  // 549: انتظار التوكن بيتقاس لوحده
  const tokenT0 = Date.now()
  const token = await accessToken()
  ;(netEntry0 as { tokenMs?: number }).tokenMs = Date.now() - tokenT0
  // 494: من غير مهلة، أي طلب بيتعلّق (شبكة بطيئة/سيرفر ساكت) بيسيب دورة
  // المزامنة شغالة للأبد والزرار على «بيرفع…» من غير رسالة. 15 ثانية وبعدها
  // الخطأ بيقول إنه timeout بدل ما يعلّق.
  const ctrl = new AbortController()
  // مؤقت لحد ما فهارس sync_rows تتحسّن: الاستعلامات بتاخد 15–30 ثانية فعلًا
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const netStart = Date.now()
  const netPath = String(path).split('?')[0]
  const netMethod = String(init.method || 'GET').toUpperCase()
  const writeMethod = netMethod === 'POST' || netMethod === 'PATCH' || netMethod === 'DELETE'
  // 548: الكتابة بتاخد مهلة سخية — الإلغاء هو اللي بيسيب أقفال على السيرفر
  if (writeMethod && timeoutMs < 30_000) timeoutMs = 30_000
  /**
   * 545: المدخل بيتسجل **قبل** الطلب مش بعده. النداء اللي بيعلّق كان بيختفي من
   * التتبّع تمامًا (لأن التسجيل بعد الرد)، فكنا بنشوف المراحل البطيئة بدون أي
   * نداء — والسبب كان الطلب المعلّق نفسه. دلوقتي المدخل موجود من أول لحظة،
   * ومدة الطلب المعلّق بتظهر سالبة (-1) لو لسه ما خلصش وقت الـflush.
   */
  const netEntry = netEntry0
  const recordNet = (status?: number) => {
    try {
      netEntry.ms = Date.now() - netStart
      if (status) netEntry.status = status
    } catch {
      /* ignore */
    }
  }
  let res: Response
  // 549: سقف طلبين متزامنين على الشبكة + منع الكاش
  await netGate()
  try {
    res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    cache: 'no-store',
    /**
     * 548: **ممنوع إلغاء طلب كتابة في النص.** إلغاء POST من العميل بيسيب
     * المعاملة على السيرفر ماسكة قفل الصف، وكل كتابة بعدها تستنى للأبد —
     * وده اللي كان بيخلي businesses/branches تعلّق 15 ثانية والقراءة عادية.
     * القراءة تتلغي عادي، الكتابة تخلص بمهلتها (30 ثانية) وتسجّل timeout لوحدها.
     */
    signal: init.signal || (writeMethod ? ctrl.signal : activeSyncAbort?.signal || ctrl.signal),
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  })
  } catch (e) {
    clearTimeout(timer)
    netRelease()
    recordNet(0)
    const aborted = (e as Error)?.name === 'AbortError'
    // 494: الخطأ لازم يقول **أنهي طلب** علّق — مش «الرفع فشل» بس
    const err = new Error(
      aborted ? `timeout: مافيش رد في ${Math.round(timeoutMs / 1000)} ثانية على ${String(path).split('?')[0]}` : String((e as Error)?.message || e)
    ) as Error & { status?: number; endpoint?: string }
    err.status = 0
    ;(err as Error & { endpoint?: string }).endpoint = String(path).split('?')[0]
    throw err
  }
  clearTimeout(timer)
  netRelease()
  recordNet(res.status)
  const text = await res.text()
  if (!res.ok) {
    // 531: الجسم الخام بيتسجل قبل أي تحويل — ده الدليل الحقيقي على سبب الرفض
    try {
      const j = JSON.parse(text) as { code?: string; message?: string; details?: string; hint?: string }
      saveLastSyncError({
        at: new Date().toISOString(),
        endpoint: String(path).split('?')[0],
        status: res.status,
        code: j?.code ? String(j.code) : undefined,
        message: String(j?.message || j?.hint || `HTTP ${res.status}`),
        details: j?.details ? String(j.details) : undefined,
        hint: j?.hint ? String(j.hint) : undefined,
        body: text.slice(0, 600)
      })
    } catch {
      saveLastSyncError({
        at: new Date().toISOString(),
        endpoint: String(path).split('?')[0],
        status: res.status,
        message: `HTTP ${res.status}`,
        body: (text || '').slice(0, 600)
      })
    }
    let msg = `HTTP ${res.status}`
    try {
      const j = JSON.parse(text)
      msg = j.message || j.hint || j.details || msg
    } catch {
      if (text) msg = text.slice(0, 200)
    }
    // 333: the caller has to know *why* a write was refused (403 = الصلاحيات،
    // 0 = الشبكة) عشان يقول للمستخدم الحقيقة بدل ما يقول «تم»
    const err = new Error(msg) as Error & { status?: number; code?: string }
    err.status = res.status
    try {
      const j = JSON.parse(text)
      if (j && j.code) err.code = String(j.code)
    } catch {
      /* body was not json */
    }
    throw err
  }
  return (text ? JSON.parse(text) : []) as T
}

type SyncRow = {
  cloud_key: string
  entity: string
  row_id: string
  payload: Record<string, unknown> | null
  deleted: boolean
  updated_at: string
  updated_by: string
  /** 396: رقم إصدار متزايد من السيرفر — الحكم الأول في الترتيب */
  rev?: number
}

const CODE_KEY = 'mkp-claim-code'

/** The join code for a business: the first device creates one, others type it in. */
export function getClaimCode(cloudKey: string): string {
  if (typeof window === 'undefined') return ''
  try {
    const map = JSON.parse(localStorage.getItem(CODE_KEY) || '{}') as Record<string, string>
    return map[cloudKey] || ''
  } catch {
    return ''
  }
}

export function setClaimCode(cloudKey: string, code: string) {
  if (typeof window === 'undefined') return
  let map: Record<string, string> = {}
  try {
    map = JSON.parse(localStorage.getItem(CODE_KEY) || '{}')
  } catch {
    map = {}
  }
  map[cloudKey] = code
  localStorage.setItem(CODE_KEY, JSON.stringify(map))
}

/** Reads this business's join code from the server so a new device can always see it. */
export async function refreshClaimCode(cloudKey: string): Promise<string> {
  try {
    const rows = await rest<{ claim_code: string | null }[]>(
      `sync_members?cloud_key=eq.${encodeURIComponent(cloudKey)}&select=claim_code&limit=1`
    )
    const code = rows?.[0]?.claim_code || ''
    if (code && getClaimCode(cloudKey) !== code) setClaimCode(cloudKey, code)
    return code || getClaimCode(cloudKey)
  } catch {
    return getClaimCode(cloudKey)
  }
}

function newCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  const bytes = new Uint32Array(8)
  crypto.getRandomValues(bytes)
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length]
  return out.slice(0, 4) + '-' + out.slice(4)
}

/**
 * Claims/joins the business cloud key. First device creates it with a fresh
 * join code; any other device must present the same code.
 */
async function ensureMembership(cloudKey: string): Promise<'created' | 'joined'> {
  let code = getClaimCode(cloudKey)
  const madeUp = !code
  if (!code) code = newCode()
  const res = await rest<string>('rpc/join_cloud', {
    method: 'POST',
    body: JSON.stringify({ p_key: cloudKey, p_code: code })
  })
  const status = String(res)
  if (status === 'denied') {
    // 522: الكود المحفوظ بقى مرفوض (جهاز تاني دخل بنفس الحساب وأعاد التوليد).
    // صاحب النشاط بيتعرّف عليه السيرفر من إيميله، فبنحاول مرة بكود جديد قبل
    // ما نستسلم — وإلا الجهاز يفضل «مش مربوط» للأبد من غير سبب مفهوم.
    const fresh = newCode()
    const res2 = await rest<string>('rpc/join_cloud', {
      method: 'POST',
      body: JSON.stringify({ p_key: cloudKey, p_code: fresh })
    })
    const st2 = String(res2)
    if (st2 === 'created' || st2 === 'joined' || st2 === 'owner-joined') {
      setClaimCode(cloudKey, fresh)
      return st2
    }
    throw new Error('السيرفر رفض ربط الجهاز بالحساب (need-join-code) — سجّل خروج ودخول، أو خد كود ربط جديد من الجهاز اللي شغال')
  }
  if (status === 'created' || status === 'joined' || status === 'owner-joined') {
    setClaimCode(cloudKey, code)
    return status
  }
  if (madeUp) throw new Error('join-failed')
  return 'joined'
}

/** Tries the join code a person typed on this device. */
/**
 * 441: حجز استخدام كوبون **على السيرفر** (ذرّي). بيرجع ok=false مع سبب لما
 * الكوبون يبقى خلص أو العميل استخدمه — العدّاد المحلي مش مصدر حقيقة.
 */
export async function claimCoupon(
  cloudKey: string,
  code: string,
  customerId?: string
): Promise<{ ok: boolean; reason?: string; used?: number; max?: number }> {
  try {
    const res = await rest<Record<string, unknown>>('rpc/coupon_claim', {
      method: 'POST',
      body: JSON.stringify({ p_cloud_key: cloudKey, p_code: code, p_customer: customerId || null })
    })
    const obj = (res || {}) as { ok?: boolean; reason?: string; used?: number; max?: number }
    return { ok: !!obj.ok, reason: obj.reason, used: obj.used, max: obj.max }
  } catch {
    // أوفلاين/شبكة واقعة: مانوقفش بيع — الفحص المحلي بيمسك الحالة الشائعة
    return { ok: true, reason: 'offline' }
  }
}

export async function joinWithCode(cloudKey: string, code: string): Promise<boolean> {
  const clean = code.trim().toUpperCase()
  if (!clean) return false
  const res = await rest<string>('rpc/join_cloud', {
    method: 'POST',
    body: JSON.stringify({ p_key: cloudKey, p_code: clean })
  })
  if (String(res) === 'denied') return false
  setClaimCode(cloudKey, clean)
  return true
}

function rowsOf(data: Tables, entity: Entity, businessId: string): Record<string, unknown>[] {
  const list = (data as unknown as Record<string, unknown[]>)[entity]
  if (!Array.isArray(list)) return []
  if (entity === 'businesses') {
    const own = list.filter((r) => (r as { id?: string }).id === businessId) as Record<string, unknown>[]
    if (!own.length) return own
    // every account carries its owner's email in the cloud: that email is what
    // lets the same person open the shop from a brand-new device without a code.
    // Older accounts were saved before this field existed, so fill it on the way up.
    const owners = (data as unknown as { users?: { businessIds?: string[]; role?: string; email?: string }[] }).users || []
    const ownerEmail = owners.find(
      (u) => (u.businessIds || []).includes(businessId) && u.role === 'owner' && !!u.email
    )?.email
    return own.map((b) => {
      const row: Record<string, unknown> = b.email || !ownerEmail ? { ...b } : { ...b, email: String(ownerEmail).toLowerCase() }
      // the ZATCA signing key never leaves the device: a tax key in a synced row
      // would let anyone who can read the row sign invoices as this business
      const z = row.zatca as Record<string, unknown> | undefined
      if (z && typeof z === 'object') {
        const { privateKey: _k, certificate: _c, ...safe } = z
        row.zatca = { ...safe, privateKey: '', certificate: '' }
      }
      return row
    })
  }
  if (entity === 'users') {
    // staff accounts belong to a business through businessIds. The platform
    // owner's own record is never pushed into a customer's key.
    return list.filter((r) => {
      const u = r as { businessIds?: string[]; isPlatformOwner?: boolean }
      return !u.isPlatformOwner && Array.isArray(u.businessIds) && u.businessIds.includes(businessId)
    })
  }
  return list.filter((r) => (r as { businessId?: string }).businessId === businessId)
}

function signature(row: Record<string, unknown>): string {
  // 455: ترتيب المفاتيح مش فرق — jsonb بيرجّع نفس القيم بترتيب تاني.
  // 469: والحقول السرية (passwordHash/pinHash/…) مش داخلة في البصمة خالص،
  // فصفين مختلفين فيها بس = متطابقين.
  const clean: Record<string, unknown> = {}
  for (const k of Object.keys(row)) {
    // 506: حقول السيرفر والطوابع مالهاش علاقة بمحتوى الصف
    if (k === '__sat' || k === '__rev' || k === '__mt') continue
    if (!NO_COMPARE_FIELD.test(k)) clean[k] = row[k]
  }
  return stableStr(clean)
}

/**
 * What actually leaves the device for a row.
 *
 * الباسورد النص الصريح **عمره ما بيتزامن** ولا بيتخزن. الـ`passwordHash`
 * (pbkdf2$iter$salt$hash) بيتزامن عمدًا: من غيره المستخدم اللي اتعمل على جهاز
 * مايقدرش يدخل من جهاز تاني، لأن التحقق محلي. الهاش مش سر بيفتح الباسورد،
 * لكنه بيمنع أي حد من قراءة الباسورد نفسه. أي حقل سري تاني (مفاتيح ZATCA،
 * توكنات) مش بيتزامن.
 */
const SECRET_RE = /password|pin|token|secret|key|apikey|gemini|session|hash|otp|totp|credential|salt/i

/** 400: أي حقل اعتماد بيتشال قبل أي رفع أو تخزين مؤقت أو عرض */
function stripSecrets(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (SECRET_RE.test(k)) continue
    if (k === '__mt' && v && typeof v === 'object') {
      const mt: Record<string, string> = {}
      for (const [mk, mv] of Object.entries(v as Record<string, string>)) if (!SECRET_RE.test(mk)) mt[mk] = mv
      out.__mt = mt
      continue
    }
    out[k] = v
  }
  return out
}

/**
 * 516: **الطوابع مش بيانات.** `__mt` بيانات محلية للدمج، ولازم ماتتبعتش للسيرفر
 * خالص. وأخطر من كده: لو طابع اتسرّب جوه حقل (name = "2027-01-01T06:03:15Z")
 * الصف يتبعت ببيانات بايظة، والسيرفر يرفضه (42501) ويحبس **كل** الفواتير وراه.
 * هنا بنشيل `__mt` وبنشيل أي حقل قيمته نفس طابعه.
 */
function sanitizeForPush(row: Record<string, unknown>): Record<string, unknown> {
  const mt = (row.__mt && typeof row.__mt === 'object' ? (row.__mt as Record<string, string>) : {}) as Record<string, string>
  const out: Record<string, unknown> = { ...row }
  delete out.__mt
  // 506: `__sat`/`__rev` حقول سيرفر (وقت السيرفر ورقم المراجعة) — مش بيانات الصف.
  // كانت بتتبعت مع الـpayload، والسحب بيحدّثها كل دورة، فبصمة الصف بتتغير من
  // غير أي تعديل حقيقي → نفس الصفوف تترفع كل دورة (130 stockMoves في كل مرة).
  delete out.__sat
  delete out.__rev
  for (const [k, v] of Object.entries(out)) {
    if (k === 'id') continue
    if (typeof v === 'string' && mt[k] && v === mt[k]) delete out[k]
  }
  return out
}

function syncableRow(entity: string, row: Record<string, unknown>): Record<string, unknown> {
  const clean = stripSecrets(row)
  // 401 (تراجع): **هاش كلمة السر لازم يفضل على صف السيرفر** — التحقق والدخول
  // بيقروا منه. اللي بيتشال هو النسخ المحلية والعرض، مش النسخة السحابية.
  const hash = (row as { passwordHash?: string }).passwordHash
  if (entity === 'users' && hash) clean.passwordHash = hash
  return clean
}

/**
 * 390: دمج **حقل بحقل** بدل المستند كله.
 * الصف الواحد (زي `businesses`) بيحمل كل حقول النشاط، فلما جهاز يبعت نسخته القديمة
 * كان بيمسح الحقول اللي جهاز تاني كتبها أحدث — و«فاضي» كان بيتكتب كأنه مسح.
 * القاعدة: لكل حقل طابع وقته في `__mt`؛ الأحدث يكسب؛ والحقل اللي مفيش له تعديل
 * محلي مايتبعتش كمسح (الغياب ≠ مسح).
 */
const REMOTE_KEY = 'mkp-sync-remote'

type Stamps = Record<string, string>

/**
 * 552: **قراءة واحدة، مش قراءة لكل صف.** `readRemote()` كانت بتعمل JSON.parse
 * لمخزون السيرفر (6.5MB) جوه حلقة الصفوف — صف واحد كان يكلّف عشرات الميلي ثانية
 * والكيان كله 13 ثانية شغل محلي بدون أي شبكة. الكاش بيتفضّى عند أي كتابة.
 */
let remoteCache: Record<string, Record<string, Record<string, unknown>>> | null = null
function readRemote(): Record<string, Record<string, Record<string, unknown>>> {
  if (remoteCache) return remoteCache
  try {
    remoteCache = JSON.parse(localStorage.getItem(REMOTE_KEY) || '{}') as Record<string, Record<string, Record<string, unknown>>>
    return remoteCache
  } catch {
    remoteCache = {}
    return remoteCache
  }
}

export function invalidateRemoteCache() {
  remoteCache = null
}

function writeRemote(r: Record<string, Record<string, Record<string, unknown>>>) {
  /**
   * 554 (P0): **نسخة السحابة الكاملة مبتتخزنش على القرص خالص.** كانت 2.96MB
   * لوحدها من أصل 5MB، وأي جهاز بيوصل للسقف في دقيقتين. الجداول هي المصدر،
   * والدمج بيحتاج نسخة السحابة أثناء الدورة بس — فبتفضل في الذاكرة.
   */
  remoteCache = r
}

/** آخر نسخة شوفناها من السيرفر لكل صف — أساس الدمج وقت الرفع */
export function purgeSecretFields() {
  // 400: تنضيف لمرة واحدة — أي هاش/توكن اتخزن قبل الإصلاح بيتشال
  try {
    const raw = localStorage.getItem(REMOTE_KEY)
    if (raw) {
      const data = JSON.parse(raw) as Record<string, Record<string, Record<string, unknown>>>
      const clean: Record<string, Record<string, Record<string, unknown>>> = {}
      for (const [entity, rows] of Object.entries(data)) {
        clean[entity] = {}
        for (const [id, payload] of Object.entries(rows || {})) clean[entity][id] = stripSecrets(payload || {})
      }
      writeRemote(clean)
    }
    localStorage.removeItem(OVERWRITTEN_KEY)
    localStorage.removeItem('mkp-local-edits')
  } catch {
    /* ignore */
  }
}

/**
 * 587 (P0 أداء): **كتابة واحدة للمخزن السحابي في آخر السحب، مش لكل صف.**
 * `rememberRemote` كانت بتعمل `JSON.stringify` للمخزن كله (~6.5MB) +
 * `localStorage.setItem` **لكل صف** بينزل — سحب 10 صفوف = 10 كتابات 6.5MB،
 * وده اللي كان بيخلي «لمّ» الصفوف 18–21 ثانية. دلوقتي: التعديل في الذاكرة
 * أثناء السحب، وكتابة واحدة في الآخر (نفس فكرة `pullKeepDirty`).
 */
let remoteBatch = 0
export function beginRemoteBatch() {
  remoteBatch += 1
}
export function endRemoteBatch() {
  remoteBatch = Math.max(0, remoteBatch - 1)
  if (remoteBatch === 0 && remoteCache) writeRemote(remoteCache)
}

export function rememberRemote(entity: string, rowId: string, payload: Record<string, unknown>) {
  if (!rowId) return
  const r = readRemote()
  const cached = stripSecrets(payload)
  const h = (payload as { passwordHash?: string }).passwordHash
  if (entity === 'users' && h) cached.passwordHash = h
  r[entity] = { ...(r[entity] || {}), [rowId]: cached }
  // داخل سحب: التعديل في الذاكرة بس — الكتابة على التخزين مرة واحدة في الآخر
  if (remoteBatch > 0) return
  writeRemote(r)
}

const stampsOf = (row: Record<string, unknown> | undefined): Stamps =>
  (row && typeof row.__mt === 'object' && row.__mt ? (row.__mt as Stamps) : {})

/** دمج حقل بحقل: الأحدث بالطابع يكسب، والحقل الغائب محليًا يفضل زي ما هو */
export function mergeByField(localRaw: Record<string, unknown>, remoteRaw: Record<string, unknown> | undefined): Record<string, unknown> {
  // 401: هاش كلمة السر مستثنى من التنضيف في مسار المزامنة — السيرفر محتاجه.
  const keepHash = (r: Record<string, unknown> | undefined) => {
    if (!r) return r
    const out = stripSecrets(r)
    const h = (r as { passwordHash?: string }).passwordHash
    if (h) out.passwordHash = h
    return out
  }
  const local = keepHash(localRaw) as Record<string, unknown>
  const remote = remoteRaw ? (keepHash(remoteRaw) as Record<string, unknown>) : undefined
  if (!remote) return local
  const lm = stampsOf(local)
  const rm = stampsOf(remote)
  const out: Record<string, unknown> = { ...remote, ...local }
  // صفوف قديمة مالها طوايب حقول: بنرجع لمقارنة وقت الصف
  const rt0 = String(remote.updatedAt || '')
  const lt0 = String(local.updatedAt || '')
  const remoteRowNewer = !!rt0 && (!lt0 || rt0 > lt0)
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)])
  for (const k of keys) {
    if (k === '__mt' || k === 'updatedAt' || k === 'createdAt') continue
    const lt = lm[k] || ''
    const rt = rm[k] || ''
    /**
     * 555: **الدمج جمعي — القيمة الفاضية في السيرفر مش أمر بمسح.**
     * لو الحقل موجود محليًا بقيمة ونسخة السيرفر فاضية (null/undefined/'')،
     * القيمة المحلية تفضل. قبل كده `closedAt` رجع null بعد ما الوردية اتقفلت،
     * لأن الدمج أخد الفاضي من السيرفر.
     */
    const emptyRemote = remote[k] === null || remote[k] === undefined || remote[k] === ''
    const localHasValue = local[k] !== null && local[k] !== undefined && local[k] !== ''
    if (emptyRemote && localHasValue) {
      out[k] = local[k]
      continue
    }
    if (rt && rt > lt) out[k] = remote[k]
    else if (lt) out[k] = local[k]
    else out[k] = remoteRowNewer ? remote[k] : local[k]
  }
  const mt: Stamps = { ...rm }
  for (const [k, v] of Object.entries(lm)) if (!mt[k] || v > mt[k]) mt[k] = v
  out.__mt = mt
  const at = [String(local.updatedAt || ''), String(remote.updatedAt || '')].sort().pop() || ''
  if (at) out.updatedAt = at
  return out
}

export type PushResult = {
  pushed: number
  deleted: number
  /** 516: صفوف رفضها السيرفر (4xx) واتعزلت بدل ما تحبس الطابور */
  quarantined?: { entity: string; row_id: string; status: number; message: string }[]
  /** 517: صفوف نشاط تاني اتلقت على الجهاز — مبتترفعش ومبتتحذفش */
  foreign?: { entity: string; id: string; businessId: string }[]
  /**
   * 494: صفوف **اتخطت في الرفع** — يا فرعها برّه نطاق الجهاز، يا الكيان مش من
   * صلاحية المستخدم. قبل كده كانت بتتشال في السكوت: الطابور مايفضاش، والواجهة
   * تفضل «بيرفع…» للأبد من غير سبب. دلوقتي بترجع بالاسم والسبب.
   */
  blocked?: { entity: string; id: string; reason: 'scope' | 'perm' }[]
  /** 494: كيانات فشل رفعها في الدورة دي (اسم الكيان) — السبب بيتقال للمستخدم */
  refused?: string[]
  /** 506: كام صف اتبعت لكل كيان في الدورة دي — بيبان في آخر مزامنة */
  byEntity?: Record<string, number>
  /** 529: مفاتيح مكررة اتشالت من الدفعة قبل الإرسال (السبب اللي كان بيرفض الدفعة كلها) */
  deduped?: number
}

/**
 * الحسابات اللي اتمسحت نهائيًا. أي جهاز عنده نسخة قديمة بيمتنع إنه يرفعها،
 * وإلا الحساب بيرجع شبح في السحابة بعد المسح.
 */
let deletedKeys: Set<string> = new Set()

export function setDeletedAccounts(keys: string[]) {
  deletedKeys = new Set(keys.map((k) => String(k || '').toUpperCase()))
}

export function isDeletedAccount(cloudKey: string): boolean {
  return deletedKeys.has(String(cloudKey || '').toUpperCase())
}

/**
 * قاعدة ثابتة (375): **الفقدان مش حذف.** الحذف بيتبعت للسيرفر بس لما المستخدم
 * يمسح الصف بنفسه — بيتسجل هنا كـtombstone. أي صف «مش موجود» على الجهاز
 * مابيتحوّلش لحذف أبدًا، لأن جهاز فقد بياناته مش دليل إن حد مسح حاجة.
 */
const TOMB_KEY = 'mkp-tombstones'

type Tombstones = Record<string, Record<string, string>>

export function getTombstones(): Tombstones {
  try {
    const raw = localStorage.getItem(TOMB_KEY)
    const all = raw ? (JSON.parse(raw) as Tombstones) : {}
    return all && typeof all === 'object' ? all : {}
  } catch {
    return {}
  }
}

function setTombstones(t: Tombstones): void {
  try {
    if (Object.keys(t).length) localStorage.setItem(TOMB_KEY, JSON.stringify(t))
    else localStorage.removeItem(TOMB_KEY)
  } catch {
    /* ignore */
  }
}

/** المستخدم مسح الصف بنفسه — ده الحذف الوحيد اللي بيترفع */
/**
 * 558: حاجز على مستوى التخزين — أي محاولة تعليم حذف لصف عليه ICV أو هاش سلسلة
 * بتترفض وتتسجل. المستند المُصدر مايتمسحش أبدًا.
 */
export function markDeleted(entity: string, rowId: string, issued = false): void {
  if (!entity || !rowId) return
  if (issued) {
    refusedDeletes.push({ entity, id: rowId })
    if (typeof console !== 'undefined') console.warn('[sync] refused local delete of an issued document', entity, rowId)
    return
  }
  const t = getTombstones()
  t[entity] = { ...(t[entity] || {}), [rowId]: new Date().toISOString() }
  setTombstones(t)
}

function clearDeleted(entity: string, ids: string[]): void {
  const t = getTombstones()
  if (!t[entity]) return
  for (const id of ids) delete t[entity][id]
  if (!Object.keys(t[entity]).length) delete t[entity]
  setTombstones(t)
}

/** Uploads local changes since the last push. */
export async function pushChanges(
  data: Tables,
  businessId: string,
  cloudKey: string,
  canWrite?: (perm: string) => boolean,
  scope: BranchScope = undefined
): Promise<PushResult> {
  if (isDeletedAccount(cloudKey)) throw new Error('account-deleted')
  const s = getSession()
  if (!s) throw new Error('signed-out')
  const snap = getSnap()
  // 333: نبني نسخة جديدة من اللقطة ومش بنستبدلها غير بعد ما الرفع ينجح.
  // قبل كده كان الرفع المرفوض (403) بيسجّل الصفوف كأنها اترفعت، فالتعديل
  // كان بيضيع للأبد من غير أي رسالة.
  const nextSnap: Record<string, Record<string, string>> = { ...snap }
  const now = new Date().toISOString()
  const out: SyncRow[] = []
  let deleted = 0
  // 517: صفوف نشاط تاني بتتلقط هنا وبتتبعت في التقرير — مبتترفعش ومبتتحذفش
  const foreign: { entity: string; id: string; businessId: string }[] = []
  // 494: كل صف اتخطى في الرفع بيتسجل بسببه — مفيش تخطّي في السكوت
  const blocked: { entity: string; id: string; reason: 'scope' | 'perm' }[] = []

  for (const entity of ENTITIES) {
    // 345: الكيانات اللي مش من صلاحية المستخدم ماتتبعتش من الأصل
    const need = ENTITY_PERM[entity]
    if (canWrite && need && !canWrite(need)) {
      // 494: الكيان كله مش من صلاحية المستخدم — بيتسجل بدل ما يختفي
      blocked.push({ entity, id: '*', reason: 'perm' })
      continue
    }
    const prev = snap[entity] || {}
    const next: Record<string, string> = {}
    let rows = rowsOf(data, entity, businessId)
    // 551: سجل التدقيق الضخم مايتلفّش كله كل دورة — بنبص على الأحدث بس
    if (entity === 'auditLog' && rows.length > 150) {
      rows = rows
        .slice()
        .sort((a, b) => String((b as { at?: string }).at || '').localeCompare(String((a as { at?: string }).at || '')))
        .slice(0, 150)
    }
    for (const row of rows) {
      const id = String((row as { id?: string }).id || '')
      if (!id) continue
      // 517: **حارس ملكية** — صف نشاط تاني مايتشالش أبدًا، حتى لو الكود اللي
      // فوق اتغيّر يوم. مفتاح سحابة واحد شال بيانات نشاطين قبل كده (36 صف في
      // MK-9015)، وده تسريب بين عملاء في منصة متعددة الأنشطة.
      if (entity !== 'businesses' && entity !== 'users') {
        const rowBiz = String((row as { businessId?: string }).businessId || '')
        if (rowBiz && rowBiz !== businessId) {
          foreign.push({ entity, id, businessId: rowBiz })
          continue
        }
      }
      // نطاق الفرع: الجهاز مايرفعش صف لفرع مش في نطاقه
      if (scope && scope !== 'all' && !keepRow(scope, row as { branchId?: string })) {
        blocked.push({ entity, id, reason: 'scope' })
        continue
      }
      // 568: **ممنوع تسريب حقل داخلي** (`__sat`/`__mt`/`__rev`/أي `__*`) للـpayload —
      // كان بيترفض على السيرفر ويوقف الصف. الفلتر على المفتاح مش على القيمة بس.
      const cleanedRow = Object.fromEntries(
        Object.entries(syncableRow(entity, row as Record<string, unknown>)).filter(
          ([k, v]) => v !== undefined && !k.startsWith('__')
        )
      )
      const raw = sanitizeForPush(cleanedRow)
      // 390: ادمج حقل بحقل مع آخر نسخة من السيرفر قبل الرفع
      const payload = mergeByField(raw, readRemote()[entity]?.[id])
      const sig = signature(payload)
      next[id] = sig
      if (prev[id] !== sig) {
        out.push({
          cloud_key: cloudKey,
          entity,
          row_id: id,
          payload,
          deleted: false,
          updated_at: now,
          updated_by: deviceId()
        })
      }
    }
    // الحذف بيتبعت بس للصفوف اللي المستخدم مسحها بنفسه (tombstones)، وبس لو
    // الجهاز كان عارفها قبل كده. أي صف ناقص غير كده = فقدان بيانات، مش حذف.
    const tombs = getTombstones()[entity] || {}
    const ids = Object.keys(tombs)
    if (ids.length) {
      // شبكة أمان: حذف جماعي (أكتر من 30% من صفوف الكيان) بيتوقف لحد تأكيد
      const share = Object.keys(prev).length ? ids.length / Object.keys(prev).length : 0
      if (ids.length > 3 && share > 0.3) {
        console.warn('sync: mass deletion blocked for', entity, ids.length, 'of', Object.keys(prev).length)
        continue
      }
      for (const id of ids) {
        if (!prev[id]) continue
        // 529: صف موجود محليًا مش بيتبعت كحذف — كان بيدخل نفس الدفعة مرتين
        // (تعديل + حذف) والسيرفر يرفضها كلها
        if (next[id]) continue
        out.push({ cloud_key: cloudKey, entity, row_id: id, payload: null, deleted: true, updated_at: now, updated_by: deviceId() })
        deleted += 1
      }
    }
    nextSnap[entity] = next
  }

  if (!out.length) {
    // 494: مفيش حاجة تترفع — دورة سليمة، لازم تبان كده (كانت بتسيب lastPush فاضي
    // والواجهة على «بيرفع…» للأبد). لو فيه صفوف اتخطت، مش بنعلن نجاح: بنرجّعها بالسبب.
    if (!blocked.length) setState({ ...getState(), lastPush: now, cloudKey })
    return { pushed: 0, deleted: 0, blocked }
  }

  // 338: الرفع بقى **لكل كيان على حدة**. قبل كده الدفعة كلها كانت بتروح في
  // طلب واحد، فكيان واحد مرفوع بالصلاحية (زي «الحسابات») كان بيسقّط معاه
  // الفواتير كلها. دلوقتي الفاتورة بتترفع حتى لو كيان تاني اترفض.
  const CHUNK = 200
  /**
   * 529: **مفتاح مكرر في نفس الدفعة = الدفعة كلها تترفض.**
   * Postgres بيرجع 21000 «ON CONFLICT DO UPDATE command cannot affect row a
   * second time» (PostgREST بيحوّلها 409)، فالرفع مايخلصش أبدًا و`pushed` يفضل
   * صفر. الصف الواحد ممكن يدخل مرتين (تعديل + tombstone لنفس المفتاح)، فبنعمل
   * dedupe على (cloud_key, entity, row_id) وبناخد آخر نسخة.
   */
  // 537: سقف سجل التدقيق — 50 صف في الدورة، الأحدث الأول. الباقي في الدورات
  // الجاية (الصفوف اللي ما اتبعتتش تفضل في البصمة المحلية فتترشح تاني).
  const AUDIT_CAP = 30
  const auditPending = out.filter((r) => r.entity === 'auditLog')
  if (auditPending.length > AUDIT_CAP) {
    auditPending.sort((a, b) => {
      const at = (r: SyncRow) => String((r.payload as Record<string, unknown> | null)?.at || '')
      return at(b).localeCompare(at(a))
    })
    const keep = new Set(auditPending.slice(0, AUDIT_CAP).map((r) => r.row_id))
    const trimmed = out.filter((r) => r.entity !== 'auditLog' || keep.has(r.row_id))
    out.length = 0
    out.push(...trimmed)
    console.info('sync: auditLog capped', auditPending.length, '->', AUDIT_CAP)
  }

  const unique = new Map<string, SyncRow>()
  for (const r of out) unique.set(`${r.cloud_key}\u0000${r.entity}\u0000${r.row_id}`, r)
  const dropped = out.length - unique.size
  if (dropped > 0) {
    console.warn('sync: deduped duplicate keys in one batch', dropped)
  }
  out.length = 0
  out.push(...unique.values())

  /**
   * 535: **الـon_conflict بيتظبط لوحده.** السيرفر بيرجّع 23505 على
   * `sync_rows_pkey`، يعني الأعمدة اللي في `on_conflict` مش مطابقة للقيد الحقيقي.
   * بدل ما نفترض، بنجرّب المرشحين بالترتيب وأول واحد بينجح بيتحفظ على الجهاز —
   * واللي اشتغل بيظهر في `mkp-last-sync-request` وفي التشخيص.
   */
  const CONFLICT_CANDIDATES = ['cloud_key,entity,row_id', 'id', 'cloud_key,entity,row_id,id']
  const CONF_KEY = 'mkp-sync-onconflict'
  const readConf = (): string => {
    try {
      return localStorage.getItem(CONF_KEY) || CONFLICT_CANDIDATES[0]
    } catch {
      return CONFLICT_CANDIDATES[0]
    }
  }
  /**
   * 542: **طلب واحد لكل كيان، وبس.** التجارب السابقة كانت: مرشحين للـon_conflict
   * (٣ طلبات) ثم صف-صف بـPATCH+POST (طلبان لكل صف) — فكيان فيه صفّين ياخد ١٣
   * ثانية. دلوقتي: POST واحد، `on_conflict` ثابت، مهلة ٨ ثواني، ولو فشل بيتسجل
   * وبنكمّل للكيان اللي بعده (الصفوف تفضل معلّقة للدورة الجاية).
   */
  const postChunk = async (rowsToSend: SyncRow[]): Promise<{ row_id: string; rev?: number }[]> => {
    const oc = readConf()
    try {
      localStorage.setItem('mkp-sync-onconflict-used', JSON.stringify({ at: new Date().toISOString(), onConflict: oc, rows: rowsToSend.length }))
    } catch {
      /* ignore */
    }
    const res = await rest<{ row_id: string; rev?: number }[]>(
      `sync_rows?on_conflict=${oc}`,
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(rowsToSend)
      },
      8_000
    )
    return Array.isArray(res) ? res : []
  }

  const byEntity = new Map<string, SyncRow[]>()
  for (const row of out) {
    const list = byEntity.get(row.entity) || []
    list.push(row)
    byEntity.set(row.entity, list)
  }
  // 434 (أمني): الـself-heal مسموح **بس** للنشاط اللي المستخدم ده صاحبه.
  // قبل كده جهاز لسه شايل نشاط تاني كان بيعمل عضوية للحساب الجديد على نشاط
  // مش بتاعه (MK-9015 اتلوّث بإيميل حساب تاني) — ده تسريب بين حسابين.
  const sessionEmail = (getSession()?.email || '').toLowerCase()
  const ownsBusiness = (data.users || []).some(
    (u) =>
      (u.businessIds || []).includes(businessId) &&
      u.role === 'owner' &&
      (u.email || '').toLowerCase() === sessionEmail &&
      !!sessionEmail
  )
  const refused: string[] = []
  const quarantined: { entity: string; row_id: string; status: number; message: string }[] = []
  let firstError: (Error & { status?: number }) | null = null
  const sent: Record<string, Record<string, string>> = {}
  /**
   * 579: **رفع الكيانات بالتوازي.** الرفع كان كيان ورا كيان، فالدورة = مجموع
   * وقت كل كيان (8–14 طلب متتالي على شبكة موبايل = 9–25 ثانية). كل كيان مستقل
   * (كل واحد بيكتب مفتاحه في `sent` لوحده)، فبنشغل ٣ كيانات في نفس الوقت:
   * الدورة تبقى ≈ أبطأ كيان بدل مجموعهم.
   */
  const CONCURRENCY = 3
  const pushEntity = async (entity: string, rows: SyncRow[]): Promise<void> => {
    /**
     * 547: كيانات التعريف (`businesses`/`users`) بتتغير نادرًا، ومهلة الرفع فيها
     * كانت بتاكل نص الدورة لما تعلّق. بنحاول مرة كل 5 دقايق بس، ولو فشلت تفضل
     * للدورة الجاية — الدورة تكمل باقي الكيانات.
     */
    if (entity === 'businesses' || entity === 'users') {
      const k = `mkp-push-at-${entity}`
      try {
        const last = Number(sessionStorage.getItem(k) || 0)
        if (last && Date.now() - last < 5 * 60_000) {
          traceMark(`push:${entity}-skip`)
          return
        }
        sessionStorage.setItem(k, String(Date.now()))
      } catch {
        /* ignore */
      }
    }
    traceMark(`push:${entity}`, `rows=${rows.length}`)
    const confirmedIds = new Set<string>()
    const attemptSend = async () => {
      for (let i = 0; i < rows.length; i += CHUNK) {
        // 529: حزام أمان تاني — مفيش مفتاح مكرر يدخل نفس الطلب
        const seenKeys = new Set<string>()
        const chunk = rows.slice(i, i + CHUNK).filter((r) => {
          const k = `${r.entity}\u0000${r.row_id}`
          if (seenKeys.has(k)) return false
          seenKeys.add(k)
          return true
        })
        // 399: الرفع لازم يتأكد إن الصف **اتكتب فعلًا**. قبل كده رفض صامت
        // (زي صلاحية ناقصة على sequence) كان بيرجع «نجاح» والصف مايتكتبش،
        // والجهاز يفضل فاكر إنه متزامن.
        // 533: شكل الطلب بيتسجل مرة — يثبت إن on_conflict وPrefer بيتبعتوا فعلًا
        try {
          const prev = localStorage.getItem('mkp-last-sync-request')
          const prevAt = prev ? (JSON.parse(prev) as { at?: string }).at : ''
          if (!prevAt || Date.now() - new Date(prevAt).getTime() > 600_000) {
            localStorage.setItem(
              'mkp-last-sync-request',
              JSON.stringify({
                at: new Date().toISOString(),
                method: 'POST',
                path: 'sync_rows?on_conflict=cloud_key,entity,row_id',
                prefer: 'resolution=merge-duplicates,return=representation',
                rows: chunk.length,
                bytes: JSON.stringify(chunk).length,
                keys: chunk.slice(0, 3).map((c) => `${c.cloud_key}|${c.entity}|${c.row_id}`)
              })
            )
          }
        } catch {
          /* ignore */
        }
        const written = await postChunk(chunk)
        // 554: بنعلّم «اترفع» للصفوف اللي السيرفر رجّعها بس. رد فاضي (return=minimal)
        // معناه العملية نجحت كلها، فبنعتبر الدفعة كلها مؤكدة.
        if (Array.isArray(written) && written.length) {
          for (const w of written) confirmedIds.add(String(w.row_id))
        } else {
          for (const c of chunk) confirmedIds.add(String(c.row_id))
        }
        const rows2 = (Array.isArray(written) ? written : []) as unknown as { row_id: string; rev?: number; payload?: Record<string, unknown> }[]
        // 394: «متزامن» مايظهرش غير لما الحقول اللي بعتناها تكون **موجودة فعلًا**
        // في الصف اللي على السيرفر — مش بس نجاح الطلب.
        const lost: string[] = []
        const SKIP = new Set(['__mt', '__rev', 'updatedAt', 'createdAt', 'passwordHash', 'password'])
        for (const r of rows2) {
          if (!r || !r.payload) continue
          const sentRow = chunk.find((c) => String(c.row_id) === String(r.row_id))
          if (!sentRow || sentRow.deleted || !sentRow.payload) continue
          const sentPayload = sentRow.payload as Record<string, unknown>
          for (const k of Object.keys(sentPayload)) {
            // 575: الحقول الداخلية (`__*`) مش بيانات — وجودها أو غيابها مش «فقدان حقل»
            if (SKIP.has(k) || k.startsWith('__')) continue
            if (!sameValue(sentPayload[k], (r.payload as Record<string, unknown>)[k])) {
              lost.push(`${entity}.${k}`)
            }
          }
        }
        if (typeof window !== 'undefined') {
          const w = window as unknown as { __lastPush?: unknown }
          w.__lastPush = {
            at: new Date().toISOString(),
            entities: [...byEntity.keys()],
            businesses: chunk
              .filter((c) => c.entity === 'businesses' && c.payload)
              .map((c) => ({
                row_id: c.row_id,
                keys: Object.keys(c.payload as Record<string, unknown>),
                theme: (c.payload as Record<string, unknown>).theme ?? null
              })),
            lostFields: lost.slice(0, 20)
          }
        }
        if (lost.length) {
          // 532: حقول ضاعت في صف معين — بيتعزل الصف نفسه بدل ما الكيان كله يفشل
          // 555/564: سبب الرفض بيتكتب بالحقل نفسه — ومفيش رفض لحقول السيرفر
          const lostList = [...new Set(lost)].slice(0, 5).join(',')
          /**
           * 564: حقول التعريف المشترك (`users.reportsTo` · `branches.terminals` …)
           * ملك السيرفر بقرار المنتج — اختلافها مش خطأ، فمش بتتعزل ومش بتخلي
           * الدورة `ok:false`.
           */
          const SERVER_OWNED: Record<string, string[]> = {
            users: ['reportsTo', 'permissions', 'businessIds', 'role', 'branchGrants'],
            branches: ['terminals', 'active'],
            businesses: ['approval', 'active', 'plan', 'modules']
          }
          const owned = SERVER_OWNED[entity] || []
          const lostFields = [...new Set(lost)]
          const onlyServerOwned = lostFields.length > 0 && lostFields.every((f) => owned.includes(f.split('.').pop() || ''))
          if (onlyServerOwned) {
            console.info('sync: server-owned fields differ (accepted)', entity, lostFields.join(','))
          }
          const badRows = onlyServerOwned
            ? []
            : chunk
                .filter((c) => rows2.some((r) => r && String(r.row_id) === String(c.row_id)))
                .slice(0, 5)
                .map((c) => ({ entity, row_id: String(c.row_id), status: 409, message: `push-field-lost: ${lostList}` }))
          if (badRows.length) {
            quarantineRows(badRows)
            quarantined.push(...badRows)
          }
          console.warn('sync: field lost', entity, [...new Set(lost)].slice(0, 5).join(','))
        }
        /**
         * 532: **رد 200 معناه اترفع.** الفحص القديم كان بيشترط وجود `rev` في رد
         * كل صف؛ لو العمود مش راجع (أو RLS بيخفي select) كان بيرمي 409 من عندنا
         * («push-unconfirmed») على رفع **ناجح**، وبعدها يبعت الصفوف واحد واحد —
         * مئات الطلبات في الدورة الواحدة (ده اللي كان بيولّد الـtimeout والـ409).
         * دلوقتي: بنفحص بس لو الرد فيه `rev` فعلًا، واللي ناقص بيتسجل ملاحظة.
         */
        const anyRev = rows2.some((r) => r && r.rev)
        if (anyRev) {
          const got = new Set(rows2.filter((r) => r && r.rev).map((r) => String(r.row_id)))
          const missing = chunk.filter((r) => !got.has(String(r.row_id)))
          if (missing.length) {
            console.warn('sync: rows not echoed back', entity, missing.length)
          }
        }
      }
    }
    try {
      try {
        await attemptSend()
      } catch (err) {
        const e0 = err as Error & { status?: number }
        const rls = e0.status === 403 || /row-level-security|42501|permission denied/i.test(String(e0.message || ''))
        // ممنوع نعمل عضوية على نشاط مش بتاع المستخدم اللي داخل
        if (rls && ownsBusiness) {
          // T20: العضوية ناقصة على السيرفر — بنعملها ونعيد الرفع مرة واحدة
          await ensureMembership(cloudKey)
          try {
            await attemptSend()
          } catch (err2) {
            err = err2
          }
        }
        const e1 = err as Error & { status?: number }
        const clientErr = typeof e1.status === 'number' && e1.status >= 400 && e1.status < 500
        if (!clientErr) throw err
        // 516: صف واحد بايظ مايحبسش الطابور. بنبعت الصفوف واحد واحد، اللي
        // السيرفر يرفضه بيتعزل (quarantine) ويتسجل باسمه، والباقي يكمل.
        const bad: { entity: string; row_id: string; status: number; message: string }[] = []
        const okRows: string[] = []
        /**
         * 532: **سقف على الإرسال صف-صف.** لما الدفعة تترفض، الكود كان بيبعت كل
         * صف في طلب لوحده — 600 صف = 600 طلب في دورة واحدة (ده اللي كان بيولّد
         * التايم أوت و409 المتكررة). بنجرّب أول 40 صف بس؛ الباقي يستنى الدورة
         * الجاية، وبيتقال في النتيجة.
         */
        // 542: **مفيش إرسال صف-صف.** كان بيعمل طلبين لكل صف (PATCH ثم POST) —
        // ده اللي خلّى كيان فيه صفّين ياخد ١٣ ثانية والدورة تفصل timeout.
        // لو الدفعة فشلت: بيتسجل السبب، الصفوف تفضل معلّقة، وبنكمّل للكيان اللي بعده.
        for (const one of [] as SyncRow[]) {
          try {
            /**
             * 533: **مش بنعتمد على ON CONFLICT.** السيرفر بيرجّع 23505 على
             * `sync_rows_pkey`، يعني قيد الـPK الحقيقي مش مطابق للعمود اللي في
             * `on_conflict` (فالطلب بيبقى INSERT عادي وبيخبط). البديل اللي
             * بيشتغل مع أي شكل قيد: نعدّل الصف لو موجود (PATCH بالمفتاح)، وإلا
             * نضيفه (POST عادي) — من غير أي on_conflict.
             */
            const key = `cloud_key=eq.${encodeURIComponent(one.cloud_key)}&entity=eq.${encodeURIComponent(one.entity)}&row_id=eq.${encodeURIComponent(one.row_id)}`
            const patched = await rest<{ row_id?: string }[]>(`sync_rows?${key}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify({
                payload: one.payload,
                deleted: one.deleted,
                updated_at: one.updated_at,
                updated_by: one.updated_by
              })
            })
            if (!Array.isArray(patched) || patched.length === 0) {
              // 536: **ممنوع POST عادي بدون on_conflict.** ده كان بيعمل INSERT
              // على صف موجود → 23505 على sync_rows_pkey (الـPK فعلًا هو
              // (cloud_key,entity,row_id)) → 409. الـPATCH بيرجع [] لما الـselect
              // محجوب، فالكود كان يفترض «مش موجود» ويضيفه من جديد.
              await postChunk([one])
            }
            okRows.push(one.row_id)
          } catch (rowErr) {
            const re = rowErr as Error & { status?: number }
            const st = typeof re.status === 'number' ? re.status : 0
            if (st >= 400 && st < 500) {
              bad.push({ entity, row_id: one.row_id, status: st, message: String(re.message || '').slice(0, 160) })
            } else {
              throw rowErr
            }
          }
        }
        if (bad.length) {
          quarantineRows(bad)
          quarantined.push(...bad)
          // 560: كل صف مرفوض بيتسجل بالسبب والحقل في `mkp-sync-overwritten`
          // كمان — قبل كده كان بيروح للعزل بس، والمراجع مايشوفش السبب
          for (const b of bad) {
            noteOverwritten({
              at: new Date().toISOString(),
              entity: b.entity,
              rowId: b.row_id,
              localAt: '',
              serverAt: '',
              localValue: '',
              serverValue: '',
              summary: `مرفوض ${b.status}: ${b.message}`
            })
          }
        }
        if (okRows.length) {
          for (const id of okRows) confirmedIds.add(id)
        }
      }
      /**
       * 554: **الصفوف المؤكدة بس.** قبل كده كان بيتعلّم «اترفع» للكيان كله حتى لو
       * جزء منه ما اتكتبش — فالصف يخرج من «مستني رفع»، وأول سحب بعده يرجّع نسخة
       * السيرفر الأقدم ويمسح التعديل المحلي (مخزون رجع، وردية اتفتحت تاني).
       */
      const confirmed = Array.from(confirmedIds)
      const okSet = confirmed.length ? new Set(confirmed) : new Set(rows.map((r) => r.row_id))
      const okRowsFinal = rows.filter((r) => okSet.has(String(r.row_id))).map((r) => String(r.row_id))
      sent[entity] = Object.fromEntries(Object.entries(nextSnap[entity] || {}).filter(([id]) => okSet.has(String(id))))
      pruneQuarantine(entity, okRowsFinal)
      const pushedDeletes = rows.filter((r) => r.deleted && okSet.has(String(r.row_id))).map((r) => r.row_id)
      if (pushedDeletes.length) clearDeleted(entity, pushedDeletes)
      clearLocalEdits(entity, okRowsFinal)
    } catch (err) {
      refused.push(entity)
      // 494: اسم الكيان اللي فشل بيروح مع الخطأ — الواجهة تقول «فشل رفع sales»
      const e2 = err as Error & { status?: number; endpoint?: string }
      // 529: كود السيرفر (21000/42P10/409) بيتكتب حرفيًا — ده اللي بيحدد السبب
      const code = (e2 as Error & { code?: string })?.code
      const withEntity = `[${entity}]${code ? ' ' + code : ''} ${String(e2?.message || e2)}${e2?.endpoint ? ' · ' + e2.endpoint : ''}`
      const wrapped = new Error(withEntity) as Error & { status?: number; endpoint?: string; refused?: string[] }
      wrapped.status = e2?.status
      wrapped.endpoint = e2?.endpoint
      if (!firstError) firstError = wrapped
    }
  }

  const queue = [...byEntity.entries()]
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (;;) {
        const next = queue.shift()
        if (!next) return
        await pushEntity(next[0], next[1])
      }
    })
  )
  // 533: النتيجة الجزئية بتروح مع الخطأ — عشان `mkp-last-sync-result` يبقى فيه
  // byEntity/deduped حتى لما الرفع يفشل (قبل كده كانوا بيختفوا خالص)
  if (firstError) {
    ;(firstError as Error & { partial?: Record<string, unknown> }).partial = {
      byEntity: out.reduce<Record<string, number>>((acc, r) => {
        acc[r.entity] = (acc[r.entity] || 0) + 1
        return acc
      }, {}),
      deduped: dropped,
      pushed: out.length - deleted,
      blocked: blocked.length,
      foreign: foreign.length,
      refused
    }
  }
  // اللقطة بتتقدم للكيانات اللي اترفعت بس — المرفوضة تفضل مستنية ترفع تاني
  const committed: Record<string, Record<string, string>> = { ...snap }
  for (const entity of Object.keys(sent)) committed[entity] = sent[entity]
  setSnap(committed)
  // 494: الدورة خلصت — `lastPush` بيتكتب دايمًا. قبل كده كان بيتكتب بس لو كل
  // حاجة طلعت، فصف واحد معلّق كان بيسيب `lastPush` فاضي للأبد والواجهة معلّقة
  // على «بيرفع…». اللي ما اترفعش بيتقال في النتيجة (`refused`) وفي آخر مزامنة.
  setState({ ...getState(), lastPush: now, cloudKey })
  // 399: أي رفض بيبان — مش الفواتير بس. رفض صامت = الجهاز فاكر نفسه متزامن وهو مش كده.
  if (firstError && refused.length) {
    const e = firstError as Error & { refused?: string[] }
    e.refused = refused
    throw e
  }
  const sentByEntity: Record<string, number> = {}
  for (const row of out) sentByEntity[row.entity] = (sentByEntity[row.entity] || 0) + 1
  traceMark('done', `pushed=${out.length - deleted}`)
  traceFlush({ pushed: out.length - deleted, refused })
  return { pushed: out.length - deleted, deduped: dropped, deleted, quarantined, foreign, blocked, refused, byEntity: sentByEntity }
}

export type PullResult = {
  applied: number
  removed: number
  /** 540: الصفوف اللي السيرفر رجّعها في السحب ده */
  fetched?: number
  /** 540: صفوف اتخطت (نسخة السيرفر أقدم أو برّه نطاق الفرع) */
  skipped?: number
  /** 556: صفوف محتواها مطابق للموجود */
  same?: number
  /** 556: صفوف اتجابت وما اتحسبتش — لازم تكون صفر */
  unaccounted?: number
  /** 557: صفوف النسخة المحلية فيها أحدث — اتحفظت واتعلمت للرفع */
  keptLocalCount?: number
  tables: Tables | null
  incomplete?: boolean
  cursor?: number
  /** 485: صفوف محلية محفوظة لأنها مش على السيرفر */
  keptLocal?: { entity: string; id: string }[]
  /** صفوف فرعها برّه نطاق الجهاز — ماتنزّلتش وماتمسحتش */
  outOfScope?: number
}

/**
 * Rows merged into the local copy. Shared by the incremental pull and the money
 * reconcile so both follow exactly the same rules.
 */
/** 372: تعارض مزامنة بيتسجل في سجل العمليات بدل ما يضيع في السكوت */
/**
 * 388: تعديل محلي **لسه ما اترفعش**. المقارنة بالوقت لوحدها بتخسر لو ساعة الجهاز
 * متأخرة عن سيرفر (وقتها النسخة السحابية بتبان «أحدث» وهي أقدم). العلامة دي
 * بتضمن إن أي تعديل على الجهاز بيتدفع قبل ما أي سحب يلمسه.
 */
const QUAR_KEY = 'mkp-sync-quarantine'

/** 516: الصفوف اللي السيرفر رفضها — بتتحفظ باسمها عشان تبان للمستخدم والمراجع */
export function quarantineRows(rows: { entity: string; row_id: string; status: number; message: string }[]) {
  try {
    const raw = JSON.parse(localStorage.getItem(QUAR_KEY) || '[]') as unknown[]
    const at = new Date().toISOString()
    const merged = [...rows.map((r) => ({ ...r, at })), ...raw].slice(0, 200)
    localStorage.setItem(QUAR_KEY, JSON.stringify(merged))
  } catch {
    /* ignore */
  }
}

/**
 * 520: العزل **تاريخ** مش قائمة إخفاقات حالية. كان بيتسجل فيه كل صف اتجرّب وقت
 * عطل الرفع وبيفضل للأبد (سقف 200)، فيبان وكأن 182 فاتورة «مش هتترفع» بينما
 * هي اترفعت فعلًا بعد الإصلاح. أي صف يترفع بنجاح بعد كده بيتشال من العزل.
 */
export function pruneQuarantine(entity: string, rowIds: string[]) {
  if (!rowIds.length) return
  try {
    const set = new Set(rowIds)
    const raw = JSON.parse(localStorage.getItem(QUAR_KEY) || '[]') as { entity: string; row_id: string }[]
    const next = raw.filter((r) => !(r.entity === entity && set.has(r.row_id)))
    localStorage.setItem(QUAR_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

/** 520: ملخص صادق — الصفوف اللي **لسه** فاشلة في آخر 10 دقايق بس */
export function quarantineSummary(): { total: number; recent: number; entities: Record<string, number> } {
  const rows = quarantinedRows()
  const cutoff = Date.now() - 10 * 60 * 1000
  const entities: Record<string, number> = {}
  let recent = 0
  for (const r of rows) {
    entities[r.entity] = (entities[r.entity] || 0) + 1
    if (new Date(r.at || 0).getTime() >= cutoff) recent += 1
  }
  return { total: rows.length, recent, entities }
}

export function quarantinedRows(): { entity: string; row_id: string; status: number; message: string; at: string }[] {
  try {
    return JSON.parse(localStorage.getItem(QUAR_KEY) || '[]') as { entity: string; row_id: string; status: number; message: string; at: string }[]
  } catch {
    return []
  }
}

export function clearQuarantine() {
  try {
    localStorage.removeItem(QUAR_KEY)
  } catch {
    /* ignore */
  }
}

const DIRTY_KEY = 'mkp-local-edits'

function readDirty(): Record<string, Record<string, string>> {
  try {
    return JSON.parse(localStorage.getItem(DIRTY_KEY) || '{}') as Record<string, Record<string, string>>
  } catch {
    return {}
  }
}

function writeDirty(d: Record<string, Record<string, string>>) {
  try {
    localStorage.setItem(DIRTY_KEY, JSON.stringify(d))
  } catch {
    /* ignore */
  }
}

/** 394: عدد الصفوف اللي عليها تعديل محلي لسه ماترفعش — «متزامن» مايظهرش وفيه واحد. */
export function pendingEditCount(): number {
  const d = readDirty()
  let n = 0
  for (const [entity, rows] of Object.entries(d)) {
    if (!SYNC_ENTITY_SET.has(entity)) continue
    n += Object.keys(rows || {}).length
  }
  return n
}

/** 502: الصفوف المعلّقة **بأسمائها** — العدّاد لوحده مش بيقول مين المعلّق */
export function pendingEditKeys(): string[] {
  const d = readDirty()
  const out: string[] = []
  for (const [entity, rows] of Object.entries(d)) {
    if (!SYNC_ENTITY_SET.has(entity)) continue
    for (const id of Object.keys(rows || {})) out.push(`${entity}:${id}`)
  }
  return out
}

/**
 * 494: الصفوف اللي لسه معلّقة على الجهاز بالاسم — الرسالة بقت تقول أنهي كيان
 * وأنهي صفوف، مش «فيه صفوف لسه مرفوعتش» من غير سبب.
 */
export function pendingEditsSummary(): { entity: string; count: number }[] {
  const d = readDirty()
  return Object.entries(d)
    .map(([entity, rows]) => ({ entity, count: Object.keys(rows || {}).length }))
    .filter((x) => x.count > 0)
}

export function markLocalEdit(entity: string, rowId: string) {
  if (!rowId) return
  // 502: `diagnostics` (وسجل التشخيص) مش بيتزامن — تعليمه كـ«معلّق» كان بيخلي
  // عدّاد «صفوف لسه مرفوعتش» واقف على 1 للأبد، فالبانر مايتشالش.
  if (!SYNC_ENTITY_SET.has(entity)) return
  const d = readDirty()
  d[entity] = { ...(d[entity] || {}), [rowId]: new Date().toISOString() }
  writeDirty(d)
}

/**
 * 502: دورة نجحت بالكامل (مفيش صف مرفوض/معزول/متخطّى) = مفيش حاجة معلّقة.
 * العلامات القديمة كانت بتفضل في `mkp-local-edits` فالبانر «بيتزامن» يفضل ظاهر
 * للأبد رغم إن كل حاجة اترفعت.
 */
export function clearAllLocalEdits() {
  try {
    localStorage.removeItem(DIRTY_KEY)
  } catch {
    /* ignore */
  }
}

function clearLocalEdits(entity: string, rowIds: string[]) {
  if (!rowIds.length) return
  const d = readDirty()
  const rows = { ...(d[entity] || {}) }
  for (const id of rowIds) delete rows[id]
  if (Object.keys(rows).length) d[entity] = rows
  else delete d[entity]
  writeDirty(d)
}

function isDirty(entity: string, rowId: string): boolean {
  return !!readDirty()[entity]?.[rowId]
}

/** صف محلي لسه ما اترفعش — يُستخدم عشان المزامنة ما تمسحش شغل حصل في نص الدورة */
export function isRowPending(entity: string, rowId: string): boolean {
  return isDirty(entity, rowId)
}

/**
 * 390: الجهاز اللي تعديله اتغطى لازم يعرف. بنسجّل آخر التعارضات على الجهاز
 * (مع القيمتين) عشان شاشة الإعدادات تقول «تعديلك ده اتغطى» بدل «متزامن».
 */
/**
 * 399: **قائمة بيضاء** للحقول اللي تظهر في أي واجهة أو سجل.
 * أي حقل مش هنا مايتعرضش أبدًا — مش بنستنى نتذكّر نستثني كل سرّ جديد.
 */
const DISPLAY_FIELDS: Record<string, string> = {
  name: 'الاسم',
  phone: 'التليفون',
  email: 'الإيميل',
  address: 'العنوان',
  taxNumber: 'الرقم الضريبي',
  commercialRegister: 'السجل التجاري',
  receiptFooter: 'تذييل الفاتورة',
  currency: 'العملة',
  taxRate: 'نسبة الضريبة',
  taxMode: 'طريقة الضريبة',
  accent: 'لون البراند',
  theme: 'المظهر',
  logo: 'اللوجو',
  slug: 'رابط المنيو',
  // 524: حقول كانت بتطلع بالاسم الإنجليزي في شريط الاختلاف («quantity»)
  quantity: 'الكمية',
  qty: 'الكمية',
  price: 'السعر',
  cost: 'التكلفة',
  stock: 'المخزون',
  minStock: 'أقل كمية',
  unit: 'الوحدة',
  sku: 'الكود',
  barcode: 'الباركود',
  category: 'التصنيف',
  categoryId: 'التصنيف',
  active: 'مفعّل',
  status: 'الحالة',
  seats: 'عدد الكراسي',
  chairs: 'عدد الكراسي',
  zone: 'المنطقة',
  notes: 'ملاحظات',
  note: 'ملاحظات',
  defaultLocale: 'اللغة',
  price: 'السعر',
  cost: 'التكلفة',
  qty: 'الكمية',
  status: 'الحالة'
}

/** أي اسم حقل فيه سرّ — مايدخلش المقارنة ولا السجل */
const isSecretField = (k: string) =>
  /password|pin|token|secret|key|apikey|gemini|session|hash|otp|totp|credential|salt/i.test(k)

/** قيمة مش نص عادي (هاش/base64/hex) → تتعرض مموّهة */
const maskValue = (v: string) => {
  const clean = v.replace(/^"|"$/g, '')
  if (!clean) return '(فاضي)'
  const opaque = clean.length > 40 && /^[A-Za-z0-9+/=._-]+$/.test(clean)
  if (opaque) return '••••'
  return clean.length > 30 ? clean.slice(0, 30) + '…' : clean
}

const OVERWRITTEN_KEY = 'mkp-sync-overwritten'

export type OverwrittenRow = { at: string; entity: string; rowId: string; localAt: string; serverAt: string; localValue: string; serverValue: string; summary?: string }

export function overwrittenRows(): OverwrittenRow[] {
  try {
    return JSON.parse(localStorage.getItem(OVERWRITTEN_KEY) || '[]') as OverwrittenRow[]
  } catch {
    return []
  }
}

export function clearOverwritten() {
  try {
    localStorage.removeItem(OVERWRITTEN_KEY)
  } catch {
    /* ignore */
  }
}

function noteOverwritten(row: OverwrittenRow) {
  try {
    const list = overwrittenRows()
    list.push(row)
    localStorage.setItem(OVERWRITTEN_KEY, JSON.stringify(list.slice(-20)))
  } catch {
    /* ignore */
  }
}

/** 393: جملة مفهومة لصاحب المطعم عن الحقول اللي اتغيرت بين نسختين */
const FIELD_AR: Record<string, string> = {
  name: 'الاسم',
  taxNumber: 'الرقم الضريبي',
  commercialRegister: 'السجل التجاري',
  phone: 'التليفون',
  email: 'الإيميل',
  address: 'العنوان',
  currency: 'العملة',
  taxRate: 'نسبة الضريبة',
  taxMode: 'طريقة الضريبة',
  logo: 'اللوجو',
  theme: 'المظهر',
  zatca: 'بيانات ZATCA',
  eta: 'الفاتورة الإلكترونية'
}

function describeChange(localRow: Record<string, unknown> | undefined, remotePayload: Record<string, unknown> | undefined): string {
  if (!localRow || !remotePayload) return ''
  const skip = new Set(['__mt', 'updatedAt', 'createdAt', 'id'])
  const diffs: string[] = []
  for (const k of new Set([...Object.keys(localRow), ...Object.keys(remotePayload)])) {
    if (skip.has(k)) continue
    // 399: نفس القائمة البيضاء — مفيش سرّ ولا حقل غير معروف في السجل
    if (isSecretField(k) || !DISPLAY_FIELDS[k]) continue
    const a = JSON.stringify(localRow[k] ?? null)
    const b = JSON.stringify(remotePayload[k] ?? null)
    if (a === b) continue
    diffs.push(`${DISPLAY_FIELDS[k]}: كانت ${maskValue(a)} بقت ${maskValue(b)}`)
    if (diffs.length >= 2) break
  }
  return diffs.join(' · ')
}

/**
 * 391: التعارض **المفتوح** بس — من فرق فعلي بين الصف المحلي وآخر نسخة سحابية،
 * مش عدّاد تاريخي. بيتشال لوحده أول ما الجهاز والسيرفر يتفقوا.
 */
export type OpenConflict = { entity: string; rowId: string; field: string; local: string; remote: string }

export function openConflicts(data: Tables): OpenConflict[] {
  const remote = readRemote()
  const out: OpenConflict[] = []
  const skip = new Set(['__mt', 'updatedAt', 'createdAt', 'id', '__sat', '__rev'])
  for (const entity of Object.keys(remote)) {
    const rows = remote[entity]
    if (!rows) continue
    const list = (data as unknown as Record<string, Record<string, unknown>[]>)[entity]
    if (!Array.isArray(list)) continue
    const byId = new Map(list.map((r) => [String(r.id), r]))
    let seen = 0
    for (const rowId of Object.keys(rows)) {
      if (seen++ > 500) break
      const local = byId.get(rowId)
      const server = rows[rowId]
      if (!local || !server) continue
      const lm = ((local as { __mt?: Record<string, string> }).__mt || {}) as Record<string, string>
      const rm = ((server as { __mt?: Record<string, string> }).__mt || {}) as Record<string, string>
      for (const k of Object.keys(server)) {
        if (skip.has(k)) continue
        // 399: قائمة بيضاء — أي حقل مش معروف للعرض مايتعرضش، وأي سرّ مايتقارنش
        if (isSecretField(k) || !DISPLAY_FIELDS[k]) continue
        // 391: بس الحقل اللي **اتغيّر على الجهاز ده** ولسه ما اترفعش
        const lt = lm[k] || ''
        if (!lt) continue
        const rt = rm[k] || ''
        if (rt && rt >= lt) continue
        const a = JSON.stringify((local as Record<string, unknown>)[k] ?? null)
        const b = JSON.stringify(server[k] ?? null)
        if (a !== b) {
          out.push({ entity, rowId, field: DISPLAY_FIELDS[k], local: maskValue(a), remote: maskValue(b) })
          break
        }
      }
      if (out.length >= 20) return out
    }
  }
  return out
}

/** 461: الصف المعلّق مش «تعارض» — ولو اتسجل كل دورة بيبقى حلقة بتغذّي نفسها */
const conflictSeen = new Set<string>()

function logConflict(
  tables: Tables,
  entity: string,
  rowId: string,
  winner: 'local' | 'server' = 'server',
  detail?: { localValue?: string; serverValue?: string; localAt?: string; serverAt?: string; summary?: string }
) {
  // 393: سطر السجل نفسه مش صف بيانات — تعارضه مايتسجلش (كان بيولّد تعارضات على السجل)
  if (entity === 'auditLog') return
  // 461: سطر واحد لكل (كيان/صف/نوع) في الجلسة — التعارض بيتسجل مرة، مش كل دورة
  const key = `${entity}|${rowId}|${winner}`
  if (conflictSeen.has(key)) return
  conflictSeen.add(key)
  // 490: ضوضاء المزامنة بتروح **سجل التشخيص**، مش سجل العمليات. المدير مش
  // محتاج يشوف 19 «تعارض» في 58 عملية عشان يعرف مين عمل إيه.
  const holder = tables as unknown as { diagnostics?: { id: string; at: string; kind: string; target: string; detail?: string }[] }
  if (!Array.isArray(holder.diagnostics)) holder.diagnostics = []
  const diag = holder.diagnostics
  diag.unshift({
    id: 'cf' + rowId + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(),
    kind: 'تعارض مزامنة',
    target: entity + ' · ' + rowId,
    detail:
      winner === 'local'
        ? 'الجهاز ده أحدث — تعديله هيرتفع في الجولة الجاية'
        : (detail?.summary || 'نسخة السيرفر أحدث — اتطبقت على الجهاز') +
          (detail?.localAt && detail?.serverAt ? ` · ${detail.localAt.slice(11, 16)} ← ${detail.serverAt.slice(11, 16)}` : '')
  })
  // سقف محلي — الأقدم بيتشال
  if (diag.length > 2000) diag.length = 2000
}

function applyRows(
  rows: SyncRow[],
  next: Tables,
  snap: Record<string, Record<string, string>>,
  me: string,
  businessId = '',
  foreign: { entity: string; id: string; businessId: string }[] = [],
  scope: BranchScope = undefined
): { applied: number; removed: number; maxSeen: string; maxRev: number; outOfScope: number; skippedOlder: number; unknownEntity: number; errorSkipped: number; same: number; keptLocalCount: number; refusedDeletesCount: number; skips: { entity: string; id: string; reason: string }[] } {
  let applied = 0
  let removed = 0
  let maxSeen = ''
  let maxRev = 0
  let outOfScope = 0
  /** 587: تصنيف التخطي — «أقدم» طبيعي، والباقي مشكلة حقيقية */
  let skippedOlder = 0
  let unknownEntity = 0
  let errorSkipped = 0
  /** 556: صفوف محتواها مطابق للموجود عندنا — «اتعالجت» ومش «ضاعت» */
  let same = 0
  /** 557: صفوف النسخة المحلية فيها أحدث — اتحفظت واتعلمت للرفع */
  let keptLocalCount = 0
  /** 558: محاولات مسح مستند صدر — اترفضت (مش ضايعة، محفوظة) */
  let refusedDeletesCount = 0
  /** 556: **مفيش صف يتخطى من غير ما يتسجل** — أول 20 سطر بالسبب */
  const skips: { entity: string; id: string; reason: string }[] = []
  const noteSkip = (entity: string, id: string, reason: string) => {
    if (skips.length < 20) skips.push({ entity, id, reason })
  }
  for (const r of rows) {
    if (r.updated_at && r.updated_at > maxSeen) maxSeen = r.updated_at
    if (typeof r.rev === 'number' && r.rev > maxRev) maxRev = r.rev
    if (!(ENTITIES as readonly string[]).includes(r.entity)) {
      unknownEntity += 1
      noteSkip(r.entity, r.row_id, 'unknown-entity')
      continue
    }
    // 517: مفتاح السحابة شال قبل كده صفوف نشاط تاني — السحب ماينزّلهاش على
    // جهاز النشاط ده، والعدد بيرجع في `foreign` عشان يبان مش يتخبى.
    if (r.entity !== 'businesses' && r.entity !== 'users') {
      const rowBiz = String((r.payload as { businessId?: string } | null)?.businessId || '')
      if (rowBiz && businessId && rowBiz !== businessId) {
        foreign.push({ entity: r.entity, id: r.row_id, businessId: rowBiz })
        noteSkip(r.entity, r.row_id, 'foreign-business')
        continue
      }
    }
    // نطاق الفرع: صف بفرع برّه نطاق الجهاز ماينزلش. الصف من غير فرع (منتج/عميل/
    // إعدادات/تصنيف) مشترك وبيعمل مع كل الفروع، فبينزل عادي.
    if (scope && scope !== 'all' && !keepRow(scope, r.payload as { branchId?: string } | null)) {
      outOfScope += 1
      // 556: ده أخطر سبب تخطي — صف بفرع برّه نطاق الجهاز بيختفي بلا أثر
      noteSkip(r.entity, r.row_id, 'out-of-scope')
      continue
    }
    // 372: النسخة هي الحكم مش الفاعل. قبل كده أي صف كتبه نفس الجهاز كان بيتخطى
    // للأبد، فتغيير من لوحة المنصة أو جهاز تاني أو الداتابيز ماكانش بيوصل.
    // دلوقتي بنقارن updated_at بآخر نسخة شفناها لهذا الصف.
    const atBucket = '@at:' + r.entity
    const seenAt = (snap[atBucket] || {})[r.row_id] || ''
    if (r.updated_at && seenAt && r.updated_at <= seenAt) {
      skippedOlder += 1
      noteSkip(r.entity, r.row_id, 'older-than-seen')
      continue
    }
    const entity = r.entity as Entity
    if (r.payload) rememberRemote(r.entity, r.row_id, r.payload as Record<string, unknown>)
    const list = (next as unknown as Record<string, Record<string, unknown>[]>)[entity]
    if (!Array.isArray(list)) continue
    const idx = list.findIndex((x) => String(x.id) === r.row_id)
      // قاعدة ثابتة: الـsync مايرفضش أبدًا بيانات اتعملت على الجهاز.
  // الفاتورة اللي اتعملت حصلت — لو رفضنا رفعها تبقى حبيسة الجهاز وتضيع من
  // حسابات المطعم. المنع بيبقى قبل العملية (checkout / شاشة الموديول)،
  // والحالة بتتعلّم لصاحب المنصة في /admin — مش بنرفض الرفع.
    const localSig = idx >= 0 ? signature(syncableRow(entity, list[idx] as Record<string, unknown>)) : ''
    const snapSig = (snap[entity] || {})[r.row_id] || ''
    const locallyChanged = localSig !== '' && localSig !== snapSig
    // 388: الحكم **بالوقت** مش ببصمة المزامنة. صف محلي أحدث من نسخة السيرفر بيكسب،
    // و«مفيش بصمة» مبقاش معناه إن السحابة تكسب — ده كان بيضيّع أي تعديل على جهاز
    // نضيف أو بعد مسح التخزين. صف قديم مالوش وقت محلي = السحابة تكسب.
    const localAt = idx >= 0 ? String((list[idx] as { updatedAt?: string }).updatedAt || '') : ''
    // 392: الترتيب **بوقت السيرفر** (updated_at اللي السيرفر ختمه) مش بوقت الجهاز.
    // جهاز بساعة غلط مايقدرش يرفع نسخة «أقدم» ويعتمد عليها.
    const serverAt = String(r.updated_at || '')
    const localSat = idx >= 0 ? String((list[idx] as { __sat?: string }).__sat || '') : ''
    // 396: `rev` الأول (رقم من السيرفر)، والوقت كسر تعادل بس — فتعادل التوقيت
    // بين جهازين مبقاش يسيبهم مختلفين للأبد.
    const serverRev = Number(r.rev || 0)
    const localRev = idx >= 0 ? Number((list[idx] as { __rev?: number }).__rev || 0) : 0
    /**
     * 538: **صف محلي مالوش `__rev` معناه «لسه ما اترفعش»، مش «السيرفر أحدث».**
     * قبل كده `!localRev` كان بيخلي السيرفر يكسب دايمًا، فنسخة الجهاز تترمي
     * وتتسجل في `mkp-sync-overwritten` (18 حركة مخزون + 2 أصناف ضاعوا كده).
     * كمان `serverAt` الفاضي (صف على السيرفر من غير updated_at) مش دليل أحدثية.
     */
    /**
     * 553: **القاعدة المحافظة: الشك بيروح لصالح النسخة المحلية.**
     * السيرفر مايكسبش غير لما يكون عنده نسخة فعلًا وطابعها أحدث من المحلي.
     * - `serverAt` فاضي = السيرفر مفيهوش نسخة → المحلي يكسب.
     * - `localRev` فاضي = الصف المحلي ما اترفعش → المحلي يكسب.
     * - المحلي أحدث زمنيًا → المحلي يكسب.
     * قبل كده `serverRev > localRev` لوحده كان بيرجّع نسخة السيرفر ويمسح تعديل
     * محلي (مخزون برجر رجع من -1 لـ4، ووردية مقفولة رجعت مفتوحة).
     */
    const localTs = Date.parse(localAt || localSat || '') || 0
    const serverTs = Date.parse(serverAt || '') || 0
    const serverHasCopy = !!serverAt || !!serverRev
    const serverNewer = !serverHasCopy
      ? false
      : !localRev
        ? false
        : localTs && serverTs
          ? serverTs > localTs && serverRev > localRev
          : serverRev > localRev
    const revTie = !!serverRev && !!localRev && serverRev === localRev
    const localNewer = !!localAt && !!serverAt && localAt > serverAt
    const pendingLocal = isDirty(entity, r.row_id)
    const tieLocalWins = !!localAt && !!serverAt && localAt === serverAt && localSig !== signature({ ...(r.payload || {}), id: r.row_id })
    // 366: حقول الاشتراك ملك السيرفر — تعديلها محليًا مايصحّش يمدّد تجربة
    // ولا يفتح باقة. بتتاخد من السحابة دايمًا، وباقي الحقول تفضل للمحرر المحلي.
    if (entity === 'businesses' && idx >= 0 && r.payload) {
      const SRV = ['approval', 'active', 'plan', 'trialEndsAt', 'maxBranches', 'maxUsers', 'maxBrands', 'subscriptionEnd', 'modules']
      const local = list[idx] as Record<string, unknown>
      const inc = r.payload as Record<string, unknown>
      let touched = false
      for (const k of SRV) {
        if (inc[k] !== undefined && !sameValue(local[k], inc[k])) {
          local[k] = inc[k]
          touched = true
        }
      }
      if (touched) {
        list[idx] = local
        next[entity] = list as never
        applied += 1
      }
      if (!serverNewer || pendingLocal) logConflict(next, entity, r.row_id, 'local')
    }
    // 462: تتبّع حقيقي — أول حقل مختلف بين الصف المحلي وصف السحابة (اسم الحقل
    // والقيمتين). بيتكتب في سطر التعارض نفسه عشان يبان في سجل العمليات.
    const DIAG_SKIP = new Set(['__mt', 'updatedAt', 'createdAt', '__sat', '__rev', 'id'])
    // 470: المقارنة **متماثلة**: بنقارن اللي بيتزامن فعلًا (نفس تحويل `syncableRow`)
    // مش الصف المحلي الخام. أي حقل محلي مش بيتبعت (أو بيتبعت مختلف) كان بيطلع
    // «فرق» كل دورة → تعارض كاذب على 11 جدول.
    const localPayload = idx >= 0 ? syncableRow(entity, list[idx] as Record<string, unknown>) : undefined
    const diff = r.payload ? firstDiff(localPayload, r.payload as Record<string, unknown>, DIAG_SKIP) : null
    const diffText = diff
      ? ` · أول حقل مختلف: ${diff.field} · محلي ${JSON.stringify(diff.local)} · سحابة ${JSON.stringify(diff.remote)}`
      : ''
    // 463: الصف المتطابق مايتطبّقش ولا يتختم ولا يتسجل تعارض — **بغض النظر عن
    // الأوقات**. المقارنة على المحتوى مش على `updatedAt`: صفوف قديمة مالهاش `__rev`
    // كانت كل دورة تتحسب «السيرفر أحدث» → تتطبق → تتختم → الدورة الجاية نفس الحكاية.
    /**
     * 585 (P0 — **ضياع فواتير بين جهازين**): «محتوى متطابق» معناها إن فيه صف
     * محلي بنفس المحتوى. صف **مش موجود عندنا** (idx < 0) كان `diff` بيطلع null
     * (مفيش حاجة نقارن بيها) فالكود كان يعتبره «متطابق» ويتخطاه — يعني أي فاتورة
     * أو صنف اتعمل على جهاز تاني **ماكانش بينزل خالص**، والمؤشر يعدّيها.
     * اتشافت عمليًا: جهاز B عنده 222 فاتورة، وجهاز A باع #3576، وB فضل 222.
     */
    if (!r.deleted && !diff && idx >= 0) {
      snap[entity] = { ...(snap[entity] || {}), [r.row_id]: signature((r.payload || {}) as Record<string, unknown>) }
      if (r.updated_at) snap[atBucket] = { ...(snap[atBucket] || {}), [r.row_id]: r.updated_at }
      same += 1
      continue
    }
    if (pendingLocal) {
      // تعديل محلي لسه ما اترفعش = «مستني رفع» مش «تعارض». بيتسجل تعارض بس
      // لو فيه حقل مختلف فعلًا (وسطربعة واحدة لكل صف في الجلسة).
      if (diff) logConflict(next, entity, r.row_id, 'local', { summary: 'مستني رفع' + diffText })
    } else if (idx >= 0 && !serverNewer && entity !== 'sales') {
      // 489: فاتورة موجودة في السحابة رقمها من السحابة حتى لو نسختنا المحلية «أحدث»
      // 585: وده **بس** لو فيه نسخة محلية. الصف الجديد من جهاز تاني لازم ينزل.
      skippedOlder += 1
      noteSkip(r.entity, r.row_id, 'server-not-newer')
      continue
    }
    if (revTie && localSig !== signature((r.payload || {}) as Record<string, unknown>)) {
      // حالة مستحيلة بعد `rev` — لو حصلت، بنسجّلها وبنعرضها، ومفيش «متزامن» كاذب
      logConflict(next, entity, r.row_id, 'server', { summary: 'نسختين بنفس رقم الإصدار وبقيم مختلفة — اتاخدت نسخة السيرفر' })
      noteOverwritten({
        at: new Date().toISOString(),
        entity,
        rowId: r.row_id,
        localAt,
        serverAt,
        localValue: localSig,
        serverValue: signature((r.payload || {}) as Record<string, unknown>),
        summary: 'نسختين بنفس رقم الإصدار وبقيم مختلفة — اتاخدت نسخة السيرفر'
      })
    }
    // 538: حركات المخزون والأصناف **ما تتسالش أبدًا** بسبب تعارض نسخ: النسخة
    // المحلية تفضل وبتترفع، وبيتسجل تعارض للمراجعة بدل ما الحركة تختفي.
    // 553: بيانات التشغيل (مخزون، ورديات، أصناف، فواتير) ما تتسالش أبدًا بسبب
    // تعارض نسخ — النسخة المحلية تفضل وبتترفع.
    const keepLocalAlways =
      entity === 'stockMoves' || entity === 'stockItems' || entity === 'shifts' || entity === 'products' || entity === 'sales'
    if (keepLocalAlways && locallyChanged && idx >= 0) {
      logConflict(next, entity, r.row_id, 'local', { summary: 'نسخة الجهاز محفوظة وبتترفع — السحابة فيها نسخة مختلفة' })
      // 553/559: بتتعلم «مستنية رفع» في قايمة — الكتابة على التخزين مرة واحدة
      pullKeepDirty.push({ entity, id: r.row_id })
      keptLocalCount += 1
      continue
    }
    // 553: نفس القاعدة لباقي الكيانات — لو المحلي أحدث أو السيرفر مفيهوش نسخة،
    // المحلي يفضل ويتعلم للرفع بدل ما يترمي
    if (locallyChanged && idx >= 0 && !serverNewer && !pendingLocal) {
      pullKeepDirty.push({ entity, id: r.row_id })
      keptLocalCount += 1
      continue
    }
    if (locallyChanged && serverNewer && !pendingLocal) {
      // السيرفر أحدث فعلًا: بيتطبق، والتعديل المحلي الأقدم بيتسجل بالقيمتين
      const localValue = idx >= 0 ? signature(list[idx]) : ''
      const serverValue = r.payload ? signature(r.payload as Record<string, unknown>) : ''
      const summary = describeChange(idx >= 0 ? (list[idx] as Record<string, unknown>) : undefined, r.payload as Record<string, unknown>)
      logConflict(next, entity, r.row_id, 'server', { localValue, serverValue, localAt, serverAt, summary: summary + diffText })
      noteOverwritten({
        at: new Date().toISOString(),
        entity,
        rowId: r.row_id,
        localAt,
        serverAt,
        localValue,
        serverValue,
        // 562: السطر لازم يقول حاجة مفهومة دايمًا — الفاضي كان بيظهر كأنه «مفيش سبب»
        summary:
          summary ||
          diffText ||
          `نسخة السيرفر أحدث (${entity}${entity === 'branches' || entity === 'users' ? ' — تعريف مشترك بين الأجهزة' : ''})`
      })
    }
    if (r.deleted) {
      /**
       * 558 (P0 — مستند ضريبي اتمسح): **ممنوع أي مسح لصف عليه ICV أو هاش
       * سلسلة.** حصل إن فاتورة #3613 كانت بنسختين، وبعد المزامنة اختفت نسخة
       * كاملة من الجهازين. المستند المُصدر مايتمسحش أبدًا — لا بتصادم ولا
       * بتنضيف ولا بدمج. بنرفض المسح ونسجّله للمراجعة.
       */
      const issuedLocal =
        idx >= 0 &&
        (Number((list[idx] as { icv?: number }).icv || 0) > 0 || !!(list[idx] as { zatcaChain?: { hash?: string } }).zatcaChain?.hash)
      const issuedIncoming =
        !!r.payload && (Number((r.payload as { icv?: number }).icv || 0) > 0 || !!(r.payload as { zatcaChain?: { hash?: string } }).zatcaChain?.hash)
      if (issuedLocal || issuedIncoming) {
        refusedDeletes.push({ entity, id: r.row_id })
        refusedDeletesCount += 1
        noteSkip(entity, r.row_id, 'refused-delete-issued-doc')
        if (typeof console !== 'undefined') console.warn('[sync] refused to delete an issued document', entity, r.row_id)
        continue
      }
      if (idx >= 0) {
        next[entity] = list.filter((x) => String(x.id) !== r.row_id) as never
        removed += 1
      }
      if (snap[entity]) delete snap[entity][r.row_id]
      if (r.updated_at) snap[atBucket] = { ...(snap[atBucket] || {}), [r.row_id]: r.updated_at }
      continue
    }
    if (!r.payload) {
      errorSkipped += 1
      noteSkip(r.entity, r.row_id, 'no-payload')
      continue
    }
    // 390: الدمج حقل بحقل — الحقل الأحدث بس هو اللي بيتغيّر، مش الصف كله
    // 486 (P0): صف الفاتورة المرفوع **السحابة تكسب فيه بالكامل** — الرقم والحالة
    // المالية والـsynced. الدمج حقلاً بحقل كان بيسيب رقم محلي قديم جنب رقم السحابة،
    // فتظهر فاتورتين بنفس الرقم على نفس الجهاز.
    // 489: **وجود الصف في السحابة هو الحاكم** — مش العلم المحلي. الرفع نفسه لو
    // نجح، الرقم اتقفل في السحابة. العلم المحلي بيحدد بس هل الصف محتاج يتدفع.
    const cloudWins = entity === 'sales' && idx >= 0
    const merged = idx >= 0 && !cloudWins ? mergeByField(list[idx] as Record<string, unknown>, r.payload as Record<string, unknown>) : { ...r.payload }
    // 392: النسخة اللي عندنا بقت مبنية على نسخة السيرفر دي — وقتها هو المرجع
    const row = { ...merged, id: r.row_id, __sat: serverAt, __rev: serverRev } as Record<string, unknown>
    // a closed shift never reopens: a device that went stale must not put the
    // drawer back to "open" in the cloud (it then blocks deleting the account)
    if (entity === 'shifts' && idx >= 0) {
      const local = list[idx] as { closedAt?: string }
      const incoming = row as { closedAt?: string }
      if (local.closedAt && !incoming.closedAt) {
        skippedOlder += 1
        noteSkip(entity, r.row_id, 'shift-already-closed')
        continue
      }
    }
    if (idx >= 0) {
      // identical row: nothing to write, and no re-render on every sync round
      if (signature(list[idx]) === signature(row)) {
        snap[entity] = { ...(snap[entity] || {}), [r.row_id]: signature(row) }
        if (r.updated_at) snap[atBucket] = { ...(snap[atBucket] || {}), [r.row_id]: r.updated_at }
        continue
      }
      list[idx] = row
    } else list.push(row)
    next[entity] = list as never
    snap[entity] = { ...(snap[entity] || {}), [r.row_id]: signature(row) }
    if (r.updated_at) snap[atBucket] = { ...(snap[atBucket] || {}), [r.row_id]: r.updated_at }
    applied += 1
  }
  return { applied, removed, maxSeen, maxRev, outOfScope, skippedOlder, unknownEntity, errorSkipped, same, keptLocalCount, refusedDeletesCount, skips }
}

/**
 * The money tables are pulled in full, not incrementally: an invoice or a shift
 * that one device missed used to stay missing forever (the pull cursor was the
 * device's own clock, so any clock difference hid rows for good). A shop has a
 * few hundred invoices, so reading them is cheap and the drawer always matches.
 */
const MONEY_ENTITIES = ['sales', 'shifts', 'paymentTxns', 'paymentAccounts'] as const

/** Pulls other devices' changes since the last pull and merges them into `data`. */
export async function pullChanges(
  data: Tables,
  businessId: string,
  cloudKey: string,
  scope: BranchScope = undefined
): Promise<PullResult> {
  const st = getState()
  const key = encodeURIComponent(cloudKey)
  const sameAccount = st.cloudKey === cloudKey
  // 510: المؤشر بقى **rev** اللي السيرفر بيحطه (bigint من sequence في trigger).
  // قبل كده كان `updated_at`، والرفع بيبعته من **ساعة الجهاز** — فأي فرق ثانية
  // بين ساعة الجهاز والسيرفر كان بيخلّي صفوف تتخطى **للأبد** (فاتورة #3532 ضاعت
  // كده). مفيش قيمة من ساعة الجهاز تدخل في المؤشر تاني.
  // 473 (P0): جهاز جديد أو تخزين متمسوح = مستند فاضي. المستند الفاضي **مش** بياخد
  // فرق تاريخ — بياخد كل الصفوف، وإلا المطعم بيقوم فاضي والسحب بيقول «تم».
  const looksEmpty = !(data.products || []).length && !(data.sales || []).length
  const sinceRev = !looksEmpty && sameAccount && Number(st.lastRev) > 0 ? Number(st.lastRev) : 0

  const me = deviceId()
  const snap = getSnap()
  const next: Tables = { ...data }
  let applied = 0
  let removed = 0
  /** 540: الصفوف اللي السيرفر رجّعها (مش اللي اتطبّقت) — عشان التتبع يفرّق */
  let fetched = 0
  /** 540: صفوف اتخطت لأن نسخة السيرفر أقدم أو برّه النطاق */
  let skipped = 0
  /** 556: صفوف محتواها مطابق للموجود — معالجة مش ضايعة */
  let same = 0
  /** 556: صفوف كيان مش معروف أو بلا payload — بتتخطى وبتتحسب */
  let unknownTotal = 0
  let errorTotal = 0
  /** 557: صفوف اتحفظت محليًا (نسختنا أحدث) */
  let keptLocalTotal = 0
  /** 558: محاولات مسح مستند صدر اترفضت */
  let refusedDeleteTotal = 0
  /** 557: صفوف نشاط تاني — بتتخطى وبتتحسب */
  let foreignTotal = 0

  let maxSeen = ''
  /** صفوف فرعها برّه نطاق الجهاز — ماتنزّلتش (واللي عندنا محليًا بيفضل زي ما هو) */
  let outOfScope = 0
  const foreignRows: { entity: string; id: string; businessId: string }[] = []
  const serverDeleted = new Set<string>()

  // 1) incremental pull, paged: a truncated page must never advance the cursor
  // past rows it did not deliver
  // 494: صفحات أصغر = كل طلب أخف، والسحب بيكمّل بالـcursor
  const PAGE = 150
  /**
   * 494: خريطة `entity:id -> __rev` من البيانات المحلية. السحب بقى على مرحلتين:
   * الأول ميتاداتا صغيرة (بدون payload)، وبعدها payload للصفوف اللي `rev` بتاعها
   * **مختلف** عن اللي عندنا بس. قبل كده كل دورة كانت بتنزّل payload لكل صف
   * بيجي من السيرفر حتى لو محتواه عندنا بالحرف.
   */
  const revIndex = new Map<string, number>()
  for (const [entity, list] of Object.entries(next as unknown as Record<string, unknown[]>)) {
    if (!Array.isArray(list)) continue
    for (const row of list as { id?: string; __rev?: number }[]) {
      const id = String(row?.id || '')
      if (id) revIndex.set(`${entity}:${id}`, Number(row?.__rev || 0))
    }
  }
  let cursor = sinceRev
  let incomplete = false
  let maxRev = 0
  // 587: كل كتابة على المخزن السحابي أثناء السحب بتتأجل لكتابة واحدة في الآخر
  // (moneyStale بتتعرّف برّه الـtry عشان تفضل في نطاق الدالة بعد الـfinally)
  let moneyStale = false
  beginRemoteBatch()
  try {
  for (let page = 0; page < 60; page++) {
    if (page === 59) incomplete = true
    const meta = await rest<{ entity: string; row_id: string; rev: number; deleted: boolean }[]>(
      `sync_rows?cloud_key=eq.${key}&entity=neq.auditLog&rev=gt.${cursor}&order=rev.asc&limit=${PAGE}&select=entity,row_id,rev,deleted`,
      {},
      8_000
    )
    if (!meta.length) break
    // 410: السجل يفضل على السيرفر — مابنزّلوش للجهاز
    for (const x of meta) if (x.deleted) serverDeleted.add(`${x.entity}:${x.row_id}`)
    const pageMax = meta.reduce((acc, m) => Math.max(acc, Number(m.rev) || 0), 0)
    const changed = meta.filter((m) => m.entity !== 'auditLog' && revIndex.get(`${m.entity}:${m.row_id}`) !== Number(m.rev))
    const rows = changed.length
      ? await rest<SyncRow[]>(
          `sync_rows?cloud_key=eq.${key}&rev=in.(${changed.map((m) => Number(m.rev)).join(',')})&select=entity,row_id,rev,deleted,payload`
        )
      : []
    const pageRows = rows.filter((x) => x.entity !== 'auditLog')
    const r = applyRows(pageRows, next, snap, me, businessId, foreignRows, scope)
    /**
     * 585 (P0): **المؤشر مايتقدّمش على صفوف ما اتعالجتش.** كان المؤشر بياخد
     * `pageMax` من الميتاداتا حتى لو ولا صف اتطبّق، فالفاتورة تتفوّت للأبد
     * (B شاف `lastRev` بيتقدّم و`applied=0` و#3576 عمرها ما وصلت).
     * دلوقتي: صفحة فيها صفوف وما اتطبّقش ولا واحد منها = وقوف هنا، المؤشر
     * يفضل مكانه، والصفوف تتحاول تاني الدورة الجاية — وبنسجلها للمراجعة.
     */
    /**
     * 587: **تصنيف التخطي.** الصفوف اللي السيرفر عنده نسخة أحدث منها بتتخطى
     * بشكل طبيعي (`skippedOlder`) وما تتسجلش في `stalls`. اللي يتسجل ويوقف
     * المؤشر هو الحالات اللي مالهاش تفسير: كيان مش معروف، أو صف بلا payload.
     */
    /**
     * 556 (P0): **كيان مجهول بيتخطى، مش بيوقف السحب.** قبل كده 4 صفوف من كيان
     * جديد قفلوا السحب عند أول صفحة (`applied=0` والصفوف اللي بعدهم عمرها ما
     * وصلت) — وده اللي منع الفواتير تتنقل بين الأجهزة في أي اتجاه.
     * الكود لازم يبقى متوافق مع الأحدث: أي كيان جديد يتسجل ويتخطى، والسحب يكمل.
     */
    if (r.unknownEntity > 0 || r.errorSkipped > 0) {
      unknownTotal += r.unknownEntity
      errorTotal += r.errorSkipped
      if (typeof console !== 'undefined')
        console.warn('[sync] skipped unknown/error rows (not blocking)', { page, unknown: r.unknownEntity, errors: r.errorSkipped })
    }
    if (pageMax > maxRev) maxRev = pageMax
    for (const s2 of r.skips) if (pullSkips.length < 20) pullSkips.push(s2)
    same += r.same
    keptLocalTotal += r.keptLocalCount
    refusedDeleteTotal += r.refusedDeletesCount
    foreignTotal += r.skips.filter((x) => x.reason === 'foreign-business').length
    applied += r.applied
    fetched += pageRows.length
    skipped += r.skippedOlder + (r.outOfScope || 0)
    outOfScope += r.outOfScope || 0
    removed += r.removed
    if (r.maxSeen > maxSeen) maxSeen = r.maxSeen
    if (r.maxRev > maxRev) maxRev = r.maxRev
    if (meta.length < PAGE) break
    const last = Number(meta[meta.length - 1].rev) || 0
    if (!last || last === cursor) break
    cursor = last
    incomplete = false
  }

  // 2) money reconcile: every 5 minutes the invoices and shifts are read whole
  // 542: مطابقة الفلوس كل 30 دقيقة وبحد أقصى 3 صفحات × 500 — كانت كل 5 دقايق
  // بصفحات 1000 وبتاكل 13 ثانية من الدورة
  const MONEY_EVERY_MS = 30 * 60 * 1000
  moneyStale = !st.lastMoney || Date.now() - new Date(st.lastMoney).getTime() > MONEY_EVERY_MS
  if (moneyStale) {
    /**
     * 583: **مطابقة الفلوس على آخر 7 أيام، والأحدث الأول.** كانت بتقرأ تاريخ
     * الحساب كله بـ`offset` (٣ صفحات × 500) كل 30 دقيقة — كل صفحة `offset`
     * على جدول كبير = مسح كامل على السيرفر، والدورة كانت بتاكل 10 ثواني لما
     * الصفوف تيجي. دلوقتي: مرشّح `updated_at` آخر 7 أيام، وترتيب بالـ`rev`
     * تنازلي، وصفحتين كحد أقصى، والتقدّم بـ`rev=lt.` بدل `offset`.
     */
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    let moneyRev = 0
    for (let page = 0; page < 2; page++) {
      // eslint-disable-next-line no-await-in-loop
      const moneyMeta = await rest<{ entity: string; row_id: string; rev: number; deleted: boolean }[]>(
        `sync_rows?cloud_key=eq.${key}&entity=in.(${MONEY_ENTITIES.join(',')})&updated_at=gte.${encodeURIComponent(weekAgo)}${moneyRev ? `&rev=lt.${moneyRev}` : ''}&order=rev.desc&limit=500&select=entity,row_id,rev,deleted`
      )
      if (!moneyMeta.length) break
      moneyRev = Number(moneyMeta[moneyMeta.length - 1].rev) || 0
      // 494: الفلوس بتتطابق بالميتاداتا الأول — الـpayload بيتنزّل للمتغيّر بس
      const moneyChanged = moneyMeta.filter((m) => revIndex.get(`${m.entity}:${m.row_id}`) !== Number(m.rev))
      const money = moneyChanged.length
        ? await rest<SyncRow[]>(
            `sync_rows?cloud_key=eq.${key}&rev=in.(${moneyChanged.map((m) => Number(m.rev)).join(',')})&select=entity,row_id,rev,deleted,payload`
          )
        : []
      const r = applyRows(money, next, snap, me, businessId, foreignRows, scope)
      applied += r.applied
      outOfScope += r.outOfScope || 0
      removed += r.removed
      if (r.maxRev > maxRev) maxRev = r.maxRev
      if (moneyMeta.length < 500) break
    }
  }

    /**
     * 546: **سجل التدقيق بينزل على الجهاز.** كان مستثنى من السحب بالقصد
     * (`entity=neq.auditLog`)، فجهاز جديد كان بياخد 42 صف بدل 9,957. دلوقتي
     * بيتسحب بمؤشره الخاص `lastAuditRev` وبحد أقصى 500 صف في الدورة — عشان
     * الحجم مايبطّأش اللمّ، والجهاز يكمّل باقي السجل في الدورات اللي بعده.
     */
    try {
      const auditFrom = Number(getState().lastAuditRev || 0)
      let auditCursor = auditFrom
      let auditGot = 0
      for (let page = 0; page < 2 && auditGot < 500; page++) {
        // eslint-disable-next-line no-await-in-loop
        const auditMeta = await rest<{ row_id: string; rev: number; deleted: boolean }[]>(
          `sync_rows?cloud_key=eq.${key}&entity=eq.auditLog&rev=gt.${auditCursor}&order=rev.asc&limit=250&select=entity,row_id,rev,deleted`,
          {},
          8_000
        )
        if (!auditMeta.length) break
        const auditRowsPull = await rest<SyncRow[]>(
          `sync_rows?cloud_key=eq.${key}&rev=in.(${auditMeta.map((m) => Number(m.rev)).join(',')})&select=entity,row_id,rev,deleted,payload`
        )
        const ra = applyRows(auditRowsPull, next, snap, me, businessId, foreignRows, scope)
        fetched += auditRowsPull.length
        same += ra.same
        keptLocalTotal += ra.keptLocalCount
        refusedDeleteTotal += ra.refusedDeletesCount
        skipped += ra.skippedOlder
        applied += ra.applied
        removed += ra.removed
        auditGot += auditRowsPull.length
        /**
         * 548 (P0): **المؤشر مايتقدّمش غير لما الصفوف تتكتب فعلًا.** كان بيتقدّم
         * من الميتاداتا مهما حصل، والصفوف تتقص عند التخزين — فالعدد يثبت والمؤشر
         * يعدّي. دلوقتي: لو ولا صف اتعالج، بنقف والمؤشر يفضل مكانه.
         */
        // 556: نفس القاعدة — بنسجل ونكمّل، مش بنوقف السحب
        if (ra.unknownEntity > 0 || ra.errorSkipped > 0) {
          unknownTotal += ra.unknownEntity
          errorTotal += ra.errorSkipped
        }
        const handledAudit = ra.applied + ra.skippedOlder + ra.removed + ra.same
        if (handledAudit === 0 && auditRowsPull.length > 0) {
          pullStalls.push({ rev: auditCursor, fetched: auditRowsPull.length, page, applied: 0, older: 0, unknown: ra.unknownEntity, errors: ra.errorSkipped })
          if (typeof console !== 'undefined') console.warn('[sync] audit page without progress', { fetched: auditRowsPull.length })
        }
        auditCursor = auditMeta.reduce((acc, m) => Math.max(acc, Number(m.rev) || 0), auditCursor)
        if (auditMeta.length < 250) break
      }
      if (auditCursor > auditFrom) setState({ ...getState(), lastAuditRev: auditCursor })
    } catch (e) {
      /**
       * 548: **فشل سحب السجل بيتسجل مش بيتخبى.** كان `catch` فاضي، فأي رفض
       * من السيرفر (استعلام ثقيل/مهلة) كان بيخلي السجل واقف من غير أي أثر.
       */
      if (typeof console !== 'undefined') console.warn('[sync] audit pull failed', String((e as Error)?.message || e))
      try {
        const raw = localStorage.getItem('mkp-sync-errors')
        const list = raw ? (JSON.parse(raw) as Record<string, unknown>[]) : []
        list.unshift({ at: new Date().toISOString(), endpoint: 'pull:auditLog', status: Number((e as { status?: number })?.status) || 0, message: String((e as Error)?.message || e).slice(0, 300) })
        localStorage.setItem('mkp-sync-errors', JSON.stringify(list.slice(0, 10)))
      } catch {
        /* ignore */
      }
    }
  } finally {
    endRemoteBatch()
  }

  // 485 (P0): **ممنوع السحب يمسح صف محلي مش موجود على السيرفر.** الدمج كان
  // بيبني المستند من صفوف السيرفر، فأي صف محلي لسه مرفوعش (أو اترفض) كان
  // بيختفي مع أول pull — كده ضاعت فاتورة #3537 واتمسح صف منتج في الاختبار.
  // الصف بيرجع للنسخة الجديدة، ويتسجل عدده، إلا لو محليًا معلّم حذف أو السيرفر
  // نفسه باعت tombstone.
  const keptLocal: { entity: string; id: string }[] = []
  {
    const tombs = getTombstones()
    for (const entity of ENTITIES) {
      const list = (next as unknown as Record<string, Record<string, unknown>[]>)[entity]
      if (!Array.isArray(list)) continue
      const ids = new Set(list.map((r) => String((r as { id?: string })?.id || '')))
      const localList = ((data as unknown as Record<string, Record<string, unknown>[]>)[entity] || []) as Record<string, unknown>[]
      if (!Array.isArray(localList)) continue
      const t = tombs[entity] || {}
      for (const row of localList) {
        const id = String((row as { id?: string })?.id || '')
        if (!id || ids.has(id) || t[id] || serverDeleted.has(`${entity}:${id}`)) continue
        list.push(row)
        ids.add(id)
        keptLocal.push({ entity, id })
      }
    }
    if (keptLocal.length && typeof console !== 'undefined')
      console.info('[sync] kept local rows missing on the server', keptLocal.slice(0, 10))
  }
  // 559: كتابة واحدة لكل الصفوف بدل كتابة لكل صف
  if (pullKeepDirty.length) {
    try {
      const dirty = readDirty()
      const now = new Date().toISOString()
      for (const d of pullKeepDirty) dirty[d.entity] = { ...(dirty[d.entity] || {}), [d.id]: now }
      writeDirty(dirty)
    } catch {
      /* ignore */
    }
    pullKeepDirty = []
  }
  setSnap(snap)
  // 485: تشخيص مرئي لكل سحب — «pull: cursor=… → N صفوف» عشان أي جهاز متأخر يبان
  // من السجل بدل ما يفضل يرفع ومايستقبلش
  if (typeof console !== 'undefined')
    console.info('[sync] pull', { rev: sinceRev, applied, removed, cloudKey })
  setState({
    ...getState(),
    lastMoney: moneyStale ? new Date().toISOString() : st.lastMoney,
    cloudKey
  })
  // 473.2: المؤشر بيتكتب **بعد** ما الصفوف تتحفظ محليًا — `commitPullCursor`.
  /**
   * 556 (P0): **قاعدة القياس.** كل صف بيتجاب لازم يتحسب: اتطبّق · كان مطابق ·
   * اتخطى · اتشال. أي صف مش محسوب معناه إنه ضاع — وساعتها المؤشر **مايتقدّمش**
   * (بنرجّعه لقيمته القديمة) عشان الصف يتجاب تاني الدورة الجاية بدل ما يتخطى للأبد.
   */
  const accounted = applied + same + skipped + removed + unknownTotal + errorTotal + keptLocalTotal + foreignTotal + refusedDeleteTotal
  const unaccounted = Math.max(0, fetched - accounted)
  /**
   * 556: لو جبنا صفوف والمؤشر مااتحركش، ده عطل — بنسجله بصوت عالي مرة كل دورة
   * بدل ما نستنى راوند مراجعة.
   */
  if (fetched > 0 && (maxRev || sinceRev) === sinceRev && typeof console !== 'undefined') {
    console.warn('[sync] pull made no cursor progress', { fetched, applied, same, skipped, unknownTotal, errorTotal, sinceRev })
  }
  if (unaccounted > 0 && typeof console !== 'undefined') {
    console.warn('[sync] unaccounted rows — cursor held', { fetched, accounted, unaccounted })
  }
  return {
    applied,
    removed,
    fetched,
    same,
    skipped,
    keptLocalCount: keptLocalTotal,
    unaccounted,
    tables: applied || removed || keptLocal.length ? next : null,
    /**
     * 562 (انحدار): **قاعدة تثبيت المؤشر اتشدّت أكتر من اللازم.** لو المؤشر
     * اتثبّت في دورة فيها شغل حقيقي، الجهاز بيفضل يعيد نفس الصفحة للأبد ومحدش
     * بيوصل للصفوف اللي بعدها — وده اللي وقّف اتجاه B→A. القاعدة دلوقتي:
     * المؤشر يثبت **بس** لو مفيش أي صف اتعالج في الدورة (`applied + same = 0`).
     */
    cursor: unaccounted > 0 && applied + same === 0 ? sinceRev : maxRev || sinceRev,
    keptLocal,
    outOfScope
  }
}

/**
 * 492: أعلى رقم معروف للنشاط = أعلى رقم فاتورة في السحابة أو أعلى `to` في
 * البلوكات المحجوزة — عشان البلوك الجديد يبدأ بعده بالظبط (فجوة صفر).
 */
let hkMemo: { key: string; at: number; max: number } | null = null

/**
 * 494: أعلى رقم معروف بيتحسب **مرة واحدة** في الجلسة (TTL 10 دقايق) بدل كل
 * بيعة. الحساب بيسحب آلاف صفوف الفواتير من السيرفر، وكان بيتكرر مع كل فاتورة
 * ويزوّد الضغط على استعلامات بطيئة أصلًا.
 */
export function bumpHighestKnownNumber(cloudKey: string, n: number) {
  if (!hkMemo || hkMemo.key !== cloudKey) return
  if (Number(n) > hkMemo.max) hkMemo = { ...hkMemo, max: Number(n) }
}

export async function highestKnownNumber(cloudKey: string, businessId: string): Promise<number> {
  const memo = hkMemo
  if (memo && memo.key === cloudKey && Date.now() - memo.at < 10 * 60 * 1000) return memo.max
  const key = encodeURIComponent(cloudKey)
  let max = 0
  // 497: **كل** أرقام الفواتير في السحابة، مش آخر 500 بس — رقم قديم عالي (زي 3401)
  // لازم يدخل في الحساب، وإلا البلوك الجديد هيصدره تاني.
  for (let page = 0; page < 3; page++) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const sales = await rest<{ payload?: { number?: number } }[]>(
        `sync_rows?cloud_key=eq.${key}&entity=eq.sales&select=payload&limit=1000&offset=${page * 1000}`
      )
      if (!sales.length) break
      for (const r of sales) max = Math.max(max, Number(r.payload?.number) || 0)
      if (sales.length < 1000) break
    } catch {
      break
    }
  }
  try {
    // 494: بلوكات الأرقام بحمولة كبيرة — بنسحبها صفحات صغيرة (200) بدل 1000 مرة واحدة
    for (let page = 0; page < 5; page++) {
      // eslint-disable-next-line no-await-in-loop
      const blocks = await rest<{ payload?: { to?: number } }[]>(
        `sync_rows?cloud_key=eq.${key}&entity=eq.numblock&select=payload&limit=200&offset=${page * 200}`
      )
      if (!blocks.length) break
      for (const b of blocks) max = Math.max(max, Number(b.payload?.to) || 0)
      if (blocks.length < 200) break
    }
  } catch {
    /* ignore */
  }
  hkMemo = { key: cloudKey, at: Date.now(), max }
  return max
}

/**
 * 488: حجز بلوك أرقام فواتير (100 رقم) — ذرّي بقيد UNIQUE على `sync_rows`:
 * أول جهاز بيكتب `blk-<biz>-<n>` بيكسب، والتاني بياخد 409 وبيجرب اللي بعده.
 */
export async function reserveNumberBlock(
  cloudKey: string,
  businessId: string,
  from: number,
  to: number,
  index: number
): Promise<{ ok: boolean; conflict?: boolean }> {
  try {
    /**
     * 540: ده **الـPOST الوحيد** في المشروع اللي مش upsert — وده مقصود: حجز
     * بلوك أرقام بيعتمد على قيد UNIQUE، والـ409 هنا معناه «البلوك ده محجوز
     * لجهاز تاني» وبنكمّل على البلوك اللي بعده. مش خطأ، ومش جزء من رفع الصفوف.
     */
    // 541: مرة واحدة لكل جلسة وبمهلة 5 ثواني — الحجز مايعلّقش الدورة
    const triedKey = `mkp-numblock-try-${cloudKey}`
    try {
      const last = Number(sessionStorage.getItem(triedKey) || 0)
      if (last && Date.now() - last < 10 * 60_000) return { ok: false, conflict: true }
      sessionStorage.setItem(triedKey, String(Date.now()))
    } catch {
      /* ignore */
    }
    await rest<unknown>('sync_rows', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
      body: JSON.stringify({
        cloud_key: cloudKey,
        entity: 'numblock',
        row_id: `blk-${businessId}-${index}`,
        payload: { from, to, device: deviceId(), at: new Date().toISOString() },
        rev: 1
      })
    })
    return { ok: true }
  } catch (e) {
    const status = (e as { status?: number }).status
    // 409 = البلوك محجوز لجهاز تاني (قيد UNIQUE على sync_rows)
    if (status === 409 || /duplicate key|23505/i.test(String((e as Error)?.message || ''))) {
      // 568: حجز بلوك محجوز **سلوك طبيعي** — مش خطأ، ومش بيظهر في الواجهة.
      // بيتسجل في التشخيص بس (مش في `mkp-last-sync-error`).
      try {
        const raw = localStorage.getItem('mkp-diag-numblock')
        const list = raw ? (JSON.parse(raw) as unknown[]) : []
        list.unshift({ at: new Date().toISOString(), note: 'block already reserved' })
        localStorage.setItem('mkp-diag-numblock', JSON.stringify(list.slice(0, 20)))
      } catch {
        /* ignore */
      }
      return { ok: false, conflict: true }
    }
    return { ok: false }
  }
}

/** 473.2: يثبّت مؤشر السحب بعد نجاح الكتابة المحلية (مش قبلها).
 *  510: المؤشر رقم rev من السيرفر، مش وقت جهاز. */
export function commitPullCursor(rev: number) {
  const r = Math.floor(Number(rev) || 0)
  const st = getState()
  // 494: السحب حصل فعلًا — `lastPull` بيتكتب حتى لو السيرفر رجّع rev = 0
  // (جهاز على حساب مفيهوش صفوف). قبل كده كان بيرجع من غير ما يكتب حاجة،
  // فالشاشة تقول `lastPull: ""` كأن مفيش سحب حصل.
  if (!r) {
    if (!st.lastPull) setState({ ...st, lastPull: new Date().toISOString() })
    return
  }
  if (Number(st.lastRev) >= r) return
  setState({ ...st, lastRev: r, lastPull: new Date().toISOString() })
}

/**
 * 473: بناء كامل من السحابة — كل الصفوف، بدون فلتر تاريخ، وبدون سطر السجل.
 * بيستخدمه زرار «إعادة تحميل البيانات من السحابة» وخطة النجاة لأي جهاز فاضي.
 */
export async function bootstrapPull(
  data: Tables,
  cloudKey: string,
  scope: BranchScope = undefined
): Promise<{ applied: number; removed: number; rows: number; existing: number; rejected: number; tables: Tables | null; cursor: number }> {
  const key = encodeURIComponent(cloudKey)
  const me = deviceId()
  const snap = getSnap()
  const next: Tables = { ...data }
  let applied = 0
  pullKeepDirty = []
  let removed = 0
  let rows = 0
  let maxSeen = ''
  let maxRev = 0
  // 512: الزر بقى **إصلاح فعلي** مش إعادة تطبيق أعمى. أول حاجة بنقرا كل صفوف
  // السيرفر ونشوف الـids الناقصة محليًا **بالظبط**، وبعدين نضيفها هي بس.
  // قبل كده كان بيعيد نفس `applyRows` اللي بترفض الصفوف اللي مش عاجباها
  // (فشل السحب 624 و«اتطبّق 0») — وطريق الإنقاذ نفسه كان مكسور.
  const serverRows: SyncRow[] = []
  for (let page = 0; page < 60; page++) {
    // eslint-disable-next-line no-await-in-loop
    const chunk = await rest<SyncRow[]>(
      `sync_rows?cloud_key=eq.${key}&entity=neq.auditLog&order=rev.asc&limit=1000&offset=${page * 1000}`
    )
    if (!chunk.length) break
    rows += chunk.length
    serverRows.push(...chunk)
    if (chunk.length < 1000) break
  }
  // الصفوف اللي موجودة عندنا بالـid — أي id مش هنا يبقى **ناقص** ويتضاف
  const have: Record<string, Set<string>> = {}
  for (const e of ENTITIES) {
    const list = (next[e as Entity] as unknown as { id?: string }[]) || []
    have[e] = new Set(list.map((x) => String(x.id)))
  }
  const addedPerEntity: Record<string, number> = {}
  const tombstoned: string[] = []
  let rejected = 0
  for (const r of serverRows) {
    if (r.rev && r.rev > maxRev) maxRev = r.rev
    if (r.updated_at && r.updated_at > maxSeen) maxSeen = r.updated_at
    if (!(ENTITIES as readonly string[]).includes(r.entity)) continue
    const entity = r.entity as Entity
    const set = have[entity]
    if (!set) continue
    if (set.has(r.row_id)) continue // موجود عندنا: الزر مابيلمسش الموجود
    // نطاق الفرع: صف فرع تاني ماينزلش على الجهاز ده
    if (scope && scope !== 'all' && !keepRow(scope, r.payload as { branchId?: string } | null)) {
      rejected += 1
      continue
    }
    if (r.deleted || !r.payload) {
      rejected += 1
      // 517: السطر بيقول الحقيقة — دول صفوف **محذوفة/فاضية على السيرفر**، وباسمها
      if (tombstoned.length < 10) tombstoned.push(`${r.entity}.${r.row_id}${r.deleted ? '(deleted)' : '(no-payload)'}`)
      continue
    }
    const row = { ...(r.payload as Record<string, unknown>), id: r.row_id, __sat: r.updated_at, __rev: r.rev } as unknown as Record<string, unknown>
    ;(next[entity] as unknown as Record<string, unknown>[]).push(row)
    set.add(r.row_id)
    addedPerEntity[entity] = (addedPerEntity[entity] || 0) + 1
    applied += 1
  }
  // سطر تشخيص صادق: كام صف على السيرفر، وكام اتضاف، وكام كان محذوف/فاضي
  try {
    const dg = (next.diagnostics || []).slice()
    const detail = Object.entries(addedPerEntity)
      .map(([e, n]) => `${e}+${n}`)
      .join(' ')
    dg.unshift({
      id: 'dg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      at: new Date().toISOString(),
      kind: 'إصلاح من السحابة',
      target: cloudKey,
      detail: `سيرفر=${rows} مضاف=${applied} موجود=${rows - applied - rejected} محذوف-على-السيرفر=${rejected} ${detail}${tombstoned.length ? ' · ' + tombstoned.join(' ') : ''}`.trim()
    } as never)
    next.diagnostics = dg.slice(0, 2000)
  } catch {
    /* ignore */
  }
  setSnap(snap)
  // 483: الأرقام اللي بتتعرض على الشاشة لازم تكون نفس اللي في السجل
  return {
    applied,
    removed,
    rows,
    existing: Math.max(0, rows - applied - rejected),
    rejected,
    tables: applied || removed ? next : null,
    cursor: maxRev
  }
}

/** Forgets what was already uploaded, so the next push sends everything again. */
export function resetSnapshots(entities?: readonly string[]) {
  if (entities && entities.length) {
    const snap = getSnap()
    entities.forEach((e) => delete snap[e])
    setSnap(snap)
    return
  }
  setSnap({})
}

/**
 * 496: إعادة ترقيم الفواتير المتكررة — **قبل الرفع** جوه دورة المزامنة.
 * الفاتورة اللي اترفعت رقمها ثابت؛ اللي لسه محلي (synced === false) هو اللي يتغير.
 */
export function dedupeSaleNumbers(t: Tables): { tables: Tables; changed: number } {
  const sales = t.sales || []
  if (sales.length < 2) return { tables: t, changed: 0 }
  const maxOf = new Map<string, number>()
  for (const s of sales) {
    const b = s.businessId || ''
    maxOf.set(b, Math.max(maxOf.get(b) || 0, Number(s.number) || 0))
  }
  const used = new Map<string, Set<number>>()
  // 498: **الأقدم يفوز** — مش «السحابة تكسب». السحابة نفسها ممكن يكون فيها تكرار،
  // فاللي `createdAt` بتاعه أقدم بيحتفظ برقمه، والباقي بياخد max+1 بالترتيب
  // ويتعلّم «محتاج رفع» فيتصاعد. القاعدة دي بتصلّح نفسها على أي جهاز.
  const ordered = [...sales].sort((a, b) =>
    String(a.createdAt || a.at || '').localeCompare(String(b.createdAt || b.at || ''))
  )
  const fixed = new Map<string, number>()
  const rows: { id: string; from: number; to: number; saleId: string; businessId: string }[] = []
  for (const s of ordered) {
    const b = s.businessId || ''
    const set = used.get(b) || new Set<number>()
    used.set(b, set)
    let n = Number(s.number) || 0
    /**
     * 552 (P0 — مستند ضريبي): **فاتورة جاية من السيرفر مالهاش إعادة ترقيم.**
     * كانت الفاتورة الواحدة تطلع #3577 على جهاز البيع و#3599 على الجهاز الجديد
     * بنفس الهاش ونفس ICV — مستند ضريبي برقمين. القاعدة: الرقم بيتولد مرة
     * واحدة وقت البيع؛ أي صف عليه `__rev` (يعني جاي من السيرفر) بيحتفظ برقمه،
     * والتعارض بيتحل بالهاش/ICV مش بإعادة ترقيم. الترقيم يبقى للصفوف المحلية
     * اللي لسه ما اترفعتش بس.
     */
    const fromServer = Number((s as { __rev?: number }).__rev || 0) > 0
    /**
     * 552: **المستند المُصدر مايتغيّرش رقمه أبدًا.** أي فاتورة عليها ICV أو هاش
     * سلسلة هي مستند ضريبي اتصدر — لو حصل تعارض رقم، بنسجّله للمراجعة ومش
     * بنعيد ترقيمه. إعادة الترقيم بقت للصفوف المحلية اللي لسه ما اترفعتش
     * **و** لسه ما اتصدرتش.
     */
    const issued = Number((s as { icv?: number }).icv || 0) > 0 || !!(s as { zatcaChain?: { hash?: string } }).zatcaChain?.hash
    if (n > 0 && set.has(n) && issued) {
      const at0 = new Date().toISOString()
      const d = (t as { diagnostics?: Record<string, unknown>[] }).diagnostics
      if (Array.isArray(d)) {
        d.unshift({
          id: 'dg' + at0.replace(/[^0-9]/g, '') + Math.random().toString(36).slice(2, 5),
          at: at0,
          kind: 'تعارض رقم فاتورة صادرة',
          target: '#' + n,
          detail: 'فاتورة ' + s.id + ' — الرقم ما اتغيّرش، محتاج مراجعة'
        })
      }
      set.add(n)
      continue
    }
    if (n > 0 && set.has(n) && !fromServer) {
      const next = (maxOf.get(b) || 0) + 1
      maxOf.set(b, next)
      rows.push({ id: 'renum', from: n, to: next, saleId: s.id, businessId: b })
      fixed.set(s.id, next)
      n = next
    }
    if (n > 0) set.add(n)
  }
  if (!rows.length) return { tables: t, changed: 0 }
  const at = new Date().toISOString()
  const diag = (t.diagnostics || []).slice()
  for (const r of rows)
    diag.unshift({ id: 'dg' + at.replace(/[^0-9]/g, '') + Math.random().toString(36).slice(2, 5), at, kind: 'إعادة ترقيم بسبب تعارض مزامنة', target: '#' + r.from + ' → #' + r.to, detail: 'فاتورة ' + r.saleId })
  const auditRows = rows.map((r) => ({
    id: 'aud-renum-' + r.saleId + '-' + Math.random().toString(36).slice(2, 6),
    businessId: r.businessId,
    at,
    who: 'المزامنة',
    action: 'إعادة ترقيم بسبب تعارض مزامنة',
    target: '#' + r.from + ' → #' + r.to,
    extra: 'فاتورة ' + r.saleId
  }))
  return {
    tables: {
      ...t,
      sales: sales.map((s) => (fixed.has(s.id) ? { ...s, number: fixed.get(s.id) as number, synced: false, updatedAt: at } : s)),
      diagnostics: diag.slice(0, 2000),
      auditLog: [...auditRows, ...(t.auditLog || [])] as Tables['auditLog']
    },
    changed: rows.length
  }
}

/** Full sync round: push local changes, then pull others'. */
/**
 * 516: إصلاح محلي — أي حقل قيمته نفس طابعه في `__mt` معناه طابع اتسرّب جوه
 * البيانات (شوفناه في صف `tables`: name/zone/businessId كلهم تواريخ). بنشيل
 * الحقل البايظ من النسخة المحلية، فالصف يتبعت نظيف بدل ما يتعزل كل دورة.
 */
/**
 * 485 (P0): **الدمج مش الاستبدال.** دخول جهاز أو «إعادة تحميل» كانوا بيبنوا
 * المستند من صفوف السيرفر بس، فأي صف محلي **لسه مرفوعش** (بيعة اترفض رفعها،
 * تعديل أوفلاين) كان بيتمسح — فاتورة #3537 ضاعت كده. الدالة دي بتحافظ على
 * الصفوف المحلية اللي مش موجودة على السيرفر ولسه مستنية رفع.
 */
/**
 * 519: آخر نتيجة مزامنة **محفوظة على القرص** — بتتعرض دايمًا على الشاشة من غير
 * ما حد يدوس زرار. الاعتماد على التفاعل وقّف المراجعة 3 جولات، والمستخدم لازم
 * يشوف آخر حالة من غير ما يعمل حاجة.
 */
const LAST_RESULT_KEY = 'mkp-last-sync-result'

export type LastSyncResult = {
  at: string
  /** 528: صفوف مش من فرع الجهاز اتخطت */
  outOfScope?: number
  kind: 'pull' | 'push'
  ok: boolean
  rows?: number
  added?: number
  existing?: number
  tombstoned?: string[]
  keptLocal?: { entity: string; id: string }[]
  foreign?: { entity: string; id: string; businessId: string }[]
  quarantined?: { entity: string; row_id: string }[]
  /** صفوف فرعها برّه نطاق الجهاز — اتخطت */
  outOfScope?: number
  /** 494: صفوف اتخطت في الرفع (فرع برّه النطاق أو كيان مش من الصلاحية) */
  blocked?: number
  /** 506: توزيع الصفوف المرفوعة على الكيانات في الدورة دي */
  byEntity?: Record<string, number>
  /** 502: الصفوف اللي العدّاد شايفها بأسمائها */
  pendingKeys?: string[]
  /** 533: مفاتيح مكررة اتشالت من الدفعة قبل الإرسال */
  deduped?: number
  pushed?: number
  error?: string
}

/**
 * 531: سجل مستقل لآخر خطأ رفع — بيحتوي **كود السيرفر ونصه الخام** زي ما رجعوا.
 * النتيجة العامة (`mkp-last-sync-result`) بتتبني في مكان تاني وممكن تتكتب فوقها
 * برسالة مهلة، فالكود الحقيقي كان بيضيع. ده السجل اللي بيجاوب «إيه اللي السيرفر
 * قاله بالحرف».
 */
const LAST_ERROR_KEY = 'mkp-last-sync-error'

export type LastSyncError = {
  at: string
  endpoint: string
  status: number
  code?: string
  message: string
  details?: string
  hint?: string
  body?: string
  entity?: string
}

/**
 * 541: تتبّع زمني للدورة — كل مرحلة باسمها ومدتها. ده اللي بيحدد **فين** الدورة
 * بتعلّق بدل التخمين. بيتكتب في `mkp-sync-trace` في آخر الدورة (وأول 20 مرحلة).
 */
/**
 * 585: صفوف وصلت من السيرفر وما اتطبّقتش — بتتسجل هنا عشان تبان في التتبع
 * وفي `mkp-sync-errors`، ومؤشر السحب **مايتقدّمش** عليها.
 */
let pullStalls: { rev: number; fetched: number; page: number; applied: number; older?: number; unknown?: number; errors?: number }[] = []
/** 556: أسباب تخطي الصفوف في الدورة — بتظهر في التتبع */
let pullSkips: { entity: string; id: string; reason: string }[] = []
/** 558: محاولات مسح مستند صدر اترفضت */
let refusedDeletes: { entity: string; id: string }[] = []
let traceRows: { stage: string; ms: number; at: string; note?: string }[] = []
let traceLast = 0
/** 544: كل نداء شبكة بيتسجل باسمه ومدته والمرحلة اللي كان فيها */
let netLog: { method: string; path: string; ms: number; stage: string; status?: number }[] = []
let currentStage = 'idle'
export function traceStart() {
  pullStalls = []
  pullSkips = []
  refusedDeletes = []
  traceRows = []
  netLog = []
  currentStage = 'start'
  traceLast = Date.now()
}
export function traceMark(stage: string, note?: string) {
  const now = Date.now()
  traceRows.push({ stage, ms: now - traceLast, at: new Date().toISOString(), ...(note ? { note } : {}) })
  currentStage = stage
  traceLast = now
}
export function traceFlush(extra?: Record<string, unknown>) {
  try {
    localStorage.setItem(
      'mkp-sync-trace',
      JSON.stringify({
        at: new Date().toISOString(),
        stages: traceRows.slice(-40),
        net: netLog.slice(0, 40),
        ...(pullStalls.length ? { stalls: pullStalls.slice(0, 10) } : {}),
        ...(pullSkips.length ? { skips: pullSkips.slice(0, 20) } : {}),
        ...(refusedDeletes.length ? { refusedDeletes: refusedDeletes.slice(0, 20) } : {}),
        ...(extra || {})
      })
    )
  } catch {
    /* ignore */
  }
}

export function saveLastSyncError(e: LastSyncError) {
  try {
    localStorage.setItem(LAST_ERROR_KEY, JSON.stringify(e))
    // 536: تاريخ مختصر — الطلب الفاشل نفسه بيتحفظ حتى لو نجح اللي بعده
    const raw = localStorage.getItem('mkp-sync-errors')
    const list = raw ? (JSON.parse(raw) as LastSyncError[]) : []
    list.unshift(e)
    localStorage.setItem('mkp-sync-errors', JSON.stringify(list.slice(0, 10)))
  } catch {
    /* ignore */
  }
}

export function lastSyncErrors(): LastSyncError[] {
  try {
    const raw = localStorage.getItem('mkp-sync-errors')
    return raw ? (JSON.parse(raw) as LastSyncError[]) : []
  } catch {
    return []
  }
}

export function lastSyncError(): LastSyncError | null {
  try {
    const raw = localStorage.getItem(LAST_ERROR_KEY)
    return raw ? (JSON.parse(raw) as LastSyncError) : null
  } catch {
    return null
  }
}

export function saveLastSync(r: LastSyncResult) {
  try {
    localStorage.setItem(LAST_RESULT_KEY, JSON.stringify(r))
  } catch {
    /* ignore */
  }
}

export function lastSyncResult(): LastSyncResult | null {
  try {
    const raw = localStorage.getItem(LAST_RESULT_KEY)
    return raw ? (JSON.parse(raw) as LastSyncResult) : null
  } catch {
    return null
  }
}

export function mergeLocalOnlyRows(
  cloud: Tables,
  local: Tables
): { tables: Tables; kept: { entity: string; id: string }[] } {
  const out = { ...cloud } as unknown as Record<string, unknown>
  const kept: { entity: string; id: string }[] = []
  for (const entity of ENTITIES) {
    const cloudList = ((out[entity] as unknown as Record<string, unknown>[]) || []).slice()
    const cloudIds = new Set(cloudList.map((r) => String((r as { id?: string })?.id || '')))
    const localList = ((local as unknown as Record<string, unknown>)[entity] as unknown as Record<string, unknown>[]) || []
    if (!Array.isArray(localList) || !localList.length) continue
    for (const row of localList) {
      const id = String((row as { id?: string })?.id || '')
      if (!id || cloudIds.has(id)) continue
      const pending = isRowPending(entity, id) || (row as { synced?: boolean }).synced === false
      if (!pending) continue
      cloudList.push(row)
      cloudIds.add(id)
      kept.push({ entity, id })
    }
    if (cloudList.length) out[entity] = cloudList
  }
  return { tables: out as unknown as Tables, kept }
}

export function repairStampLeaks(t: Tables): { tables: Tables; fixed: { entity: string; id: string; fields: string[] }[] } {
  const out = { ...t } as unknown as Record<string, unknown>
  const fixed: { entity: string; id: string; fields: string[] }[] = []
  for (const entity of ENTITIES) {
    const list = (out[entity] as unknown as Record<string, unknown>[]) || []
    if (!Array.isArray(list)) continue
    let touched = false
    const nextList = list.map((row) => {
      if (!row || typeof row !== 'object') return row
      const mt = (row.__mt && typeof row.__mt === 'object' ? (row.__mt as Record<string, string>) : null) as Record<string, string> | null
      if (!mt) return row
      const bad: string[] = []
      for (const [k, v] of Object.entries(row)) {
        if (k === 'id' || k === '__mt') continue
        if (typeof v === 'string' && mt[k] && v === mt[k]) bad.push(k)
      }
      if (!bad.length) return row
      const clean = { ...row }
      bad.forEach((k) => delete clean[k])
      touched = true
      fixed.push({ entity, id: String(row.id || ''), fields: bad })
      return clean
    })
    if (touched) (out[entity] as unknown) = nextList
  }
  return { tables: out as unknown as Tables, fixed }
}

export async function syncNow(
  data: Tables,
  businessId: string,
  cloudKey: string,
  canWrite?: (perm: string) => boolean,
  scope: BranchScope = undefined
): Promise<{
  pushed: number
  deleted: number
  applied: number
  removed: number
  tables: Tables | null
  cursor: number
  /** 516: صفوف رفضها السيرفر واتعزلت — لازم تبان للمستخدم */
  quarantined: { entity: string; row_id: string; status: number; message: string }[]
  /** 516: حقول بايظة اتصلحت محليًا قبل الرفع */
  repaired: { entity: string; id: string; fields: string[] }[]
  /** 517: صفوف نشاط تاني اتلقت على الجهاز — مبتترفعش */
  foreign: { entity: string; id: string; businessId: string }[]
  /** 485: صفوف محلية مش على السيرفر — اتحفظت مش اتمسحت */
  keptLocal: { entity: string; id: string }[]
  /** صفوف فرعها برّه نطاق الجهاز — اتخطت */
  outOfScope?: number
}> {
  // 516: نصلّح أي طابع اتسرّب جوه البيانات **قبل** أي رفع، وإلا صف واحد يحبس الكل
  const repairedRes = repairStampLeaks(data)
  const fixed = repairedRes.fixed
  const clean = fixed.length ? repairedRes.tables : data
  data = clean
  traceStart()
  await ensureMembership(cloudKey)
  traceMark('membership')
  await refreshClaimCode(cloudKey)
  traceMark('claim-code')
  // the "already uploaded" snapshot is per account: after the platform owner
  // switches accounts it would otherwise send the previous shop's row ids as
  // deletions into the new account's key
  const st = getState()
  if (st.cloudKey && st.cloudKey !== cloudKey) resetSnapshots()
  // 388: جهاز **لسه ما سحبش** الحساب ده لازم ياخد نسخة السحابة الأول، وإلا
  // بياناته الابتدائية تغطي على كل الأجهزة. غير كده: **ادفع الأول وبعدين اسحب** —
  // عشان أي تعديل محلي يتدفع قبل ما أي سحب يلمسه (كان فيه نافذة 2.5 ثانية/60 ثانية
  // بيضيع فيها التعديل ويرجع نسخة السيرفر).
  // 398/394: **اسحب الأول دايمًا** عشان الدمج يحصل مع نسخة السيرفر الحقيقية.
  // قبل كده كنا بندمج مع نسخة محفوظة عند الجهاز، فجهاز ماسحبش كان بيعيد نشر
  // قيم قديمة (ويرجّع حقل اتمسح) لأن الطوابع على النسختين القديمتين متساوية.
  // التعديل المحلي اللي لسه ما اترفع محمي بـ`mkp-local-edits` + `__mt`، فمش بيتغطى.
  const q = await pullChanges(data, businessId, cloudKey, scope)
  // 540: العدّاد لازم يقول الحقيقة — السحب الأول بيسحب، ولو رفعنا حاجة بنعمل
  // سحب تأكيدي تاني، والصفوف اللي بتنزل بتحصل في **التاني**. قبل كده الملاحظة
  // كانت بتقول `applied=0` والصفوف نازلة فعلًا (خطر تشغيلي: المراقبة تقرا غلط).
  // 540: تلات أرقام مع بعض — applied (نزل واتطبّق) · fetched (السيرفر رجّعه) · skipped (اتخطى)
  /**
   * 548 تشخيص: لو `revIndexed` قريب من الصفر، معناها إن `__rev` مش بيتحفظ في
   * المخزن — فكل دورة بتعيد تطبيق نفس الصفوف (`applied` عالي والعدد ثابت).
   */
  const revIndexed = (() => {
    let n = 0
    for (const list of Object.values((data || {}) as unknown as Record<string, unknown[]>)) {
      if (!Array.isArray(list)) continue
      for (const row of list as { __rev?: number }[]) if (Number(row?.__rev || 0) > 0) n += 1
    }
    return n
  })()
  traceMark(
    'pull',
    `applied=${q.applied || 0} same=${q.same || 0} keptLocal=${q.keptLocalCount || 0} fetched=${q.fetched || 0} skipped=${q.skipped || 0} unaccounted=${q.unaccounted || 0} revIndexed=${revIndexed} cursor=${q.cursor || 0}`
  )
  // 410: سحب ناقص = **ممنوع رفع**. جهاز بنسخة ناقصة ممكن يمسح بيانات السيرفر.
  if (q.incomplete) throw Object.assign(new Error('pull-incomplete'), { status: 0, code: 'pull-incomplete' })
  // 496: الترقيم **قبل** الرفع — الدمج ثم إعادة الترقيم ثم الرفع ثم سحب تأكيدي
  const deduped = dedupeSaleNumbers(q.tables || data)
  const merged = deduped.tables
  const p = await pushChanges(merged, businessId, cloudKey, canWrite, scope)
  // 481: جهاز رفع تغييراته لازم يشوف تغييرات الأجهزة التانية في **نفس** الجلسة —
  // قبل كده كان بيفضل شايف أسعار/مخزون/ورديات قديمة لحد الدورة الجاية.
  let after: PullResult | null = null
  if (p.pushed > 0) {
    try {
      after = await pullChanges(merged, businessId, cloudKey, scope)
      // 540: السحب التأكيدي هو اللي بينزّل صفوف الأجهزة التانية بعد الرفع —
      // بيتسجل بعدّاده لوحده عشان التتبع يوضّح الصفوف نزلت فين
      traceMark('pull-confirm', `applied=${after.applied || 0} fetched=${after.fetched || 0} skipped=${after.skipped || 0}`)
    } catch {
      after = null
    }
  }
  const tables = after?.tables || q.tables
  // 484: المؤشر **آخر صف شافه السحب فعلًا** — ممنوع «الوقت الحالي». ساعة الجهاز
  // لو مقدمة على السيرفر، أي صف اتكتب قبله بدقايق بيتخطى للأبد (بيانات مش بتنزل).
  // 510: المؤشر = أعلى **rev** من السيرفر (مش وقت، ومش ساعة جهاز)
  const cursor = Math.max(Number(after?.cursor) || 0, Number(q.cursor) || 0)
  /**
   * 549: **الختم النهائي للتتبع.** `pushChanges` بتختم التتبع في آخرها، فأي مرحلة
   * بعدها (زي `pull-confirm`) كانت بتتكتب في الذاكرة وعمرها ما بتوصل للقرص.
   * بنختم هنا كمان بعد كل المراحل.
   */
  traceMark('sync-end', `applied=${q.applied + (after?.applied || 0)}`)
  traceFlush({ pushed: p.pushed, refused: p.refused || [], applied: q.applied + (after?.applied || 0) })
  return {
    ...p,
    applied: q.applied + (after?.applied || 0),
    removed: q.removed + (after?.removed || 0),
    tables: tables || (deduped.changed ? merged : null),
    cursor,
    quarantined: p.quarantined || [],
    foreign: p.foreign || [],
    keptLocal: [...(q.keptLocal || []), ...(after?.keptLocal || [])],
    outOfScope: (q.outOfScope || 0) + (after?.outOfScope || 0),
    repaired: fixed
  }
}

/** Checks that the configured project answers and that our tables exist. */
export async function checkCloud(cfg: CloudCfg): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${cfg.url}/rest/v1/sync_rows?select=cloud_key&limit=1`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }
    })
    if (res.status === 404) return { ok: false, error: 'tables-missing' }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'key-rejected' }
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: String((e as Error).message || e).slice(0, 120) }
  }
}

/** Sends the "reset your password" email through Supabase auth. */
export async function requestPasswordReset(email: string): Promise<boolean> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  const res = await fetch(`${cfg.url}/auth/v1/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: cfg.key },
    body: JSON.stringify({ email })
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text.slice(0, 160) || `HTTP ${res.status}`)
  }
  return true
}

/**
 * صلاحيات الموظف على السيرفر: المالك بيكتب دور العضو وصلاحياته في sync_members،
 * وبعد كده سياسة الكتابة بتتحقق من الصلاحية قبل أي تعديل على الصفوف.
 * الدالة security definer وبتتحقق من مالك النشاط جواها.
 */
export async function setMemberPerms(
  cloudKey: string,
  email: string,
  role: string,
  perms: string[]
): Promise<boolean> {
  if (!cloudKey || !email) return false
  try {
    const r = await rest<boolean>('rpc/set_member_perms', {
      method: 'POST',
      body: JSON.stringify({ p_cloud_key: cloudKey.trim().toUpperCase(), p_email: email.trim(), p_role: role, p_perms: perms })
    })
    return r === true
  } catch {
    return false
  }
}

/** Everything one business has in the cloud — used to rebuild an account on a new device. */
/**
 * دخول جهاز نضيف بحساب موظف/مالك اتعمل من لوحة المنصة (مالوش مستخدم Supabase).
 *
 * السيرفر بيتحقق من الباسورد بنفسه (crypt/bcrypt) وبعد كده بيرجّع صفوف الحساب
 * — فالجهاز بيقدر يدخل من غير جلسة سحابية، ومفيش أي بيانات بتطلع لحد ما
 * الباسورد يتحقق.
 */
export async function staffRestore(
  email: string,
  password: string
): Promise<{ ok: boolean; error?: string; cloudKey?: string; rows?: Record<string, Record<string, unknown>[]> }> {
  const cfg = getCloudCfg()
  if (!cfg) return { ok: false, error: 'cloud-not-configured' }
  const res = await fetch(`${cfg.url}/rest/v1/rpc/staff_restore`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_email: email.trim().toLowerCase(), p_password: password })
  })
  if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
  const data = (await res.json()) as {
    ok?: boolean
    error?: string
    cloud_key?: string
    rows?: { entity: string; row_id: string; payload: Record<string, unknown> | null }[]
  }
  if (!data?.ok) return { ok: false, error: data?.error || 'no-user' }
  const rows: Record<string, Record<string, unknown>[]> = {}
  for (const r of data.rows || []) {
    if (!r.payload) continue
    if (!(ENTITIES as readonly string[]).includes(r.entity)) continue
    ;(rows[r.entity] = rows[r.entity] || []).push({ ...r.payload, id: r.row_id })
  }
  return { ok: true, cloudKey: data.cloud_key, rows }
}

/** 394: صف كيان واحد بعينه — القراءة الكبيرة (5000 صف) ممكن تتقطع فيضيع صف النشاط. */
export async function fetchEntityRows(cloudKey: string, entity: string): Promise<Record<string, unknown>[]> {
  try {
    const rows = await rest<{ row_id: string; payload: Record<string, unknown> | null }[]>(
      `sync_rows?cloud_key=eq.${encodeURIComponent(cloudKey)}&entity=eq.${encodeURIComponent(entity)}&deleted=eq.false&select=row_id,payload&limit=50`
    )
    return (rows || []).filter((r) => r && r.payload).map((r) => ({ ...(r.payload as Record<string, unknown>), id: r.row_id }))
  } catch {
    return []
  }
}

/**
 * سجل العمليات — **من السيرفر** (بند مينا 410 + طلب المراجع).
 * السجل مابقاش بيتسحب للجهاز، فالصفحة بتقراه هنا عند الفتح بصفحات.
 */
/** 416: كل مستخدمي الحساب في السجل — من السيرفر مش من الصفحة المحمّلة. */
export async function fetchAuditWho(cloudKey: string): Promise<string[]> {
  try {
    const rows = await rest<{ who: string | null }[]>(
      `sync_rows?cloud_key=eq.${encodeURIComponent(cloudKey)}&entity=eq.auditLog&deleted=eq.false&select=who:payload->>who&limit=2000`
    )
    return Array.from(new Set((rows || []).map((r) => String(r.who || '')).filter(Boolean))).sort()
  } catch {
    return []
  }
}

export async function fetchAuditRows(
  cloudKey: string,
  opts: { limit?: number; offset?: number; from?: string; to?: string; who?: string } = {}
): Promise<{ rows: { at: string; who: string; action: string; target: string; extra?: string }[]; more: boolean }> {
  const limit = Math.min(Math.max(opts.limit || 50, 1), 200)
  const parts = [`sync_rows?cloud_key=eq.${encodeURIComponent(cloudKey)}`, 'entity=eq.auditLog', 'deleted=eq.false']
  if (opts.from) parts.push(`updated_at=gte.${encodeURIComponent(opts.from)}`)
  if (opts.to) parts.push(`updated_at=lte.${encodeURIComponent(opts.to)}`)
  if (opts.who && opts.who !== 'all') parts.push(`payload->>who=eq.${encodeURIComponent(opts.who)}`)
  parts.push('select=payload,updated_at', 'order=updated_at.desc', `limit=${limit}`, `offset=${opts.offset || 0}`)
  const rows = await rest<{ payload: Record<string, unknown> | null }[]>(parts.join('&'))
  const mapped = (rows || [])
    .filter((r) => r && r.payload)
    .map((r) => {
      const p = r.payload as Record<string, unknown>
      return {
        at: String(p.at || ''),
        who: String(p.who || ''),
        action: String(p.action || ''),
        target: String(p.target || ''),
        extra: p.extra ? String(p.extra) : undefined
      }
    })
  return { rows: mapped, more: (rows || []).length >= limit }
}

/** 410: سجل العمليات محليًا محدود — آخر 300 سطر بس (النسخة الكاملة على السيرفر). */
/**
 * 548: **سجل التدقيق مايتقصّش على 300 صف.** السقف ده كان بيخلي الجهاز الجديد
 * ينزّل 500 صف كل دورة ويقصّهم لـ300 — فالعدد يفضل ثابت والمؤشر يعدّي، وكأن
 * الصفوف بتضيع. السقف بقى 5,000 (الأحدث)، والحجم بيتحكم فيه سحب 500 صف/دورة.
 */
export const AUDIT_LOCAL_CAP = 5000
export function capAuditLog<T extends Record<string, unknown>>(rows: T[]): T[] {
  if (!Array.isArray(rows) || rows.length <= AUDIT_LOCAL_CAP) return rows
  return rows
    .slice()
    .sort((a, b) => String((a as { at?: string }).at || '').localeCompare(String((b as { at?: string }).at || '')))
    .slice(-AUDIT_LOCAL_CAP)
}

export async function fetchAllRows(cloudKey: string): Promise<Record<string, Record<string, unknown>[]>> {
  // 410: **مفيش سقف ثابت**. قبل كده كنا بنقرا 5000 صف وبس، فأي حساب كبير (سجل
  // عمليات بالآلاف) كان بيفقد الصفوف اللي بعد الحد بصمت — بما فيها مبيعات وأصناف.
  // دلوقتي بنقرا صفحات مرتّبة بـ`row_id` لحد ما السيرفر يرجّع أقل من صفحة.
  // 471: السحب كان **متتابع**: 11 صفحة × ~1.4 ثانية = 15 ثانية في الدخول.
  // دلوقتي صفحات أكبر + بالتوازي (6 في المرة) — نفس الصفوف، جزء من الزمن.
  const PAGE = 2000
  const MAX_PAGES = 500
  const PARALLEL = 6
  const out: Record<string, Record<string, unknown>[]> = {}
  let total = 0
  const fetchPage = (page: number) =>
    rest<{ entity: string; row_id: string; payload: Record<string, unknown> | null; deleted: boolean }[]>(
      `sync_rows?cloud_key=eq.${encodeURIComponent(cloudKey)}&deleted=eq.false&select=entity,row_id,payload&order=row_id.asc&limit=${PAGE}&offset=${page * PAGE}`
    )
  const pages: { entity: string; row_id: string; payload: Record<string, unknown> | null; deleted: boolean }[][] = []
  const first = await fetchPage(0)
  pages.push(first)
  if (first.length >= PAGE) {
    let page = 1
    while (page < MAX_PAGES) {
      // eslint-disable-next-line no-await-in-loop
      const batch = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => fetchPage(page + i).catch(() => [])))
      pages.push(...batch)
      page += PARALLEL
      if (batch.some((b) => b.length < PAGE)) break
    }
  }
  for (const rows of pages) {
    if (!rows.length) continue
    rows.forEach((r) => {
      if (!r.payload) return
      if (!(ENTITIES as readonly string[]).includes(r.entity)) return
      // 410: سجل العمليات مش بيتسحب للجهاز (أكبر كيان وأقلهم فايدة محليًا)
      if (r.entity === 'auditLog') return
      ;(out[r.entity] = out[r.entity] || []).push({ ...r.payload, id: r.row_id })
    })
    total += rows.length
  }
  if (typeof window !== 'undefined') console.log('[sync] fetched rows', total, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])))
  return out
}

/**
 * Every account this signed-in person owns: membership rows, plus any business
 * whose record carries their email. A device that never synced (or an account
 * the platform created) has no membership row yet, so the server function is
 * what lets a fresh browser find the shop instead of showing an empty app.
 */
export async function findMyAccounts(): Promise<string[]> {
  try {
    const r = await rest<string[]>('rpc/find_my_accounts', { method: 'POST', body: '{}' })
    return Array.isArray(r) ? r.filter(Boolean) : []
  } catch {
    return []
  }
}

/**
 * دور هذا المستخدم وصلاحياته على السيرفر (من sync_members).
 * الجلسة بتاخد الدور من هنا — مش من صف النشاط — عشان الكاشير يبقى كاشير.
 */
let memberCache: Record<string, { role: string | null; perms: string[] | null } | null> = {}
let memberRpcMissing = false
// 543: علامة دائمة — أول 404 بيقفل مسار الـRPC على الجهاز كله (مش للجلسة بس)
const MEMBER_RPC_OFF = 'mkp-my-member-missing'
function memberRpcOff(): boolean {
  if (memberRpcMissing) return true
  try {
    return localStorage.getItem(MEMBER_RPC_OFF) === '1'
  } catch {
    return false
  }
}

export async function myMember(cloudKey: string): Promise<{ role: string | null; perms: string[] | null } | null> {
  const key = String(cloudKey || '').trim().toUpperCase()
  if (!key) return null
  // 541: النتيجة بتتخزن للجلسة، والدالة `my_member` مش بتتنادى لو مش موجودة
  if (key in memberCache) return memberCache[key]
  if (memberRpcOff()) return await memberViaSelect(key)
  try {
    // الدالة على السيرفر بتطابق العضو بالـuid أو بالإيميل من الـJWT، فالجهاز
    // مش لازم يكون مربوط ولا صف العضوية لازم يكون بنفس uid
    const rows = await rest<{ role: string | null; perms: string[] | null }[]>('rpc/my_member', {
      method: 'POST',
      body: JSON.stringify({ p_cloud_key: key })
    })
    const out = Array.isArray(rows) && rows.length ? rows[0] : null
    memberCache[key] = out
    return out
  } catch (e) {
    // 541: الدالة `my_member` مش موجودة على السيرفر (404 · PGRST202). بنقفل
    // المسار ده للجلسة كلها ونقرا من `sync_members` (RLS بتسمح للعضو يشوف صفه)
    // — مش بنعيد النداء الفاشل كل دورة.
    const st = (e as { status?: number }).status
    if (st === 404) {
      memberRpcMissing = true
      try {
        localStorage.setItem(MEMBER_RPC_OFF, '1')
      } catch {
        /* ignore */
      }
      return await memberViaSelect(key)
    }
    return null
  }
}

async function memberViaSelect(key: string): Promise<{ role: string | null; perms: string[] | null } | null> {
  try {
    const rows = await rest<{ role: string | null; perms: string[] | null }[]>(
      `sync_members?cloud_key=eq.${encodeURIComponent(key)}&select=role,perms&limit=1`
    )
    const out = Array.isArray(rows) && rows.length ? rows[0] : null
    memberCache[key] = out
    return out
  } catch {
    return null
  }
}

/** The cloud keys this signed-in user belongs to. */
export async function myCloudKeys(): Promise<{ cloud_key: string; email: string | null }[]> {
  try {
    return await rest<{ cloud_key: string; email: string | null }[]>('sync_members?select=cloud_key,email')
  } catch {
    return []
  }
}

/**
 * True when the signed-in account is a platform admin. Asks the security-definer
 * function first: reading the table depends on a row-level policy, and a policy
 * miss on a fresh device silently demoted the owner to a normal account.
 */
export async function amIPlatformAdmin(): Promise<boolean> {
  try {
    const r = await rest<boolean>('rpc/is_platform_admin', { method: 'POST', body: '{}' })
    if (r === true) return true
  } catch {
    /* fall through to the table read */
  }
  try {
    // 471: الجدول ده بيرجع 403 لكل مستخدم عادي (RLS) — بنستخدم الدالة بدل منه
    const rows: { user_id: string }[] = []
    return rows.length > 0
  } catch {
    return false
  }
}
