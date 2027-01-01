// The demo account: one fully-populated business called «مثال» that exercises every module.
import type { Tables } from './types'
import { businesses, branches, brands, users, rolePresets, platform } from './demo/core'
import { categories, stockCategories, stockItems, recipes, modifierGroups, products, combos } from './demo/menu'
import { tableSections, diningTables, reservations, waitlist, appointments, plans, members, checkIns, devices, sessions, coupons, alerts } from './demo/ops'
import { customers, suppliers, expenses, purchaseOrders, stockMoves, shifts, sales, workShifts, attendance, advances, payroll, priceLists, wholesaleOrders } from './demo/sales'
import { journal } from './accounting'
import type { ManualEntry } from './types'

const BIZ = businesses[0].id

/** ملك الدفع: الطرق الثلاثة الافتراضية لأي حساب، والنسخة التجريبية بتبدأ بيها */
const paymentAccounts = [
  { id: 'pm_cash', businessId: BIZ, name: 'كاش', kind: 'cash' as const, active: true, system: true },
  { id: 'pm_instapay', businessId: BIZ, name: 'إنستا بي', kind: 'instapay' as const, active: true, system: true },
  { id: 'pm_wallet', businessId: BIZ, name: 'محفظة كديفولت', kind: 'wallet' as const, active: true, system: true }
]

let cached: Tables | null = null

export function buildSeed(): Tables {
  if (cached) return cached
  cached = {
    users,
    businesses,
    branches,
    brands,
    categories,
    products,
    modifierGroups,
    combos,
    customers,
    suppliers,
    expenses,
    sales,
    paymentAccounts,
    paymentTxns: [],
    shifts,
    reports: [],
    stockMoves,
    purchaseOrders,
    tables: diningTables,
    tableSections,
    reservations,
    waitlist,
    appointments,
    plans,
    members,
    checkIns,
    devices,
    sessions,
    coupons,
    pointsTxns: [],
    manualEntries: [],
    auditLog: [],
    purchaseInvoices: [],
    alerts,
    rolePresets,
    priceLists,
    wholesaleOrders,
    workShifts,
    attendance,
    advances,
    payroll,
    stockItems,
    stockCategories,
    recipes,
    platform
  }
  // رصيد افتتاحي للصندوق لكل فرع: الديمو بيصرف ويشتري من غير ما يبدأ بفلوس،
  // فالصندوق كان بيطلع بالسالب. القيد ده بيتحسب مرة واحدة وقت بناء الديمو
  // (والبناء نفسه متخزّن)، فمفيش أي تكرار لو الصفحة اتحمّلت تاني.
  cached.manualEntries = openingCashEntries(cached)
  return cached
}

/**
 * قيد «رصيد افتتاحي» لكل فرع: بيكمّل صندوق الفرع لهدف واقعي = 15% من مبيعاته،
 * بتاريخ قبل أول حركة في الديمو، وبيتعرض في الميزانية كسطر لوحده.
 */
function openingCashEntries(t: Tables): ManualEntry[] {
  const mainBr = branches[0]?.id
  const entries = journal(t, BIZ, null, mainBr)
  if (!entries.length) return []
  const firstAt = entries.reduce((a, e) => (a.at < e.at ? a : e), entries[0]).at
  const before = new Date(new Date(firstAt).getTime() - 24 * 3600 * 1000).toISOString()
  const out: ManualEntry[] = []
  for (const b of branches) {
    const mine = entries.filter((e) => (e.branchId || mainBr) === b.id)
    const cash = mine.reduce((a, e) => a + e.lines.filter((l) => l.code === '1000').reduce((x, l) => x + l.debit - l.credit, 0), 0)
    const revenue = mine.reduce(
      (a, e) => a + e.lines.filter((l) => ['4000', '4010', '4020', '4100'].includes(l.code)).reduce((x, l) => x + l.credit - l.debit, 0),
      0
    )
    // هدف الصندوق: 15% من مبيعات الفرع، وبحد أدنى 5,000 (فرع مفتوح جديد
    // بيفتح بصندوق صغير) — عشان مايطلعش صفر ولا سالب
    const target = Math.round(Math.max(Math.max(0, revenue) * 0.15, 5000) * 100) / 100
    const opening = Math.round((target - cash) * 100) / 100
    if (opening <= 0) continue
    out.push({
      id: 'opening-cash-' + b.id,
      businessId: BIZ,
      branchId: b.id,
      at: before,
      desc: 'رصيد افتتاحي — صندوق الفرع',
      ref: 'رصيد افتتاحي',
      lines: [
        { code: '1000', debit: opening, credit: 0, note: 'رصيد افتتاحي' },
        { code: '3000', debit: 0, credit: opening, note: 'رصيد افتتاحي' }
      ]
    })
  }
  return out
}

/**
 * بيانات البداية لحساب حقيقي: **من غير أي حساب أو بيزنس جاهز**.
 * الـseed فيه حساب مالك المنصة وبيزنس «مثال» — دول بتوع وضع العرض بس.
 * أي متصفح جديد كان بياخد نسخة منهم في البيانات الحقيقية، يعني أي حد يعرف
 * الباسورد الافتراضي يقدر يدخل كمالك المنصة، وبيزنس وهمي بيقعد في حساباته.
 */
export function emptySeed(): Tables {
  const full = buildSeed()
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(full)) {
    if (Array.isArray(v)) out[k] = k === 'rolePresets' ? v : []
    else out[k] = v
  }
  return out as unknown as Tables
}
