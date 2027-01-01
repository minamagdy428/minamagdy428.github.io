import { getCloudCfg, getSession } from '@/lib/sync'
import type { Business, Category, Product } from '@/lib/types'

/** Everything the public site needs, read from the cloud (no login). */
export type PublicSiteData = {
  business: Business | null
  products: Product[]
  categories: Category[]
  branches: { id: string; businessId: string; name: string; hours?: Record<string, { open: string; close: string; closed?: boolean }> }[]
}

type Row = { entity: string; row_id: string; payload: Record<string, unknown> | null; deleted: boolean }

/** Every account number already used in the cloud, so a new signup can't take one twice. */
export async function fetchUsedAccountNumbers(): Promise<number[]> {
  try {
    const rows = await restPublic<{ payload: { accountNumber?: string } | null }[]>(
      `public_business_card?select=payload&limit=1000`
    )
    return rows
      .map((r) => Number(String(r.payload?.accountNumber || '').replace(/[^0-9]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0)
  } catch {
    return []
  }
}

async function restPublic<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cfg = getCloudCfg()
  if (!cfg) throw new Error('cloud-not-configured')
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: cfg.key, 'Content-Type': 'application/json', ...(init.headers || {}) }
  })
  const text = await res.text()
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const j = JSON.parse(text)
      msg = j.message || j.hint || msg
    } catch {
      /* keep the status */
    }
    throw new Error(msg)
  }
  return (text ? JSON.parse(text) : []) as T
}

/** Reads the published site for one account number (cloud_key). */
export async function fetchPublicSite(cloudKey: string): Promise<PublicSiteData> {
  let key = cloudKey.trim().toUpperCase()
  const bizOf = async (k: string) =>
    restPublic<Row[]>(`public_business_card?cloud_key=eq.${encodeURIComponent(k)}&select=entity,row_id,payload,deleted`)
  // products/categories come from the public view: the table itself is closed to anon now
  const restOf = async (k: string) => [
    ...(await restPublic<Row[]>(
      `public_menu_row?cloud_key=eq.${encodeURIComponent(k)}&select=entity,row_id,payload,deleted`
    )),
    ...(await restPublic<Row[]>(
      `sync_rows?cloud_key=eq.${encodeURIComponent(k)}&entity=eq.branches&select=entity,row_id,payload,deleted`
    ))
  ]
  let rows = [...(await bizOf(key)), ...(await restOf(key))]
  if (!rows.length) {
    // someone opened /site/<slug>: find the account that owns that menu slug
    const bySlug = await restPublic<{ cloud_key: string }[]>(
      `public_business_card?slug=eq.${encodeURIComponent(cloudKey.trim())}&select=cloud_key&limit=1`
    )
    if (bySlug.length) {
      key = bySlug[0].cloud_key
      rows = [...(await bizOf(key)), ...(await restOf(key))]
    }
  }
  let business: Business | null = null
  const products: Product[] = []
  const categories: Category[] = []
  const branches: PublicSiteData['branches'] = []
  rows.forEach((r) => {
    if (r.deleted || !r.payload) return
    if (r.entity === 'businesses')
      business = {
        ...(r.payload as unknown as Business),
        id: r.row_id,
        // the account number lives in cloud_key, not inside the payload
        accountNumber: (r.payload as unknown as Business).accountNumber || key
      }
    if (r.entity === 'products') products.push({ ...(r.payload as unknown as Product), id: r.row_id })
    if (r.entity === 'categories') categories.push({ ...(r.payload as unknown as Category), id: r.row_id })
    if (r.entity === 'branches') branches.push({ ...(r.payload as any), id: r.row_id })
  })
  return { business, products, categories, branches }
}

/** Sends an order from the public site; it lands in online_orders for the owner. */
export async function postOnlineOrder(cloudKey: string, payload: Record<string, unknown>): Promise<boolean> {
  await restPublic('online_orders', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ cloud_key: cloudKey.trim().toUpperCase(), payload })
  })
  return true
}

/** Publishes or unpublishes the site (needs the owner's cloud session). */
export async function setSitePublished(cloudKey: string, published: boolean): Promise<boolean> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) throw new Error('signed-out')
  const res = await fetch(`${cfg.url}/rest/v1/public_sites?on_conflict=cloud_key`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify([{ cloud_key: cloudKey.trim().toUpperCase(), published, updated_at: new Date().toISOString() }])
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return true
}

/** Marks an online order as taken so it leaves the "new orders" list (needs the owner's cloud session). */
export async function markOrderTaken(id: string): Promise<boolean> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) throw new Error('signed-out')
  const res = await fetch(`${cfg.url}/rest/v1/online_orders?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ taken: true })
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return true
}

/**
 * Updates the order's payload (payment state included) so the collected flag is
 * visible on every device, not only the one that marked it. Needs the owner's
 * cloud session, like markOrderTaken.
 */
export async function setOrderPayment(id: string, payload: Record<string, unknown>): Promise<boolean> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) throw new Error('signed-out')
  const res = await fetch(`${cfg.url}/rest/v1/online_orders?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ payload })
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return true
}

/**
 * الحسابات الممسوحة (تومبستون). جدول عام للقراءة، والكتابة فيه بتحصل من
 * دالة المسح على السيرفر بس — فمفيش جهاز يقدر يزوّر «ممسوح» ولا يرجّع حساب.
 */
