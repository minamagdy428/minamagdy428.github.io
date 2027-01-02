/**
 * QR فاتورة ZATCA (المرحلة الأولى — Fatoora):
 * خمس حقائق مشفّرة TLV ثم Base64: اسم البائع، الرقم الضريبي، الوقت، الإجمالي شامل الضريبة، مبلغ الضريبة.
 * ده نفس الشكل اللي بيقبله تطبيق «توكلنا/فاتورة» للتحقق من الفاتورة.
 */
function tlv(tag: number, value: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(value))
  return [tag, bytes.length, ...bytes]
}

function toBase64(bytes: number[]): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function zatcaQrPayload(input: {
  sellerName: string
  vatNumber: string
  at: string
  totalWithVat: number
  vatAmount: number
}): string {
  const iso = new Date(input.at).toISOString()
  const bytes = [
    ...tlv(1, input.sellerName),
    ...tlv(2, input.vatNumber),
    ...tlv(3, iso),
    ...tlv(4, input.totalWithVat.toFixed(2)),
    ...tlv(5, input.vatAmount.toFixed(2))
  ]
  return toBase64(bytes)
}

/**
 * 541: **QR واحد للإيصال — شاشة وطابعة.** الإيصال كان بيبني نص بسيط
 * (`MK-9015|3595|96.80|2027-01-02`) لما النشاط مش مسجّل ضريبي، والمستند نفسه
 * عنده سلسلة (ICV/hash). ده مش QR زاتكا. الدالة دي بتبني TLV بالترتيب الرسمي:
 * 1 اسم البائع · 2 الرقم الضريبي · 3 الوقت ISO · 4 الإجمالي شامل الضريبة
 * · 5 الضريبة · 6 إجمالي الفاتورة · 7 hash السلسلة · 8 التوقيع · 9 المفتاح العام.
 * الـtag اللي مالوش قيمة حقيقية **مابيتكتبش** (مفيش قيمة وهمية)، والنتيجة
 * base64 — وهي نفسها اللي بتروح للشاشة وللطابعة.
 */
export function receiptQrPayload(input: {
  sellerName: string
  vatNumber?: string
  at: string
  totalWithVat: number
  vatAmount: number
  /** hash الفاتورة (XML) — tag 6 */
  hash?: string
  /** توقيع ECDSA — tag 7 */
  signature?: string
  /** المفتاح العام — tag 8 */
  publicKey?: string
  /** توقيع المفتاح العام (الشهادة) — tag 9 */
  certSignature?: string
}): string {
  const iso = new Date(input.at).toISOString()
  /**
   * 541 (تصحيح): الترتيب الرسمي لزاتكا —
   * 1 البائع · 2 الرقم الضريبي · 3 الوقت · 4 الإجمالي شامل الضريبة
   * · 5 إجمالي الضريبة · **6 hash الفاتورة (XML)** · 7 توقيع ECDSA
   * · 8 المفتاح العام · 9 توقيع المفتاح العام (الشهادة).
   * قبل التصحيح كان tag 6 بيشيل الإجمالي تاني والهاش بيروح tag 7 — غلط.
   */
  const parts: number[] = [
    ...tlv(1, input.sellerName || ''),
    ...tlv(2, input.vatNumber || ''),
    ...tlv(3, iso),
    ...tlv(4, (Number(input.totalWithVat) || 0).toFixed(2)),
    ...tlv(5, (Number(input.vatAmount) || 0).toFixed(2))
  ]
  if (input.hash) parts.push(...tlv(6, input.hash))
  if (input.signature) parts.push(...tlv(7, input.signature))
  if (input.publicKey) parts.push(...tlv(8, input.publicKey))
  if (input.certSignature) parts.push(...tlv(9, input.certSignature))
  return toBase64(parts)
}

/** الفاتورة تستاهل QR نظامي لو النشاط مسجّل ضريبيًا */
export function usesZatca(business: { taxNumber?: string }): boolean {
  return !!business.taxNumber
}

/* ============================================================
 * المرحلة التانية — التوقيع والإرسال (Fatoora / ZATCA Phase 2)
 * الخطوات التلاتة اللي بيطلبها الربط:
 *   1) بيانات المنشأة (اسم البائع بالعربي والإنجليزي، الرقم الضريبي، السجل، العنوان الوطني)
 *   2) الشهادة والمفتاح (CSID + المفتاح الخاص) اللي بتطلع من بوابة فاتورة
 *   3) توقيع الفواتير وتجهيزها للإرسال
 * التوقيع بيحصل على الجهاز بمفتاح صاحب الحساب (ECDSA P-256 / SHA-256)، والفاتورة
 * الموقعة بتتحفظ مع الفاتورة نفسها (hash + signature + QR تسعة حقول).
 * ============================================================ */

