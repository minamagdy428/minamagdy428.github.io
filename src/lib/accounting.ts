/**
 * Double-entry accounting built from what the POS already records.
 * Every sale, refund, expense, payroll line and advance becomes a balanced
 * journal entry, so the ledger, trial balance, P&L and balance sheet all come
 * from one source of truth instead of being typed twice.
 */
import type { Expense, ManualEntry, PayrollLine, PurchaseInvoice, Sale, Tables } from '@/lib/types'
import { productQtyAt, qtyAt } from '@/lib/stock-scope'
import { stockItemCost } from '@/lib/costing'

/**
 * قيمة المخزون الحقيقية لنشاط/فرع — نفس حساب شاشة المخزون بالقرش.
 * مستخدمة في قيد «مخزون أول المدة» عشان 1200 يساوي المخزون الفعلي.
 */
export function stockValueOf(
  data: Tables,
  businessId: string,
  branchId?: string | null,
  mainBranchId?: string | null
): number {
  const prods = (data.products || []).filter((p) => p.businessId === businessId && p.trackStock)
  const pv = prods.reduce(
    (a, p) => a + productQtyAt(p, branchId || undefined, mainBranchId || undefined) * (Number(p.cost) || 0),
    0
  )
  const items = (data.stockItems || []).filter((i) => i.businessId === businessId && i.active)
  const recipes = (data.recipes || []) as never
  // 339: لازم نمرّر الفرع الرئيسي — من غيره الصنف القديم اللي مالوش خريطة
  // كان بيتحسب على **كل** فرع، فمخزون الرئيسي كان بيظهر في ميزانية الفرع
  const iv = items.reduce(
    (a, i) =>
      a + qtyAt(i, branchId || undefined, mainBranchId || undefined) * stockItemCost(i as never, recipes, items as never),
    0
  )
  return Math.round((pv + iv) * 100) / 100
}

export type AccountKind = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

export type Account = { code: string; ar: string; kind: AccountKind }

export const ACCOUNTS: Account[] = [
  { code: '1000', ar: 'النقدية بالصندوق', kind: 'asset' },
  { code: '1010', ar: 'تحصيل كارت / بنك', kind: 'asset' },
  { code: '1020', ar: 'محافظ إلكترونية', kind: 'asset' },
  { code: '1100', ar: 'ذمم عملاء (طلبات أونلاين)', kind: 'asset' },
  { code: '1200', ar: 'المخزون', kind: 'asset' },
  { code: '1250', ar: 'بين الفروع (تحويلات)', kind: 'asset' },
  { code: '1300', ar: 'سلف الموظفين', kind: 'asset' },
  { code: '2000', ar: 'ضريبة مخرجات مستحقة', kind: 'liability' },
  { code: '2010', ar: 'ضريبة مدخلات (مستردة)', kind: 'liability' },
  { code: '2020', ar: 'ذمم موردين', kind: 'liability' },
  { code: '2100', ar: 'مرتبات مستحقة', kind: 'liability' },
  { code: '3000', ar: 'حقوق الملكية / رأس المال', kind: 'equity' },
  { code: '3100', ar: 'أرباح محتجزة', kind: 'equity' },
  { code: '4000', ar: 'إيرادات المبيعات', kind: 'revenue' },
  { code: '4010', ar: 'إيرادات التوصيل', kind: 'revenue' },
  { code: '4020', ar: 'إكراميات', kind: 'revenue' },
  { code: '4100', ar: 'مرتجعات ومردودات', kind: 'revenue' },
  { code: '5000', ar: 'تكلفة المبيعات', kind: 'expense' },
  { code: '6000', ar: 'مصروفات تشغيل', kind: 'expense' },
  { code: '6100', ar: 'مرتبات وأجور', kind: 'expense' }
]

export const accountName = (code: string) => ACCOUNTS.find((a) => a.code === code)?.ar || code

