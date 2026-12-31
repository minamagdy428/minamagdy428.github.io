/**
 * الفاتورة الإلكترونية المصرية (ETA) — Coffee & Restaurant Receipt v1.2.
 *
 * القواعد المتفق عليها:
 *  - receiptType = "SC" · العملة EGP · feesAmount و adjustment = صفر دايمًا.
 *  - uuid = SHA256 على محتوى المستند **بدون** الـuuid نفسه (64 hex).
 *  - previousUUID = آخر إيصال مقبول **لنفس الفرع**.
 *  - التاريخ UTC، مش في المستقبل ومش أقدم من 24 ساعة وقت الإرسال.
 *  - التوقيعات تتبعت فاضية (التحقق غير مفعّل عندهم حاليًا).
 *  - مفيش مفاتيح؟ الطابور بيمسك الإيصالات والبيع بيكمل عادي.
 */
import type { Business, Sale } from './types'

export type EtaEnv = 'preprod' | 'prod'

export type EtaConfig = {
  env: EtaEnv
  clientId: string
  clientSecret: string
  posSerial: string
  presharedKey: string
  /** كود النشاط الضريبي — بيتحط في الـheader لو مطلوب */
  activityCode?: string
  /** عرض ورق الطباعة بالحروف (48 لـ576 نقطة · 42 لـ76mm) */
  paperChars?: number
  /** طباعة على الشبكة: عنوان الطابعة:منفذ (مثال 192.168.1.50:9100) */
  printerHost?: string
  /** محاكي: كل المنطق شغال لكن **مفيش أي إرسال حقيقي للضرائب** */
  simulator?: boolean
}

const HOSTS: Record<EtaEnv, { id: string; api: string }> = {
  preprod: { id: 'https://id.preprod.eta.gov.eg', api: 'https://api.preprod.invoicing.eta.gov.eg' },
  prod: { id: 'https://id.eta.gov.eg', api: 'https://api.invoicing.eta.gov.eg' }
}

export const etaConfigured = (cfg?: Partial<EtaConfig> | null): boolean =>
  !!cfg && (cfg.simulator === true || !!(cfg.clientId && cfg.clientSecret && cfg.posSerial && cfg.presharedKey))

export const etaHosts = (env: EtaEnv = 'preprod') => HOSTS[env] || HOSTS.preprod

/** SHA-256 → 64 hex صغيرة */
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export type EtaTaxable = { taxType: string; amount: number; subType: string; rate: number }

export type EtaItem = {
  internalCode: string
  description: string
  itemType: 'GS1' | 'EGS'
  itemCode: string
  unitType: string
  quantity: number
  unitPrice: number
  netSale: number
  totalSale: number
  total: number
  taxableItems: EtaTaxable[]
}

/** مستند إيصال ETA v1.2 — الأسماء زي ما البوابة بتطلبها بالحرف */
export type EtaReceipt = {
  issuer: {
    address: {
      country: string
      governate: string
      regionCity: string
      street: string
      buildingNumber: string
    }
    type: 'B'
    id: string
    name: string
  }
  receiver: {
    address: {
      country: string
      governate: string
      regionCity: string
      street: string
      buildingNumber: string
    }
    type: 'B' | 'P' | 'F'
    id: string
    name: string
  }
  documentType: { issuer: 'B'; receiver: 'B' | 'P' | 'F'; receiptType: 'SC' | 'SR' }
  dateTimeIssued: string
  receiptNumber: string
  uuid: string
  previousUUID: string
  currency: 'EGP'
  orderdeliveryMode?: string
  typeVersion: '1.2'
  seller: {
    rin: string
    companyTradeName: string
    branchCode: string
    branchAddress: {
      country: string
      governate: string
      regionCity: string
      street: string
      buildingNumber: string
    }
    deviceSerialNumber: string
    activityCode: string
  }
  buyer?: { type: 'B' | 'P' | 'F'; id: string; name: string }
  itemData: EtaItem[]
  totalSales: number
  totalDiscount: number
  netAmount: number
  totalAmount: number
  taxTotals: EtaTaxable[]
  feesAmount: 0
  adjustment: 0
  paymentMethod: string
  /** للمرتجع بس */
  referenceUUID?: string
  signatures: unknown[]
}

