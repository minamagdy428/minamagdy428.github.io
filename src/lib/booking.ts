import type { Appointment, Branch, Product } from './types'
import { hhmmToMinutes, minutesToHHMM } from './utils'

/** فتح وإغلاق الفرع في يوم معين (بالدقائق). null = مقفول. */
export function dayHours(branch: Branch, date: string): { open: number; close: number } | null {
  const d = new Date(date + 'T12:00:00')
  const key = String(d.getDay())
  const h = branch?.hours?.[key]
  if (!h || h.closed) return null
  const open = hhmmToMinutes(h.open)
  const close = hhmmToMinutes(h.close)
  if (close <= open) return null
  return { open, close }
}

export function servicesDuration(products: Product[], ids: string[]): number {
  return ids.reduce((sum, id) => {
    const p = products.find((x) => x.id === id)
    return sum + (p?.durationMin || 30)
  }, 0)
}

export function servicesPrice(products: Product[], ids: string[]): number {
  return ids.reduce((sum, id) => sum + (products.find((x) => x.id === id)?.price || 0), 0)
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && bStart < aEnd
}

export interface Busy {
  chairNo: number
  staffId: string
  start: number
  end: number
}

export function busyList(appointments: Appointment[], branchId: string, date: string): Busy[] {
  return appointments
    .filter((a) => a.branchId === branchId && a.date === date && a.status !== 'cancelled' && a.status !== 'noshow')
    .map((a) => ({
      chairNo: a.chairNo,
      staffId: a.staffId,
      start: hhmmToMinutes(a.start),
      end: hhmmToMinutes(a.end)
    }))
}

export interface SlotCandidate {
  time: string
  staffId: string
  chairNo: number
}

/**
 * يحسب المواعيد المتاحة: الميعاد لازم يكون جوه مواعيد عمل الفرع،
 * ومفيش تعارض على نفس الكرسي ولا على نفس الموظف.
 */
export function availableSlots(opts: {
  branch: Branch
  date: string
  durationMin: number
  appointments: Appointment[]
  staffIds: string[]
  stepMin?: number
  preferStaffId?: string
}): SlotCandidate[] {
  const { branch, date, durationMin, appointments, staffIds } = opts
  const step = opts.stepMin || 15
  const hours = dayHours(branch, date)
  if (!hours || !staffIds.length) return []
  const busy = busyList(appointments, branch.id, date)
  const out: SlotCandidate[] = []
  // Slots that already passed today are not bookable.
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const minStart = date === todayKey ? now.getHours() * 60 + now.getMinutes() : -1
  for (let start = hours.open; start + durationMin <= hours.close; start += step) {
    if (start <= minStart) continue
    const end = start + durationMin
    const staffOrder = opts.preferStaffId
      ? [opts.preferStaffId, ...staffIds.filter((s) => s !== opts.preferStaffId)]
      : staffIds
    for (const staffId of staffOrder) {
      const staffBusy = busy.some((b) => b.staffId === staffId && overlaps(start, end, b.start, b.end))
      if (staffBusy) continue
      for (let chairNo = 1; chairNo <= Math.max(1, branch.chairs); chairNo++) {
        const chairBusy = busy.some((b) => b.chairNo === chairNo && overlaps(start, end, b.start, b.end))
        if (chairBusy) continue
        out.push({ time: minutesToHHMM(start), staffId, chairNo })
        break
      }
      break
    }
  }
  return out
}

export function isSlotFree(opts: {
  branch: Branch
  date: string
  start: string
  durationMin: number
  appointments: Appointment[]
  staffId: string
  chairNo: number
}): boolean {
  const hours = dayHours(opts.branch, opts.date)
  if (!hours) return false
  const start = hhmmToMinutes(opts.start)
  const end = start + opts.durationMin
  if (start < hours.open || end > hours.close) return false
  const busy = busyList(opts.appointments, opts.branch.id, opts.date)
  if (busy.some((b) => b.staffId === opts.staffId && overlaps(start, end, b.start, b.end))) return false
  if (busy.some((b) => b.chairNo === opts.chairNo && overlaps(start, end, b.start, b.end))) return false
  return true
}

export const WEEK_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

export function defaultWeekHours(): Branch['hours'] {
  const hours: Branch['hours'] = {}
  for (let i = 0; i < 7; i++) hours[String(i)] = { open: '10:00', close: '23:00', closed: false }
  hours['5'] = { open: '14:00', close: '23:00', closed: false }
  return hours
}

/** مدة الجلسة الافتراضية على الطاولة — الحجز بيحجز الطاولة للمدة دي */
export const TABLE_TURN_MINUTES = 90

/**
 * تعارض حجز على نفس الطاولة في نفس اليوم ووقت متقارب.
 * بيرجّع الحجز المتعارض (أو null) — الحجوزات الملغية/المنتهية مش بتتعارض.
 */
export function reservationConflict<T extends { tableId?: string; date: string; time: string; status: string }>(
  list: T[],
  cand: { tableId?: string; date: string; time: string },
  turnMinutes: number = TABLE_TURN_MINUTES
): T | null {
  if (!cand.tableId) return null
  const at = hhmmToMinutes(cand.time)
  if (!Number.isFinite(at)) return null
  for (const r of list) {
    if (r.tableId !== cand.tableId) continue
    if (r.date !== cand.date) continue
    if (r.status !== 'booked' && r.status !== 'seated') continue
    const t = hhmmToMinutes(r.time)
    if (!Number.isFinite(t)) continue
    if (Math.abs(t - at) < turnMinutes) return r
  }
  return null
}
