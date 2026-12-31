// 371: طلبات الترقية على مستوى المنصة (مش alerts — دي بيانات مستأجر).
import { getCloudCfg, getSession } from './sync'

export interface UpgradeRequest {
  id: string
  business_key: string
  business_name: string
  plan_requested: string
  contact_phone?: string | null
  note?: string | null
  status: 'new' | 'done'
  created_at: string
  handled_at?: string | null
}

function base(): { url: string; key: string; token: string } | null {
  const cfg = getCloudCfg()
  const ses = getSession()
  if (!cfg?.url || !cfg?.key || !ses?.access_token) return null
  return { url: cfg.url.replace(/\/+$/, ''), key: cfg.key, token: ses.access_token }
}

/** العميل بيضيف طلب بس — مابيقراش طلبات حد تاني */
export async function submitUpgradeRequest(input: {
  businessKey: string
  businessName: string
  planRequested: string
  contactPhone?: string
  note?: string
}): Promise<{ ok: boolean; error?: string }> {
  const b = base()
  if (!b) return { ok: false, error: 'cloud-not-configured' }
  try {
    const r = await fetch(`${b.url}/rest/v1/upgrade_requests`, {
      method: 'POST',
      headers: {
        apikey: b.key,
        Authorization: `Bearer ${b.token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify([
        {
          business_key: input.businessKey,
          business_name: input.businessName || '',
          plan_requested: input.planRequested || '',
          contact_phone: input.contactPhone || null,
          note: input.note || null
        }
      ])
    })
    if (!r.ok) return { ok: false, error: (await r.text()).slice(0, 160) }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e) }
  }
}

/** مالك المنصة بس (RLS بيسمح له) — كل الطلبات من كل الحسابات */
export async function listUpgradeRequests(): Promise<UpgradeRequest[]> {
  const b = base()
  if (!b) return []
  const r = await fetch(`${b.url}/rest/v1/upgrade_requests?select=*&order=created_at.desc&limit=100`, {
    headers: { apikey: b.key, Authorization: `Bearer ${b.token}` }
  })
  if (!r.ok) throw new Error((await r.text()).slice(0, 160))
  return (await r.json()) as UpgradeRequest[]
}

export async function markUpgradeDone(id: string, by: string): Promise<boolean> {
  const b = base()
  if (!b) return false
  const r = await fetch(`${b.url}/rest/v1/upgrade_requests?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: b.key,
      Authorization: `Bearer ${b.token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ status: 'done', handled_at: new Date().toISOString(), handled_by: by })
  })
  return r.ok
}

/** 371: تفعيل/تجديد اشتراك حساب من لوحة المنصة — على السيرفر (security definer) */
export async function setSubscriptionRemote(cloudKey: string, plan: string, endsAt: string): Promise<{ ok: boolean; result?: string; error?: string }> {
  const b = base()
  if (!b) return { ok: false, error: 'cloud-not-configured' }
  try {
    const r = await fetch(`${b.url}/rest/v1/rpc/platform_set_subscription`, {
      method: 'POST',
      headers: { apikey: b.key, Authorization: `Bearer ${b.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_cloud_key: cloudKey, p_plan: plan, p_ends_at: endsAt })
    })
    const text = (await r.text()).slice(0, 200)
    if (!r.ok) return { ok: false, error: `${r.status} ${text}` }
    const result = text.replace(/^"|"$/g, '')
    return { ok: result === 'ok', result, error: result === 'ok' ? undefined : result }
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e) }
  }
}
