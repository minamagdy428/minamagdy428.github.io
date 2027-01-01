export function uid(prefix = 'id'): string {
  const rnd = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}${rnd}`
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  EGP: 'ج.م',
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
  QAR: 'ر.ق',
  USD: '$',
  EUR: '€'
}

export function currencySymbol(code: string): string {
  return CURRENCY_SYMBOLS[code] || code
}

/** Interface language for dates and currency symbols; set by the app shell. */
let DATE_LOCALE = 'ar'

export function money(n: number, code = 'EGP'): string {
  const v = Number.isFinite(n) ? n : 0
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // the Arabic pound/dirham symbols are Arabic script: an English or French
  // screen prints the currency code instead of "ج.م"
  const sym = DATE_LOCALE !== 'ar' ? code : currencySymbol(code)
  return `${s} ${sym}`
}

export function num(n: number): string {
  return (Number.isFinite(n) ? n : 0).toLocaleString('en-US')
}

export function dateKey(d?: Date | string | null): string {
  const date = asDate(d) || new Date()
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** مفتاح اليوم بتوقيت النشاط — الجهاز ممكن يكون UTC، والحساب لازم يتبع توقيت المحل */
export function dateKeyIn(d?: Date | string | null, timeZone?: string): string {
  const date = asDate(d) || new Date()
  if (!timeZone) return dateKey(date)
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  } catch {
    return dateKey(date)
  }
}

export function timeKey(d?: Date | string | null): string {
  const date = asDate(d) || new Date()
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
]

/**
 * Dates follow the interface language: an English screen must not print Arabic
 * month names. `ar` keeps the hand-written Arabic forms, other languages use
 * Intl so the month and the am/pm marker match the page.
 */
export function setDateLocale(code?: string) {
  DATE_LOCALE = (code || 'ar').trim() || 'ar'
}
export function dateLocale(): string {
  return DATE_LOCALE
}

/**
 * 518: قراءة تاريخ من أي قيمة — الفاتورة/الجلسة/الوردية اللي جاية من صف قديم
 * ممكن يكون حقل تاريخها ناقص. الشاشة كلها كانت بتقع على صف واحد ناقص
 * (`undefined.getTime`)، فالتنسيق بقى يرجّع null ويتعامل معاه بدل ما يرمي.
 */
export function asDate(d?: Date | string | null): Date | null {
  if (d === undefined || d === null || d === '') return null
  const date = typeof d === 'string' ? new Date(d) : d
  if (!(date instanceof Date) || isNaN(date.getTime())) return null
  return date
}

export function fmtDate(d?: Date | string | null): string {
  const date = asDate(d)
  if (!date) return '—'
  if (DATE_LOCALE !== 'ar') {
    try {
      return new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
    } catch {
      /* unknown tag: fall back to Arabic below */
    }
  }
  return `${date.getDate()} ${AR_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

export function fmtDateShort(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d
  if (isNaN(date.getTime())) return '—'
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function dayName(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d
  if (DATE_LOCALE !== 'ar') {
    try {
      return new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long' }).format(date)
    } catch {
      /* fall back to Arabic */
    }
  }
  return AR_DAYS[date.getDay()]
}

/** Short weekday for the day chips: Arabic keeps its own forms, other
 *  languages use Intl so an English agenda does not print «الأ 30». */
export function shortDayName(d?: Date | string | null): string {
  const date = asDate(d)
  if (!date) return ''
  if (DATE_LOCALE !== 'ar') {
    try {
      return new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short' }).format(date)
    } catch {
      /* fall back to Arabic below */
    }
  }
  // 461: the chips used to slice the Arabic name to 3 letters — «الا» could be
  // الاثنين or الأحد or الأربعاء, and people read the strip as wrong days.
  // The full name is the only unambiguous one.
  return AR_DAYS[date.getDay()] || ''
}

export function fmtTime(d?: Date | string | null): string {
  const date = asDate(d)
  if (!date) return '—'
  if (DATE_LOCALE !== 'ar') {
    try {
      return new Intl.DateTimeFormat(DATE_LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true }).format(date)
    } catch {
      /* fall back to Arabic below */
    }
  }
  const h24 = date.getHours()
  const suffix = h24 >= 12 ? 'م' : 'ص'
  const h = h24 % 12 || 12
  return `${h}:${String(date.getMinutes()).padStart(2, '0')} ${suffix}`
}

export function fmtDateTime(d?: Date | string | null): string {
  return `${fmtDate(d)} · ${fmtTime(d)}`
}

export function hhmmToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function minutesToHHMM(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`.replace(/^00:/, '00:')
}

export function durationLabel(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  if (h && m) return `${h} س ${m} د`
  if (h) return `${h} ساعة`
  return `${m} دقيقة`
}

export function elapsedLabel(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':')
}

export function daysBetween(a?: Date | string | null, b?: Date | string | null): number {
  // 518: تاريخ ناقص = مش معروف، مش كراش
  const d1 = asDate(a)
  const d2 = asDate(b)
  if (!d1 || !d2) return 0
  return Math.round((d2.getTime() - d1.getTime()) / 86400000)
}

export function addDays(d: Date | string, days: number): Date {
  const date = new Date(d)
  date.setDate(date.getDate() + days)
  return date
}

export function addMonths(d: Date | string, months: number): Date {
  const date = new Date(d)
  date.setMonth(date.getMonth() + months)
  return date
}

export function csvDownload(filename: string, rows: (string | number)[][]): void {
  const esc = (v: string | number) => {
    // أي رقم في CSV بيتقرّب لخانتين — الأرقام العايمة (21959.829999999994) مش مقبولة في تقرير
    const s = typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 100) / 100) : String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const body = rows.map((r) => r.map(esc).join(',')).join('\r\n')
  downloadFile(filename, '\uFEFF' + body, 'text/csv;charset=utf-8')
}

export function downloadFile(filename: string, content: string | Blob, mime = 'text/plain'): void {
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function waLink(phone: string, text: string): string {
  const digits = (phone || '').replace(/\D/g, '')
  const withCode = digits.startsWith('0') ? '2' + digits : digits
  return `https://wa.me/${withCode}?text=${encodeURIComponent(text)}`
}

export function slugify(s: string): string {
  const base = s
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return base || 'business'
}

export function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function pct(part: number, total: number): number {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function initials(name: string): string {
  const parts = (name || '').trim().split(/\s+/)
  return parts.slice(0, 2).map((p) => p[0] || '').join('')
}


const EMOJI: [RegExp, string][] = [
  [/شاورما/, '🌯'], [/كبدة/, '🍖'], [/كفتة|مشوي|مشويات/, '🍢'], [/فراخ|دجاج/, '🍗'],
  [/سمك/, '🐟'], [/كشري|أرز/, '🍚'], [/فول|طعمية/, '🫘'], [/سلطة|خضار/, '🥗'],
  [/شاي/, '🫖'], [/قهوة|كابتشينو|لاتيه|إسبريسو/, '☕'], [/كولا|بيبسي|مشروب غازي/, '🥤'],
  [/عصير|مانجو|سموذي/, '🥭'], [/مياه|ماء/, '💧'], [/حلو|كيك|بسكويت|دونات/, '🍰'],
  [/شيبسي|سناكس|بطاطس/, '🍟'], [/بيتزا/, '🍕'], [/برجر/, '🍔'], [/ساندوتش|توست/, '🥪'],
  [/قص شعر|حلاقة/, '💈'], [/صبغة/, '🎨'], [/مكياج/, '💄'], [/بشرة|تنظيف/, '🧖'],
  [/مساج/, '💆'], [/ساعة|لعب/, '🎮'], [/بلياردو/, '🎱'], [/منظف|صابون/, '🧼'],
  [/أرز|مكرونة/, '🍝'], [/زيت|سكر/, '🧴']
]
export function productEmoji(name: string) {
  for (const [re, e] of EMOJI) if (re.test(name)) return e
  return '🍽️'
}
