/**
 * إعدادات الأجهزة (الطابعة والميزان) — محفوظة على الجهاز ده زي إعدادات الطباعة.
 * مفيش أي حاجة هنا بتلمس حساب أو فلوس: كلها تفضيلات محلية للجهاز.
 */
export type HardwarePrefs = {
  /** نوع التوصيل بالطابعة */
  transport: 'serial' | 'usb'
  /** سرعة منفذ السيريال */
  baud: 9600 | 115200
  /** عرض الورق بالمللي — بيحدد عرض الصورة اللي بتتبعت للطابعة */
  paperMm: 58 | 80
  /** خانات عشرية السعر في باركود الميزان: 2 (0300 = 30.00) أو 3 (0300 = 3.000) */
  scaleDecimals: 2 | 3
}

const KEY = 'mkp-hardware-prefs'
export const HARDWARE_DEFAULTS: HardwarePrefs = { transport: 'serial', baud: 9600, paperMm: 80, scaleDecimals: 2 }

export function getHardwarePrefs(): HardwarePrefs {
  if (typeof window === 'undefined') return HARDWARE_DEFAULTS
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return HARDWARE_DEFAULTS
    const p = JSON.parse(raw) as Partial<HardwarePrefs>
    return {
      transport: p.transport === 'usb' ? 'usb' : 'serial',
      baud: p.baud === 115200 ? 115200 : 9600,
      paperMm: p.paperMm === 58 ? 58 : 80,
      scaleDecimals: p.scaleDecimals === 3 ? 3 : 2
    }
  } catch {
    return HARDWARE_DEFAULTS
  }
}

export function setHardwarePrefs(p: HardwarePrefs) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* ignore */
  }
}

/** عرض الصورة النقطية بالبكسل لمقاس الورق (203dpi شائع في الطابعات الحرارية) */
export function paperWidthPx(mm: 58 | 80): number {
  return mm === 58 ? 384 : 576
}
