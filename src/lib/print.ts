import { isDemo } from '@/lib/demo-mode'
export type PrintPrefs = { paper: '58' | '80' | 'a4'; copies: number; fontSize: number }

const KEY = 'mkp-print-prefs'
const DEFAULTS: PrintPrefs = { paper: '58', copies: 1, fontSize: 10 }
export const COPIES_MIN = 0
export const COPIES_MAX = 100
export const FONT_MIN = 5
export const FONT_MAX = 100
/** The sizes Word and Excel offer, so the picker feels familiar. */
export const FONT_SIZES = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72]

export function getPrintPrefs(): PrintPrefs {
  if (typeof window === 'undefined') return DEFAULTS
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return DEFAULTS
    const p = JSON.parse(raw) as Partial<PrintPrefs>
    return {
      paper: p.paper === '80' || p.paper === 'a4' ? p.paper : '58',
      copies: Math.min(COPIES_MAX, Math.max(COPIES_MIN, Math.round(Number.isFinite(Number(p.copies)) ? Number(p.copies) : 1))),
      fontSize: FONT_SIZES.includes(Number(p.fontSize)) ? Number(p.fontSize) : DEFAULTS.fontSize
    }
  } catch {
    return DEFAULTS
  }
}

export function setPrintPrefs(p: PrintPrefs) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(KEY, JSON.stringify(p))
  applyPrintPrefs()
}

export function applyPrintPrefs() {
  if (typeof document === 'undefined') return
  const p = getPrintPrefs()
  const width = p.paper === 'a4' ? 'auto' : p.paper === '58' ? '52mm' : '74mm'
  const page = p.paper === 'a4' ? 'A4 portrait' : `${p.paper}mm auto`
  const margin = p.paper === 'a4' ? '10mm' : '3mm'
  let el = document.getElementById('mkp-print-prefs') as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = 'mkp-print-prefs'
    document.head.appendChild(el)
  }
  // ختم الديمو على الطباعة: أي ورق بيطلع من الديمو لازم يبان عليه إنه ديمو،
  // حتى لو الإيصال اترندر من مسار تاني
  const demoCss = isDemo()
    ? `
  .print-area::after {
    content: "DEMO — عرض ديمو";
    position: fixed;
    top: 38%;
    left: 0;
    right: 0;
    text-align: center;
    font-size: 30px;
    font-weight: 900;
    letter-spacing: 3px;
    color: rgba(192, 57, 43, 0.45);
    transform: rotate(-20deg);
    pointer-events: none;
    z-index: 9999;
  }
  .print-area::before {
    content: "عرض ديمو — مش فاتورة حقيقية";
    display: block;
    border: 2px solid #c0392b;
    color: #c0392b;
    font-weight: 900;
    font-size: 11px;
    text-align: center;
    padding: 2px 4px;
    margin-bottom: 4px;
  }`
    : ''
  el.textContent = `@media print {
  @page { size: ${page}; margin: ${margin}; }
  .print-area { width: ${width}; font-size: ${p.fontSize}px; }${demoCss}
}`
}

/** Prints the current page as an A4 report: shows the app content, hides chrome and receipt blocks. */
export function printReport() {
  if (typeof document === 'undefined') return
  const id = 'mkp-report-print'
  const style = document.createElement('style')
  style.id = id
  style.textContent = `@media print {
  @page { size: A4 portrait; margin: 10mm; }
  body > #root { display: block !important; }
  .print-area { display: none !important; }
  .no-print { display: none !important; }
  .report-area { display: block !important; box-shadow: none !important; }
  .report-area table { font-size: 10px; }
}`
  document.head.appendChild(style)
  document.body.classList.add('report-print')
  const cleanup = () => {
    document.body.classList.remove('report-print')
    const s = document.getElementById(id)
    if (s) s.remove()
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup)
  window.print()
  setTimeout(cleanup, 4000)
}

/** Opens a printable A5 booking confirmation slip in a new window. */
export function printBooking(opts: {
  business: string
  code: string
  customer: string
  phone?: string
  date: string
  time: string
  service: string
  staff?: string
  branch?: string
  note?: string
}) {
  if (typeof window === 'undefined') return
  const esc = (v?: string) => String(v || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))
  const rows: [string, string][] = [
    ['رقم الحجز', opts.code],
    ['العميل', opts.customer],
    ['التليفون', opts.phone || '-'],
    ['التاريخ', opts.date],
    ['الوقت', opts.time],
    ['الخدمة', opts.service],
    ['الموظف', opts.staff || '-'],
    ['الفرع', opts.branch || '-']
  ]
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(opts.business)} — تأكيد حجز ${esc(opts.code)}</title>
<style>
  @page { size: A5 portrait; margin: 10mm; }
  body { font-family: system-ui, "Segoe UI", Tahoma, sans-serif; color: #111; margin: 0; }
  h1 { font-size: 18px; margin: 0 0 2px; }
  .sub { font-size: 11px; color: #555; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { padding: 7px 6px; border-bottom: 1px solid #ddd; }
  td:first-child { color: #555; width: 38%; }
  td:last-child { font-weight: 700; }
  .note { margin-top: 12px; font-size: 11px; color: #444; border: 1px dashed #bbb; border-radius: 8px; padding: 8px; }
  .foot { margin-top: 14px; font-size: 10px; color: #777; text-align: center; }
</style></head><body>
<h1>${esc(opts.business)}</h1>
<div class="sub">تأكيد حجز موعد</div>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
${opts.note ? `<div class="note">ملاحظة: ${esc(opts.note)}</div>` : ''}
<div class="foot">برجاء الحضور قبل الموعد بـ10 دقائق — لو محتاج تغيّر الموعد كلّمنا</div>
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`
  const w = window.open('', '_blank', 'width=520,height=680')
  if (!w) return
  w.document.open()
  w.document.write(html)
  w.document.close()
}
