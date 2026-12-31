// Customers, suppliers, expenses, purchases, shifts and ~5 weeks of sales for the "مثال" demo account.
import type {
  Advance, Attendance, CartLine, Customer, Expense, PayrollLine, PriceList, PurchaseOrder,
  Sale, Shift, StockMove, Supplier, WholesaleOrder, WorkShift
} from '../types'
import { BIZ, B1, B2, B3, between, daysAgo, daysAhead, iso, money, now, pick, rand, todayKey } from './core'
import { products } from './menu'
import { users } from './core'

const NAMES = [
  'محمد عبد الرحمن', 'سارة مصطفى', 'كريم الشريف', 'نهى فتحي', 'يوسف عادل', 'مريم صبري', 'أحمد الجندي',
  'هدى كمال', 'طارق سمير', 'دينا مجدي', 'عمر حسام', 'منال رمضان', 'زياد فؤاد', 'إيمان سعيد', 'شريف لطفي',
  'بسنت عاطف', 'حازم عبد الله', 'نورهان ياسر', 'رامي فتحي', 'سلمى صلاح', 'عمرو ناصر', 'مي حسن',
  'خالد منير', 'أمنية رضا', 'مصطفى كامل', 'فاطمة الزهراء', 'إسلام جابر', 'رنا وليد'
]
const AREAS = ['المعادي', 'مدينة نصر', 'التجمع الخامس', 'مصر الجديدة', 'المهندسين', 'الدقي', 'الهرم', 'شبرا']