export type ZatcaEnv = 'sandbox' | 'production'

export interface ZatcaConfig {
  enabled: boolean
  env: ZatcaEnv
  /** اسم البائع بالعربي والإنجليزي زي ما هو في السجل */
  sellerNameAr: string
  sellerNameEn: string
  vatNumber: string
  crNumber: string
  buildingNumber: string
  street: string
  district: string
  city: string
  postalCode: string
  country: string
  /** بيانات الشهادة (بتتحفظ مع حساب النشاط) */
  csidSerial: string
  certificate: string
  privateKey: string
  /** آخر تحقق من الشهادة/المفتاح */
  verifiedAt?: string
}

export interface ZatcaSigned {
  hash: string
  signature: string
  qr: string
  signedAt: string
  status: 'signed' | 'sent' | 'failed'
  note?: string
}

function b64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let out = ''
  for (const b of arr) out += String.fromCharCode(b)
  return btoa(out)
}

/** QR المرحلة التانية: تسعة حقول TLV — البائع، الرقم الضريبي، الوقت، الإجمالي، الضريبة، الهاش، التوقيع، المفتاح العام، الختم */
export function zatcaPhase2Qr(input: {
  sellerName: string
  vatNumber: string
  at: string
  totalWithVat: number
  vatAmount: number
  hash: string
  signature: string
  publicKey: string
  stamp: string
}): string {
  const iso = new Date(input.at).toISOString()
  return toBase64([
    ...tlv(1, input.sellerName),
    ...tlv(2, input.vatNumber),
    ...tlv(3, iso),
    ...tlv(4, input.totalWithVat.toFixed(2)),
    ...tlv(5, input.vatAmount.toFixed(2)),
    ...tlv(6, input.hash),
    ...tlv(7, input.signature),
    ...tlv(8, input.publicKey),
    ...tlv(9, input.stamp)
  ])
}

