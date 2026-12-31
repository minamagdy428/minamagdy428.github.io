// Tables, appointments, memberships, sessions, coupons and alerts for the "مثال" demo account.
import type {
  Appointment, CheckIn, Coupon, Device, DiningTable, Member, OwnerAlert, Plan,
  Reservation, TableSection, TimeSession, WaitEntry
} from '../types'
import { BIZ, B1, B2, B3, between, daysAgo, daysAhead, iso, now, pick, todayKey } from './core'

export const tableSections: TableSection[] = [
  { id: 'ts_hall', businessId: BIZ, branchId: B1, name: 'الصالة', sort: 1, color: '#f59e0b', active: true },
  { id: 'ts_terrace', businessId: BIZ, branchId: B1, name: 'التراس', sort: 2, color: '#10b981', active: true },
  { id: 'ts_vip', businessId: BIZ, branchId: B1, name: 'غرف VIP', sort: 3, color: '#8b5cf6', active: true },
  { id: 'ts_nasr', businessId: BIZ, branchId: B2, name: 'صالة مدينة نصر', sort: 4, color: '#3b82f6', active: true },
  { id: 'ts_tag', businessId: BIZ, branchId: B3, name: 'صالة التجمع', sort: 5, color: '#ec4899', active: true }
]

const tableDef: [string, string, string, string, number, DiningTable['status']][] = [
  ['t_1', 'B1', 'ts_hall', 'طاولة 1', 2, 'free'],
  ['t_2', 'B1', 'ts_hall', 'طاولة 2', 4, 'occupied'],
  ['t_3', 'B1', 'ts_hall', 'طاولة 3', 4, 'free'],
  ['t_4', 'B1', 'ts_hall', 'طاولة 4', 6, 'reserved'],
  ['t_5', 'B1', 'ts_hall', 'طاولة 5', 2, 'free'],
  ['t_6', 'B1', 'ts_terrace', 'تراس 1', 4, 'occupied'],
  ['t_7', 'B1', 'ts_terrace', 'تراس 2', 4, 'free'],
  ['t_8', 'B1', 'ts_terrace', 'تراس 3', 6, 'free'],
  ['t_9', 'B1', 'ts_vip', 'VIP 1', 8, 'reserved'],
  ['t_10', 'B1', 'ts_vip', 'VIP 2', 10, 'free'],
  ['t_11', 'B2', 'ts_nasr', 'نصر 1', 4, 'free'],
  ['t_12', 'B2', 'ts_nasr', 'نصر 2', 4, 'occupied'],
  ['t_13', 'B2', 'ts_nasr', 'نصر 3', 2, 'free'],
  ['t_14', 'B3', 'ts_tag', 'تجمع 1', 4, 'free'],
  ['t_15', 'B3', 'ts_tag', 'تجمع 2', 6, 'free'],
  ['t_16', 'B3', 'ts_tag', 'تجمع 3', 4, 'free']
]

const sectionName = (id: string) => tableSections.find((s) => s.id === id)?.name || id

export const diningTables: DiningTable[] = tableDef.map(([id, br, sec, name, seats, status]) => ({
  id, businessId: BIZ, branchId: br === 'B1' ? B1 : br === 'B2' ? B2 : B3, name, zone: sectionName(sec),
  sectionId: sec, code: `${name.replace(/\s/g, '-')}-${id.slice(-1)}`, active: true, seats, status,
  seatedAt: status === 'occupied' ? daysAgo(0, now.getHours() - 1, 20) : undefined
}))

export const reservations: Reservation[] = [
  { id: 'rsv_1', businessId: BIZ, branchId: B1, tableId: 't_4', customerName: 'عائلة عبد الرحمن', phone: '+20 100 900 1111', date: todayKey, time: '20:30', partySize: 6, status: 'booked', note: 'عيد ميلاد — كيكة' },
  { id: 'rsv_2', businessId: BIZ, branchId: B1, tableId: 't_9', customerName: 'شركة النيل للتأمين', phone: '+20 100 900 2222', date: todayKey, time: '21:00', partySize: 8, status: 'booked', note: 'فاتورة باسم الشركة' },
  { id: 'rsv_3', businessId: BIZ, branchId: B1, tableId: 't_2', customerName: 'مصطفى كامل', phone: '+20 100 900 3333', date: todayKey, time: '14:00', partySize: 4, status: 'seated' },
  { id: 'rsv_4', businessId: BIZ, branchId: B2, customerName: 'رنا وليد', phone: '+20 100 900 4444', date: daysAhead(1).slice(0, 10), time: '19:00', partySize: 2, status: 'booked' },
  { id: 'rsv_5', businessId: BIZ, branchId: B1, tableId: 't_7', customerName: 'سامح عزيز', phone: '+20 100 900 5555', date: daysAhead(1).slice(0, 10), time: '13:30', partySize: 4, status: 'booked' },
  { id: 'rsv_6', businessId: BIZ, branchId: B3, customerName: 'لمياء أنور', phone: '+20 100 900 6666', date: daysAgo(2).slice(0, 10), time: '20:00', partySize: 4, status: 'done' },
  { id: 'rsv_7', businessId: BIZ, branchId: B1, customerName: 'إسلام جابر', phone: '+20 100 900 7777', date: daysAgo(3).slice(0, 10), time: '21:30', partySize: 2, status: 'cancelled', note: 'طلب إلغاء قبل الموعد' }
]

