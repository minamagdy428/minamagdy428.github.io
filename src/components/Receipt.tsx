'use client'
import { useEffect, useState } from 'react'
import { qrDataURL } from '@/lib/qr'
import type { Brand, Business, Sale } from '@/lib/types'
import { fmtDateTime, money } from '@/lib/utils'
import { useT } from '@/i18n/useT'
import { taxModeOf } from '@/lib/cart'
import { getPrintPrefs } from '@/lib/print'
import { receiptQrPayload, usesZatca, zatcaQrPayload } from '@/lib/zatca'
import { dateKeyIn } from '@/lib/utils'
import { refundState } from '@/lib/pay'
import { isDemo } from '@/lib/demo-mode'
import { weightLabel } from '@/lib/barcode'
import { saleNoLabel } from '@/lib/device-code'

export function Receipt({
  sale,
  business,
  brand,
  extraPayments = [],
  paid,
  remaining
}: {
  sale: Sale
  business: Business
  brand?: Brand | null
  /** دفعات ملك الدفع المرتبطة بالفاتورة — بتظهر كسطور دفع على الإيصال */
  extraPayments?: { name: string; amount: number }[]
  /** إجمالي المدفوع (دفعات الكاشير + ملك الدفع) */
  paid?: number
  /** الباقي على العميل */
  remaining?: number
}) {
  const demo = isDemo()
  const { tx } = useT()
  const cur = business.currency
  const title = brand?.name || business.name
  const [qr, setQr] = useState('')
  useEffect(() => {
    // a tax-registered business gets the ZATCA (Fatoora) QR; everyone else keeps the plain receipt code
    // a phase-2 signed invoice carries its own nine-field QR: print that, not a fresh phase-1 one
    if (sale.zatca?.qr) {
      qrDataURL(sale.zatca.qr).then(setQr).catch(() => undefined)
      return
    }
    /**
     * 541: **QR الإيصال من دالة واحدة.** لو المستند ليه سلسلة (ICV/hash) أو
     * النشاط مسجّل ضريبيًا → TLV زاتكا (tags 1-7، و8/9 لو موجودين فعلًا).
     * غير كده بس: النص البسيط (ومش بيتطبع كـQR نظامي).
     */
    const totalWithVat = sale.total - (sale.tip || 0)
    const payload =
      usesZatca(business) || sale.zatcaChain?.hash || sale.icv
        ? receiptQrPayload({
            sellerName: brand?.name || business.name,
            vatNumber: business.taxNumber || '',
            at: sale.at,
            totalWithVat,
            vatAmount: sale.tax || 0,
            hash: sale.zatcaChain?.hash,
            signature: sale.zatca?.signature
          })
        : `${business.accountNumber}|${sale.number}|${totalWithVat.toFixed(2)}|${dateKeyIn(sale.at, business.timezone)}`
    qrDataURL(payload).then(setQr).catch(() => undefined)
  }, [business.accountNumber, business.taxNumber, business.name, brand?.name, sale.number, sale.total, sale.tip, sale.at, sale.tax, sale.zatca?.qr])
  return (
    <div className="print-area" id="receipt" style={{ position: 'relative' }}>
      {demo && (
        // ختم الديمو: علامة مائية قطرية + سطر أحمر فوق الإيصال — لازم تبان في الشاشة والطباعة
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 1,
            overflow: 'hidden'
          }}
        >
          <span
            style={{
              transform: 'rotate(-24deg)',
              color: 'rgba(192,57,43,0.18)',
              fontWeight: 900,
              fontSize: 34,
              letterSpacing: 4,
              whiteSpace: 'nowrap'
            }}
          >
            DEMO
          </span>
        </div>
      )}
      {demo && (
        <div
          className="r-center"
          style={{ border: '2px solid #c0392b', background: '#fdecea', color: '#c0392b', fontWeight: 900, fontSize: 12, padding: '3px 4px', marginBottom: 6, position: 'relative', zIndex: 2 }}
        >
          {tx('عرض ديمو — مش فاتورة حقيقية')}
        </div>
      )}
      <div className="r-center">
        {business.logo || brand?.logo ? (
          <img
            src={business.logo || brand?.logo}
            alt={title}
            style={{ maxHeight: 54, maxWidth: '70%', margin: '0 auto 4px', objectFit: 'contain' }}
          />
        ) : null}
        <h1 style={brand?.primaryColor ? { color: brand.primaryColor } : undefined}>{title}</h1>
        <div>{business.address || ''}</div>
        <div>{business.phone || ''}</div>
        <div>{business.accountNumber}</div>
        {business.taxNumber ? <div>{tx('رقم ضريبي:')} {business.taxNumber}</div> : null}
        {business.commercialRegister ? <div>{tx('سجل تجاري:')} {business.commercialRegister}</div> : null}
      </div>
      <hr />
      <div className="r-row">
        <span>
          {tx('فاتورة #')}
          <bdi>{saleNoLabel(sale.number)}</bdi>
        </span>
        <span>
          <bdi>{fmtDateTime(sale.at)}</bdi>
        </span>
      </div>
      <div className="r-row">
        <span>{tx('الكاشير:')} {sale.staffName}</span>
        <span>{tx(sale.orderType === 'dine-in' ? 'صالة' : sale.orderType === 'takeaway' ? 'تيك أواي' : 'توصيل')}</span>
      </div>
      {sale.tableName && <div>{tx('الطاولة:')} {sale.tableName}</div>}
      {sale.customerName && <div>{tx('العميل:')} {sale.customerName}</div>}
      <hr />
      {sale.lines.map((l) => (
        <div key={l.id} style={{ marginBottom: 4 }}>
          <div className="r-row">
            <span>
              {l.name} × <bdi>{l.soldByWeight ? weightLabel(l.qty) : l.qty}</bdi>
            </span>
            <span>
              <bdi>{money((l.price + l.mods.reduce((a, m) => a + m.price, 0)) * l.qty, cur)}</bdi>
            </span>
          </div>
          {l.mods.length > 0 && <div style={{ fontSize: 10, paddingInlineStart: 8 }}>+ {l.mods.map((m) => m.name).join('، ')}</div>}
          {l.note && <div style={{ fontSize: 10, paddingInlineStart: 8 }}>{tx('ملاحظة:')} {l.note}</div>}
        </div>
      ))}
      {sale.note ? <div style={{ fontSize: 10 }}>{tx('ملاحظة:')} {sale.note}</div> : null}
      <hr />
      {/* 543: سطر «المجموع» مايتكررش لما مفيش خصم ولا ضريبة — كان بيطلع
          نفس رقم «الإجمالي» تاني فوقه */}
      {Number(sale.discount) > 0 || Number(sale.tax) > 0 ? (
        <div className="r-row">
          <span>{taxModeOf(business) === 'inclusive' && sale.tax > 0 ? tx('قبل الضريبة') : tx('المجموع')}</span>
          <span>
            {money(taxModeOf(business) === 'inclusive' && sale.tax > 0 ? Math.round((sale.subtotal - sale.discount - sale.tax) * 100) / 100 : sale.subtotal, cur)}
          </span>
        </div>
      ) : null}
      {sale.discount > 0 && (
        <div className="r-row">
          <span>{tx('خصم')} {sale.couponCode ? `(${sale.couponCode})` : ''}</span>
          <span>-{money(sale.discount, cur)}</span>
        </div>
      )}
      {sale.tax > 0 && (
        <div className="r-row">
          <span>
            {tx('ضريبة (')}
            {business.taxRate}%{taxModeOf(business) === 'inclusive' ? ` ${tx('مضمّنة')}` : ''})
          </span>
          <span>{money(sale.tax, cur)}</span>
        </div>
      )}
      {sale.tip > 0 && (
        <div className="r-row">
          <span>{tx('بقشيش')}</span>
          <span>{money(sale.tip, cur)}</span>
        </div>
      )}
      {/* 351: دفع جزئي ≠ استرجاع — سطر محايد واضح */}
      {refundState(sale) === null && sale.status === 'partial' ? (
        <div style={{ margin: '4px 0', padding: '3px 6px', border: '1px dashed #999', fontSize: 11, textAlign: 'center' }}>
          {tx('مدفوعة جزئيًا')} — {tx('المتبقي')} {money(Math.max(0, sale.total - (paid ?? 0)), cur)}
        </div>
      ) : null}
      {refundState(sale) !== null ? (
        <div className="r-center" style={{ border: '1px solid #c0392b', color: '#c0392b', fontWeight: 900, fontSize: 11, padding: '2px 4px', margin: '2px 0' }}>
          {tx(refundState(sale) === 'refunded' ? 'مستند مُسترجع' : 'مسترجع جزئيًا')}
        </div>
      ) : null}
      <div className="r-row" style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}>
        <span>{tx('الإجمالي')}</span>
        <span>{money(sale.total, cur)}</span>
      </div>
      <hr />
      {sale.payments.map((p, i) => (
        <div className="r-row" key={i}>
          <span>{tx(p.method === 'cash' ? 'نقدي' : p.method === 'card' ? 'بطاقة' : p.method === 'wallet' ? 'محفظة' : p.method === 'account' ? 'على الحساب' : p.method === 'gift' ? 'بطاقة هدايا' : 'نقاط')}</span>
          <span>{money(p.amount, cur)}</span>
        </div>
      ))}
      {sale.payment?.ref ? (
        <div className="r-row" style={{ fontSize: 11 }}>
          <span>{tx('رقم العملية')}</span>
          <span dir="ltr">{sale.payment.ref}</span>
        </div>
      ) : null}
      {extraPayments.map((p, i) => (
        <div className="r-row" key={`kp-${i}`}>
          <span>{p.name}</span>
          <span>{money(p.amount, cur)}</span>
        </div>
      ))}
      {sale.refundedAmount > 0 ? (
        <>
          <div className="r-row" style={{ fontWeight: 800, color: '#c0392b' }}>
            <span>{tx('استرجاع')}</span>
            <span>-{money(sale.refundedAmount, cur)}</span>
          </div>
          {sale.refundReason ? (
            <div className="r-row" style={{ fontSize: 11 }}>
              <span>{tx('السبب')}</span>
              <span>{sale.refundReason}</span>
            </div>
          ) : null}
          {sale.refundedAt ? (
            <div className="r-row" style={{ fontSize: 11 }}>
              <span>{tx('تاريخ الاسترجاع')}</span>
              <span>{fmtDateTime(sale.refundedAt)}</span>
            </div>
          ) : null}
          {sale.refundedBy ? (
            <div className="r-row" style={{ fontSize: 11 }}>
              <span>{tx('اعتماد')}</span>
              <span>{sale.refundedBy}</span>
            </div>
          ) : null}
          <div className="r-row" style={{ fontWeight: 800 }}>
            <span>{tx('الصافي بعد الاسترجاع')}</span>
            <span>{money(Math.max(0, sale.total - sale.refundedAmount), cur)}</span>
          </div>
        </>
      ) : null}
      {typeof paid === 'number' ? (
        <div className="r-row" style={{ fontWeight: 800 }}>
          <span>{tx('المدفوع')}</span>
          <span>{money(paid, cur)}</span>
        </div>
      ) : null}
      {typeof remaining === 'number' && remaining > 0.009 ? (
        <div className="r-row" style={{ fontWeight: 800 }}>
          <span>{tx('المتبقي')}</span>
          <span>{money(remaining, cur)}</span>
        </div>
      ) : null}
      {(() => {
        // what the customer handed over vs what the bill was: the change belongs
        // on the receipt, for the cashier and for the customer
        // 341: فاتورة مرتجعة بالكامل مالهاش «باقي» — العميل خد فلوسه
        if (sale.refundedAmount >= sale.total - 0.005) return null
        const cash = sale.payments.filter((p) => p.method === 'cash').reduce((a, p) => a + p.amount, 0)
        const change = Math.round((cash - sale.total) * 100) / 100
        if (!(change > 0.009)) return null
        return (
          <div className="r-row" style={{ fontWeight: 800 }}>
            <span>{tx('الباقي')}</span>
            <span>{money(change, cur)}</span>
          </div>
        )
      })()}
      <hr />
      {qr ? <img src={qr} alt="QR" style={{ width: 92, height: 92, margin: '4px auto' }} /> : null}
      {business.taxNumber ? (
        // 518: بيانات سلسلة ZATCA على الإيصال — UUID وICV وPIH، وحالة الإرسال
        // بصراحة: «معلّق — محتاج شهادة العميل» بدل أي ادعاء إن الفاتورة اتبعتت.
        <div className="r-center" style={{ fontSize: 9, lineHeight: 1.5, opacity: 0.85 }}>
          <div>ZATCA · ICV {sale.icv ?? '-'}</div>
          {sale.zatcaChain?.uuid ? <div style={{ wordBreak: 'break-all' }}>UUID {sale.zatcaChain.uuid}</div> : null}
          {sale.zatcaChain?.hash ? <div style={{ wordBreak: 'break-all' }}>HASH {sale.zatcaChain.hash.slice(0, 32)}…</div> : null}
          {sale.zatcaChain?.pih ? <div style={{ wordBreak: 'break-all' }}>PIH {sale.zatcaChain.pih.slice(0, 32)}…</div> : null}
          <div>
            {sale.zatca?.status === 'sent'
              ? tx('الإرسال: تم')
              : sale.zatca?.status === 'signed'
                ? tx('الإرسال: موقّع — معلّق للإرسال')
                : tx('الإرسال: معلّق — محتاج شهادة العميل')}
          </div>
        </div>
      ) : null}
      <div className="r-center" style={{ fontSize: 10 }}>
        {(() => {
          // the footer is stored as "شكراً لزيارتكم <name>": translate the phrase
          // and keep the shop name, so an English receipt is not half Arabic
          const raw = brand?.receiptFooter || business.receiptFooter || ''
          const m = /^شكراً لزيارتكم\s*(.*)$/.exec(raw)
          return m ? tx('شكراً لزيارتكم') + (m[1] ? ' ' + m[1] : '') : raw
        })()}
      </div>
    </div>
  )
}

export function printReceipt() {
  if (typeof document === 'undefined') return
  const copies = Math.min(100, Math.max(1, getPrintPrefs().copies || 1))
  if (copies === 1) return window.print()
  // print the same receipt N times: clone the print area, one per copy
  const areas = Array.from(document.querySelectorAll('.print-area')) as HTMLElement[]
  const clones: HTMLElement[] = []
  areas.forEach((area) => {
    for (let i = 1; i < copies; i++) {
      const c = area.cloneNode(true) as HTMLElement
      c.setAttribute('data-print-copy', '1')
      c.style.breakBefore = 'page'
      area.parentElement?.appendChild(c)
      clones.push(c)
    }
  })
  const done = () => {
    clones.forEach((c) => c.remove())
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
  setTimeout(done, 60000)
}