const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '')

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100

const addrOf = (b?: Partial<Business> | null) => ({
  country: 'EG',
  governate: String((b as { governorate?: string })?.governorate || 'Cairo'),
  regionCity: String((b as { city?: string })?.city || 'Cairo'),
  street: String((b as { address?: string })?.address || ''),
  buildingNumber: '0'
})

const PAY_CODE: Record<string, string> = { cash: 'C', card: 'C', wallet: 'C', account: 'C', gift: 'C', points: 'C' }

/**
 * يبني مستند إيصال بيع/مرتجع. الـuuid = SHA256 على المحتوى **بدون** الـuuid،
 * فإعادة البناء بترجع نفس الـuuid (إرسال متكرر آمن).
 */
export async function buildReceipt(opts: {
  sale: Sale
  business?: Partial<Business> | null
  cfg?: Partial<EtaConfig> | null
  branchName?: string
  branchCode?: string
  receiptNumber: string
  previousUUID: string
  /** للمرتجع: UUID إيصال البيع الأصلي */
  referenceUUID?: string
}): Promise<EtaReceipt> {
  const { sale, business, cfg, receiptNumber, previousUUID, referenceUUID } = opts
  const isReturn = !!referenceUUID
  const taxRate = Number((business as { taxRate?: number })?.taxRate) || 0
  const subtotal = round2(Number(sale.subtotal) || 0)
  const discount = round2(Number(sale.discount) || 0)
  const tip = round2(Number(sale.tip) || 0)
  const tax = round2(Number(sale.tax) || 0)
  // الضريبة موزّعة على السطور بنسبة قيمة كل سطر
  const itemData: EtaItem[] = (sale.lines || []).map((l, i) => {
    const qty = Number(l.qty) || 1
    const unitPrice = round2(Number(l.price) || 0)
    const gross = round2(unitPrice * qty)
    const share = subtotal > 0 ? gross / subtotal : 0
    const lineDiscount = round2(discount * share)
    const net = round2(gross - lineDiscount)
    const lineTax = round2(tax * share)
    return {
      internalCode: String(l.productId || 'ITEM' + (i + 1)),
      description: String(l.name || ''),
      itemType: 'EGS',
      itemCode: String(l.productId || 'ITEM' + (i + 1)),
      unitType: 'EA',
      quantity: qty,
      unitPrice,
      netSale: net,
      totalSale: gross,
      // taxableItems مرة واحدة لكل سطر — التكرار مرفوض عندهم
      total: round2(net + lineTax),
      taxableItems: [{ taxType: 'T1', amount: lineTax, subType: 'V009', rate: taxRate }]
    }
  })
  const totalSales = round2(itemData.reduce((a, l) => a + l.totalSale, 0))
  const netAmount = round2(itemData.reduce((a, l) => a + l.netSale, 0))
  const totalTax = round2(itemData.reduce((a, l) => a + (l.taxableItems[0]?.amount || 0), 0))
  const body: EtaReceipt = {
    issuer: {
      address: addrOf(business),
      type: 'B',
      id: digits((business as { taxNumber?: string; taxId?: string })?.taxNumber || (business as { taxId?: string })?.taxId) || '0',
      name: String((business as { name?: string })?.name || '')
    },
    receiver: {
      address: { country: 'EG', governate: 'Cairo', regionCity: 'Cairo', street: '', buildingNumber: '0' },
      type: 'P',
      id: String(sale.customerId || '00000000000000000000000000000000').slice(0, 32),
      name: String(sale.customerName || 'Cash customer')
    },
    documentType: { issuer: 'B', receiver: 'P', receiptType: isReturn ? 'SR' : 'SC' },
    // UTC دايمًا
    dateTimeIssued: new Date(sale.at).toISOString(),
    receiptNumber,
    uuid: '',
    // أول إيصال على الجهاز = نص فاضي
    previousUUID: previousUUID || '',
    currency: 'EGP',
    orderdeliveryMode: sale.orderType === 'delivery' ? 'D' : sale.orderType === 'takeaway' ? 'T' : 'I',
    typeVersion: '1.2',
    seller: {
      rin: digits((business as { taxNumber?: string })?.taxNumber) || '0',
      companyTradeName: String((business as { name?: string })?.name || ''),
      branchCode: String(opts.branchCode || sale.branchId || '0').slice(0, 20),
      branchAddress: addrOf(business),
      deviceSerialNumber: String(cfg?.posSerial || ''),
      activityCode: String(cfg?.activityCode || '')
    },
    buyer: sale.customerName ? { type: 'P', id: String(sale.customerId || ''), name: String(sale.customerName) } : undefined,
    itemData,
    totalSales,
    totalDiscount: discount,
    netAmount,
    // الإجمالي = الصافي + الضريبة (+ البقشيش، لأنه بيتحصّل من العميل)
    totalAmount: round2(netAmount + totalTax + tip),
    taxTotals: totalTax ? [{ taxType: 'T1', amount: totalTax, subType: 'V009', rate: taxRate }] : [],
    feesAmount: 0,
    adjustment: 0,
    paymentMethod: PAY_CODE[String(sale.payments?.[0]?.method || 'cash')] || 'C',
    signatures: []
  }
  if (isReturn) body.referenceUUID = referenceUUID
  const uuid = await sha256Hex(JSON.stringify(body))
  body.uuid = uuid
  return body
}