export type JournalLine = { code: string; debit: number; credit: number; note?: string }
export type JournalEntry = {
  id: string
  at: string
  ref: string
  desc: string
  branchId?: string
  lines: JournalLine[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

const cashCode = (method: string) =>
  method === 'cash' ? '1000' : method === 'wallet' || method === 'instapay' ? '1020' : '1010'

/** Turns one sale into its balanced entry (reversal for refunded/void). */
function saleEntry(s: Sale): JournalEntry | null {
  if (s.status === 'held') return null
  const lines: JournalLine[] = []
  // 352: الفاتورة بتتسجل **كاملة** دائمًا، والاسترجاع/الإلغاء بيتسجل كقيد
  // عكسي منفصل (`refundEntry`). قبل كده الفاتورة المرتجعة كانت بتتسجل عكسي
  // بدل ما تتسجل، فالإيراد كان بينقص مرتين ويطلع بالسالب.
  const sign = 1
  const factor = 1
  const push = (code: string, debit: number, credit: number, note?: string) => {
    if (!debit && !credit) return
    lines.push({ code, debit: r2(debit * sign * factor), credit: r2(credit * sign * factor), note })
  }
  // money in — only what the shop actually keeps. Cash handed over above the
  // bill is change going back to the customer, not revenue.
  const payments = s.payments || []
  if (payments.length) {
    let excess = r2(payments.reduce((a, p) => a + p.amount, 0) - s.total)
    payments.forEach((p) => {
      let amount = p.amount
      if (excess > 0 && p.method === 'cash') {
        const cut = Math.min(amount, excess)
        amount = r2(amount - cut)
        excess = r2(excess - cut)
      }
      push(cashCode(p.method), amount, 0, p.method)
    })
    if (excess > 0) {
      // paid over the bill by something other than cash: still not income
      push(cashCode(payments[0].method), -excess, 0, 'باقي مرتجع')
    }
  } else {
    push('1000', s.total, 0, 'cash')
  }
  // 353: الفاتورة المدفوعة جزئيًا — الجزء اللي لسه على العميل بيتسجل ذمم
  // (1100) بدل ما ينقص من الإيراد. الإيراد استحقاقي، والكاش لوحده في 1000.
  if (payments.length) {
    const collected = r2(Math.min(payments.reduce((a, p) => a + p.amount, 0), s.total))
    const due = r2(s.total - collected)
    if (due > 0.005) push('1100', due, 0, 'متبقي على العميل')
  }
  // revenue, tax, tip, discount
  const gross = r2(s.subtotal - s.discount)
  push('4000', 0, gross - (s.tax || 0), 'إيراد')
  if (s.tax) push('2000', 0, s.tax, 'ضريبة مخرجات')
  if (s.tip) push('4020', 0, s.tip, 'إكرامية')
  // cost of goods sold
  const cogs = r2(s.lines.reduce((a, l) => a + (l.cost || 0) * l.qty, 0))
  if (cogs) {
    push('5000', cogs, 0, 'تكلفة المبيعات')
    push('1200', 0, cogs, 'خصم مخزون')
  }
  // rounding: force balance on the revenue line
  const dr = r2(lines.reduce((a, l) => a + l.debit, 0))
  const cr = r2(lines.reduce((a, l) => a + l.credit, 0))
  const gap = r2(dr - cr)
  if (gap) {
    // balance on the revenue line itself: a separate line here once turned the
    // customer's change into income
    const rev = lines.find((l) => l.code === '4000' && l.credit)
    if (rev) rev.credit = r2(rev.credit + gap)
    else lines.push({ code: '4000', debit: gap < 0 ? -gap : 0, credit: gap > 0 ? gap : 0, note: 'تسوية' })
  }
  // a reversal was built by negating the amounts; put every line back on its
  // natural side so a refunded card sale reads "credit 31.05" (money leaving the
  // bank) instead of a confusing "debit -31.05"
  const normalised = lines.map((l) => {
    let debit = l.debit
    let credit = l.credit
    if (debit < 0) {
      credit = r2(credit - debit)
      debit = 0
    }
    if (credit < 0) {
      debit = r2(debit - credit)
      credit = 0
    }
    return { ...l, debit, credit }
  })
  return {
    id: 'sale-' + s.id,
    at: s.at,
    ref: '#' + s.number,
    desc: 'فاتورة #' + s.number,
    branchId: s.branchId,
    lines: normalised.filter((l) => l.debit || l.credit)
  }
}

function expenseEntry(e: Expense): JournalEntry {
  return {
    id: 'exp-' + e.id,
    at: e.date,
    ref: 'مصروف',
    desc: e.category + (e.note ? ' — ' + e.note : ''),
    branchId: e.branchId,
    lines: [
      { code: '6000', debit: r2(e.amount), credit: 0, note: e.category },
      { code: '1000', debit: 0, credit: r2(e.amount), note: 'دفع نقدي' }
    ]
  }
}

function payrollEntry(p: PayrollLine): JournalEntry {
  return {
    id: 'pay-' + p.id,
    at: p.createdAt,
    ref: 'مرتب ' + p.month,
    desc: 'مرتب شهر ' + p.month,
    branchId: p.branchId,
    lines: [
      { code: '6100', debit: r2(p.net), credit: 0 },
      { code: '1000', debit: 0, credit: r2(p.net) }
    ]
  }
}

/** قيد يدوي كما هو — بيتحقق من التوازن قبل الحفظ، وهنا بنفلتر أي سطر صفر */
function manualEntryEntry(m: ManualEntry): JournalEntry | null {
  const lines = (m.lines || [])
    .map((l) => ({ code: l.code, debit: r2(Math.max(0, l.debit || 0)), credit: r2(Math.max(0, l.credit || 0)), note: l.note }))
    .filter((l) => l.debit || l.credit)
  if (lines.length < 2) return null
  return { id: 'man-' + m.id, at: m.at, ref: m.ref || 'قيد يدوي', desc: m.desc || 'قيد يدوي', branchId: m.branchId, lines }
}

/** فاتورة شراء: مدين (مخزون/مصروف) + ضريبة مدخلات، ودائن (نقدية/بنك/ذمم موردين) */
function purchaseEntry(p: PurchaseInvoice): JournalEntry | null {
  const net = r2(Math.max(0, p.net || 0))
  const tax = r2(Math.max(0, p.tax || 0))
  if (net + tax <= 0) return null
  const creditCode = p.paidBy === 'account' ? '2020' : cashCode(p.paidBy)
  const lines: JournalLine[] = [{ code: p.debitCode || '1200', debit: net, credit: 0, note: 'شراء' }]
  if (tax) lines.push({ code: '2010', debit: tax, credit: 0, note: 'ضريبة مدخلات' })
  lines.push({ code: creditCode, debit: 0, credit: r2(net + tax), note: p.paidBy === 'account' ? 'على الحساب' : 'سداد' })
  return {
    id: 'pinv-' + p.id,
    at: p.at,
    ref: p.number ? 'شراء ' + p.number : 'فاتورة شراء',
    desc: 'فاتورة شراء — ' + (p.supplierName || 'مورد'),
    branchId: p.branchId,
    lines
  }
}

/**
 * 352: قيد الاسترجاع الجزئي. الفاتورة المدفوعة جزئيًا بقت تفضل بحالة دفعها
 * (351)، فقيدها الأصلي كامل — ولازم يبقى فيه قيد عكسي بنسبة المبلغ المرتجع.
 */
function refundEntry(s: Sale): JournalEntry | null {
  const amount = r2(s.status === 'void' ? s.total : Number(s.refundedAmount || 0))
  if (amount <= 0.005) return null
  const base = saleEntry({ ...s, status: 'paid', refundedAmount: 0 })
  if (!base) return null
  const ratio = amount / (s.total || 1)
  const lines = base.lines
    .map((l) => ({ code: l.code, debit: r2(l.credit * ratio), credit: r2(l.debit * ratio), note: 'استرجاع' }))
    .filter((l) => l.debit || l.credit)
  if (!lines.length) return null
  return {
    id: 'refund-' + s.id,
    at: s.refundedAt || s.at,
    ref: 'استرجاع #' + s.number,
    desc: 'استرجاع — ' + (s.refundReason || ''),
    branchId: s.branchId,
    lines
  }
}

/** Every journal entry for a business, newest first. */
export function journal(data: Tables, businessId: string, branchId?: string | null, mainBranchId?: string | null): JournalEntry[] {
  const out: JournalEntry[] = []
  // المحاسبة لكل فرع: اللي مالوش فرع بيتحسب على الفرع الرئيسي بس — مش على كل فرع
  // (ده كان بيخلي فرع فاضي يورث مصروفات ومشتريات فرع تاني وتطلع أصول بالسالب)
  const inB = (r: { branchId?: string }) =>
    !branchId || (r.branchId ? r.branchId === branchId : !mainBranchId || branchId === mainBranchId)
  data.sales.filter((s) => s.businessId === businessId && inB(s)).forEach((s) => {
    const e = saleEntry(s)
    if (e) out.push(e)
    const r = refundEntry(s)
    if (r) out.push(r)
  })
  ;(data.expenses || []).filter((e) => e.businessId === businessId && inB(e)).forEach((e) => out.push(expenseEntry(e)))
  ;(data.payroll || [])
    .filter((p) => p.businessId === businessId && p.status === 'paid' && inB(p))
    .forEach((p) => out.push(payrollEntry(p)))
  ;(data.manualEntries || []).filter((m) => m.businessId === businessId && inB(m)).forEach((m) => {
    const e = manualEntryEntry(m)
    if (e) out.push(e)
  })
  ;(data.purchaseInvoices || []).filter((p) => p.businessId === businessId && inB(p)).forEach((p) => {
    const e = purchaseEntry(p)
    if (e) out.push(e)
  })
  // 320: رصيد المخزون (1200) لازم يساوي قيمة المخزون الحقيقية اللي شاشة المخزون
  // بتعرضها. المشروع بيصرف الشراء لما يستلم بس، فمخزون أول المدة مكانش بيتسجل
  // أصلًا و1200 كان بيطلع بالسالب. بنسجل «مخزون أول المدة» كقيد افتتاحي
  // (مدين 1200 / دائن 3000) بالفرق، فيبقى الرقم واحد في الميزان وفي الميزانية.
  const stockNow = stockValueOf(data, businessId, branchId, mainBranchId)
  const ledgerStock = r2(
    out.reduce((a, e) => a + e.lines.filter((l) => l.code === '1200').reduce((x, l) => x + l.debit - l.credit, 0), 0)
  )
  const opening = r2(stockNow - ledgerStock)
  if (opening !== 0) {
    const first = out.length ? out.reduce((a, e) => (a.at < e.at ? a : e), out[0]).at : new Date().toISOString()
    out.push({
      id: 'opening-stock',
      at: first,
      ref: 'مخزون أول المدة',
      desc: 'مخزون أول المدة',
      lines: [
        { code: '1200', debit: opening > 0 ? opening : 0, credit: opening < 0 ? -opening : 0, note: 'مخزون أول المدة' },
        { code: '3000', debit: opening < 0 ? -opening : 0, credit: opening > 0 ? opening : 0, note: 'رصيد افتتاحي' }
      ]
    } as JournalEntry)
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1))
}

export type Balance = { code: string; ar: string; kind: AccountKind; debit: number; credit: number; net: number }

export function trialBalance(entries: JournalEntry[]): Balance[] {
  const map = new Map<string, { debit: number; credit: number }>()
  entries.forEach((e) =>
    e.lines.forEach((l) => {
      const cur = map.get(l.code) || { debit: 0, credit: 0 }
      cur.debit += l.debit
      cur.credit += l.credit
      map.set(l.code, cur)
    })
  )
  return ACCOUNTS.filter((a) => map.has(a.code)).map((a) => {
    const v = map.get(a.code)!
    return { code: a.code, ar: a.ar, kind: a.kind, debit: r2(v.debit), credit: r2(v.credit), net: r2(v.debit - v.credit) }
  })
}

export function incomeStatement(entries: JournalEntry[]) {
  const tb = trialBalance(entries)
  const pick = (codes: string[]) =>
    r2(tb.filter((b) => codes.includes(b.code)).reduce((a, b) => a + (b.credit - b.debit), 0))
  // 355: البقشيش مش إيراد على النشاط — بيتقري لوحده (التزام للستاف)
  const revenue = pick(['4000', '4010', '4100'])
  const tips = pick(['4020'])
  const cogs = r2(tb.filter((b) => b.code === '5000').reduce((a, b) => a + (b.debit - b.credit), 0))
  const opex = r2(
    tb.filter((b) => ['6000', '6100'].includes(b.code)).reduce((a, b) => a + (b.debit - b.credit), 0)
  )
  return { revenue, tips, cogs, gross: r2(revenue - cogs), opex, net: r2(revenue - cogs - opex) }
}

/**
 * الميزانية العمومية — مصدر واحد للأرقام: **ميزان المراجعة نفسه**.
 * المخزون = رصيد حساب 1200 بالقرش زي ما هو في الميزان، وبين الفروع = حساب 1250.
 * أي حساب أصل رصيده سالب (صندوق صرف أكتر من إيديه) بيتحول لالتزام، عشان
 * إجمالي الأصول يفضل مجموع بنوده وميتصغرش لصفر.
 */
export function balanceSheet(entries: JournalEntry[], _stockValue = 0) {
  const tb = trialBalance(entries)
  const net = (code: string) => r2(tb.filter((b) => b.code === code).reduce((a, b) => a + (b.debit - b.credit), 0))
  const pl = incomeStatement(entries)
  const assetList = tb
    .filter((b) => b.kind === 'asset')
    .map((b) => ({ code: b.code, ar: b.ar, value: r2(b.debit - b.credit) }))
  const liabList = tb
    .filter((b) => b.kind === 'liability')
    .map((b) => ({ code: b.code, ar: b.ar, value: r2(b.credit - b.debit) }))
  const assetRows = assetList.map((r) => r.value)
  const bookAssetsRaw = r2(assetRows.reduce((a, b) => a + b, 0))
  // 320: نفس رقم ميزان المراجعة بالحرف — مفيش تقييم تاني بيتحسب هنا
  const stock = net('1200')
  const interBranch = net('1250')
  const dueFrom = interBranch > 0 ? interBranch : 0
  const dueTo = interBranch < 0 ? r2(-interBranch) : 0
  // 337: مفيش أي ترحيل ولا تصفير — إجمالي الأصول = مجموع بنوده المعروضة
  // (بما فيها أي بند بالسالب). البند بيتعرض في مكان واحد بس.
  const overdraft = 0
  const assets = r2(assetRows.reduce((a, v) => a + v, 0))
  const liabilities = r2(liabList.reduce((a, b) => a + b.value, 0))
  const equityList = tb
    .filter((b) => b.kind === 'equity')
    .map((b) => ({ code: b.code, ar: b.ar, value: r2(b.credit - b.debit) }))
  const equity = r2(equityList.reduce((a, b) => a + b.value, 0) + pl.net)
  return {
    assets,
    liabilities,
    equity,
    balanced: Math.abs(assets - (liabilities + equity)) < 0.02,
    profit: pl.net,
    stock,
    bookAssets: bookAssetsRaw,
    overdraft,
    dueFrom,
    dueTo,
    interBranch,
    assetList,
    liabList,
    equityList
  }
}

/** Output VAT vs input VAT on purchases (expenses carry no VAT field, so input is reported as zero). */
export function taxReport(entries: JournalEntry[]) {
  const tb = trialBalance(entries)
  const out = r2(tb.filter((b) => b.code === '2000').reduce((a, b) => a + (b.credit - b.debit), 0))
  const inp = r2(tb.filter((b) => b.code === '2010').reduce((a, b) => a + (b.debit - b.credit), 0))
  return { output: out, input: inp, due: r2(out - inp) }
}

export type CostCenter = { branchId: string; name: string; revenue: number; cost: number; expenses: number; profit: number }

export function costCenters(entries: JournalEntry[], branches: { id: string; name: string }[]): CostCenter[] {
  return branches.map((b) => {
    const own = entries.filter((e) => e.branchId === b.id)
    const pl = incomeStatement(own)
    return { branchId: b.id, name: b.name, revenue: pl.revenue, cost: pl.cogs, expenses: pl.opex, profit: pl.net }
  })
}
