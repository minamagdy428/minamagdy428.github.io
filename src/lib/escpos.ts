/**
 * ESC/POS خام — طباعة مباشرة على طابعة حرارية عبر WebUSB أو Web Serial،
 * من غير نافذة طباعة المتصفح. كل الأوامر هنا بايتات معروفة (ESC/POS القياسي)
 * وبتتبني في دوال نقيّة عشان تتختبر من غير جهاز.
 *
 * ⚠️ الأوامر دي **متأكدة من المواصفة ومختبرة بالبايت**، لكن الطباعة الحقيقية
 * والقطع وفتح الدرج محتاجين طابعة فعلية — مفيش «شغال» قبل جهاز.
 */

export const ESC = 0x1b
export const GS = 0x1d
export const LF = 0x0a

export type Cmd = Uint8Array

const bytes = (...v: number[]) => new Uint8Array(v)

/** تهيئة الطابعة: بترجّع الإعدادات الافتراضية (ESC @) */
export const init = (): Cmd => bytes(ESC, 0x40)
/** محاذاة: 0 يسار · 1 وسط · 2 يمين */
export const align = (n: 0 | 1 | 2): Cmd => bytes(ESC, 0x61, n)
/** تغذية أسطر */
export const feed = (n = 1): Cmd => bytes(ESC, 0x64, Math.max(0, Math.min(255, n)))
/** عريض */
export const bold = (on: boolean): Cmd => bytes(ESC, 0x45, on ? 1 : 0)
/** حجم الحرف: العرض والطول من 1 لـ8 (ESC ! للأنماط المشتركة) */
export const size = (w = 1, h = 1): Cmd => bytes(GS, 0x21, ((Math.min(8, Math.max(1, w)) - 1) << 4) | (Math.min(8, Math.max(1, h)) - 1))
/** نص ASCII/لاتيني — العربي بيتبعت كصورة (raster) عشان يطلع صح على كل طابعة */
export function text(s: string): Cmd {
  const out: number[] = []
  for (const ch of s) {
    const c = ch.codePointAt(0) || 0
    out.push(c < 0x80 ? c : 0x3f) // أي حرف مش لاتيني بيتبعت «؟» — العربي صورة
  }
  return new Uint8Array(out)
}
export const line = (s = ''): Cmd => join([text(s), bytes(LF)])
/** قطع الورق: جزئي (الافتراضي) أو كامل */
export const cut = (partial = true): Cmd => bytes(GS, 0x56, partial ? 0x42 : 0x00, 0x00)
/** فتح درج النقود — pin 0 أو 1 (ESC p m t1 t2) */
export const drawerKick = (pin: 0 | 1 = 0, onMs = 25, offMs = 250): Cmd =>
  bytes(ESC, 0x70, pin, Math.max(0, Math.min(255, onMs)), Math.max(0, Math.min(255, offMs)))

