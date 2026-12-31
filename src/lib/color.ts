// Accent palette helpers: preset accents live in globals.css, custom hex accents get a ramp built here.
export type AccentPreset = { k: string; label: string; c: string }

export const ACCENTS: AccentPreset[] = [
  { k: 'gold', label: 'ذهبي', c: '#dcaa45' },
  { k: 'red', label: 'أحمر', c: '#ef4444' },
  { k: 'orange', label: 'برتقالي', c: '#f97316' },
  { k: 'amber', label: 'عنبري', c: '#f59e0b' },
  { k: 'yellow', label: 'أصفر', c: '#eab308' },
  { k: 'lime', label: 'ليموني', c: '#84cc16' },
  { k: 'green', label: 'أخضر فاتح', c: '#22c55e' },
  { k: 'emerald', label: 'أخضر غامق', c: '#10b981' },
  { k: 'teal', label: 'تركواز', c: '#14b8a6' },
  { k: 'sky', label: 'أزرق فاتح', c: '#0ea5e9' },
  { k: 'blue', label: 'أزرق', c: '#3b82f6' },
  { k: 'indigo', label: 'أزرق غامق', c: '#6366f1' },
  { k: 'violet', label: 'بنفسجي', c: '#8b5cf6' },
  { k: 'pink', label: 'زهري', c: '#ec4899' },
  { k: 'rose', label: 'وردي', c: '#f43f5e' },
  { k: 'brown', label: 'بني', c: '#a87a4e' },
  { k: 'gray', label: 'رمادي', c: '#94a3b8' }
]

const STEPS = [200, 300, 400, 500, 600, 700]

function hexToRgb(hex: string) {
  const h = hex.replace('#', '').trim()
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const n = parseInt(full.slice(0, 6), 16)
  if (Number.isNaN(n) || full.length < 6) return null
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function rgbToHsl(r: number, g: number, b: number) {
  const rr = r / 255, gg = g / 255, bb = b / 255
  const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb)
  const l = (max + min) / 2
  let h = 0, s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6
    else if (max === gg) h = ((bb - rr) / d + 2) / 6
    else h = ((rr - gg) / d + 4) / 6
  }
  return { h: h * 360, s: s * 100, l: l * 100 }
}

function hslToRgb(h: number, s: number, l: number) {
  const hh = ((h % 360) + 360) % 360 / 360
  const ss = Math.min(100, Math.max(0, s)) / 100
  const ll = Math.min(100, Math.max(0, l)) / 100
  if (ss === 0) {
    const v = Math.round(ll * 255)
    return { r: v, g: v, b: v }
  }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss
  const p = 2 * ll - q
  const f = (t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  return { r: Math.round(f(hh + 1 / 3) * 255), g: Math.round(f(hh) * 255), b: Math.round(f(hh - 1 / 3) * 255) }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Builds a --gold-200..700 ramp from any hex color.
 * Dark mode keeps the ramp bright (dark ink on top reads fine),
 * light mode pushes it deep (white ink on top reads fine).
 */
export function accentRamp(hex: string, mode: 'dark' | 'light'): Record<string, string> | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b)
  const sat = clamp(s, 25, 92)
  const base = mode === 'dark' ? clamp(rgbToHsl(rgb.r, rgb.g, rgb.b).l, 58, 72) : clamp(rgbToHsl(rgb.r, rgb.g, rgb.b).l, 30, 44)
  const offs = mode === 'dark' ? [20, 10, 0, -8, -16, -24] : [-20, -9, 0, -9, -19, -28]
  const out: Record<string, string> = {}
  STEPS.forEach((step, i) => {
    const { r, g, b } = hslToRgb(h, sat, clamp(base + offs[i], 4, 96))
    out[`--gold-${step}`] = `${r} ${g} ${b}`
  })
  return out
}

export function isHexAccent(accent?: string) {
  return !!accent && accent.trim().startsWith('#')
}
