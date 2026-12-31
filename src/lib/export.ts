/**
 * CSV exports, the full backup file, and the restore logic.
 *
 * The rules this file exists to keep:
 *  - a CSV is per entity, one row per record, scoped to one business, with an
 *    Arabic header row that opens correctly in Excel (UTF-8 BOM, CRLF);
 *  - a backup file is self-describing: it says which app wrote it, when, and
 *    for which account, so a restore can show what it is about to do;
 *  - restore never touches the local data until the caller has shown the
 *    counts and taken an explicit confirmation, and it always keeps an undo
 *    snapshot of what was there before.
 */
import type { Tables, Business } from '@/lib/types'
import { downloadFile } from '@/lib/utils'
import { kvGet, kvSet, kvDel } from '@/lib/db'

export type CsvValue = string | number | boolean | null | undefined
export type CsvColumn = { key: string; label: string; get: (row: any) => CsvValue }
export type CsvEntity = {
  key: string
  label: string
  /** one row per record in this table, already scoped to the business */
  rows: any[]
  columns: CsvColumn[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** a timestamp a spreadsheet reads as a date, not as text */
export function csvDate(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function csvDateTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function cell(v: CsvValue): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'boolean' ? (v ? 'نعم' : 'لا') : String(v)
  // a value that would be read as a formula is prefixed so Excel shows it as text
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: any[], columns: CsvColumn[], t?: (s: string) => string): string {
  const head = columns.map((c) => cell(t ? t(c.label) : c.label)).join(',')
  const body = rows.map((r) => columns.map((c) => cell(c.get(r))).join(','))
  return '\uFEFF' + [head, ...body].join('\r\n') + '\r\n'
}

export function csvFileName(business: Business | undefined, label: string): string {
  const who = (business?.accountNumber || 'king-pos').toLowerCase()
  const day = new Date().toISOString().slice(0, 10)
  return `mina-king-pos-${who}-${label}-${day}.csv`
}

export function downloadCsv(entity: CsvEntity, business?: Business, t?: (s: string) => string): void {
  downloadFile(csvFileName(business, entity.key), toCsv(entity.rows, entity.columns, t), 'text/csv;charset=utf-8')
}

/**
 * Every CSV the app can produce, built from the live tables and scoped to one
 * business. Names are resolved (category, customer, staff) so a CSV is readable
 * without the app next to it.
 */
export function csvEntities(data: Tables, businessId: string): CsvEntity[] {
  const biz = <T extends { businessId?: string }>(list: T[] | undefined) => (list || []).filter((r) => r.businessId === businessId)
  const byId = <T extends { id: string }>(list: T[] | undefined) => {
    const m: Record<string, T> = {}
    for (const r of list || []) m[r.id] = r
    return m
  }
  const categories = byId(data.categories)
  const stockCats = byId(data.stockCategories)
  const branches = byId(data.branches)
  const users = byId(data.users)
  const products = byId(data.products)
  const stockItems = byId(data.stockItems)
  const branchName = (id?: string) => (id ? branches[id]?.name || '' : '')
  const userName = (id?: string) => (id ? users[id]?.name || '' : '')

  const sales = biz(data.sales)
  const saleLines = sales.flatMap((s) =>
    (s.lines || []).map((l) => ({
      number: s.number,
      at: s.at,
      status: s.status,
      item: l.name,
      qty: l.qty,
      price: l.price,
      discount: (l as any).discount || 0,
      lineTotal: (l as any).total ?? l.price * l.qty
    }))
  )

  return [
    {
      key: 'products',
      label: 'الأصناف',
      rows: biz(data.products),
      columns: [
        { key: 'name', label: 'الاسم', get: (r) => r.name },
        { key: 'kind', label: 'النوع', get: (r) => (r.kind === 'service' ? 'خدمة' : 'صنف') },
        { key: 'category', label: 'التصنيف', get: (r) => (r.categoryId ? categories[r.categoryId]?.name || '' : '') },
        { key: 'sku', label: 'الكود', get: (r) => r.sku },
        { key: 'barcode', label: 'الباركود', get: (r) => r.barcode },
        { key: 'price', label: 'سعر البيع', get: (r) => r.price },
        { key: 'cost', label: 'التكلفة', get: (r) => r.cost },
        { key: 'stock', label: 'المخزون', get: (r) => (r.trackStock ? r.stock : '') },
        { key: 'lowStock', label: 'حد التنبيه', get: (r) => (r.trackStock ? r.lowStock : '') },
        { key: 'unit', label: 'الوحدة', get: (r) => r.unit },
        { key: 'taxRate', label: 'الضريبة %', get: (r) => r.taxRate },
        { key: 'active', label: 'مفعل', get: (r) => r.active !== false }
      ]
    },
    {
      key: 'sales',
      label: 'الفواتير',
      rows: sales,
      columns: [
        { key: 'number', label: 'رقم الفاتورة', get: (r) => r.number },
        { key: 'at', label: 'التاريخ', get: (r) => csvDateTime(r.at) },
        { key: 'branch', label: 'الفرع', get: (r) => branchName(r.branchId) },
        { key: 'cashier', label: 'الكاشير', get: (r) => r.staffName || userName(r.staffId) },
        { key: 'customer', label: 'العميل', get: (r) => r.customerName },
        { key: 'orderType', label: 'نوع الطلب', get: (r) => r.orderType },
        { key: 'status', label: 'الحالة', get: (r) => r.status },
        { key: 'subtotal', label: 'قبل الخصم', get: (r) => r.subtotal },
        { key: 'discount', label: 'الخصم', get: (r) => r.discount },
        { key: 'tax', label: 'الضريبة', get: (r) => r.tax },
        { key: 'tip', label: 'الإكرامية', get: (r) => r.tip },
        { key: 'total', label: 'الإجمالي', get: (r) => r.total },
        { key: 'paid', label: 'المدفوع', get: (r) => (r.payments || []).reduce((s, p) => s + (p.amount || 0), 0) },
        { key: 'methods', label: 'طريقة الدفع', get: (r) => (r.payments || []).map((p) => p.method).join(' + ') },
        { key: 'refunded', label: 'المرتجع', get: (r) => r.refundedAmount || 0 },
        { key: 'source', label: 'المصدر', get: (r) => r.source },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'sale-lines',
      label: 'بنود الفواتير',
      rows: saleLines,
      columns: [
        { key: 'number', label: 'رقم الفاتورة', get: (r) => r.number },
        { key: 'at', label: 'التاريخ', get: (r) => csvDateTime(r.at) },
        { key: 'status', label: 'حالة الفاتورة', get: (r) => r.status },
        { key: 'item', label: 'الصنف', get: (r) => r.item },
        { key: 'qty', label: 'الكمية', get: (r) => r.qty },
        { key: 'price', label: 'السعر', get: (r) => r.price },
        { key: 'discount', label: 'الخصم', get: (r) => r.discount },
        { key: 'lineTotal', label: 'الإجمالي', get: (r) => r.lineTotal }
      ]
    },
    {
      key: 'customers',
      label: 'العملاء',
      rows: biz(data.customers),
      columns: [
        { key: 'name', label: 'الاسم', get: (r) => r.name },
        { key: 'phone', label: 'التليفون', get: (r) => r.phone },
        { key: 'email', label: 'الإيميل', get: (r) => r.email },
        { key: 'address', label: 'العنوان', get: (r) => r.address },
        { key: 'type', label: 'النوع', get: (r) => (r.isWholesale ? 'جملة' : 'تجزئة') },
        { key: 'company', label: 'الشركة', get: (r) => r.companyName },
        { key: 'points', label: 'النقاط', get: (r) => r.points },
        { key: 'balance', label: 'الرصيد', get: (r) => r.balance },
        { key: 'visits', label: 'عدد الزيارات', get: (r) => r.visits },
        { key: 'totalSpent', label: 'إجمالي الشراء', get: (r) => r.totalSpent },
        { key: 'lastVisit', label: 'آخر زيارة', get: (r) => csvDateTime(r.lastVisit) },
        { key: 'creditLimit', label: 'حد الائتمان', get: (r) => r.creditLimit },
        { key: 'createdAt', label: 'تاريخ الإضافة', get: (r) => csvDate(r.createdAt) }
      ]
    },
    {
      key: 'suppliers',
      label: 'الموردين',
      rows: biz(data.suppliers),
      columns: [
        { key: 'name', label: 'الاسم', get: (r) => r.name },
        { key: 'phone', label: 'التليفون', get: (r) => r.phone },
        { key: 'notes', label: 'ملاحظات', get: (r) => r.notes }
      ]
    },
    {
      key: 'expenses',
      label: 'المصروفات',
      rows: biz(data.expenses),
      columns: [
        { key: 'date', label: 'التاريخ', get: (r) => csvDate(r.date) },
        { key: 'category', label: 'التصنيف', get: (r) => r.category },
        { key: 'amount', label: 'المبلغ', get: (r) => r.amount },
        { key: 'branch', label: 'الفرع', get: (r) => branchName(r.branchId) },
        { key: 'staff', label: 'الموظف', get: (r) => userName(r.staffId) },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'stock-items',
      label: 'المواد',
      rows: biz(data.stockItems),
      columns: [
        { key: 'name', label: 'الاسم', get: (r) => r.name },
        { key: 'sku', label: 'الكود', get: (r) => r.sku },
        { key: 'category', label: 'التصنيف', get: (r) => (r.categoryId ? stockCats[r.categoryId]?.name || '' : '') },
        { key: 'unit', label: 'الوحدة', get: (r) => r.unit },
        { key: 'cost', label: 'التكلفة', get: (r) => r.cost },
        { key: 'qty', label: 'الكمية', get: (r) => r.qty },
        { key: 'minQty', label: 'حد التنبيه', get: (r) => r.minQty },
        { key: 'active', label: 'مفعل', get: (r) => r.active !== false }
      ]
    },
    {
      key: 'stock-moves',
      label: 'حركات المخزون',
      rows: biz(data.stockMoves),
      columns: [
        { key: 'at', label: 'التاريخ', get: (r) => csvDateTime(r.at) },
        { key: 'product', label: 'الصنف', get: (r) => r.productName || products[r.productId]?.name || '' },
        { key: 'item', label: 'المادة', get: (r) => (r.itemId ? stockItems[r.itemId]?.name || '' : '') },
        { key: 'type', label: 'النوع', get: (r) => r.type },
        { key: 'qty', label: 'الكمية', get: (r) => r.qty },
        { key: 'reason', label: 'السبب', get: (r) => r.reason },
        { key: 'staff', label: 'الموظف', get: (r) => r.staffName }
      ]
    },
    {
      key: 'shifts',
      label: 'الورديات',
      rows: biz(data.shifts),
      columns: [
        { key: 'staff', label: 'الموظف', get: (r) => r.staffName || userName(r.staffId) },
        { key: 'branch', label: 'الفرع', get: (r) => branchName(r.branchId) },
        { key: 'openedAt', label: 'الفتح', get: (r) => csvDateTime(r.openedAt) },
        { key: 'closedAt', label: 'الغلق', get: (r) => csvDateTime(r.closedAt) },
        { key: 'openingCash', label: 'النقدية الافتتاحية', get: (r) => r.openingCash },
        { key: 'expectedCash', label: 'المتوقع', get: (r) => r.expectedCash },
        { key: 'closingCash', label: 'الفعلي', get: (r) => r.closingCash },
        { key: 'difference', label: 'الفرق', get: (r) => r.difference },
        { key: 'status', label: 'الحالة', get: (r) => (r.status === 'open' ? 'مفتوحة' : 'مقفولة') },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'appointments',
      label: 'المواعيد',
      rows: biz(data.appointments),
      columns: [
        { key: 'date', label: 'التاريخ', get: (r) => csvDate(r.date) },
        { key: 'start', label: 'من', get: (r) => r.start },
        { key: 'end', label: 'إلى', get: (r) => r.end },
        { key: 'customer', label: 'العميل', get: (r) => r.customerName },
        { key: 'phone', label: 'التليفون', get: (r) => r.phone },
        { key: 'services', label: 'الخدمة', get: (r) => r.serviceNames },
        { key: 'staff', label: 'الموظف', get: (r) => r.staffName },
        { key: 'branch', label: 'الفرع', get: (r) => branchName(r.branchId) },
        { key: 'price', label: 'السعر', get: (r) => r.price },
        { key: 'status', label: 'الحالة', get: (r) => r.status },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'reservations',
      label: 'الحجوزات',
      rows: biz(data.reservations),
      columns: [
        { key: 'date', label: 'التاريخ', get: (r) => csvDate(r.date) },
        { key: 'time', label: 'الوقت', get: (r) => r.time },
        { key: 'customer', label: 'العميل', get: (r) => r.customerName },
        { key: 'phone', label: 'التليفون', get: (r) => r.phone },
        { key: 'partySize', label: 'عدد الأفراد', get: (r) => r.partySize },
        { key: 'status', label: 'الحالة', get: (r) => r.status },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'attendance',
      label: 'الحضور',
      rows: biz(data.attendance),
      columns: [
        { key: 'date', label: 'التاريخ', get: (r) => csvDate(r.date) },
        { key: 'staff', label: 'الموظف', get: (r) => userName(r.userId) },
        { key: 'in', label: 'الحضور', get: (r) => r.checkIn },
        { key: 'out', label: 'الانصراف', get: (r) => r.checkOut },
        { key: 'late', label: 'تأخير (دقيقة)', get: (r) => r.lateMinutes },
        { key: 'overtime', label: 'إضافي (دقيقة)', get: (r) => r.overtimeMinutes },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'purchase-orders',
      label: 'أوامر الشراء',
      rows: biz(data.purchaseOrders),
      columns: [
        { key: 'number', label: 'رقم الأمر', get: (r) => r.number },
        { key: 'at', label: 'التاريخ', get: (r) => csvDateTime(r.at) },
        { key: 'supplier', label: 'المورد', get: (r) => r.supplierName },
        { key: 'status', label: 'الحالة', get: (r) => r.status },
        { key: 'lines', label: 'عدد البنود', get: (r) => (r.lines || []).length },
        { key: 'total', label: 'الإجمالي', get: (r) => r.total },
        { key: 'note', label: 'ملاحظة', get: (r) => r.note }
      ]
    },
    {
      key: 'work-shifts',
      label: 'جداول الورديات',
      rows: biz(data.workShifts),
      columns: [
        { key: 'weekday', label: 'اليوم', get: (r) => ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][r.weekday] || r.weekday },
        { key: 'staff', label: 'الموظف', get: (r) => userName(r.userId) },
        { key: 'branch', label: 'الفرع', get: (r) => branchName(r.branchId) },
        { key: 'start', label: 'من', get: (r) => r.start },
        { key: 'end', label: 'إلى', get: (r) => r.end },
        { key: 'active', label: 'مفعل', get: (r) => r.active !== false }
      ]
    }
  ]
}

/* ------------------------------------------------------------------ *
 * full backup file
 * ------------------------------------------------------------------ */

export const BACKUP_APP = 'mina-king-pos'
export const BACKUP_VERSION = 1

export type BackupMeta = {
  app: string
  version: number
  exportedAt: string
  businessId?: string
  businessName?: string
  accountNumber?: string
  counts: Record<string, number>
}

export type BackupFile = BackupMeta & { data: Tables }

/** the tables a restore can carry; anything else in a file is ignored */
export const BACKUP_TABLES: (keyof Tables)[] = [
  'users',
  'businesses',
  'branches',
  'categories',
  'products',
  'modifierGroups',
  'combos',
  'customers',
  'suppliers',
  'expenses',
  'sales',
  'paymentAccounts',
  'paymentTxns',
  'shifts',
  'stockMoves',
  'purchaseOrders',
  'tables',
  'tableSections',
  'brands',
  'reservations',
  'waitlist',
  'appointments',
  'plans',
  'members',
  'checkIns',
  'devices',
  'sessions',
  'coupons',
  'alerts',
  'rolePresets',
  'priceLists',
  'wholesaleOrders',
  'workShifts',
  'attendance',
  'advances',
  'payroll',
  'stockItems',
  'stockCategories',
  'recipes'
]

export function backupCounts(data: Partial<Tables>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of BACKUP_TABLES) {
    const v = (data as any)[k]
    if (Array.isArray(v)) out[k as string] = v.length
  }
  return out
}

export function buildBackup(data: Tables, business?: Business): BackupFile {
  // a backup belongs to one account: the file never carries another business
  // that happens to share the same device
  const scoped = business?.id ? scopeToBusiness(data, business.id) : data
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    businessId: business?.id,
    businessName: business?.name,
    accountNumber: business?.accountNumber,
    counts: backupCounts(scoped),
    data: scoped as Tables
  }
}

export function backupFileName(business?: Business): string {
  const who = (business?.accountNumber || 'king-pos').toLowerCase()
  const day = new Date().toISOString().slice(0, 10)
  return `mina-king-pos-backup-${who}-${day}.json`
}

export function downloadBackup(data: Tables, business?: Business): BackupMeta {
  const file = buildBackup(data, business)
  downloadFile(backupFileName(business), JSON.stringify(file, null, 2), 'application/json')
  return file
}

export type ParsedBackup =
  | { ok: true; meta: BackupMeta; data: Partial<Tables>; legacy: boolean }
  | { ok: false; error: string }

/**
 * Reads a backup file written by this app (or by an older build, which wrote
 * the bare tables object). Never throws: the caller shows the error instead.
 */
export function parseBackup(text: string): ParsedBackup {
  let parsed: any
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'الملف مش JSON صالح — اتأكد إنه ملف نسخة احتياطية من Mina King POS' }
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'الملف فاضي أو مش نسخة احتياطية' }
  const legacy = !parsed.data
  const data = legacy ? parsed : parsed.data
  if (!data || typeof data !== 'object' || !Array.isArray(data.businesses)) {
    return { ok: false, error: 'الملف مش نسخة احتياطية من Mina King POS (مفيش بيانات أنشطة جواه)' }
  }
  if (parsed.app && parsed.app !== BACKUP_APP) {
    return { ok: false, error: `الملف ده من تطبيق تاني (${String(parsed.app)}) — مش هيتقرأ هنا` }
  }
  const kept: Partial<Tables> = {}
  for (const k of BACKUP_TABLES) {
    const v = (data as any)[k]
    if (Array.isArray(v)) (kept as any)[k] = v
  }
  const biz = (kept.businesses || [])[0] as Business | undefined
  const meta: BackupMeta = {
    app: parsed.app || BACKUP_APP,
    version: Number(parsed.version) || (legacy ? 0 : BACKUP_VERSION),
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    businessId: parsed.businessId || biz?.id,
    businessName: parsed.businessName || biz?.name,
    accountNumber: parsed.accountNumber || biz?.accountNumber,
    counts: backupCounts(kept)
  }
  return { ok: true, meta, data: kept, legacy }
}

export type RestoreMode = 'merge' | 'replace'
/** where a restore lands: the account you are signed into, or the file's own account */
export type RestoreTarget = 'current' | 'file'

export type RestorePlan = {
  next: Partial<Tables>
  added: number
  updated: number
  kept: number
  /** records the incoming file would remove, replace mode only */
  removed: number
  /** true when the file's business was moved onto the signed-in account */
  adopted: boolean
  /** the account the data ends up on */
  targetBusinessId?: string
}

const idOf = (row: any) => (row && typeof row === 'object' ? String(row.id ?? '') : '')

/**
 * A backup file written on a shared device can hold more than one business.
 * A restore only ever touches the business the file names, so one account's
 * rows can never land in another account.
 */
export function scopeToBusiness(incoming: Partial<Tables>, businessId?: string): Partial<Tables> {
  if (!businessId) return incoming
  const out: any = {}
  for (const k of Object.keys(incoming)) {
    const v = (incoming as any)[k]
    if (!Array.isArray(v)) {
      out[k] = v
      continue
    }
    if (k === 'businesses') {
      out[k] = v.filter((b: any) => b && b.id === businessId)
      continue
    }
    if (k === 'users') {
      out[k] = v.filter((u: any) => (Array.isArray(u?.businessIds) ? u.businessIds.includes(businessId) : true))
      continue
    }
    const scopedTable = v.some((r: any) => r && typeof r === 'object' && 'businessId' in r)
    out[k] = scopedTable ? v.filter((r: any) => !r.businessId || r.businessId === businessId) : v
  }
  return out
}

/**
 * Points every row of a backup at another business. Internal ids (products,
 * branches, categories) are left alone so references between rows keep
 * working; only the business id (and the user's membership list) changes.
 */
export function rebaseToBusiness(incoming: Partial<Tables>, fromBusinessId: string, toBusinessId: string): Partial<Tables> {
  if (!fromBusinessId || !toBusinessId || fromBusinessId === toBusinessId) return incoming
  const out: any = {}
  for (const k of Object.keys(incoming)) {
    const v = (incoming as any)[k]
    if (!Array.isArray(v)) {
      out[k] = v
      continue
    }
    out[k] = v.map((row: any) => {
      if (!row || typeof row !== 'object') return row
      let r = row
      if (r.businessId === fromBusinessId) r = { ...r, businessId: toBusinessId }
      if (Array.isArray(r.businessIds)) r = { ...r, businessIds: r.businessIds.map((id: string) => (id === fromBusinessId ? toBusinessId : id)) }
      return r
    })
  }
  return out
}

/** the file's business settings win, the account's identity and platform state stay */
export function adoptBusinessSettings(current: Business, file: Business): Business {
  const pick = <K extends keyof Business>(k: K) => (file[k] === undefined || file[k] === null ? current[k] : file[k])
  return {
    ...current,
    name: (file.name || current.name) as string,
    currency: pick('currency'),
    defaultLocale: pick('defaultLocale'),
    logo: pick('logo'),
    taxMode: pick('taxMode'),
    taxRate: pick('taxRate'),
    taxInclusive: pick('taxInclusive'),
    type: pick('type'),
    modules: pick('modules'),
    receiptFooter: pick('receiptFooter'),
    theme: pick('theme'),
    menuEnabled: pick('menuEnabled'),
    onlineOrdering: pick('onlineOrdering'),
    // a restored account is a set-up account, never a first-run one
    onboardingDone: true
  } as Business
}

/**
 * Merge: everything already on the device stays, incoming records are added,
 * and a record that exists in both is overwritten by the file. Replace: the
 * tables in the file take over, except that the signed-in user and their
 * business membership are kept so the restore can never lock the device out.
 *
 * When the file belongs to another account, `target` decides: 'current' moves
 * the file's data onto the signed-in account (what "restore my backup on a new
 * device" means), 'file' keeps it on the account that wrote the file.
 */
export function planRestore(
  current: Tables,
  incoming: Partial<Tables>,
  mode: RestoreMode,
  opts: { keepUserId?: string; target?: RestoreTarget; currentBusinessId?: string; fileBusinessId?: string } = {}
): RestorePlan {
  let added = 0
  let updated = 0
  let kept = 0
  let removed = 0

  const scoped = scopeToBusiness(incoming, opts.fileBusinessId)
  const fileBiz = (scoped.businesses || [])[0] as Business | undefined
  const curBiz = current.businesses.find((b) => b.id === opts.currentBusinessId)
  const adopt = !!(fileBiz && curBiz && fileBiz.id !== curBiz.id && (opts.target ?? 'current') === 'current')
  const src: Partial<Tables> = adopt ? rebaseToBusiness(scoped, fileBiz!.id, curBiz!.id) : scoped

  const curBizId = curBiz?.id
  /** ids the file carries — with adopt they belong to this account, so a copy
   *  left on the device under another business is the same record, not a new one */
  const incIds = (k: string) => new Set(((src as any)[k] || []).map((r: any) => idOf(r)).filter(Boolean))
  if (mode === 'replace') {
    const next: Partial<Tables> = {}
    for (const k of BACKUP_TABLES) {
      const inc = (src as any)[k]
      const cur = (current as any)[k]
      if (!Array.isArray(inc)) {
        if (Array.isArray(cur)) (next as any)[k] = cur
        continue
      }
      const curArr: any[] = Array.isArray(cur) ? cur : []
      // replace means "replace this account's data": another business sharing
      // the same device keeps its rows
      let foreign: any[] = []
      if (curBizId) {
        if (k === 'businesses') foreign = curArr.filter((b: any) => b && b.id !== curBizId)
        else if (k === 'users') foreign = curArr.filter((u: any) => !(u?.businessIds || []).includes(curBizId))
        else if (curArr.some((r: any) => r && typeof r === 'object' && 'businessId' in r)) foreign = curArr.filter((r: any) => r && r.businessId && r.businessId !== curBizId)
      }
      const mine = curArr.filter((r) => !foreign.includes(r))
      removed += mine.filter((c) => !inc.some((r: any) => idOf(r) === idOf(c))).length
      const ids = incIds(k as string)
      added += adopt ? inc.filter((r: any) => !mine.some((c) => idOf(c) === idOf(r))).length : inc.filter((r: any) => !curArr.some((c) => idOf(c) === idOf(r))).length
      const scopedTable = k === 'businesses' || k === 'users' || curArr.some((r: any) => r && typeof r === 'object' && 'businessId' in r)
      // the same record kept under another business on this device gives way
      const keptForeign = adopt ? foreign.filter((r: any) => !ids.has(idOf(r))) : foreign
      ;(next as any)[k] = keptForeign.length || scopedTable ? [...keptForeign, ...inc] : inc
    }
    next.platform = (scoped.platform as Tables['platform']) || current.platform
    const plan = finishAdopted(next, current, fileBiz, curBiz, adopt, opts.keepUserId)
    return { ...plan, added, updated: 0, kept: 0, removed, adopted: adopt, targetBusinessId: adopt ? curBiz!.id : fileBiz?.id }
  }

  const next: Partial<Tables> = {}
  for (const k of BACKUP_TABLES) {
    const inc = (src as any)[k]
    const cur = (current as any)[k]
    if (!Array.isArray(inc)) {
      if (Array.isArray(cur)) (next as any)[k] = cur
      continue
    }
    const ids = incIds(k as string)
    const base = (Array.isArray(cur) ? [...cur] : []).filter((r) => !(adopt && ids.has(idOf(r))))
    const mineBefore = base.filter((r) => !curBizId || r.businessId === curBizId || (k === 'businesses' && r.id === curBizId))
    const index = new Map<string, number>()
    base.forEach((r, i) => index.set(idOf(r), i))
    for (const r of inc) {
      const id = idOf(r)
      if (!id) {
        base.push(r)
        added++
        continue
      }
      if (index.has(id)) {
        base[index.get(id)!] = { ...base[index.get(id)!], ...r }
        // moving a file onto this account adds records; it does not "update"
        // rows that already belonged to the account
        if (adopt && !mineBefore.some((c) => idOf(c) === id)) added++
        else updated++
      } else {
        index.set(id, base.length)
        base.push(r)
        added++
      }
    }
    // "stays as it is" counts this account's own records, not the whole device
    kept += Array.isArray(cur)
      ? cur.filter((r: any) => {
          if (!curBizId) return true
          if (k === 'businesses') return r.id === curBizId
          if (k === 'users') return (r.businessIds || []).includes(curBizId)
          return r.businessId === curBizId
        }).length
      : 0
    ;(next as any)[k] = base
  }
  next.platform = current.platform
  const plan = finishAdopted(next, current, fileBiz, curBiz, adopt, opts.keepUserId)
  return { ...plan, added, updated, kept, removed: 0, adopted: adopt, targetBusinessId: adopt ? curBiz!.id : fileBiz?.id }
}

/**
 * The last step of a restore: make sure the signed-in user survives, and when
 * the file came from another account, make the account's own rows (business,
 * branches) carry the file's content instead of leaving a stray second business.
 */
function finishAdopted(
  next: Partial<Tables>,
  current: Tables,
  fileBiz: Business | undefined,
  curBiz: Business | undefined,
  adopt: boolean,
  keepUserId?: string
): { next: Partial<Tables> } {
  // the signed-in user must survive the swap, or the device is locked out
  const me = current.users.find((u) => u.id === keepUserId)
  if (me) {
    const users = [...(next.users || [])]
    const idx = users.findIndex((u) => u.id === me.id)
    const bizIds = adopt && curBiz ? Array.from(new Set([...(me.businessIds || []), curBiz.id])) : me.businessIds
    if (idx === -1) users.push({ ...me, businessIds: bizIds })
    else users[idx] = { ...users[idx], businessIds: Array.from(new Set([...(users[idx].businessIds || []), ...bizIds])), role: users[idx].role || me.role }
    next.users = users
  }
  if (adopt && curBiz && fileBiz) {
    // the file's business row gives way to the account's row wearing its settings
    const businesses = (next.businesses || []).filter((b) => b.id !== fileBiz.id)
    next.businesses = businesses.some((b) => b.id === curBiz.id)
      ? businesses.map((b) => (b.id === curBiz.id ? adoptBusinessSettings(b, fileBiz) : b))
      : [...businesses, adoptBusinessSettings(curBiz, fileBiz)]
    // an account that never sold has a placeholder branch: the file's branches replace it
    const emptyAccount = !current.sales.some((x) => x.businessId === curBiz.id) && !current.shifts.some((x) => x.businessId === curBiz.id)
    const placeholders = current.branches.filter((b) => b.businessId === curBiz.id).map((b) => b.id)
    const incomingBranches = (next.branches || []).filter((b) => b.businessId === curBiz.id && !placeholders.includes(b.id))
    if (emptyAccount && incomingBranches.length) next.branches = (next.branches || []).filter((b) => !placeholders.includes(b.id))
  }
  return { next }
}

/** how many records the file carries, for the review card */
export function totalRecords(counts: Record<string, number>): number {
  return Object.values(counts).reduce((s, n) => s + (Number(n) || 0), 0)
}

/* ------------------------------------------------------------------ *
 * undo snapshot: what the device held right before a restore
 * ------------------------------------------------------------------ */

const UNDO_KEY = 'mkp.restore-undo'

export type UndoSnapshot = { at: string; mode: RestoreMode; json: string; businessId?: string }

export async function saveUndoSnapshot(data: Tables, mode: RestoreMode, businessId?: string): Promise<void> {
  try {
    await kvSet(UNDO_KEY, { at: new Date().toISOString(), mode, businessId, json: JSON.stringify(data) })
  } catch {
    /* the undo copy is best-effort; the restore itself must not fail on it */
  }
}

export async function getUndoSnapshot(): Promise<UndoSnapshot | null> {
  try {
    return (await kvGet<UndoSnapshot>(UNDO_KEY)) || null
  } catch {
    return null
  }
}

export async function clearUndoSnapshot(): Promise<void> {
  try {
    await kvDel(UNDO_KEY)
  } catch {
    /* nothing to clear */
  }
}