export function join(parts: Cmd[]): Cmd {
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/**
 * صورة نقطية (GS v 0) — ده مسار العربي: بنرندر الإيصال كانفس ونبعته صورة،
 * فالطابعة مش محتاجة كود بيدج عربي ولا تشكيل حروف.
 * `widthBytes` = عرض الصورة بالبايت (كل بايت = 8 بكسل).
 */
export function raster(data: Uint8Array, widthBytes: number, heightPx: number): Cmd {
  const head = bytes(GS, 0x76, 0x30, 0x00, widthBytes & 0xff, (widthBytes >> 8) & 0xff, heightPx & 0xff, (heightPx >> 8) & 0xff)
  return join([head, data])
}

/**
 * تحويل صورة رمادية (RGBA من canvas) لبايتات 1-bit: أي بكسل أغمق من العتبة
 * يتحوّل نقطة سودا. بنرجّع (البيانات + العرض بالبايت + الارتفاع).
 */
export function toRaster(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, threshold = 160) {
  const widthBytes = Math.ceil(width / 8)
  const data = new Uint8Array(widthBytes * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const a = rgba[i + 3] ?? 255
      const lum = a === 0 ? 255 : 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
      if (lum < threshold) data[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
  return { data, widthBytes, height }
}

// ————— النقل: Web Serial و Web USB —————

export type Transport = { kind: 'serial' | 'usb'; label: string; write: (b: Uint8Array) => Promise<void>; close: () => Promise<void> }

/**
 * 588: الطابعة المتوصلة بتفضل معروفة على مستوى التطبيق — الكاشير بيطبع من
 * شاشة البيع بعد كده من غير ما يوصّل تاني. (الجلسة بس: إعادة تحميل الصفحة
 * بترجّع الاختيار، لأن المتصفح بيفقد المنفذ.)
 */
let activeTransport: Transport | null = null
export function setActiveTransport(t: Transport | null) {
  activeTransport = t
}
export function getActiveTransport(): Transport | null {
  return activeTransport
}

type AnyWin = Window & {
  showSerialPortPicker?: () => Promise<unknown>
  serial?: { requestPort: (o?: unknown) => Promise<SerialPortLike> }
  USB?: { requestDevice: (o: unknown) => Promise<UsbDeviceLike> }
}
type SerialPortLike = {
  open: (o: { baudRate: number }) => Promise<void>
  close: () => Promise<void>
  writable?: WritableStream<Uint8Array> | null
  getInfo?: () => { usbVendorId?: number; usbProductId?: number }
}
type UsbDeviceLike = {
  open: () => Promise<void>
  close: () => Promise<void>
  configuration?: { interfaces: { alternates: { endpoints: { direction: string; type: string; endpointNumber: number }[] }[] }[] }
  transferOut: (endpoint: number, data: Uint8Array) => Promise<unknown>
  productName?: string
}

export function serialSupported(): boolean {
  if (typeof navigator === 'undefined') return false
  return !!(navigator as unknown as { serial?: unknown }).serial
}
export function usbSupported(): boolean {
  if (typeof navigator === 'undefined') return false
  return !!(navigator as unknown as { usb?: unknown }).usb
}

/** فتح منفذ Serial (معظم الطابعات الحرارية 9600 أو 115200) */
export async function connectSerial(baudRate = 9600): Promise<Transport> {
  const nav = navigator as unknown as { serial?: { requestPort: () => Promise<SerialPortLike> } }
  if (!nav.serial) throw new Error('serial-unsupported')
  const port = await nav.serial.requestPort()
  await port.open({ baudRate })
  const label = port.getInfo?.().usbVendorId ? `Serial ${port.getInfo?.().usbVendorId}` : 'Serial'
  return {
    kind: 'serial',
    label,
    write: async (b) => {
      const w = port.writable
      if (!w) throw new Error('serial-not-writable')
      const writer = w.getWriter()
      try {
        await writer.write(b)
      } finally {
        writer.releaseLock()
      }
    },
    close: async () => {
      try {
        await port.close()
      } catch {
        /* already closed */
      }
    }
  }
}

/** فتح طابعة USB (bulk-out) */
export async function connectUsb(): Promise<Transport> {
  const usb = (navigator as unknown as { usb?: { requestDevice: (o: unknown) => Promise<UsbDeviceLike> } }).usb
  if (!usb) throw new Error('usb-unsupported')
  const dev = await usb.requestDevice({ filters: [{ classCode: 7 }] })
  await dev.open()
  const alt = dev.configuration?.interfaces?.[0]?.alternates?.[0]
  const ep = alt?.endpoints?.find((e) => e.direction === 'out' && e.type === 'bulk')
  if (!ep) {
    await dev.close()
    throw new Error('usb-no-bulk-out')
  }
  return {
    kind: 'usb',
    label: dev.productName || 'USB',
    write: async (b) => {
      await dev.transferOut(ep.endpointNumber, b)
    },
    close: async () => {
      try {
        await dev.close()
      } catch {
        /* already closed */
      }
    }
  }
}