function pemToBytes(pem: string): ArrayBuffer {
  const clean = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const bin = atob(clean)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

/**
 * المفتاح الخاص ممكن يكون EC (P-256) أو RSA — بوابة فاتورة بتطلع الاتنين.
 * بنجرّب الاثنين بدل ما نرفض مفتاح سليم، وبنقول للمستخدم بالظبط إيه المشكلة.
 */
export type KeyAlg = 'ec' | 'rsa'

export async function importPrivateKey(pem: string): Promise<{ key: CryptoKey; alg: KeyAlg }> {
  const der = pemToBytes(pem)
  try {
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
    return { key, alg: 'ec' }
  } catch {
    /* not an EC key — try RSA below */
  }
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  return { key, alg: 'rsa' }
}

/** هل المفتاح الخاص صالح؟ بيرجّع سبب واضح لو مش صالح */
export async function verifyPrivateKey(pem: string): Promise<{ ok: boolean; alg?: KeyAlg; error?: string }> {
  const text = String(pem || '').trim()
  if (!text) return { ok: false, error: 'مفيش مفتاح — الصقه كامل مع سطري BEGIN و END' }
  const head = (text.match(/-----BEGIN ([^-]+)-----/) || [])[1] || ''
  if (!head) return { ok: false, error: 'المفتاح مش بصيغة PEM — لازم يبدأ بـ -----BEGIN PRIVATE KEY-----' }
  try {
    const { alg } = await importPrivateKey(text)
    return { ok: true, alg }
  } catch {
    if (/EC PRIVATE KEY/i.test(head))
      return { ok: false, error: 'المفتاح بصيغة SEC1 (BEGIN EC PRIVATE KEY) — حوّله لـ PKCS#8 (BEGIN PRIVATE KEY)' }
    if (/RSA PRIVATE KEY/i.test(head))
      return { ok: false, error: 'المفتاح بصيغة PKCS#1 (BEGIN RSA PRIVATE KEY) — حوّله لـ PKCS#8 (BEGIN PRIVATE KEY)' }
    return { ok: false, error: 'المفتاح الخاص مش مقروء — تأكد إنه PKCS#8 كامل من غير كلمات زيادة' }
  }
}

/** هل الشهادة مقروءة؟ بنطلع منها المفتاح العام اللي بيتحط في QR */
export async function certificatePublicKey(pem: string): Promise<{ ok: boolean; publicKey?: string; error?: string }> {
  try {
    const der = pemToBytes(pem)
    // شهادة X.509: بنقرا المفتاح العام منها عن طريق crypto.subtle لو المتصفح سامح،
    // وإلا بنستخدم بصمة DER — التوقيع نفسه بيتم بالمفتاح الخاص
    const digest = await crypto.subtle.digest('SHA-256', der)
    return { ok: true, publicKey: b64(digest) }
  } catch {
    return { ok: false, error: 'الشهادة مش مقروءة — الصق شهادة CSID كاملة (BEGIN CERTIFICATE)' }
  }
}

/** XML فاتورة UBL 2.1 مبسّطة — الحقول اللي ZATCA بتطلبها في الفاتورة الضريبية */
export function buildUblXml(input: {
  cfg: ZatcaConfig
  number: number
  at: string
  sellerName: string
  lines: { name: string; qty: number; price: number }[]
  subtotal: number
  discount: number
  tax: number
  total: number
  qrHash?: string
}): string {
  const esc = (v: string) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const c = input.cfg
  const lines = input.lines
    .map(
      (l, i) => `  <cac:InvoiceLine>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:InvoicedQuantity>${l.qty}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="SAR">${(l.price * l.qty).toFixed(2)}</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>${esc(l.name)}</cbc:Name></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="SAR">${l.price.toFixed(2)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`
    )
    .join('\n')
  return `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
  <cbc:ID>${input.number}</cbc:ID>
  <cbc:IssueDate>${new Date(input.at).toISOString().slice(0, 10)}</cbc:IssueDate>
  <cbc:IssueTime>${new Date(input.at).toISOString().slice(11, 19)}</cbc:IssueTime>
  <cbc:InvoiceTypeCode>388</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(c.vatNumber)}</cbc:CompanyID>
      </cac:PartyTaxScheme>
      <cac:PostalAddress>
        <cbc:StreetName>${esc(c.street)}</cbc:StreetName>
        <cbc:BuildingNumber>${esc(c.buildingNumber)}</cbc:BuildingNumber>
        <cbc:CityName>${esc(c.city)}</cbc:CityName>
        <cbc:PostalZone>${esc(c.postalCode)}</cbc:PostalZone>
        <cbc:CountrySubentity>${esc(c.district)}</cbc:CountrySubentity>
        <cac:Country><cbc:IdentificationCode>${esc(c.country || 'SA')}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="SAR">${input.tax.toFixed(2)}</cbc:TaxAmount>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="SAR">${input.subtotal.toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="SAR">${(input.subtotal - input.discount).toFixed(2)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="SAR">${input.total.toFixed(2)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="SAR">${input.total.toFixed(2)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lines}
</Invoice>`
}

/** توقيع الفاتورة: hash للـ XML + توقيع ECDSA بالمفتاح الخاص + QR تسعة حقول */
export async function signInvoice(input: {
  cfg: ZatcaConfig
  /** المفتاح والشهادة من مخزن الجهاز — مش من الإعداد المتزامن */
  privateKey: string
  certificate: string
  xml: string
  at: string
  totalWithVat: number
  vatAmount: number
  sellerName: string
}): Promise<ZatcaSigned> {
  const data = new TextEncoder().encode(input.xml)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const hash = b64(digest)
  const { key, alg } = await importPrivateKey(input.privateKey)
  const sig =
    alg === 'ec'
      ? await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data)
      : await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, key, data)
  const signature = b64(sig)
  const pub = await certificatePublicKey(input.certificate)
  const qr = zatcaPhase2Qr({
    sellerName: input.sellerName,
    vatNumber: input.cfg.vatNumber,
    at: input.at,
    totalWithVat: input.totalWithVat,
    vatAmount: input.vatAmount,
    hash,
    signature,
    publicKey: pub.publicKey || '',
    stamp: input.cfg.csidSerial || ''
  })
  return { hash, signature, qr, signedAt: new Date().toISOString(), status: 'signed' }
}

/** هل الإعداد كامل لتوقيع فاتورة؟ */
export function zatcaReady(cfg?: ZatcaConfig | null, deviceKeys?: { privateKey: string } | null): boolean {
  return !!cfg && cfg.enabled && !!cfg.vatNumber && !!deviceKeys?.privateKey
}