export async function fetchDeletedAccounts(): Promise<string[]> {
  try {
    const rows = await restPublic<{ cloud_key: string }[]>('deleted_accounts?select=cloud_key&limit=1000')
    return rows.map((r) => String(r.cloud_key || '').toUpperCase()).filter(Boolean)
  } catch {
    return []
  }
}

/** The published flag the public site actually reads (anon read, no session needed). */
export async function fetchSitePublished(cloudKey: string): Promise<boolean | null> {
  const key = cloudKey.trim().toUpperCase()
  try {
    const rows = await restPublic<{ published: boolean }[]>(
      `public_sites?cloud_key=eq.${encodeURIComponent(key)}&select=published&limit=1`
    )
    if (rows.length) return !!rows[0].published
    // no explicit publish row: the site is live when its business row is in the
    // cloud with site.published !== false, which is what the public page reads
    const biz = await restPublic<{ payload: { site?: { published?: boolean } } | null; deleted: boolean }[]>(
      `public_business_card?cloud_key=eq.${encodeURIComponent(key)}&select=payload,deleted&limit=1`
    )
    if (biz.length && !biz[0].deleted && biz[0].payload) return biz[0].payload.site?.published !== false
    return null
  } catch {
    return null
  }
}

/** New online orders waiting for the owner (needs the owner's cloud session). */
export async function fetchOnlineOrders(cloudKey: string): Promise<{ id: string; payload: Record<string, unknown>; created_at: string }[]> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) return []
  const res = await fetch(
    `${cfg.url}/rest/v1/online_orders?cloud_key=eq.${encodeURIComponent(cloudKey.trim().toUpperCase())}&taken=eq.false&order=created_at.desc&limit=20`,
    { headers: { apikey: cfg.key, Authorization: `Bearer ${session.access_token}` } }
  )
  if (!res.ok) return []
  return (await res.json()) as { id: string; payload: Record<string, unknown>; created_at: string }[]
}

/**
 * Platform-owner tools: activate/publish any customer account from the
 * platform's own device. The database checks the caller is a platform admin,
 * so the owner does not have to be a member of every customer's cloud key.
 */
export async function platformCall(fn: string, args: Record<string, unknown>): Promise<string> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) throw new Error('signed-out')
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  })
  const text = await res.text()
  if (!res.ok) throw new Error(text.slice(0, 160) || `HTTP ${res.status}`)
  return String(text ? JSON.parse(text) : '')
}

export const platformActivateAndPublish = (cloudKey: string, name?: string) =>
  platformCall('platform_activate_and_publish', { p_key: cloudKey, p_name: name || null })
export const platformSetActive = (cloudKey: string, active: boolean, name?: string) =>
  platformCall('platform_set_active', { p_key: cloudKey, p_active: active, p_name: name || null })
export const platformPublish = (cloudKey: string, published: boolean) =>
  platformCall('platform_publish', { p_key: cloudKey, p_published: published })
/** Delete a whole account from the platform. The database enforces the rules:
 *  no open shift, and paid invoices need an explicit force. */
export const platformDeleteAccount = (cloudKey: string, force: boolean) =>
  platformCall('platform_delete_account', { p_key: cloudKey, p_force: force })

export type CloudAccount = {
  cloud_key: string
  name: string
  active: boolean
  approval: string
  products: number
  invoices?: number
  paid_invoices?: number
  open_shift?: boolean
  users?: number
  published: boolean
  members: string[]
  updated_at: string
}

/**
 * Every account on the platform, read from the cloud. A platform owner on a
 * brand-new device sees all of them, not only the ones already on the device.
 */
export async function platformListAccounts(): Promise<CloudAccount[]> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) return []
  // a slow or stalled request must never freeze the platform screen
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  let res: Response
  try {
    res = await fetch(`${cfg.url}/rest/v1/rpc/platform_list_accounts`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json'
      },
      body: '{}',
      signal: ctrl.signal
    })
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const rows = (await res.json()) as CloudAccount[] | null
  return Array.isArray(rows) ? rows : []
}

/** Booking request from the public page: lands in the owner's app. */
export async function postOnlineBooking(cloudKey: string, payload: Record<string, unknown>): Promise<boolean> {
  await restPublic('online_bookings', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ cloud_key: cloudKey.trim().toUpperCase(), payload })
  })
  return true
}

export type CloudBooking = { id: string; payload: Record<string, unknown> }

/** Bookings waiting for the owner (needs the owner's session). */
export async function fetchOnlineBookings(cloudKey: string): Promise<CloudBooking[]> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) return []
  const res = await fetch(
    `${cfg.url}/rest/v1/online_bookings?cloud_key=eq.${encodeURIComponent(cloudKey)}&taken=eq.false&order=created_at.desc&limit=50`,
    { headers: { apikey: cfg.key, Authorization: `Bearer ${session.access_token}` } }
  )
  if (!res.ok) return []
  const rows = (await res.json()) as { id: string; payload: Record<string, unknown> }[]
  return rows.map((r) => ({ id: r.id, payload: r.payload }))
}

export async function markBookingTaken(id: string): Promise<boolean> {
  const cfg = getCloudCfg()
  const session = getSession()
  if (!cfg || !session) return false
  const res = await fetch(`${cfg.url}/rest/v1/online_bookings?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ taken: true })
  })
  return res.ok
}
