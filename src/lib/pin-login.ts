// PIN دخول سريع للكاشير على جهاز المتجر — التحقق على السيرفر.
import { getCloudCfg, getSession } from './sync'

export async function pinLogin(
  cloudKey: string,
  pin: string,
  device = ''
): Promise<{ ok: boolean; email?: string; error?: string; lockedMinutes?: number }> {
  const cfg = getCloudCfg()
  const ses = getSession()
  if (!cfg?.url || !cfg?.key) return { ok: false, error: 'cloud-not-configured' }
  if (!ses?.access_token) return { ok: false, error: 'signed-out' }
  if (!/^\d{4,6}$/.test(pin)) return { ok: false, error: 'pin-format' }
  try {
    const r = await fetch(`${cfg.url.replace(/\/+$/, '')}/rest/v1/rpc/staff_pin_login`, {
      method: 'POST',
      headers: { apikey: cfg.key, Authorization: `Bearer ${ses.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_cloud_key: cloudKey, p_pin: pin, p_device: device })
    })
    if (!r.ok) return { ok: false, error: `${r.status} ${(await r.text()).slice(0, 120)}` }
    const out = (await r.text()).replace(/^"|"$/g, '')
    // 382: القفل جاي من السيرفر — مش قرار المتصفح
    if (out.startsWith('locked:')) return { ok: false, error: 'locked', lockedMinutes: Number(out.split(':')[1]) || 15 }
    if (!out) return { ok: false, error: 'no-match' }
    return { ok: true, email: out }
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message || e) }
  }
}