/**
 * نص الـQR بالشكل اللي البوابة بتطلبه — ويُطبع كصورة QR مش نص.
 * {رابط البوابة}/receipts/search/{UUID}/share/{dateTimeIssued}#Total:{الإجمالي},IssuerRIN:{رقم التسجيل}
 */
export function etaQrText(doc: EtaReceipt, env: EtaEnv = 'preprod'): string {
  const portal = env === 'prod' ? 'https://invoicing.eta.gov.eg' : 'https://preprod.invoicing.eta.gov.eg'
  const date = new Date(doc.dateTimeIssued).toISOString().replace(/\.\d{3}Z$/, 'Z')
  return `${portal}/receipts/search/${doc.uuid}/share/${date}#Total:${doc.totalAmount},IssuerRIN:${doc.seller.rin}`
}

/** توكن OAuth2 client_credentials من سيرفر الهوية */
export async function etaToken(cfg: EtaConfig): Promise<string> {
  const { id } = etaHosts(cfg.env)
  const res = await fetch(`${id}/connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      scope: 'InvoicingAPI'
    }).toString()
  })
  const text = await res.text()
  if (!res.ok) throw new Error('eta-token:' + res.status + ':' + text.slice(0, 120))
  const json = JSON.parse(text) as { access_token?: string }
  if (!json.access_token) throw new Error('eta-token:no-token')
  return json.access_token
}

export type EtaSubmitResult = { accepted: number; rejected: number; submissionUUID?: string; raw?: string; simulated?: boolean }

/** إرسال إيصال واحد (أو دفعة) */
const SIM_LOG_KEY = 'mkp-eta-sim-log'

export type EtaSimEntry = {
  at: string
  uuid: string
  receiptNumber: string
  total: number
  previousUUID: string
  accepted: boolean
  simulated: true
}

/** سجل المحاكي — سطر واحد لكل إيصال (آخر 200) */
export function etaSimLog(): EtaSimEntry[] {
  // سطر واحد لكل إيصال: أي سطر قديم من غير uuid (من نسخة المحاكي اللي كانت بترجّع فشل) بيتشال
  return readJson<EtaSimEntry[]>(SIM_LOG_KEY, []).filter((x) => !!x.uuid)
}

/**
 * المحاكي: مفيش شبكة، لكن النتيجة **نجاح** زي البوابة بالظبط (مش خطأ).
 * - uuid ورقم الإيصال بيتولّدوا قبل التسجيل.
 * - previousUUID = uuid بتاع آخر إيصال **مقبول** في السجل (أول واحد = '').
 * - سطر واحد لكل إيصال: إعادة المحاولة بتحدّث السطر مش بتضيف واحد جديد.
 */
function etaSimulate(receipts: EtaReceipt[]): EtaSubmitResult {
  const log = etaSimLog()
  let accepted = 0
  let rejected = 0
  for (const r of receipts) {
    // أسماء الحقول زي ما هي في EtaReceipt بالظبط: uuid / receiptNumber / totalAmount
    const doc = r as unknown as { uuid?: string; receiptNumber?: string; totalAmount?: number }
    const uuid = String(doc.uuid || '')
    const receiptNumber = String(doc.receiptNumber || '')
    const total = Number(doc.totalAmount) || 0
    // نفس تحقق البوابة: لازم UUID ورقم إيصال ومبلغ
    const ok = !!uuid && !!receiptNumber && total >= 0
    const prevAccepted = [...log].reverse().find((x) => x.accepted && x.uuid && x.uuid !== uuid)
    const entry: EtaSimEntry = {
      at: new Date().toISOString(),
      uuid,
      receiptNumber,
      total,
      previousUUID: ok ? prevAccepted?.uuid || '' : '',
      accepted: ok,
      simulated: true
    }
    const at = log.findIndex((x) => x.uuid && x.uuid === uuid)
    if (at >= 0) log[at] = entry
    else log.push(entry)
    if (ok) accepted += 1
    else rejected += 1
  }
  writeJson(SIM_LOG_KEY, log.slice(-200))
  return { accepted, rejected, simulated: true, submissionUUID: 'SIM-' + Date.now().toString(36).toUpperCase() }
}

export async function etaSubmit(cfg: EtaConfig, receipts: EtaReceipt[]): Promise<EtaSubmitResult> {
  // المحاكي بيوقف قبل أي شبكة — ممنوع يطلع أي إيصال حقيقي للضرائب
  if (cfg.simulator) return etaSimulate(receipts)
  const token = await etaToken(cfg)
  const { api } = etaHosts(cfg.env)
  const res = await fetch(`${api}/api/v1/receiptsubmissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      posserial: cfg.posSerial,
      pososversion: '1.0',
      posmodelframework: 'MinaKingPOS',
      presharedkey: cfg.presharedKey
    },
    body: JSON.stringify({ receipts, signatures: receipts.map(() => ({})) })
  })
  const text = await res.text()
  if (res.status !== 202 && !res.ok) throw new Error('eta-submit:' + res.status + ':' + text.slice(0, 160))
  try {
    const j = JSON.parse(text) as { submissionUUID?: string; acceptedDocuments?: unknown[]; rejectedDocuments?: unknown[] }
    return {
      accepted: (j.acceptedDocuments || []).length,
      rejected: (j.rejectedDocuments || []).length,
      submissionUUID: j.submissionUUID,
      raw: text.slice(0, 400)
    }
  } catch {
    return { accepted: 0, rejected: 0, raw: text.slice(0, 400) }
  }
}

