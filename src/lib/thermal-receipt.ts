import { fmtDateTime, money } from '@/lib/utils'
import type { Business, Brand, Sale } from '@/lib/types'
import { getHardwarePrefs, paperWidthPx } from '@/lib/hardware'
import { cut, drawerKick, feed, getActiveTransport, init, join, raster, toRaster } from '@/lib/escpos'

/**
 * 588: **إيصال الفاتورة الحقيقية على الطابعة الحرارية** (مش إيصال تجربة).
 * الإيصال بيترسم كانفس بالعربي (اتجاه من اليمين، وفاتح من الشمال) وبعدها
 * بيتبعت للطابعة صورة GS v 0 — كده العربي بيطلع صح على أي طابعة ESC/POS
 * من غير كود بيدج ولا تشكيل حروف.
 */
export type ThermalResult = 'printed' | 'no-printer'

type Line = { text: string; size?: number; bold?: boolean; center?: boolean; gap?: number }

export function saleReceiptLines(sale: Sale, business: Business, brand?: Brand | null, currency = 'EGP'): Line[] {
  const cur = currency
  const lines: Line[] = []
  lines.push({ text: business?.name || brand?.name || 'Mina King POS', size: 30, bold: true, center: true })
  if (business?.taxNumber) lines.push({ text: `الرقم الضريبي: ${business.taxNumber}`, center: true, size: 20 })
  lines.push({ text: '————————————————', center: true, size: 18 })
  lines.push({ text: `فاتورة #${sale.number}`, size: 26, bold: true, center: true })
  lines.push({ text: fmtDateTime(sale.at), center: true, size: 20 })
  if (sale.staffName) lines.push({ text: `الكاشير: ${sale.staffName}`, size: 20 })
  if (sale.customerName) lines.push({ text: `العميل: ${sale.customerName}`, size: 20 })
  lines.push({ text: '————————————————', center: true, size: 18 })
  for (const l of sale.lines || []) {
    const qty = l.soldByWeight ? `${Math.round((Number(l.qty) || 0) * 1000) / 1000} كجم` : `${l.qty}`
    const unit = Number(l.price) || 0
    const total = Math.round((unit + (l.mods || []).reduce((a, m) => a + (Number(m.price) || 0), 0)) * (Number(l.qty) || 0) * 100) / 100
    lines.push({ text: `${l.name}`, size: 22 })
    lines.push({ text: `  ${qty} × ${money(unit, cur)} = ${money(total, cur)}`, size: 20 })
    for (const m of l.mods || []) lines.push({ text: `  + ${m.name}`, size: 18 })
  }
  lines.push({ text: '————————————————', center: true, size: 18 })
  if (Number(sale.discount) > 0) lines.push({ text: `الخصم: ${money(sale.discount, cur)}`, size: 20 })
  if (Number(sale.tax) > 0) lines.push({ text: `الضريبة: ${money(sale.tax, cur)}`, size: 20 })
  lines.push({ text: `الإجمالي: ${money(sale.total, cur)}`, size: 28, bold: true })
  for (const p of sale.payments || []) lines.push({ text: `${p.method === 'cash' ? 'نقدي' : p.method === 'card' ? 'بطاقة' : p.method} ${money(p.amount, cur)}`, size: 20 })
  lines.push({ text: 'شكراً لتعاملكم معنا', center: true, size: 22, gap: 6 })
  return lines
}

/** يرسم الإيصال على كانفس ويرجّع بايتات ESC/POS جاهزة للإرسال */
export async function buildSaleReceiptBytes(sale: Sale, business: Business, brand?: Brand | null, qrDataUrl?: string): Promise<Uint8Array> {
  const prefs = getHardwarePrefs()
  const width = paperWidthPx(prefs.paperMm)
  const lines = saleReceiptLines(sale, business, brand, business?.currency || 'EGP')
  const lh = (l: Line) => (l.size || 22) + 12
  const qrSize = qrDataUrl ? Math.min(220, width - 40) : 0
  const height = lines.reduce((a, l) => a + lh(l) + (l.gap || 0), 0) + qrSize + 60
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.max(200, Math.round(height))
  const ctx = canvas.getContext('2d')
  if (!ctx) return join([init(), feed(1), cut(true)])
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000'
  ctx.textBaseline = 'top'
  ctx.direction = 'rtl'
  let y = 10
  for (const l of lines) {
    const px = l.size || 22
    ctx.font = `${l.bold ? 'bold ' : ''}${px}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = l.center ? 'center' : 'right'
    const x = l.center ? canvas.width / 2 : canvas.width - 12
    ctx.fillText(l.text, x, y)
    y += lh(l) + (l.gap || 0)
  }
  if (qrDataUrl) {
    try {
      const img = await loadImage(qrDataUrl)
      ctx.drawImage(img, (canvas.width - qrSize) / 2, y + 6, qrSize, qrSize)
      y += qrSize + 12
    } catch {
      /* QR مش حرج — الإيصال يطلع من غيره */
    }
  }
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const r = toRaster(img.data, canvas.width, canvas.height)
  return join([init(), raster(r.data, r.widthBytes, r.height), feed(4), cut(true)])
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/** يطبع الإيصال على الطابعة المتوصلة. مفيش طابعة = `no-printer` (مش خطأ) */
export async function printSaleThermal(sale: Sale, business: Business, brand?: Brand | null, qrDataUrl?: string): Promise<ThermalResult> {
  const t = getActiveTransport()
  if (!t) return 'no-printer'
  const bytes = await buildSaleReceiptBytes(sale, business, brand, qrDataUrl)
  await t.write(bytes)
  return 'printed'
}

/** فتح درج النقود على الطابعة المتوصلة (لو موجودة) */
export async function kickDrawer(): Promise<boolean> {
  const t = getActiveTransport()
  if (!t) return false
  await t.write(join([init(), drawerKick(0)]))
  return true
}
