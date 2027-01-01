/** Public demo mode: a separate data key, no cloud sync, reset on exit. */
const FLAG = 'mkp-demo'
export const DEMO_DATA_KEY = 'mkp.data.demo.v1'

export function isDemo(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return localStorage.getItem(FLAG) === '1'
  } catch {
    return false
  }
}

const SAVED = ['mkp.session', 'mkp.business', 'mkp.branch', 'mkp-cloud-session']

/**
 * The demo runs on its own data key, but the person's real session is only set
 * aside — never thrown away — so leaving the demo puts them back where they were.
 */
export function enterDemo() {
  if (typeof window === 'undefined') return
  try {
    const backup: Record<string, string> = {}
    SAVED.forEach((k) => {
      const v = localStorage.getItem(k)
      // جلسة العرض نفسها مش «جلسة حقيقية» تتحفظ: حفظها كان بيخلّي الخروج من
      // الديمو يرجّعك على حساب العرض من غير فلاج (يبان كأنه حساب حقيقي)
      if (v !== null && !(k === 'mkp.session' && v === 'u_owner')) backup[k] = v
      localStorage.removeItem(k)
    })
    localStorage.setItem('mkp-demo-saved', JSON.stringify(backup))
    localStorage.setItem(FLAG, '1')
  } catch {
    /* ignore */
  }
}

/**
 * الديمو لازم يبقى ديمو: لو الجلسة دي دخلت ديمو قبل كده (فيها backup للجلسة
 * الحقيقية) والفلاج ضاع لأي سبب، بنرجّعه — عشان محدش يلاقي نفسه في حساب حقيقي
 * وهو فاكر إنه في العرض.
 */
export function ensureDemoFlag() {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(FLAG) === '1') return
    // 445: حساب حقيقي داخل = ممنوع نرجّع فلاج الديمو. قبل كده وجود
    // `mkp-demo-saved` كان بيرجّع الوضع التجريبي فوق جلسة حقيقية، فالمالك
    // كان بيشوف «وضع الديمو» ونشاط «مثال» بدل نشاطه.
    const realSession = localStorage.getItem('mkp.session')
    if (realSession && realSession !== 'u_owner') {
      localStorage.removeItem('mkp-demo-saved')
      return
    }
    if (localStorage.getItem('mkp-demo-saved') !== null) localStorage.setItem(FLAG, '1')
  } catch {
    /* ignore */
  }
}

export async function exitDemo() {
  if (typeof window === 'undefined') return
  localStorage.removeItem(FLAG)
  localStorage.removeItem('mkp.session')
  // hand the real session back
  try {
    const raw = localStorage.getItem('mkp-demo-saved')
    if (raw) {
      const backup = JSON.parse(raw) as Record<string, string>
      Object.entries(backup).forEach(([k, v]) => localStorage.setItem(k, v))
      localStorage.removeItem('mkp-demo-saved')
    }
  } catch {
    /* ignore */
  }
  try {
    const { kvDel } = await import('./db')
    await kvDel(DEMO_DATA_KEY)
  } catch {
    /* ignore */
  }
}