// ------------------------------------------------------------------ الطابور
const QKEY = 'mkp-eta-queue'
const PREVKEY = 'mkp-eta-prev'
const DAY = 24 * 3600 * 1000

export type EtaQueueItem = {
  /** الفرع — previousUUID بيتتبع لكل فرع لوحده */
  branchId: string
  uuid: string
  receiptNumber: string
  doc: EtaReceipt
  at: string
  tries: number
  lastError?: string
  /** فات الـ24 ساعة → محتاج «طلب تأخير» على البوابة، مش يتمسح */
  needsDelay?: boolean
}

const readJson = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const writeJson = (key: string, value: unknown) => {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore */
  }
}

export const etaQueue = (): EtaQueueItem[] => readJson<EtaQueueItem[]>(QKEY, [])

export const etaQueueSize = (): number => etaQueue().length

/** آخر uuid مقبول لفرع معيّن — ده اللي بيتبعت كـpreviousUUID */
export function etaPrevUuid(branchId: string): string {
  const map = readJson<Record<string, string>>(PREVKEY, {})
  // أول إيصال على الفرع = previousUUID فاضي (زي ما البوابة بتطلب)
  return map[branchId] || ''
}

function setPrevUuid(branchId: string, uuid: string) {
  const map = readJson<Record<string, string>>(PREVKEY, {})
  map[branchId] = uuid
  writeJson(PREVKEY, map)
}

