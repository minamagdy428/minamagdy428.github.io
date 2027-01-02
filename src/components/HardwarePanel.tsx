'use client'
import { useState } from 'react'
import { Card, SectionTitle, useToast } from '@/components/ui'
import { useT } from '@/i18n/useT'
import { getHardwarePrefs, paperWidthPx, setHardwarePrefs, type HardwarePrefs } from '@/lib/hardware'
import { getDeviceCode, hasIssued, setDeviceCode } from '@/lib/device-code'
import {
  align,
  bold,
  cut,
  drawerKick,
  feed,
  init,
  join,
  raster,
  serialSupported,
  size,
  toRaster,
  usbSupported,
  connectSerial,
  connectUsb,
  setActiveTransport,
  type Transport
} from '@/lib/escpos'

/**
 * لوحة الأجهزة: الطابعة الحرارية (ESC/POS خام) والميزان.
 * كل الأوامر بتتبعت بايتات مباشرة — مفيش نافذة طباعة متصفح.
 * ⚠️ المتصفح لازم يسمح بمنفذ Serial/USB (Chrome على أندرويد/كمبيوتر).
 */
export function HardwarePanel() {
  const { tx } = useT()
  const toast = useToast()
  const [prefs, setPrefs] = useState<HardwarePrefs>(() => getHardwarePrefs())
  const [printer, setPrinter] = useState<Transport | null>(null)
  const [busy, setBusy] = useState(false)
  /** 539: سطر حالة مكتوب في اللوحة نفسها — مش توست بيختفي */
  const [status, setStatus] = useState<string>('')
  // 555: كود الجهاز — بيحدد سلسلة أرقام الفواتير (`1-000123`)
  const [devCode, setDevCode] = useState<number>(() => getDeviceCode())
  const issued = hasIssued()
  const save = (next: HardwarePrefs) => {
    setPrefs(next)
    setHardwarePrefs(next)
  }

  /**
   * 539: **الزرار مايعلقش.** `requestPort()` في كروم بيفضل معلّق لو المستخدم
   * قفل نافذة الاختيار أو الصفحة مش في المقدمة — الزرار كان يفضل disabled
   * ومفيش أي رسالة. دلوقتي: مهلة 20 ثانية، ورسالة عربية لكل حالة، وسطر حالة
   * مكتوب في اللوحة، والزرار بيرجع شغال في كل الحالات (`finally`).
   */
  const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error('picker-timeout')), ms))
    ])

  const connect = async () => {
    setBusy(true)
    setStatus(tx('بندور على منفذ الطابعة… اختار الطابعة من النافذة اللي هتفتح.'))
    try {
      if (prefs.transport === 'usb' && !usbSupported()) throw new Error('usb-unsupported')
      if (prefs.transport === 'serial' && !serialSupported()) throw new Error('serial-unsupported')
      const t = prefs.transport === 'usb' ? await withTimeout(connectUsb(), 20_000) : await withTimeout(connectSerial(prefs.baud), 20_000)
      setPrinter(t)
      setActiveTransport(t)
      setStatus(`${tx('الطابعة متوصلة')}: ${t.label}`)
      toast.push(`${tx('الطابعة متوصلة')}: ${t.label}`)
    } catch (e) {
      const err = e as Error & { name?: string }
      const msg = String(err?.message || e)
      const arabic =
        msg === 'picker-timeout' || err?.name === 'NotFoundError'
          ? tx('ماختارتش منفذ — جرّب تاني واضغط «توصيل الطابعة» واختار الطابعة من النافذة')
          : msg === 'serial-unsupported'
            ? tx('المتصفح ده مش بيدعم الطباعة المباشرة — استخدم كروم أو إيدج')
            : msg === 'usb-unsupported'
              ? tx('المتصفح ده مش بيدعم USB — استخدم كروم أو إيدج')
              : msg === 'usb-no-bulk-out'
                ? tx('الجهاز مش طابعة USB مدعومة (مفيش منفذ إرسال)')
                : msg === 'serial-not-writable'
                  ? tx('المنفذ مفتوح بس مش قابل للكتابة — اقفل الصفحة وافتحها تاني')
                  : msg
      setStatus(arabic)
      toast.push(arabic, 'err')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!printer) return
    setBusy(true)
    try {
      await printer.close()
      setActiveTransport(null)
      setPrinter(null)
      setStatus(tx('اتفصلت الطابعة'))
    } catch (e) {
      setStatus(String((e as Error)?.message || e))
    } finally {
      setBusy(false)
    }
  }

  /** إيصال تجربة: بنرسمه كانفس بالعربي (اتجاه من اليمين) وبعدها نبعته صورة للطابعة */
  const receiptBytes = (): Uint8Array => {
    const width = paperWidthPx(prefs.paperMm)
    const lines: { text: string; big?: boolean; bold?: boolean; center?: boolean }[] = [
      { text: 'فاتورة تجربة — ملك الكاشير', big: true, bold: true, center: true },
      { text: 'Mina King POS', center: true },
      { text: '————————————————', center: true },
      { text: 'لحم مفروم   1.5 كجم × 200 = 300.00' },
      { text: 'عيش بلدي    3 × 5 = 15.00' },
      { text: '————————————————', center: true },
      { text: 'الإجمالي: 315.00 ج.م', bold: true },
      { text: 'شكراً لتعاملكم معنا', center: true }
    ]
    const lh = 34
    const height = Math.max(120, lines.length * lh + 40)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return join([init(), feed(1), cut(true)])
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#000'
    ctx.textBaseline = 'top'
    ctx.direction = 'rtl'
    let y = 12
    for (const l of lines) {
      const px = l.big ? 30 : 22
      ctx.font = `${l.bold ? 'bold ' : ''}${px}px system-ui, sans-serif`
      ctx.textAlign = l.center ? 'center' : 'right'
      const x = l.center ? width / 2 : width - 14
      ctx.fillText(l.text, x, y)
      y += lh
    }
    const img = ctx.getImageData(0, 0, width, height)
    const r = toRaster(img.data, width, height)
    return join([
      init(),
      align(1),
      raster(r.data, r.widthBytes, r.height),
      feed(3),
      cut(true),
      drawerKick(0)
    ])
  }

  const send = async (what: 'test' | 'drawer' | 'cut') => {
    if (!printer) {
      toast.push(tx('وصّل الطابعة الأول'), 'err')
      return
    }
    setBusy(true)
    try {
      const bytes =
        what === 'test'
          ? receiptBytes()
          : what === 'drawer'
            ? join([init(), drawerKick(0)])
            : join([feed(3), cut(true)])
      await printer.write(bytes)
      toast.push(
        what === 'test'
          ? tx('اتبعتت للطابعة — لو مطلعش ورق، راجع التوصيل')
          : what === 'drawer'
            ? tx('أمر فتح الدرج اتبعت')
            : tx('أمر القطع اتبعت')
      )
    } catch (e) {
      toast.push(String((e as Error)?.message || e), 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pt-3 border-t border-white/10">
      <SectionTitle title={tx('الطابعة والميزان')} hint={tx('طباعة مباشرة ESC/POS — من غير نافذة طباعة المتصفح')} />
      <div className="rounded-xl border-2 border-dashed border-gold-400/40 bg-gold-400/5 px-3 py-2 text-[11.5px] font-bold text-gold-200 mt-2">
        {tx('أوامر الطباعة والقطع والدرج متأكدة من المواصفة ومختبرة بالبايت — لكن مش متحقق منها على طابعة حقيقية لسه. جرّب «طباعة تجربة» على جهازك.')}
      </div>
      <div className="grid sm:grid-cols-3 gap-2 mt-3">
        <div>
          <div className="label">{tx('التوصيل')}</div>
          <select className="input" value={prefs.transport} onChange={(e) => save({ ...prefs, transport: e.target.value === 'usb' ? 'usb' : 'serial' })}>
            <option value="serial">{tx('منفذ سيريال')}</option>
            <option value="usb">USB</option>
          </select>
          <div className="text-[10.5px] text-slate-500 mt-1">
            {prefs.transport === 'serial' ? (serialSupported() ? tx('مدعوم في المتصفح ده') : tx('مش مدعوم في المتصفح ده')) : usbSupported() ? tx('مدعوم في المتصفح ده') : tx('مش مدعوم في المتصفح ده')}
          </div>
        </div>
        {prefs.transport === 'serial' && (
          <div>
            <div className="label">{tx('سرعة المنفذ')}</div>
            <select className="input" value={prefs.baud} onChange={(e) => save({ ...prefs, baud: Number(e.target.value) === 115200 ? 115200 : 9600 })}>
              <option value={9600}>9600</option>
              <option value={115200}>115200</option>
            </select>
            <div className="text-[10.5px] text-slate-500 mt-1">{tx('معظم الطابعات الحرارية 9600')}</div>
          </div>
        )}
        <div>
          <div className="label">{tx('عرض الورق')}</div>
          <select className="input" value={prefs.paperMm} onChange={(e) => save({ ...prefs, paperMm: Number(e.target.value) === 58 ? 58 : 80 })}>
            <option value={80}>80mm</option>
            <option value={58}>58mm</option>
          </select>
          <div className="text-[10.5px] text-slate-500 mt-1">{tx('بيحدد عرض صورة الإيصال اللي بتتبعت')}</div>
        </div>
        <div>
          <div className="label">{tx('كود الجهاز')}</div>
          <input
            className="input"
            dir="ltr"
            inputMode="numeric"
            value={devCode}
            onChange={(e) => {
              const n = Math.min(99, Math.max(1, Math.floor(Number(e.target.value.replace(/\D/g, '')) || 1)))
              setDevCode(n)
              setDeviceCode(n)
            }}
          />
          <div className="text-[10.5px] text-slate-500 mt-1">
            {tx('رقم الفاتورة بيبقى')} {devCode}-000123 · {issued ? tx('التغيير بيسري على الفواتير الجديدة بس') : tx('الجهاز لسه ما أصدرش فواتير — التغيير حر')}
          </div>
        </div>
        <div>
          <div className="label">{tx('خانة عشرية سعر الميزان')}</div>
          <select className="input" value={prefs.scaleDecimals} onChange={(e) => save({ ...prefs, scaleDecimals: Number(e.target.value) === 3 ? 3 : 2 })}>
            <option value={2}>{tx('خانتين')} — 0300 = 30.00</option>
            <option value={3}>{tx('تلاتة')} — 0300 = 3.000</option>
          </select>
          <div className="text-[10.5px] text-slate-500 mt-1">{tx('نفس عدد خانات السعر على الميزان')}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <button className="btn-dark" disabled={busy} onClick={printer ? disconnect : connect}>
          {busy ? tx('بنحاول…') : printer ? tx('فصل') : tx('توصيل الطابعة')}
        </button>
        <button className="btn-soft" disabled={busy || !printer} onClick={() => send('test')}>
          {tx('طباعة تجربة')}
        </button>
        <button className="btn-soft" disabled={busy || !printer} onClick={() => send('drawer')}>
          {tx('فتح الدرج')}
        </button>
        <button className="btn-soft" disabled={busy || !printer} onClick={() => send('cut')}>
          {tx('قطع الورق')}
        </button>
      </div>
      <div className={`text-[11.5px] mt-2 font-bold ${status ? (printer ? 'text-mint' : 'text-gold-200') : 'text-slate-500'}`}>
        {status || (printer ? `${tx('متوصل')}: ${printer.label}` : tx('مفيش طابعة متوصلة — أول مرة المتصفح هيسألك تختار الجهاز'))}
      </div>
    </div>
  )
}
