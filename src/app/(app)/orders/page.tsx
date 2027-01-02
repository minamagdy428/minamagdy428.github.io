'use client'
import { safeConfirm } from '@/lib/confirm'
import { saleNoLabel } from '@/lib/device-code'
import { refundedOf, remainingOf } from '@/lib/refunds'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { Receipt, printReceipt } from '@/components/Receipt'
import { COUNTED_STATUSES, scopedSales } from '@/lib/sales-scope'
import { csvDownload, dateKey, fmtDateTime, money, sum } from '@/lib/utils'
import type { PaymentTxn, Sale } from '@/lib/types'
import { PAY_STATE_LABEL, PAY_STATE_TONE, payState, refundState, salePaid, settlement } from '@/lib/pay'
import { salesMetrics } from '@/lib/metrics'
import { isDemo } from '@/lib/demo-mode'

function useAppPayments() {
  const { rows } = useApp()
  return rows<PaymentTxn>('paymentTxns')
}

export default function OrdersPage() {
  const { tx } = useT()
  const { data, business, branch, refundSale, voidSale, can, update, reload, checkManager, checkManagerWho, hasStaffPin, collectRemaining, user } = useApp()
  /**
   * 525: اللي معاه صلاحية الاسترجاع **مش** بيتطلب منه اعتماد نفسه. قبل كده
   * المالك كان لازم يكتب باسورده تاني وهو داخل، والباسورد الصح كان بيترفض
   * أحيانًا لأن التحقق بيدور على الهاش المحلي اللي بيتشال من صفوف السحابة.
   */
  const selfApproves = can('refunds')
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const kingPay = useAppPayments()
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const [view, setView] = useState<Sale | null>(null)
  // لينك مباشر لفاتورة: /orders?invoice=<id> بيفتحها في نفس الصفحة
  const openedFromLink = useRef<string | false>(false)
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('invoice')
    if (!wanted || !business) return
    if (openedFromLink.current === wanted) return
    // رقم الفاتورة بيتكرر بين الحسابات على نفس الجهاز: البحث لازم يكون
    // مقيّد بالنشاط الحالي وإلا بتفتح فاتورة حساب تاني
    const mine = data.sales.filter((s) => s.businessId === business.id)
    const hit = mine.find((s) => s.id === wanted) || mine.find((s) => String(s.number) === wanted)
    if (!hit) return
    openedFromLink.current = wanted
    setView(hit)
  }, [data.sales, business?.id])
  const [ask, setAsk] = useState<{ kind: 'refund' | 'void'; sale: Sale } | null>(null)
  // 460: تحصيل المتبقي على فاتورة مدفوعة جزئيًا
  const [collect, setCollect] = useState<{ sale: Sale; amount: string; method: string } | null>(null)
  const [collectErr, setCollectErr] = useState('')
  const [askReason, setAskReason] = useState('')
  const [reasonChip, setReasonChip] = useState('')
  const [askSecret, setAskSecret] = useState('')
  // مبلغ الاسترجاع: افتراضي كامل الفاتورة، وأقل منه = استرجاع جزئي
  const [askAmount, setAskAmount] = useState('')
  // خطأ التحقق بيتعرض جوه النافذة والنافذة تفضل مفتوحة — القفل الصامت ممنوع
  const [askErr, setAskErr] = useState('')
  const askTries = useRef(0)
  // قفل تصاعدي بعد المحاولات الغلط: 30 ثانية بعد 3، دقيقة بعد 4، 5 دقايق بعد 5
  const [askLockUntil, setAskLockUntil] = useState(0)
  const [askLeft, setAskLeft] = useState(0)
  useEffect(() => {
    if (!askLockUntil) return
    const tick = () => {
      const left = Math.max(0, Math.ceil((askLockUntil - Date.now()) / 1000))
      setAskLeft(left)
      if (!left) setAskLockUntil(0)
    }
    tick()
    const t = setInterval(tick, 500)
    return () => clearInterval(t)
  }, [askLockUntil])
  const [askBusy, setAskBusy] = useState(false)
  const [page, setPage] = useState(0)
  const [src, setSrc] = useState<'all' | 'pos' | 'qr' | 'booking' | 'online'>(() => {
    if (typeof window === 'undefined') return 'all'
    const v = new URLSearchParams(window.location.search).get('src')
    return v === 'online' || v === 'pos' || v === 'qr' || v === 'booking' ? v : 'all'
  })
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  // 417: خانة التاريخ بتتكتب يوم/شهر/سنة — مش صيغة المتصفح الأمريكية
  const [fromText, setFromText] = useState('')
  const [toText, setToText] = useState('')
  const toDmy = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '')
  const parseDmy = (v: string) => {
    const m = v.replace(/[^0-9/]/g, '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
  }
  const [pay, setPay] = useState('all')
  const resetPage = () => setPage(0)
  const PAGE = 20

  // شارة «معلّقة» بتعدّ فرع واحد بس — نفس فلتر القايمة اللي تحتها
  const heldInBranch = useMemo(
    () =>
      data.sales.filter(
        (x) => x.businessId === business?.id && x.status === 'held' && (!branch || !x.branchId || x.branchId === branch.id)
      ).length,
    [data.sales, business?.id, branch]
  )

  const sales = useMemo(() => {
    if (!business) return []
    let list = data.sales.filter((s) => s.businessId === business.id)
    // branch isolation: a cashier only ever sees their own branch's invoices
    if (branch) list = list.filter((s) => !s.branchId || s.branchId === branch.id)
    if (tab === 'today') list = list.filter((s) => dateKey(s.at) === dateKey())
    if (tab === 'held') list = list.filter((s) => s.status === 'held')
    if (tab === 'refunded') list = list.filter((s) => refundState(s) !== null)
    if (q) {
      const digits = q.replace(/\D/g, '')
      list = list.filter(
        (s) =>
          (!!digits && String(s.number) === digits) ||
          String(s.number).includes(q) ||
          (s.customerName || '').includes(q) ||
          (s.tableName || '').includes(q)
      )
    }
    if (src !== 'all') list = list.filter((s) => s.source === src)
    if (from) list = list.filter((s) => dateKey(s.at) >= from)
    if (to) list = list.filter((s) => dateKey(s.at) <= to)
    if (pay !== 'all') list = list.filter((s) => (s.payments || []).some((p) => p.method === pay))
    return list.slice().sort((a, b) => +new Date(b.at) - +new Date(a.at))
  }, [data.sales, business, branch, tab, q, src, from, to, pay])

  const totals = useMemo(() => {
    // 353: نفس تعريف النظام — «محصّل» و«متبقي» من lib/metrics
    const rows = sales.filter((s) => s.status !== 'held')
    const m = salesMetrics(rows.map((s) => ({ ...s, payments: s.payments })))
    return { count: rows.length, revenue: m.collected, due: m.unpaid }
  }, [sales])

  const statusBadge = (s: Sale) => {
    if (s.status === 'held') return <Badge tone="gold">{tx('معلّقة')}</Badge>
    if (s.status === 'refunded') return <Badge tone="coral">{tx('مرتجعة')}</Badge>
    // 351: «مدفوعة جزئيًا» (فلوس ناقصة) مش مرتجع — والمرتجع الجزئي ليه شارة تانية
    if (refundState(s) === 'partially_refunded') return <Badge tone="coral">{tx('مرتجعة جزئيًا')}</Badge>
    if (s.status === 'partial')
      return <Badge tone="gold">{tx('مدفوعة جزئيًا') + ' · ' + tx('متبقي') + ' ' + money(Math.max(0, s.total - salePaid(s, kingPay)), cur)}</Badge>
    if (s.status === 'void') return <Badge>{tx('ملغاة')}</Badge>
    const st = payState(s.total, salePaid(s, kingPay))
    return <Badge tone={PAY_STATE_TONE[st]}>{tx(PAY_STATE_LABEL[st])}</Badge>
  }
  const unusedStatusBadge = (s: Sale) => {
    if (s.status === 'paid') return <Badge tone="mint">{tx('مدفوعة')}</Badge>
    if (s.status === 'held') return <Badge tone="gold">{tx('معلّقة')}</Badge>
    if (s.status === 'refunded') return <Badge tone="coral">{tx('مرتجعة')}</Badge>
    if (s.status === 'void') return <Badge>{tx('ملغاة')}</Badge>
    return <Badge tone="sky">{s.status}</Badge>
  }

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('الطلبات والفواتير')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {totals.count} {totals.due > 0.01 ? tx('فاتورة · محصّل') : tx('فاتورة مدفوعة · إجمالي')} {money(totals.revenue, cur)}
            {totals.due > 0.01 ? <span className="text-coral-300"> · {tx('متبقي')} {money(totals.due, cur)}</span> : null}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
        <div className="relative">
          <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
          <input className="input ps-9 w-[220px]" placeholder={tx('رقم الفاتورة أو العميل')} value={q} onChange={(e) => { setQ(e.target.value); resetPage() }} />
        </div>
        <button
          className="btn-soft"
          title={tx('تحديث من التخزين — لو فاتورة اتسجلت من تاب تاني')}
          onClick={async () => { await reload(); toast.push(tx('تم التحديث ✓')) }}
        >
          <Icon name="refresh" size={16} /> {tx('تحديث')}
        </button>
        </div>
      </div>

      <Tabs
        tabs={[
          { key: 'all', label: 'الكل' },
          { key: 'today', label: 'النهاردة' },
          { key: 'held', label: 'معلّقة', badge: heldInBranch },
          { key: 'refunded', label: 'مرتجعة' }
        ]}
        value={tab}
        onChange={(k) => { setTab(k); resetPage() }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11.5px] text-slate-500">{tx('المصدر:')}</span>
        {[
          { k: 'all', l: tx('الكل') },
          { k: 'pos', l: tx('الكاشير') },
          { k: 'qr', l: tx('منيو QR') },
          { k: 'booking', l: tx('حجز') },
          { k: 'online', l: tx('أونلاين') }
        ].map((o) => (
          <button
            key={o.k}
            className={`chip ${src === o.k ? 'chip-on' : ''}`}
            onClick={async () => { setSrc(o.k as never); resetPage() }}
          >
            {o.l}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div>
          <div className="label">{tx('من تاريخ')}</div>
          <input
            dir="ltr"
            inputMode="numeric"
            placeholder="dd/mm/yyyy"
            className="input w-auto"
            value={fromText || toDmy(from)}
            onChange={(e) => {
              const raw = e.target.value
              setFromText(raw)
              const iso = parseDmy(raw)
              if (iso || raw.trim() === '') {
                setFrom(iso)
                resetPage()
              }
            }}
            onBlur={() => setFromText('')}
          />
        </div>
        <div>
          <div className="label">{tx('إلى تاريخ')}</div>
          <input
            dir="ltr"
            inputMode="numeric"
            placeholder="dd/mm/yyyy"
            className="input w-auto"
            value={toText || toDmy(to)}
            onChange={(e) => {
              const raw = e.target.value
              setToText(raw)
              const iso = parseDmy(raw)
              if (iso || raw.trim() === '') {
                setTo(iso)
                resetPage()
              }
            }}
            onBlur={() => setToText('')}
          />
        </div>
        <div>
          <div className="label">{tx('طريقة الدفع')}</div>
          <select className="input w-auto" value={pay} onChange={(e) => { setPay(e.target.value); resetPage() }}>
            <option value="all">{tx('كل الطرق')}</option>
            <option value="cash">{tx('كاش')}</option>
            <option value="card">{tx('كارت')}</option>
            <option value="wallet">{tx('محفظة')}</option>
            <option value="account">{tx('على الحساب')}</option>
            <option value="gift">{tx('كارت هدية')}</option>
            <option value="points">{tx('نقاط')}</option>
          </select>
        </div>
        {(from || to || pay !== 'all') && (
          <button className="btn-dark self-end" onClick={async () => { setFrom(''); setTo(''); setPay('all'); resetPage() }}>
            <Icon name="x" size={14} /> {tx('مسح الفلتر')}
          </button>
        )}
        <button
          className="btn-dark self-end"
          onClick={async () => {
            const paid = sales.filter((x) => x.status === 'paid')
            if (!paid.length) return toast.push(tx('مفيش فواتير هنا'), 'err')
            const text = `${tx('ملخص')} ${dateKey()}\n${tx('عدد الفواتير')}: ${paid.length}\n${tx('الإجمالي')}: ${money(sum(paid.map((x) => x.total)), cur)}\n${tx('كاش')}: ${money(sum(paid.map((x) => sum(x.payments.filter((p) => p.method === 'cash').map((p) => p.amount)))), cur)}`
            try {
              await navigator.clipboard.writeText(text)
              toast.push(tx('تم نسخ الملخص ✓'))
            } catch {
              toast.push(tx('مش قادر أنسخ'), 'err')
            }
          }}
        >
          <Icon name="file" size={14} /> {tx('ملخص اليوم')}
        </button>
        <button
          className="btn-dark self-end"
          onClick={async () => {
            if (!sales.length) return toast.push(tx('مفيش فواتير هنا'), 'err')
            csvDownload('orders.csv', [
              [tx('#'), tx('التاريخ'), tx('العميل'), tx('الكاشير'), tx('النوع'), tx('المصدر'), tx('المجموع'), tx('الخصم'), tx('الضريبة'), tx('الإجمالي'), tx('الحالة')],
              ...sales.map((x) => [
                x.number,
                new Date(x.at).toISOString(),
                x.customerName || tx('نقدي'),
                x.staffName,
                x.orderType,
                x.source || 'pos',
                Math.round(x.subtotal * 100) / 100,
                Math.round(x.discount * 100) / 100,
                Math.round(x.tax * 100) / 100,
                Math.round(x.total * 100) / 100,
                x.status
              ])
            ])
          }}
        >
          <Icon name="download" size={14} /> CSV
        </button>
      </div>

      <Card>
        {sales.length === 0 ? (
          <Empty
            text={tx('مفيش فواتير هنا')}
            icon="file"
            action={
              <a href="/pos" className="btn-gold">
                <Icon name="cart" size={16} /> {tx('افتح الكاشير')}
              </a>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">#</th>
                  <th className="th">{tx('التاريخ')}</th>
                  <th className="th">{tx('العميل')}</th>
                  <th className="th">{tx('الكاشير')}</th>
                  <th className="th">{tx('النوع')}</th>
                  <th className="th">{tx('الإجمالي')}</th>
                  <th className="th">{tx('الحالة')}</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {sales.slice(page * PAGE, page * PAGE + PAGE).map((s) => (
                  <tr key={s.id} className="border-b border-white/5 row-hover">
                    <td className="td font-bold text-gold-300">{s.number}</td>
                    <td className="td text-slate-400 whitespace-nowrap">
                      {/* 518: صف ناقص تاريخ مابيوقّعش الشاشة — بيتعرض بصراحة */}
                      {s.at ? fmtDateTime(s.at) : <span className="text-coral">{tx('تاريخ غير مسجل')}</span>}
                    </td>
                    <td className="td">{s.customerName || tx('نقدي')}</td>
                    <td className="td text-slate-400">{s.staffName}</td>
                    <td className="td">
                      {s.source === 'online' || s.source === 'qr' ? (
                        <span
                          className={`inline-block text-[10.5px] px-1.5 py-0.5 rounded-md whitespace-nowrap ${
                            s.source === 'online' ? 'bg-gold-400/20 text-gold-200' : 'bg-sky-400/20 text-sky-200'
                          }`}
                        >
                          {s.source === 'online' ? tx('أونلاين') : tx('منيو QR')} ·{' '}
                          {tx(s.orderType === 'dine-in' ? 'صالة' : s.orderType === 'takeaway' ? 'تيك أواي' : 'توصيل')}
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          {tx(s.orderType === 'dine-in' ? 'صالة' : s.orderType === 'takeaway' ? 'تيك أواي' : 'توصيل')}
                          {s.tableName ? <span> · {s.tableName}</span> : null}
                        </span>
                      )}
                      {s.tableName && (s.source === 'online' || s.source === 'qr') ? (
                        <span className="text-slate-500 text-[11px] ms-1">· {s.tableName}</span>
                      ) : null}
                    </td>
                    <td className="td font-extrabold">
                      {money(s.total, cur)}
                      {/* 357: الفاتورة المرتجعة/الملغية مالهاش «متبقي» — مفيش فلوس مطلوبة */}
                      {s.status !== 'void' && s.status !== 'held' && s.status !== 'refunded' && settlement(s, salePaid(s, kingPay)).remaining > 0.01 ? (
                        <span className="block text-[10.5px] font-bold text-coral-300">
                          {tx('متبقي')} {money(s.total - salePaid(s, kingPay), cur)}
                        </span>
                      ) : null}
                    </td>
                    <td className="td">{statusBadge(s)}</td>
                    <td className="td relative z-10">
                      <div className="flex gap-1 justify-end">
                        <button
                          className="p-1.5 rounded-lg hover:bg-white/10"
                          title={tx('نسخ رقم الفاتورة')}
                          aria-label={tx('نسخ رقم الفاتورة')}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(String(s.number))
                              toast.push(tx('تم نسخ رقم الفاتورة'))
                            } catch {
                              toast.push(tx('مش قادر أنسخ'), 'err')
                            }
                          }}
                        >
                          <Icon name="file" size={15} className="text-slate-400" />
                        </button>
                        <Link
                          href={`/orders?invoice=${s.id}`}
                          className="p-1.5 rounded-lg hover:bg-white/10 inline-flex"
                          aria-label={tx('عرض الفاتورة')}
                          title={tx('عرض الفاتورة')}
                          scroll={false}
                          onClick={(e) => {
                            // بيفتح فورًا من غير انتظار الراوتر، واللينك بيفضل في العنوان
                            e.preventDefault()
                            setView(s)
                            try {
                              window.history.replaceState(null, '', `/orders?invoice=${s.id}`)
                            } catch {
                              /* ignore */
                            }
                          }}
                        >
                          <Icon name="file" size={15} />
                        </Link>
                        {can('pos') && s.status === 'held' && (
                          <button
                            className="p-1.5 rounded-lg hover:bg-mint/20 text-mint"
                            aria-label={tx('تحصيل')}
                            title={tx('تحصيل الطلب')}
                            onClick={async () => {
                              if (!await safeConfirm(tx('تحصيل الطلب') + ' #' + s.number + ' ' + tx('كاش؟'))) return
                              update('sales', s.id, { status: 'paid', payments: [{ method: 'cash', amount: s.total }] } as never)
                              toast.push(tx('تم تحصيل الطلب') + ' #' + s.number)
                            }}
                          >
                            <Icon name="cash" size={15} />
                          </button>
                        )}
                        <button
                          className="p-1.5 rounded-lg hover:bg-white/10 text-gold-200"
                          aria-label={tx('إعادة طباعة')}
                          title={tx('إعادة طباعة')}
                          onClick={async () => {
                            // إعادة الطباعة بتفتح المعاينة الأول — الطباعة بتبدأ
                            // من زرار «طباعة» جوه المعاينة، مش نوافذ طباعة تتفتح
                            // لوحدها وتجمّد الصفحة
                            setView(s)
                          }}
                        >
                          <Icon name="printer" size={15} />
                        </button>
                        {/* 460: فاتورة مدفوعة جزئيًا — لازم زرار لتحصيل المتبقي */}
                        {s.status !== 'void' &&
                          s.status !== 'held' &&
                          (s.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0) < Number(s.total) - 0.005 && (
                          <button
                            className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-300"
                            aria-label={tx('تحصيل المتبقي')}
                            title={tx('تحصيل المتبقي')}
                            onClick={async () => {
                              const paid = (s.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
                              setCollect({ sale: s, amount: String(Math.round((Number(s.total) - paid) * 100) / 100), method: 'cash' })
                              setCollectErr('')
                            }}
                          >
                            <Icon name="card" size={15} />
                          </button>
                        )}
                        {s.status === 'paid' && (
                          <button
                            className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                            aria-label={tx('استرجاع')} title={tx('استرجاع — باعتماد مدير')}
                            onClick={async () => {
                              setAsk({ kind: 'refund', sale: s })
                              setAskErr('')
                              // 459: الدايلوج بيفتح بالمتبقي (الإجمالي − المرتجع قبل كده)
                              setAskAmount(String(remainingOf(s)))
                              setAskReason('')
                              setAskSecret('')
                            }}
                          >
                            <Icon name="refresh" size={15} />
                          </button>
                        )}
                        {s.status === 'paid' && (
                          <button
                            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400"
                            aria-label={tx('إلغاء')} title={tx('إلغاء — باعتماد مدير')}
                            onClick={async () => {
                              setAsk({ kind: 'void', sale: s })
                              setAskErr('')
                              setAskReason('')
                              setAskSecret('')
                            }}
                          >
                            <Icon name="x" size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {sales.length > PAGE && (
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-t border-white/10 text-[12px] text-slate-400">
            <span>
              {page * PAGE + 1}–{Math.min(sales.length, page * PAGE + PAGE)} {tx('من')} {sales.length}
            </span>
            <div className="flex items-center gap-1">
              <button className="btn-dark px-2.5 py-1" disabled={page === 0} onClick={() => setPage((v) => Math.max(0, v - 1))}>
                {tx('السابق')}
              </button>
              <span className="px-2 font-bold text-slate-300">{page + 1} / {Math.ceil(sales.length / PAGE)}</span>
              <button
                className="btn-dark px-2.5 py-1"
                disabled={page >= Math.ceil(sales.length / PAGE) - 1}
                onClick={() => setPage((v) => v + 1)}
              >
                {tx('التالي')}
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* 460: تحصيل المتبقي على فاتورة مدفوعة جزئيًا — دفعة جديدة في payments[] */}
      <Modal open={!!collect} onClose={() => setCollect(null)} title={tx('تحصيل المتبقي')}>
        {collect ? (
          <div className="space-y-3">
            <div className="text-[12.5px] text-slate-300">
              {tx('فاتورة')} <b>#{collect.sale.number}</b> · {tx('الإجمالي')} {money(collect.sale.total, cur)} ·{' '}
              {tx('مدفوع')}{' '}
              {money(
                (collect.sale.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0),
                cur
              )}{' '}
              ·{' '}
              <b className="text-gold-200">
                {tx('المتبقي')}{' '}
                {money(
                  Math.round(
                    (Number(collect.sale.total) -
                      (collect.sale.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)) *
                      100
                  ) / 100,
                  cur
                )}
              </b>
            </div>
            <Field label={tx('المبلغ المحصّل')}>
              <input
                className="input tabular-nums"
                dir="ltr"
                inputMode="decimal"
                value={collect.amount}
                onChange={(e) => setCollect({ ...collect, amount: e.target.value.replace(/[^0-9.-]/g, '') })}
              />
            </Field>
            <Field label={tx('طريقة الدفع')}>
              <select className="input" value={collect.method} onChange={(e) => setCollect({ ...collect, method: e.target.value })}>
                <option value="cash">{tx('كاش')}</option>
                <option value="card">{tx('شبكة')}</option>
                <option value="wallet">{tx('محفظة')}</option>
                <option value="instapay">{tx('إنستا بي')}</option>
                <option value="bank">{tx('تحويل بنكي')}</option>
              </select>
            </Field>
            {collectErr ? <div className="text-[12px] text-coral font-bold">{collectErr}</div> : null}
            <div className="flex gap-2">
              <button
                className="btn-gold"
                disabled={!(Number(collect.amount) > 0)}
                onClick={() => {
                  try {
                    const got = collectRemaining(collect.sale.id, collect.method, Math.round(Number(collect.amount) * 100) / 100)
                    toast.push(tx('تم تحصيل') + ' ' + money(got, cur))
                    setCollect(null)
                    setCollectErr('')
                  } catch (e) {
                    setCollectErr((e as Error)?.message || tx('مش قادر أسجل التحصيل'))
                  }
                }}
              >
                {tx('تحصيل')}
              </button>
              <button className="btn-dark" onClick={() => setCollect(null)}>
                {tx('إلغاء')}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask?.kind === 'void' ? tx('إلغاء فاتورة') : tx('استرجاع فاتورة')}>
        {ask && (
          <div className="space-y-3">
            <div className="rounded-xl bg-ink-800/70 border border-white/10 px-3 py-2 text-[12.5px]">
              {tx('فاتورة')} <b>#{ask.sale.number}</b> · {money(ask.sale.total, cur)} · {fmtDateTime(ask.sale.at)}
            </div>
            <div>
              <span className="label">{ask?.kind === 'refund' ? tx('سبب الاسترجاع (مطلوب)') : tx('سبب الإلغاء (مطلوب)')}</span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {['غلط في الطلب', 'العميل غيّر رأيه', 'صنف ناقص', 'خطأ في الدفع', 'سبب تاني'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`chip ${reasonChip === r ? 'chip-on' : ''}`}
                    onClick={() => setReasonChip(reasonChip === r ? '' : r)}
                  >
                    {tx(r)}
                  </button>
                ))}
              </div>
              <input className="input" value={askReason} onChange={(e) => setAskReason(e.target.value)} placeholder={tx('تفاصيل إضافية (اختياري)')} />
            </div>
            {ask.kind === 'refund' ? (
              <Field label={tx('المبلغ المسترجع')} hint={tx('افتراضي = كامل الفاتورة — أقل منه يبقى استرجاع جزئي')}>
                <input
                  className="input tabular-nums"
                  dir="ltr"
                  inputMode="decimal"
                  value={askAmount}
                  onChange={(e) => setAskAmount(e.target.value.replace(/[^0-9.-]/g, ''))}
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  {Number(askAmount) <= 0 ? <span className="text-coral font-bold">{tx('مبلغ الاسترجاع لازم يكون أكبر من صفر')}</span> : null}
                  {tx('من إجمالي')} {money(ask.sale.total, cur)}
                  {' · '}
                  {tx('مرتجع قبل كده')} {money(refundedOf(ask.sale), cur)}
                  {' · '}
                  {tx('المتبقي')} {money(remainingOf(ask.sale), cur)}
                  {Number(askAmount) > remainingOf(ask.sale) + 0.005 ? (
                    <div className="text-coral font-bold mt-1">
                      {tx('أكبر من المتبقي — أقصى مبلغ')} {money(remainingOf(ask.sale), cur)}
                    </div>
                  ) : null}
                </div>
              </Field>
            ) : null}
            {selfApproves ? (
              // 525: صاحب الصلاحية بيعتمد بنفسه — مفيش حقل باسورد يظهر له أصلًا
              <div className="rounded-xl border border-mint/30 bg-mint/10 px-3 py-2 text-[11.5px] text-mint font-bold">
                {tx('معاك صلاحية الاسترجاع — الاعتماد باسمك')} ({user?.name || '—'})
              </div>
            ) : (
            <div>
              <span className="label">
                {hasStaffPin() ? tx('PIN المدير أو باسورده') : tx('باسورد المالك أو المدير')}
              </span>
              <input className="input" type="password" dir="ltr" value={askSecret} onChange={(e) => setAskSecret(e.target.value)} placeholder="••••" />
              <div className="text-[11px] text-slate-500 mt-1">
                {hasStaffPin()
                  ? tx('الإلغاء والاسترجاع محتاجين اعتماد مدير — PIN المدير أو باسورده.')
                  : tx('مفيش PIN متظبط على الجهاز — اكتب باسورد المالك أو المدير.')}
              </div>
            </div>
            )}
            {askErr ? (
              <div className="rounded-xl border border-coral/40 bg-coral/10 px-3 py-2 text-[12px] font-bold text-coral">
                {askErr}
                {askLeft > 0 ? <span className="ms-1">— {tx('استنى')} {askLeft} {tx('ثانية')}</span> : null}
              </div>
            ) : null}
            <div className="flex gap-2 justify-end pt-1">
              <button className="btn-dark" onClick={() => setAsk(null)}>
                {tx('رجوع')}
              </button>
              <button
                className="btn-gold"
                disabled={
                  // 466: السبب إجباري — الزرار مش بيتفعّل غير لما السبب يتحدد
                  askBusy ||
                  !(askReason.trim() || reasonChip) ||
                  (ask?.kind === 'refund' && !(Number(askAmount) > 0)) ||
                  askLeft > 0}
                onClick={async () => {
                  const fullReason = [reasonChip, askReason.trim()].filter(Boolean).join(' — ')
                  if (!fullReason) {
                    setAskErr(ask?.kind === 'void' ? tx('اختار سبب الإلغاء الأول (أو اكتبه في التفاصيل)') : tx('اختار سبب الاسترجاع الأول (أو اكتبه في التفاصيل)'))
                    return toast.push(tx('اختار سبب أو اكتبه'), 'err')
                  }
                  if (!selfApproves && !askSecret.trim()) {
                    setAskErr(tx('اكتب PIN المدير أو باسورده — الاعتماد مطلوب'))
                    return toast.push(tx('PIN مطلوب'), 'err')
                  }
                  // المبلغ المسترجع: ممنوع أكبر من الفاتورة أو صفر — رفض برسالة بدل clamp صامت
                  if (ask.kind === 'refund') {
                    const amt = Number(askAmount)
                    if (!Number.isFinite(amt) || amt <= 0) {
                      setAskErr(tx('اكتب مبلغ استرجاع أكبر من صفر'))
                      return toast.push(tx('مبلغ الاسترجاع لازم يكون أكبر من صفر'), 'err')
                    }
                    if (amt > ask.sale.total + 0.005) {
                      setAskErr(tx('المبلغ أكبر من إجمالي الفاتورة') + ' (' + money(ask.sale.total, cur) + ')')
                      return toast.push(tx('المبلغ أكبر من إجمالي الفاتورة'), 'err')
                    }
                  }
                  setAskErr('')
                  setAskBusy(true)
                  // 525: صاحب الصلاحية بيعتمد بنفسه — من غير ما يكتب سره تاني
                  const approver = selfApproves ? user?.name || 'صاحب الصلاحية' : await checkManagerWho(askSecret)
                  const ok = !!approver
                  setAskBusy(false)
                  if (!ok) {
                    askTries.current += 1
                    const tries = askTries.current
                    // 346: 3 محاولات غلط = قفل الاعتماد 5 دقايق على الفاتورة دي
                    if (tries >= 3) {
                      setAskLockUntil(Date.now() + 300 * 1000)
                      setAskErr(
                        hasStaffPin()
                          ? tx('PIN غلط 3 مرات — الاعتماد مقفول 5 دقايق على الفاتورة دي')
                          : tx('الحساب ده مالوش PIN — اكتب باسورد المالك أو المدير')
                      )
                    } else {
                      const left = 3 - tries
                      setAskErr(
                        /^[0-9]{4,8}$/.test(askSecret.trim()) && !hasStaffPin()
                          ? tx('الحساب ده مالوش PIN على الجهاز — اكتب باسورد المالك أو المدير')
                          : tx('PIN أو باسورد غلط — ') +
                              (left === 1 ? tx('فاضل محاولة واحدة') : tx('فاضل محاولتين'))
                      )
                    }
                    return toast.push(tx('PIN أو باسورد غلط — محتاج اعتماد مدير'), 'err')
                  }
                  askTries.current = 0
                  setAskLockUntil(0)
                  if (ask.kind === 'void') voidSale(ask.sale.id, fullReason, approver || undefined)
                  else {
                    // 459: مبلغ أكبر من المتبقي يترفض برسالة واضحة — مش يتبلع
                    try {
                      refundSale(ask.sale.id, fullReason, Math.round(Number(askAmount) * 100) / 100, approver || undefined)
                    } catch (err) {
                      setAskErr((err as Error)?.message || tx('مش قادر أسجل الاسترجاع'))
                      toast.push((err as Error)?.message || tx('مش قادر أسجل الاسترجاع'), 'err')
                      return
                    }
                  }
                  toast.push((ask.kind === 'void' ? tx('تم إلغاء فاتورة') : tx('تم استرجاع فاتورة')) + ' #' + ask.sale.number)
                  setAsk(null)
                }}
              >
                {ask?.kind === 'void' ? tx('تأكيد الإلغاء') : tx('تأكيد الاسترجاع')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!view}
        onClose={() => setView(null)}
        title={view ? tx('فاتورة') + '#' + saleNoLabel(view.number) : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setView(null)}>
              {tx('إغلاق')}
            </button>
            <button
              className="btn-dark"
              onClick={async () => {
                if (!view) return
                const lines = view.lines.map((l) => `${l.name} × ${l.qty} = ${money((l.price + l.mods.reduce((a, m) => a + m.price, 0)) * l.qty, cur)}`).join('\n')
                const text = `${tx('فاتورة #')}${saleNoLabel(view.number)}\n${lines}\n${tx('الإجمالي')}: ${money(view.total, cur)}`
                try {
                  await navigator.clipboard.writeText(text)
                  toast.push(tx('تم نسخ الفاتورة ✓'))
                } catch {
                  toast.push(tx('مش قادر أنسخ'), 'err')
                }
              }}
            >
              <Icon name="file" size={15} /> {tx('نسخ')}
            </button>
            <button
              className="btn-soft"
              onClick={async () => {
                if (!view) return
                const cust = data.customers.find((c) => c.id === view.customerId)
                const phone = ((cust?.phone || '') + '').replace(/\D/g, '')
                if (!phone) {
                  toast.push(tx('الفاتورة دي مش مربوطة بعميل عنده رقم — اختار عميل الأول'), 'err')
                  return
                }
                const lines = view.lines
                  .map((l) => `• ${l.name} × ${l.qty} = ${money((l.price + l.mods.reduce((a, m) => a + m.price, 0)) * l.qty, cur)}`)
                  .join('\n')
                const text = [
                  `${business?.name || ''}`,
                  `${tx('فاتورة #')}${saleNoLabel(view.number)}`,
                  lines,
                  `${tx('الإجمالي')}: ${money(view.total, cur)}`,
                  `${tx('شكراً لتعاملكم معنا')}`
                ].join('\n')
                window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank')
              }}
            >
              <Icon name="bell" size={15} /> {tx("إرسال واتساب")}
            </button>
            {view &&
            view.status !== 'void' &&
            (view.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0) < Number(view.total) - 0.005 ? (
              <button
                className="btn-soft"
                onClick={() => {
                  const paid = (view.payments || []).reduce((a, p) => a + (Number(p.amount) || 0), 0)
                  setCollect({ sale: view, amount: String(Math.round((Number(view.total) - paid) * 100) / 100), method: 'cash' })
                  setCollectErr('')
                }}
              >
                <Icon name="card" size={15} /> {tx('تحصيل المتبقي')}
              </button>
            ) : null}
            <button className="btn-gold" onClick={printReceipt}>
              <Icon name="printer" size={16} /> {tx('طباعة')}
            </button>
          </>
        }
      >
        {view && (
          <>
            {isDemo() && (
              <div className="rounded-xl border-2 border-dashed border-coral/60 bg-coral/10 px-3 py-2 text-center text-[12px] font-black text-coral">
                {tx('عرض ديمو — مش فاتورة حقيقية')}
              </div>
            )}
            <div className="space-y-1.5 text-[12.5px]">
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('التاريخ')}</span>
                <span>{fmtDateTime(view.at)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('الكاشير')}</span>
                <span>{view.staffName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{tx('العميل')}</span>
                <span>{view.customerName || tx('نقدي')}</span>
              </div>
              {/* 335: مين اعتمد الاسترجاع/الإلغاء — على الفاتورة نفسها */}
              {(refundState(view) !== null || view.status === 'void') && (
                <div className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-[12px] text-coral leading-relaxed">
                  {view.status === 'void' ? tx('ملغية') : refundState(view) === 'refunded' ? tx('مرتجعة') : tx('مرتجعة جزئيًا')}
                  {view.refundedBy ? ' — ' + tx('باعتماد:') + ' ' + view.refundedBy : ''}
                  {view.refundedAt ? ' · ' + fmtDateTime(view.refundedAt) : ''}
                  {view.refundReason || view.voidReason ? ' · ' + (view.refundReason || view.voidReason || '') : ''}
                </div>
              )}
              <div className="border-t border-white/10 my-2" />
              {view.lines.map((l) => (
                <div key={l.id} className="flex justify-between">
                  <span>
                    {l.name} × {l.qty}
                    {l.mods.length ? ' (+' + (l.mods.map((m) => m.name).join('، ')) + ')' : ''}
                  </span>
                  <span>{money((l.price + sum(l.mods.map((m) => m.price))) * l.qty, cur)}</span>
                </div>
              ))}
              <div className="border-t border-white/10 my-2" />
              {view.discount > 0 && (
                <div className="flex justify-between text-coral">
                  <span>{tx('خصم')}{view.couponCode ? ` (${view.couponCode})` : ''}</span>
                  <span>-{money(view.discount, cur)}</span>
                </div>
              )}
              {view.tax > 0 && (
                <div className="flex justify-between text-slate-400">
                  <span>{tx('ضريبة')}</span>
                  <span>{money(view.tax, cur)}</span>
                </div>
              )}
              {!!view.tip && (
                <div className="flex justify-between text-slate-400">
                  <span>{tx('بقشيش')}</span>
                  <span>{money(view.tip, cur)}</span>
                </div>
              )}
              <div className="flex justify-between font-extrabold text-[14px]">
                <span>{tx('الإجمالي')}</span>
                <span className="text-gold-200">{money(view.total, cur)}</span>
              </div>
              <div className="mt-2 pt-2 border-t border-white/10 text-[12px] flex justify-between">
                <span className="text-slate-400">{tx('حالة المطبخ')}</span>
                <span className="font-bold">
                  {tx(view.kitchen === 'preparing' ? 'بيتحضّر' : view.kitchen === 'ready' ? 'جاهز' : view.kitchen === 'served' ? 'اتقدم' : 'جديد')}
                  {view.kitchenAt && view.readyAt ? ` · ${Math.max(0, Math.round((+new Date(view.readyAt) - +new Date(view.kitchenAt)) / 60000))} ${tx('دقيقة')}` : ''}
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-white/10 text-[12px] flex justify-between">
                <span className="text-slate-400">{tx('المدفوع')}</span>
                <span className="font-bold">{money(settlement(view, salePaid(view, kingPay)).paid, cur)}</span>
              </div>
              <div className="text-[12px] flex justify-between">
                <span className="text-slate-400">{tx('الباقي')}</span>
                <span className="font-bold text-coral-300">{money(settlement(view, salePaid(view, kingPay)).remaining, cur)}</span>
              </div>
              {kingPay.filter((t) => t.invoiceId === view.id && t.status !== 'cancelled').length > 0 && (
                <div className="mt-1 text-[11.5px] text-slate-400">
                  {tx('دفعات ملك الدفع')}: {kingPay.filter((t) => t.invoiceId === view.id && t.status !== 'cancelled').map((t) => `${t.methodName} ${money(t.amount, cur)}`).join(' · ')}
                </div>
              )}
              {view.payments.length > 0 && (
                <div className="mt-2 pt-2 border-t border-white/10 text-[12px] space-y-1">
                  <div className="text-slate-400 font-bold">{tx('الدفع')}</div>
                  {view.payments.map((pm, i) => (
                    <div key={i} className="flex justify-between">
                      <span className="text-slate-300">
                        {tx(pm.method === 'cash' ? 'كاش' : pm.method === 'card' ? 'كارت' : pm.method === 'wallet' ? 'محفظة' : pm.method === 'account' ? 'على الحساب' : pm.method === 'gift' ? 'كارت هدية' : 'نقاط')}
                      </span>
                      <span>{money(pm.amount, cur)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {business && (
              <div className="receipt-preview">
                <Receipt
                  sale={view}
                  business={business}
                  extraPayments={kingPay.filter((t) => t.invoiceId === view.id && t.status !== 'cancelled').map((t) => ({ name: tx(t.methodName), amount: t.direction === 'in' ? t.amount : -t.amount }))}
                  paid={settlement(view, salePaid(view, kingPay)).paid}
                  remaining={settlement(view, salePaid(view, kingPay)).remaining}
                />
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}