/** رقم إيصال فريد لكل فرع — تسلسل محلي مش بيتكرر */
export function etaNextNumber(branchId: string, seed = 0): string {
  const key = 'mkp-eta-seq'
  const map = readJson<Record<string, number>>(key, {})
  const next = Math.max(Number(map[branchId] || 0), seed) + 1
  map[branchId] = next
  writeJson(key, map)
  return String(next)
}

/** بيضيف إيصال للطابور — مفيش أي شبكة هنا، فمستحيل يوقف بيع */
export function etaEnqueue(item: Omit<EtaQueueItem, 'at' | 'tries'>) {
  const q = etaQueue()
  if (q.some((x) => x.uuid === item.uuid)) return
  q.push({ ...item, at: new Date().toISOString(), tries: 0 })
  // مفيش إيصال بيتمسح: اللي فات الـ24 ساعة بيتعلّم «محتاج طلب تأخير»
  // (البوابة بتقبل لحد 30 يوم عبر طلب تأخير)
  writeJson(
    QKEY,
    q.slice(-2000).map((x) =>
      Date.now() - new Date(x.at).getTime() > DAY ? { ...x, needsDelay: true } : x
    )
  )
}

/**
 * بيحاول يبعت الطابور. بيرجع اللي اتبعت واللي فشل، وعمره ما بيرمي —
 * الفشل بيتسجل على العنصر ويتعاد تاني لوحده.
 */
export async function etaDrain(cfg?: Partial<EtaConfig> | null): Promise<{ sent: number; failed: number; skipped: boolean }> {
  const c = cfg as EtaConfig
  if (!etaConfigured(c)) return { sent: 0, failed: 0, skipped: true }
  const q = etaQueue()
  if (!q.length) return { sent: 0, failed: 0, skipped: false }
  let sent = 0
  let failed = 0
  const keep: EtaQueueItem[] = []
  for (const item of q) {
    // أقدم من 24 ساعة = محتاج طلب تأخير على البوابة، مش إرسال عادي.
    // في المحاكي مفيش بوابة، فالطابور بيفضى عشان تقدر تجرب المسار كامل.
    if (!c.simulator && Date.now() - new Date(item.at).getTime() > DAY) {
      keep.push({ ...item, needsDelay: true })
      continue
    }
    try {
      const r = await etaSubmit(c, [item.doc])
      if (r.accepted > 0 && r.rejected === 0) {
        setPrevUuid(item.branchId, item.uuid)
        sent += 1
      } else {
        keep.push({ ...item, tries: item.tries + 1, lastError: (r.raw || 'rejected').slice(0, 200) })
        failed += 1
      }
    } catch (e) {
      keep.push({ ...item, tries: item.tries + 1, lastError: String((e as Error)?.message || e).slice(0, 200) })
      failed += 1
    }
  }
  writeJson(QKEY, keep)
  return { sent, failed, skipped: false }
}

export const etaStatusLabel = (cfg?: Partial<EtaConfig> | null, queued = 0): string => {
  if (!etaConfigured(cfg)) return 'مش متصل بالضرائب — الإيصالات محفوظة على الجهاز'
  // 385: المحاكي بيبان على طول — ممنوع حد يفتكر إن فيه إرسال حقيقي للضرائب
  if (cfg?.simulator) return queued > 0 ? `محاكاة — مش بيتبعت للضرائب · ${queued} إيصال في الطابور` : 'محاكاة — مش بيتبعت للضرائب'
  return queued > 0 ? `متصل بالضرائب · ${queued} إيصال مستني الإرسال` : 'متصل بالضرائب'
}