export const customers: Customer[] = NAMES.map((name, i) => {
  const visits = between(1, 26)
  const spent = money(visits * between(90, 320))
  return {
    id: `c_${i + 1}`, businessId: BIZ, name,
    phone: `+20 10${between(0, 9)} ${between(100, 999)} ${between(1000, 9999)}`,
    email: i % 4 === 0 ? `customer${i + 1}@example.test` : undefined,
    birthday: `${1955 + between(0, 40)}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
    notes: i % 5 === 0 ? `يفضل ${pick(['التراس', 'غرفة VIP', 'طاولة قريبة من الشباك'])} — ${pick(AREAS)}` : undefined,
    points: visits * between(3, 9), balance: i % 7 === 0 ? between(50, 400) : 0,
    visits, totalSpent: spent, lastVisit: daysAgo(between(0, 25)).slice(0, 10),
    inviteCode: `EX${String(1000 + i)}`, invitedBy: i > 3 && i % 3 === 0 ? `EX${String(1000 + i - 3)}` : undefined,
    tags: [i % 6 === 0 ? 'VIP' : 'عادي', i % 4 === 0 ? 'عضو اشتراك' : 'زائر'],
    isWholesale: i === 1 || i === 4,
    companyName: i === 1 ? 'شركة دلتا للتموين' : i === 4 ? 'مطاعم النخبة' : undefined,
    creditLimit: i === 1 ? 20000 : i === 4 ? 8000 : undefined,
    terms: i === 1 ? 'net30' : i === 4 ? 'net60' : undefined,
    createdAt: daysAgo(between(20, 110))
  }
})

export const suppliers: Supplier[] = [
  { id: 'sup_1', businessId: BIZ, name: 'جزارة الحاج سيد', phone: '+20 100 444 1111', notes: 'توريد لحوم كل يوم سبت' },
  { id: 'sup_2', businessId: BIZ, name: 'شركة الخضروات الطازة', phone: '+20 100 444 2222', notes: 'خضار وفواكه — الدفع أسبوعي' },
  { id: 'sup_3', businessId: BIZ, name: 'مخبز السنابل', phone: '+20 100 444 3333', notes: 'عيش بلدي طازة كل يوم' },
  { id: 'sup_4', businessId: BIZ, name: 'شركة المشروبات المتحدة', phone: '+20 100 444 4444', notes: 'مياه ومشروبات غازية' }
]

export const expenses: Expense[] = [
  { id: 'ex_1', businessId: BIZ, branchId: B1, date: daysAgo(0).slice(0, 10), category: 'مشتريات', amount: 4200, note: 'لحوم وخضار', staffId: 'u_store' },
  { id: 'ex_2', businessId: BIZ, branchId: B1, date: daysAgo(1).slice(0, 10), category: 'كهرباء', amount: 1850, note: 'فاتورة الشهر' },
  { id: 'ex_3', businessId: BIZ, branchId: B2, date: daysAgo(2).slice(0, 10), category: 'إيجار', amount: 12000, note: 'إيجار مدينة نصر' },
  { id: 'ex_4', businessId: BIZ, branchId: B1, date: daysAgo(3).slice(0, 10), category: 'صيانة', amount: 950, note: 'صيانة مكيف' },
  { id: 'ex_5', businessId: BIZ, branchId: B1, date: daysAgo(5).slice(0, 10), category: 'رواتب', amount: 24000, note: 'سلف ورواتب جزئية' },
  { id: 'ex_6', businessId: BIZ, branchId: B3, date: daysAgo(6).slice(0, 10), category: 'تسويق', amount: 1600, note: 'إعلان فيسبوك' },
  { id: 'ex_7', businessId: BIZ, branchId: B1, date: daysAgo(8).slice(0, 10), category: 'مشتريات', amount: 3100, note: 'مشروبات' },
  { id: 'ex_8', businessId: BIZ, branchId: B2, date: daysAgo(10).slice(0, 10), category: 'نظافة', amount: 700, note: 'مواد تنظيف' },
  { id: 'ex_9', businessId: BIZ, branchId: B1, date: daysAgo(12).slice(0, 10), category: 'كهرباء', amount: 1720 },
  { id: 'ex_10', businessId: BIZ, branchId: B3, date: daysAgo(15).slice(0, 10), category: 'إيجار', amount: 9500, note: 'إيجار التجمع' },
  { id: 'ex_11', businessId: BIZ, branchId: B1, date: daysAgo(18).slice(0, 10), category: 'صيانة', amount: 1250, note: 'إصلاح ماكينة قهوة' },
  { id: 'ex_12', businessId: BIZ, branchId: B1, date: daysAgo(22).slice(0, 10), category: 'مشتريات', amount: 5300, note: 'لحوم الشهر' }
]

export const purchaseOrders: PurchaseOrder[] = [
  {
    id: 'po_1', businessId: BIZ, number: 1001, supplierId: 'sup_1', supplierName: 'جزارة الحاج سيد',
    at: daysAgo(1, 10, 0), status: 'received', total: 7200,
    lines: [{ productId: 'si_beef', name: 'لحم بقري', qty: 30, cost: 180 }, { productId: 'si_lamb', name: 'ريش ضاني', qty: 10, cost: 260 }],
    note: 'توريد أسبوعي'
  },
  {
    id: 'po_2', businessId: BIZ, number: 1002, supplierId: 'sup_2', supplierName: 'شركة الخضروات الطازة',
    at: daysAgo(2, 9, 30), status: 'received', total: 1680,
    lines: [{ productId: 'si_potato', name: 'بطاطس', qty: 40, cost: 18 }, { productId: 'si_tomato', name: 'طماطم', qty: 30, cost: 14 }, { productId: 'si_veg', name: 'خضار طازج', qty: 20, cost: 24 }]
  },
  {
    id: 'po_3', businessId: BIZ, number: 1003, supplierId: 'sup_3', supplierName: 'مخبز السنابل',
    at: daysAgo(0, 8, 0), status: 'ordered', total: 750,
    lines: [{ productId: 'si_bread', name: 'عيش بلدي', qty: 500, cost: 1.5 }]
  },
  {
    id: 'po_4', businessId: BIZ, number: 1004, supplierId: 'sup_4', supplierName: 'شركة المشروبات المتحدة',
    at: daysAgo(0, 11, 15), status: 'draft', total: 3400,
    lines: [{ productId: 'si_cup', name: 'كوب ورقي', qty: 1000, cost: 0.9 }, { productId: 'si_box', name: 'علبة تيك أواي', qty: 500, cost: 2.4 }],
    note: 'محتاج موافقة المدير'
  },
  {
    id: 'po_5', businessId: BIZ, number: 1005, supplierId: 'sup_1', supplierName: 'جزارة الحاج سيد',
    at: daysAgo(9, 10, 0), status: 'received', total: 5225,
    lines: [{ productId: 'si_chicken', name: 'فراخ', qty: 45, cost: 95 }, { productId: 'si_shrimp', name: 'جمبري', qty: 5, cost: 320 }]
  },
  {
    id: 'po_6', businessId: BIZ, number: 1006, supplierId: 'sup_2', supplierName: 'شركة الخضروات الطازة',
    at: daysAgo(14, 9, 0), status: 'received', total: 2140,
    lines: [{ productId: 'si_orange', name: 'برتقال', qty: 40, cost: 22 }, { productId: 'si_veg', name: 'خضار طازج', qty: 35, cost: 24 }]
  }
]

export const stockMoves: StockMove[] = [
  { id: 'sm_1', businessId: BIZ, productId: 'si_beef', productName: 'لحم بقري', itemId: 'si_beef', type: 'receive', qty: 30, reason: 'أمر شراء 1001', at: daysAgo(1, 10, 30), staffName: 'كريم الشريف', refId: 'po_1' },
  { id: 'sm_2', businessId: BIZ, productId: 'si_lamb', productName: 'ريش ضاني', itemId: 'si_lamb', type: 'receive', qty: 10, reason: 'أمر شراء 1001', at: daysAgo(1, 10, 30), staffName: 'كريم الشريف', refId: 'po_1' },
  { id: 'sm_3', businessId: BIZ, productId: 'si_potato', productName: 'بطاطس', itemId: 'si_potato', type: 'receive', qty: 40, reason: 'أمر شراء 1002', at: daysAgo(2, 9, 45), staffName: 'كريم الشريف', refId: 'po_2' },
  { id: 'sm_4', businessId: BIZ, productId: 'si_tomato', productName: 'طماطم', itemId: 'si_tomato', type: 'out', qty: 3, reason: 'تالف', at: daysAgo(2, 18, 0), staffName: 'كريم الشريف' },
  { id: 'sm_5', businessId: BIZ, productId: 'si_beef', productName: 'لحم بقري', itemId: 'si_beef', type: 'out', qty: 8.4, reason: 'مبيعات اليوم', at: daysAgo(0, 22, 0), staffName: 'النظام' },
  { id: 'sm_6', businessId: BIZ, productId: 'si_chicken', productName: 'فراخ', itemId: 'si_chicken', type: 'out', qty: 6.2, reason: 'مبيعات اليوم', at: daysAgo(0, 22, 0), staffName: 'النظام' },
  { id: 'sm_7', businessId: BIZ, productId: 'si_coffee', productName: 'بن مطحون', itemId: 'si_coffee', type: 'adjust', qty: -1, reason: 'جرد دوري', at: daysAgo(3, 23, 0), staffName: 'سارة مصطفى' },
  { id: 'sm_8', businessId: BIZ, productId: 'p_soft', productName: 'مشروب غازي', type: 'sale', qty: -24, reason: 'مبيعات', at: daysAgo(0, 21, 30), staffName: 'إبراهيم فتحي' },
  { id: 'sm_9', businessId: BIZ, productId: 'p_water', productName: 'مياه معدنية', type: 'sale', qty: -31, reason: 'مبيعات', at: daysAgo(0, 21, 30), staffName: 'إبراهيم فتحي' },
  { id: 'sm_10', businessId: BIZ, productId: 'si_marinade', productName: 'تتبيلة المشويات', itemId: 'si_marinade', type: 'in', qty: 5, reason: 'تصنيع داخلي', at: daysAgo(1, 8, 0), staffName: 'كريم الشريف' },
  { id: 'sm_11', businessId: BIZ, productId: 'si_sauce', productName: 'صوص الباربكيو', itemId: 'si_sauce', type: 'in', qty: 4, reason: 'تصنيع داخلي', at: daysAgo(1, 8, 15), staffName: 'كريم الشريف' },
  { id: 'sm_12', businessId: BIZ, productId: 'si_shrimp', productName: 'جمبري', itemId: 'si_shrimp', type: 'out', qty: 2, reason: 'تالف — تثليج', at: daysAgo(4, 12, 0), staffName: 'كريم الشريف' },
  { id: 'sm_13', businessId: BIZ, productId: 'si_bread', productName: 'عيش بلدي', itemId: 'si_bread', type: 'receive', qty: 500, reason: 'توريد يومي', at: daysAgo(0, 8, 20), staffName: 'كريم الشريف' },
  { id: 'sm_14', businessId: BIZ, productId: 'si_cup', productName: 'كوب ورقي', itemId: 'si_cup', type: 'out', qty: 120, reason: 'مبيعات', at: daysAgo(1, 22, 0), staffName: 'النظام' },
  { id: 'sm_15', businessId: BIZ, productId: 'si_milk', productName: 'لبن', itemId: 'si_milk', type: 'out', qty: 4, reason: 'انتهاء صلاحية', at: daysAgo(5, 9, 0), staffName: 'كريم الشريف' }
]

const staffPool = users.filter((u) => ['u_owner', 'u_manager', 'u_cashier', 'u_waiter', 'u_supervisor'])

export const shifts: Shift[] = []
for (let d = 20; d >= 1; d--) {
  const open = daysAgo(d, 10, 0)
  const close = daysAgo(d, 23, 30)
  const expected = money(between(4200, 12800))
  const diff = money((rand() - 0.5) * 120)
  const cashier = pick(staffPool)
  shifts.push({
    id: `sh_${d}`, businessId: BIZ, branchId: d % 3 === 0 ? B2 : B1, staffId: cashier.id, staffName: cashier.name,
    openedAt: open, closedAt: close, openingCash: 1000, closingCash: money(expected + diff),
    expectedCash: expected, difference: diff, status: 'closed',
    note: Math.abs(diff) > 40 ? 'فرق بسيط في الكاش — اتسجل' : undefined
  })
}
shifts.push({
  id: 'sh_open', businessId: BIZ, branchId: B1, staffId: 'u_cashier', staffName: 'إبراهيم فتحي',
  openedAt: daysAgo(0, 10, 0), openingCash: 1000, status: 'open'
})
// The demo owner also has an open shift on the main branch so the cashier screen shows a live shift for the main login.
shifts.push({
  id: 'sh_owner', businessId: BIZ, branchId: B1, staffId: 'u_owner', staffName: 'مينا شحاتة',
  openedAt: daysAgo(0, 9, 30), openingCash: 1500, status: 'open'
})

const saleLines = (count: number): CartLine[] => {
  const picked: CartLine[] = []
  for (let i = 0; i < count; i++) {
    const p = pick(products.filter((x) => x.kind === 'product'))
    picked.push({
      id: `cl_${Math.floor(rand() * 1e9)}`, productId: p.id, name: p.name, price: p.price, cost: p.cost || 0,
      qty: between(1, 2), mods: [], trackStock: p.trackStock
    })
  }
  return picked
}

const payMethod = (): Sale['payments'] => {
  const r = rand()
  if (r < 0.42) return [{ method: 'cash', amount: 0 }]
  if (r < 0.78) return [{ method: 'card', amount: 0 }]
  if (r < 0.88) return [{ method: 'wallet', amount: 0 }]
  if (r < 0.95) return [{ method: 'account', amount: 0 }]
  return [{ method: 'cash', amount: 0 }, { method: 'card', amount: 0 }]
}

export const sales: Sale[] = []
let counter = 1
for (let d = 34; d >= 0; d--) {
  const perDay = d === 0 ? 9 : between(5, 12)
  for (let k = 0; k < perDay; k++) {
    const hour = between(11, 22)
    const at = daysAgo(d, hour, between(0, 59))
    const lines = saleLines(between(1, 4))
    const subtotal = money(lines.reduce((s, l) => s + l.price * l.qty, 0))
    const staff = pick(staffPool)
    const orderType: Sale['orderType'] = rand() < 0.62 ? 'dine-in' : rand() < 0.8 ? 'takeaway' : 'delivery'
    const useCoupon = rand() < 0.14
    const coupon = useCoupon ? pick(['WELCOME10', 'FAMILY50', 'COFFEE15', 'BIRTHDAY']) : undefined
    const discountType: Sale['discountType'] = coupon ? (coupon === 'FAMILY50' ? 'fixed' : 'percent') : rand() < 0.1 ? 'percent' : 'none'
    const discountValue = coupon === 'FAMILY50' ? 50 : coupon ? (coupon === 'COFFEE15' ? 15 : coupon === 'BIRTHDAY' ? 20 : 10) : discountType === 'percent' ? 5 : 0
    const discount = discountType === 'percent' ? money(subtotal * (discountValue / 100)) : discountType === 'fixed' ? discountValue : 0
    const taxable = money(subtotal - discount)
    const tax = money(taxable * 0.14)
    const tip = rand() < 0.22 ? between(5, 30) : 0
    const total = money(taxable + tax + tip)
    const status: Sale['status'] = d === 0 && k >= perDay - 2 ? 'held' : rand() < 0.05 ? (rand() < 0.5 ? 'refunded' : 'void') : 'paid'
    const customer = rand() < 0.55 ? pick(customers) : undefined
    const table = orderType === 'dine-in' ? pick(['t_1', 't_2', 't_3', 't_5', 't_6', 't_7', 't_11', 't_14']) : undefined
    // a split payment must add up to the total, not carry it on every method
    const methods = payMethod()
    const payments = methods.map((p, i) => {
      if (methods.length === 1) return { ...p, amount: total }
      const first = money(total * 0.55)
      return { ...p, amount: i === 0 ? first : money(total - first) }
    })
    sales.push({
      id: `sale_${counter}`, businessId: BIZ, branchId: d % 4 === 0 ? B2 : B1, number: 1000 + counter, at,
      lines, subtotal, discount, discountType, discountValue, couponCode: coupon, tax, tip, total, orderType, payments,
      staffId: staff.id, staffName: staff.name, customerId: customer?.id, customerName: customer?.name,
      tableId: table, tableName: table ? `طاولة ${table.slice(-1)}` : undefined,
      note: rand() < 0.08 ? pick(['بدون بصل', 'مشوي كويس', 'تغليف منفصل', 'مستعجل']) : undefined,
      status, refundedAmount: status === 'refunded' ? total : 0,
      source: rand() < 0.14 ? 'qr' : rand() < 0.05 ? 'booking' : 'pos',
      synced: true, shiftId: d >= 1 ? `sh_${d}` : 'sh_open', createdAt: at
    })
    counter++
  }
}

export const workShifts: WorkShift[] = users.filter((u) => u.id !== 'u_owner').flatMap((u, idx) => {
  const days = idx % 2 === 0 ? [0, 1, 2, 3, 4] : [3, 4, 5, 6]
  return days.map((weekday, i) => ({
    id: `ws_${u.id}_${i}`, businessId: BIZ, branchId: B1, userId: u.id, weekday,
    start: idx % 3 === 0 ? '10:00' : '14:00', end: idx % 3 === 0 ? '18:00' : '23:00', active: true
  }))
})

export const attendance: Attendance[] = users.filter((u) => u.id !== 'u_owner').flatMap((u, ui) =>
  [1, 2, 3, 4, 5].map((d, i) => ({
    id: `att_${u.id}_${i}`, businessId: BIZ, branchId: B1, userId: u.id, date: daysAgo(d).slice(0, 10),
    checkIn: `0${between(9, 10)}:${String(between(0, 55)).padStart(2, '0')}`,
    checkOut: `2${between(1, 3)}:${String(between(0, 55)).padStart(2, '0')}`,
    lateMinutes: rand() < 0.3 ? between(5, 25) : 0, overtimeMinutes: rand() < 0.2 ? between(15, 90) : 0,
    note: ui === 0 && i === 0 ? 'إذن ساعة' : undefined
  }))
)

export const advances: Advance[] = [
  { id: 'adv_1', businessId: BIZ, userId: 'u_cashier', amount: 1500, date: daysAgo(20).slice(0, 10), deducted: 500, note: 'سلفة شهر' },
  { id: 'adv_2', businessId: BIZ, userId: 'u_waiter', amount: 800, date: daysAgo(12).slice(0, 10), deducted: 0, note: 'ظرف طارئ' }
]

const month = `${now.getFullYear()}-${String(now.getMonth()).padStart(2, '0')}`
export const payroll: PayrollLine[] = users.filter((u) => u.id !== 'u_owner').map((u, i) => {
  const basic = [9000, 6500, 5500, 7000, 6000, 5200, 7200][i] || 6000
  const allowances = 500
  const overtime = between(0, 600)
  const deductions = between(0, 200)
  const advanceDeduction = u.id === 'u_cashier' ? 500 : 0
  return {
    id: `pay_${u.id}`, businessId: BIZ, branchId: B1, userId: u.id, month,
    basic, allowances, overtime, deductions, advanceDeduction,
    net: basic + allowances + overtime - deductions - advanceDeduction,
    status: i < 4 ? 'paid' : 'draft', createdAt: daysAgo(3)
  }
})

export const priceLists: PriceList[] = [
  {
    id: 'prl_wholesale', businessId: BIZ, name: 'قائمة أسعار الجملة', active: true,
    items: [
      { productId: 'p_mixgrill', price: 260, tiers: [{ minQty: 10, price: 240 }, { minQty: 30, price: 220 }] },
      { productId: 'p_kofta', price: 120, tiers: [{ minQty: 20, price: 110 }] },
      { productId: 'p_hummus', price: 32, tiers: [{ minQty: 50, price: 28 }] }
    ]
  }
]

export const wholesaleOrders: WholesaleOrder[] = [
  {
    id: 'wo_1', businessId: BIZ, branchId: B1, customerId: 'c_2', number: 'B2B-1001', status: 'invoiced',
    lines: [{ productId: 'p_mixgrill', name: 'مشكل مشويات', qty: 15, price: 240 }, { productId: 'p_hummus', name: 'حمص بالطحينة', qty: 30, price: 32 }],
    subtotal: 4560, tax: 638.4, total: 5198.4, paid: 2000, terms: 'net30', dueDate: daysAhead(20).slice(0, 10),
    notes: 'توريد أسبوعي لشركة دلتا', createdAt: daysAgo(4)
  },
  {
    id: 'wo_2', businessId: BIZ, branchId: B1, customerId: 'c_5', number: 'B2B-1002', status: 'paid',
    lines: [{ productId: 'p_kofta', name: 'كفتة مشوية', qty: 40, price: 110 }],
    subtotal: 4400, tax: 616, total: 5016, paid: 5016, terms: 'cash', createdAt: daysAgo(11)
  },
  {
    id: 'wo_3', businessId: BIZ, branchId: B2, customerId: 'c_2', number: 'B2B-1003', status: 'quote',
    lines: [{ productId: 'p_hummus', name: 'حمص بالطحينة', qty: 60, price: 28 }],
    subtotal: 1680, tax: 235.2, total: 1915.2, paid: 0, terms: 'net60', dueDate: daysAhead(45).slice(0, 10),
    notes: 'عرض سعر مبدئي', createdAt: daysAgo(1)
  }
]

export const salesMeta = { todayKey, iso }
