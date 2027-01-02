'use client'
import { useEffect, useRef, useState } from 'react'
import { qrDataURL } from '@/lib/qr'
import { useT } from '@/i18n/useT'
import { Card, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'

/**
 * 566: قسم «الطابعة والدرج» — مسارين:
 * 1) طباعة النظام: قالب 80مم (`@page { size: 80mm auto }`) بيتطبع من نافذة
 *    مستقلة، فبيشتغل مع أي طابعة مثبتة على ويندوز بدون أي إعداد.
 * 2) ESC/POS مباشر (اختياري): Web Serial / Web USB — طباعة خام وفتح الدرج
 *    بالأمر `ESC p 0 25 250`. لو المتصفح مش بيدعمها بنقول الحقيقة، مش «تم».
 */
export function PrintTest({ shopName, vatNumber, paper = '80' }: { shopName: string; vatNumber?: string; paper?: '58' | '80' | 'a4' }) {
  const { tx } = useT()
  const toast = useToast()
  const [qr, setQr] = useState('')
  const [scan, setScan] = useState('')
  const [lastScan, setLastScan] = useState('')
  const [note, setNote] = useState('')
  const scanRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    qrDataURL(`MK-TEST|${shopName}|${new Date().toISOString()}`)
      .then(setQr)
      .catch(() => undefined)
  }, [shopName])

  const receiptHtml = () => `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<title>${shopName}</title>
<style>
  @page { size: ${paper === 'a4' ? 'A4' : paper === '58' ? '58mm auto' : '80mm auto'}; margin: ${paper === 'a4' ? '12mm' : '3mm'}; }
  * { box-sizing: border-box; }
  body { width: ${paper === 'a4' ? 'auto' : paper === '58' ? '52mm' : '74mm'}; margin: 0 auto; font-family: "Segoe UI", Tahoma, Arial, sans-serif; font-size: 12px; color: #000; }
  h1 { font-size: 15px; margin: 0 0 2px; text-align: center; }
  .c { text-align: center; }
  .muted { color: #444; font-size: 10.5px; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; }
  td { padding: 2px 0; font-size: 11.5px; }
  td.n { text-align: left; white-space: nowrap; }
  .row { display: flex; justify-content: space-between; font-size: 12px; margin: 1px 0; }
  .total { font-weight: 700; font-size: 14px; border-top: 1px dashed #000; padding-top: 4px; margin-top: 4px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  img { display: block; margin: 4px auto; width: 28mm; height: 28mm; }
</style></head><body>
<h1>${shopName}</h1>
<div class="c muted">إيصال تجربة — مفيش أي مبلغ حقيقي</div>
<hr>
<div class="row"><span>رقم الفاتورة</span><span>TEST-0001</span></div>
<div class="row"><span>التاريخ</span><span>${new Date().toLocaleString('en-GB')}</span></div>
${vatNumber ? `<div class="row"><span>الرقم الضريبي</span><span>${vatNumber}</span></div>` : ''}
<hr>
<table>
  <tr><td>برجر ملكي</td><td class="n">1 × 95.00</td></tr>
  <tr><td>كولا</td><td class="n">2 × 15.00</td></tr>
  <tr><td>خدمة</td><td class="n">0.00</td></tr>
</table>
<hr>
<div class="row"><span>المجموع</span><span>125.00</span></div>
<div class="row"><span>ضريبة (14%)</span><span>15.35</span></div>
<div class="row total"><span>الإجمالي</span><span>125.00</span></div>
<hr>
<div class="c muted">عربي: اختبار الحروف — ١٢٣٤٥٦٧٨٩٠</div>
${qr ? `<img src="${qr}" alt="QR">` : ''}
<div class="c muted">شكراً لزيارتكم — King POS</div>
<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); }</script>
</body></html>`

  const print = () => {
    const w = window.open('', '_blank', 'width=420,height=640')
    if (!w) {
      toast.push(tx('المتصفح منع فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة'), 'err')
      return
    }
    w.document.open()
    w.document.write(receiptHtml())
    w.document.close()
    setNote(tx('اتفتحت نافذة الطباعة — اختار طابعتك (80مم) واطبع'))
  }

  const openDrawer = async () => {
    const nav = navigator as unknown as { serial?: { requestPort: () => Promise<unknown> }; usb?: { requestDevice: (o: unknown) => Promise<unknown> } }
    if (!nav.serial && !nav.usb) {
      setNote(tx('المتصفح ده مش بيدعم فتح الدرج — استخدم كروم أو إيدج على ويندوز، أو الدرج بيفتح مع الطباعة لو متوصل بالطابعة.'))
      return
    }
    setNote(tx('اختار منفذ الطابعة في نافذة المتصفح…'))
    try {
      const port = (await nav.serial!.requestPort()) as {
        open: (o: { baudRate: number }) => Promise<void>
        writable?: { getWriter: () => { write: (b: Uint8Array) => Promise<void>; releaseLock: () => void } }
        close?: () => Promise<void>
      }
      await port.open({ baudRate: 9600 })
      const writer = port.writable!.getWriter()
      // ESC p 0 25 250 = فتح الدرج (pin 2)
      await writer.write(new Uint8Array([0x1b, 0x70, 0x00, 0x19, 0xfa]))
      writer.releaseLock()
      await port.close?.()
      setNote(tx('اتبعت أمر فتح الدرج ✓'))
    } catch (e) {
      // 570: رسالة عربية قصيرة بدل خطأ إنجليزي تقني
      setNote(tx('مفيش طابعة/درج متوصل — وصّل الجهاز وجرّب تاني'))
    }
  }

  return (
    <Card className="mt-3">
      <SectionTitle
        title={tx('الطابعة والدرج والباركود')}
        hint={tx('اطبع إيصال تجربة 80مم من المتصفح، وافتح الدرج لو متوصل. كل حاجة محلية على الجهاز — بدون أي اشتراك.')}
      />
      <div className="flex flex-wrap gap-2 mt-2">
        <button className="btn-gold" onClick={print}>
          <Icon name="print" size={15} /> {tx('اطبع إيصال تجربة')}
        </button>
        <button className="btn-dark" onClick={openDrawer}>
          <Icon name="refresh" size={15} /> {tx('افتح الدرج')}
        </button>
        <button
          className="btn-dark"
          onClick={() => {
            scanRef.current?.focus()
            setNote(tx('الماسح جاهز — مرّر الباركود (الإدخال السريع بيتقري كسطر كامل)'))
          }}
        >
          <Icon name="search" size={15} /> {tx('قراءة باركود')}
        </button>
      </div>
      <div className="mt-2">
        <input
          ref={scanRef}
          className="input"
          dir="ltr"
          placeholder={tx('مرّر الباركود هنا…')}
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            const code = scan.trim()
            setScan('')
            if (!code) return
            setLastScan(code)
            setNote(tx('اتقرأ باركود') + ': ' + code)
          }}
        />
        {lastScan ? (
          <div className="text-[11.5px] text-mint mt-1" dir="ltr">
            {tx('آخر باركود')}: {lastScan}
          </div>
        ) : null}
      </div>
      {note ? <div className="text-[11.5px] text-slate-300 mt-2">{note}</div> : null}
      <div className="mt-3">
        <div className="text-[11px] text-slate-500 mb-1">{tx('معاينة')} {paper === 'a4' ? 'A4' : paper + 'mm'} {tx('(نفس اللي هيطلع على الورق)')}</div>
        <div
          style={{
            width: paper === 'a4' ? '100%' : paper === '58' ? '58mm' : '80mm',
            maxWidth: '100%',
            background: '#fff',
            color: '#000',
            padding: '3mm',
            borderRadius: 4,
            fontSize: 12,
            lineHeight: 1.45
          }}
        >
          <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 15 }}>{shopName}</div>
          <div style={{ textAlign: 'center', fontSize: 10.5, color: '#444' }}>إيصال تجربة — مفيش أي مبلغ حقيقي</div>
          <hr style={{ border: 0, borderTop: '1px dashed #000', margin: '6px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>رقم الفاتورة</span>
            <span>TEST-0001</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>التاريخ</span>
            <span>{new Date().toLocaleDateString('en-GB')}</span>
          </div>
          <hr style={{ border: 0, borderTop: '1px dashed #000', margin: '6px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>برجر ملكي</span>
            <span>1 × 95.00</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>كولا</span>
            <span>2 × 15.00</span>
          </div>
          <hr style={{ border: 0, borderTop: '1px dashed #000', margin: '6px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>المجموع</span>
            <span>125.00</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>ضريبة (14%)</span>
            <span>15.35</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 14, borderTop: '1px dashed #000', paddingTop: 4, marginTop: 4 }}>
            <span>الإجمالي</span>
            <span>125.00</span>
          </div>
          <hr style={{ border: 0, borderTop: '1px dashed #000', margin: '6px 0' }} />
          <div style={{ textAlign: 'center', fontSize: 10.5, color: '#444' }}>عربي: اختبار الحروف — ١٢٣٤٥٦٧٨٩٠</div>
          {qr ? <img src={qr} alt="QR" style={{ display: 'block', margin: '4px auto', width: '28mm', height: '28mm' }} /> : null}
          <div style={{ textAlign: 'center', fontSize: 10.5, color: '#444' }}>شكراً لزيارتكم — King POS</div>
        </div>
      </div>
    </Card>
  )
}
