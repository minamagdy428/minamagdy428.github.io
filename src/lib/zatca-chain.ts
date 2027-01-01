/**
 * سلسلة فاتورة ZATCA (المرحلة التانية) — الأساس اللي ينفع بدون شهادة العميل:
 * UUID لكل فاتورة + ICV + هاش الفاتورة + PIH (هاش الفاتورة اللي قبلها).
 *
 * التوقيع والإرسال الفعلي للهيئة محتاجين شهادة العميل (CSID)، فالحالة بتتسجل
 * **«معلّق — محتاج شهادة العميل»** لحد ما الشهادة تتضاف من الإعدادات.
 */
import type { Sale } from './types'

export type ZatcaChain = {
  uuid: string
  /** هاش الفاتورة (SHA-256 hex) على سلسلة قانونية ثابتة */
  hash: string
  /** PIH: هاش الفاتورة السابقة في نفس النشاط (أو هاش البداية) */
  pih: string
  icv?: number
  at: string
  status: 'pending-certificate' | 'signed' | 'sent'
}

/** UUID v4 — بيتولد مرة واحدة لكل فاتورة ومش بيتغير بعد كده */
export function invoiceUuid(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined
  if (c && 'randomUUID' in c) return (c as Crypto).randomUUID()
  const b = new Uint8Array(16)
  if (c && c.getRandomValues) c.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** السلسلة القانونية اللي بيتحسب عليها الهاش — نفس الحقول بترتيب ثابت */
export function canonicalInvoice(sale: Sale, vatNumber: string): string {
  const lines = [...(sale.lines || [])]
    .map((l) => `${l.productId}|${l.name}|${Number(l.qty).toFixed(3)}|${Number(l.price).toFixed(2)}`)
    .sort()
    .join(';')
  return [
    `uuid=${sale.id}`,
    `icv=${sale.icv ?? ''}`,
    `number=${sale.number}`,
    `at=${new Date(sale.at).toISOString()}`,
    `vat=${vatNumber}`,
    `subtotal=${Number(sale.subtotal).toFixed(2)}`,
    `discount=${Number(sale.discount).toFixed(2)}`,
    `tax=${Number(sale.tax).toFixed(2)}`,
    `total=${Number(sale.total).toFixed(2)}`,
    `lines=${lines}`
  ].join('\n')
}

/** SHA-256 hex — الهاش بيدخل فيه PIH، فالسلسلة مترابطة */
export async function chainHash(canonical: string, pih: string): Promise<string> {
  const data = new TextEncoder().encode(`${pih}\n${canonical}`)
  try {
    const digest = await crypto.subtle.digest('SHA-256', data)
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    // بيئة من غير WebCrypto: هاش بديل ثابت (مش توقيع) — بيتسجل كـ«معلّق»
    let h1 = 0x811c9dc5
    const s = `${pih}\n${canonical}`
    for (let i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i)
      h1 = Math.imul(h1, 0x01000193) >>> 0
    }
    return h1.toString(16).padStart(8, '0')
  }
}

/** هاش البداية في السلسلة (فاتورة أولى في النشاط) */
export const GENESIS_PIH = '0'.repeat(64)