export const waitlist: WaitEntry[] = [
  { id: 'w_1', businessId: BIZ, name: 'هشام ومراته', phone: '+20 100 800 1111', partySize: 2, at: daysAgo(0, now.getHours(), 10), status: 'waiting' },
  { id: 'w_2', businessId: BIZ, name: 'أسرة شريف لطفي', phone: '+20 100 800 2222', partySize: 5, at: daysAgo(0, now.getHours(), 25), status: 'waiting' },
  { id: 'w_3', businessId: BIZ, name: 'بسنت عاطف', phone: '+20 100 800 3333', partySize: 3, at: daysAgo(0, now.getHours() - 1, 40), status: 'seated' }
]

const appt = (
  id: string, serviceId: string, serviceNames: string, staffId: string, staffName: string, chair: number,
  customer: string, phone: string, dayOffset: number, start: string, duration: number, status: Appointment['status'], price: number
): Appointment => {
  const [h, m] = start.split(':').map(Number)
  const endMin = h * 60 + m + duration
  return {
    id, businessId: BIZ, branchId: B1, serviceIds: [serviceId], serviceNames, staffId, staffName, chairNo: chair,
    customerName: customer, phone, date: dayOffset >= 0 ? daysAhead(dayOffset).slice(0, 10) : daysAgo(-dayOffset).slice(0, 10),
    start, end: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`,
    durationMin: duration, status, price, source: status === 'booked' && chair === 2 ? 'online' : 'pos', createdAt: daysAgo(Math.max(0, -dayOffset) + 1)
  }
}

export const appointments: Appointment[] = [
  appt('ap_1', 'p_room', 'حجز قاعة VIP', 'u_manager', 'هشام عبد الله', 1, 'شركة دلتا', '+20 100 700 1111', 0, '19:00', 90, 'booked', 500),
  appt('ap_4', 'p_room', 'حجز قاعة VIP', 'u_owner', 'مينا شحاتة', 1, 'هدى كمال', '+20 100 700 4444', 1, '20:00', 90, 'booked', 500),
  appt('ap_7', 'p_room', 'حجز قاعة VIP', 'u_owner', 'مينا شحاتة', 1, 'عمر حسام', '+20 100 700 7777', -2, '21:00', 90, 'noshow', 500),
]

export const plans: Plan[] = [
  { id: 'pl_month', businessId: BIZ, name: 'باقة شهرية', price: 450, months: 1, quotaPerDay: 1, quotaLabel: 'زيارة واحدة يوميًا', active: true },
  { id: 'pl_quarter', businessId: BIZ, name: 'باقة 3 شهور', price: 1200, months: 3, quotaPerDay: 1, quotaLabel: 'زيارة واحدة يوميًا', active: true },
  { id: 'pl_year', businessId: BIZ, name: 'باقة سنوية VIP', price: 4200, months: 12, quotaPerDay: 2, quotaLabel: 'زيارتين يوميًا + خصم 10%', active: true },
  { id: 'pl_old', businessId: BIZ, name: 'باقة قديمة', price: 300, months: 1, active: false }
]

/**
 * The end date always comes from the plan's own length, and "active" only
 * holds while today sits inside the period — never before it starts.
 */
const member = (id: string, name: string, phone: string, plan: string, startOffset: number, _endOffset: number, status: Member['status'], customerId?: string): Member => {
  const start = daysAgo(startOffset).slice(0, 10)
  const months = plans.find((p) => p.id === plan)?.months || 1
  // computed inline on purpose: importing a helper here creates a module cycle
  // with the seed, and the helper is undefined while this file initialises
  const d = new Date(start)
  d.setMonth(d.getMonth() + months)
  const end = d.toISOString().slice(0, 10)
  const today = todayKey
  const derived: Member['status'] = status === 'frozen' ? 'frozen' : end < today ? 'expired' : 'active'
  return {
    id, businessId: BIZ, name, phone, customerId, planId: plan,
    startDate: start, endDate: end,
    status: derived, frozenAt: status === 'frozen' ? daysAgo(5) : undefined, createdAt: daysAgo(Math.max(0, startOffset - 2))
  }
}

export const members: Member[] = [
  member('m_1', 'محمد عبد الرحمن', '+20 100 600 1111', 'pl_year', 40, 325, 'active', 'c_1'),
  member('m_2', 'سارة مصطفى', '+20 100 600 2222', 'pl_quarter', 20, 70, 'active', 'c_2'),
  member('m_3', 'كريم الشريف', '+20 100 600 3333', 'pl_month', 3, 27, 'active', 'c_3'),
  member('m_4', 'نهى فتحي', '+20 100 600 4444', 'pl_month', 10, 20, 'frozen', 'c_4'),
  member('m_5', 'يوسف عادل', '+20 100 600 5555', 'pl_quarter', 80, 10, 'active', 'c_5'),
  member('m_6', 'مريم صبري', '+20 100 600 6666', 'pl_month', 45, -15, 'expired', 'c_6'),
  member('m_7', 'أحمد الجندي', '+20 100 600 7777', 'pl_year', 100, 265, 'active', 'c_7'),
  member('m_8', 'هدى كمال', '+20 100 600 8888', 'pl_month', 5, 25, 'active', 'c_8'),
  member('m_9', 'طارق سمير', '+20 100 600 9999', 'pl_quarter', 60, 30, 'active', 'c_9'),
  member('m_10', 'دينا مجدي', '+20 100 600 1010', 'pl_month', 35, -5, 'expired', 'c_10')
]

export const checkIns: CheckIn[] = [
  { id: 'ci_1', businessId: BIZ, memberId: 'm_1', memberName: 'محمد عبد الرحمن', at: daysAgo(0, 13, 10) },
  { id: 'ci_2', businessId: BIZ, memberId: 'm_2', memberName: 'سارة مصطفى', at: daysAgo(0, 14, 35) },
  { id: 'ci_3', businessId: BIZ, memberId: 'm_3', memberName: 'كريم الشريف', at: daysAgo(1, 19, 5) },
  { id: 'ci_4', businessId: BIZ, memberId: 'm_5', memberName: 'يوسف عادل', at: daysAgo(1, 20, 15) },
  { id: 'ci_5', businessId: BIZ, memberId: 'm_1', memberName: 'محمد عبد الرحمن', at: daysAgo(2, 12, 50) },
  { id: 'ci_6', businessId: BIZ, memberId: 'm_7', memberName: 'أحمد الجندي', at: daysAgo(2, 18, 0) },
  { id: 'ci_7', businessId: BIZ, memberId: 'm_8', memberName: 'هدى كمال', at: daysAgo(3, 15, 20) },
  { id: 'ci_8', businessId: BIZ, memberId: 'm_9', memberName: 'طارق سمير', at: daysAgo(4, 17, 45) },
  { id: 'ci_9', businessId: BIZ, memberId: 'm_2', memberName: 'سارة مصطفى', at: daysAgo(5, 13, 30) },
  { id: 'ci_10', businessId: BIZ, memberId: 'm_1', memberName: 'محمد عبد الرحمن', at: daysAgo(6, 16, 0) }
]

export const devices: Device[] = [
  { id: 'd_1', businessId: BIZ, name: 'بلايستيشن 1', zone: 'غرفة الألعاب', hourlyRate: 60, status: 'busy', sessionId: 'sess_1' },
  { id: 'd_2', businessId: BIZ, name: 'بلايستيشن 2', zone: 'غرفة الألعاب', hourlyRate: 60, status: 'busy', sessionId: 'sess_2' },
  { id: 'd_3', businessId: BIZ, name: 'بلايستيشن 3', zone: 'غرفة الألعاب', hourlyRate: 60, status: 'free' },
  { id: 'd_4', businessId: BIZ, name: 'بلايستيشن 4', zone: 'غرفة الألعاب', hourlyRate: 70, status: 'free' },
  { id: 'd_5', businessId: BIZ, name: 'بلياردو 1', zone: 'التراس', hourlyRate: 80, status: 'busy', sessionId: 'sess_3' },
  { id: 'd_6', businessId: BIZ, name: 'بلياردو 2', zone: 'التراس', hourlyRate: 80, status: 'free' }
]

export const sessions: TimeSession[] = [
  { id: 'sess_1', businessId: BIZ, deviceId: 'd_1', deviceName: 'بلايستيشن 1', customerName: 'عمر حسام', startedAt: daysAgo(0, now.getHours() - 1, 15), hourlyRate: 60, status: 'running' },
  { id: 'sess_2', businessId: BIZ, deviceId: 'd_2', deviceName: 'بلايستيشن 2', customerName: 'زياد فؤاد', startedAt: daysAgo(0, now.getHours(), 0), hourlyRate: 60, status: 'running' },
  { id: 'sess_3', businessId: BIZ, deviceId: 'd_5', deviceName: 'بلياردو 1', customerName: 'رامي فتحي', startedAt: daysAgo(0, now.getHours() - 2, 30), hourlyRate: 80, status: 'running' },
  { id: 'sess_4', businessId: BIZ, deviceId: 'd_3', deviceName: 'بلايستيشن 3', customerName: 'سلمى صلاح', startedAt: daysAgo(0, 12, 0), endedAt: daysAgo(0, 14, 0), hourlyRate: 60, total: 120, status: 'closed' },
  { id: 'sess_5', businessId: BIZ, deviceId: 'd_4', deviceName: 'بلايستيشن 4', customerName: 'عمرو ناصر', startedAt: daysAgo(1, 19, 0), endedAt: daysAgo(1, 21, 30), hourlyRate: 70, total: 175, status: 'closed' },
  { id: 'sess_6', businessId: BIZ, deviceId: 'd_6', deviceName: 'بلياردو 2', customerName: 'مي حسن', startedAt: daysAgo(1, 20, 0), endedAt: daysAgo(1, 22, 0), hourlyRate: 80, total: 160, status: 'closed' },
  { id: 'sess_7', businessId: BIZ, deviceId: 'd_1', deviceName: 'بلايستيشن 1', customerName: 'خالد منير', startedAt: daysAgo(2, 17, 0), endedAt: daysAgo(2, 19, 0), hourlyRate: 60, total: 120, status: 'closed' },
  { id: 'sess_8', businessId: BIZ, deviceId: 'd_3', deviceName: 'بلايستيشن 3', customerName: 'أمنية رضا', startedAt: daysAgo(3, 18, 30), endedAt: daysAgo(3, 20, 0), hourlyRate: 60, total: 90, status: 'closed' }
]

export const coupons: Coupon[] = [
  { id: 'cp_1', businessId: BIZ, code: 'WELCOME10', type: 'percent', value: 10, minTotal: 100, active: true, usedCount: 34, expiresAt: daysAhead(30).slice(0, 10) },
  { id: 'cp_2', businessId: BIZ, code: 'FAMILY50', type: 'fixed', value: 50, minTotal: 400, active: true, usedCount: 12, expiresAt: daysAhead(20).slice(0, 10) },
  { id: 'cp_3', businessId: BIZ, code: 'COFFEE15', type: 'percent', value: 15, minTotal: 60, active: true, usedCount: 58 },
  { id: 'cp_4', businessId: BIZ, code: 'BIRTHDAY', type: 'percent', value: 20, minTotal: 0, active: true, usedCount: 9 },
  { id: 'cp_5', businessId: BIZ, code: 'OLD2024', type: 'percent', value: 25, minTotal: 150, active: false, usedCount: 77, expiresAt: daysAgo(30).slice(0, 10) }
]

export const alerts: OwnerAlert[] = [
  { id: 'al_1', businessId: BIZ, kind: 'lowstock', title: '3 مواد تحت الحد الأدنى', body: 'جمبري، بن مطحون، جبنة شيدر — راجع المخزون واعمل أمر شراء.', at: daysAgo(0, 9, 15), read: false },
  { id: 'al_2', businessId: BIZ, kind: 'birthday', title: 'عميلين عيد ميلادهم النهاردة', body: 'سارة مصطفى ومريم صبري — ابعتلهم كود خصم من التسويق.', at: daysAgo(0, 8, 0), read: false },
  { id: 'al_3', businessId: BIZ, kind: 'expiry', title: '4 اشتراكات قربت تخلص', body: 'أقل من 7 أيام على انتهاء 4 عضويات — كلّمهم للتجديد.', at: daysAgo(0, 8, 5), read: false, refId: 'm_3' },
  { id: 'al_4', businessId: BIZ, kind: 'reservation', title: 'حجزين الليلة', body: '20:30 عائلة عبد الرحمن (6 أفراد) — 21:00 شركة النيل (8 أفراد).', at: daysAgo(0, 10, 30), read: true },
  { id: 'al_5', businessId: BIZ, kind: 'appointment', title: 'مواعيد النهاردة 3', body: 'حجز قاعة VIP، بوفيه، وتوصيل — أول واحد 11:00.', at: daysAgo(0, 9, 45), read: true },
  { id: 'al_6', businessId: BIZ, kind: 'system', title: 'وردية مفتوحة من 4 ساعات', body: 'وردية إبراهيم فتحي لسه مفتوحة — متنساش تقفلها في آخر اليوم.', at: daysAgo(0, now.getHours() - 4, 0), read: false }
]

export const hourBuckets = { between, pick, iso }
