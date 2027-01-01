'use client'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Field, Modal, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { money } from '@/lib/utils'
import { fetchOnlineOrders, fetchPublicSite, fetchSitePublished, markOrderTaken, setOrderPayment, setSitePublished } from '@/lib/public-site'
import { getSession } from '@/lib/sync'
import { useEffect, useRef, useState } from 'react'
import { NoAccess } from '@/components/NoAccess'

// طلب اتحوّل فاتورة على الجهاز ده مايتحوّلش تاني حتى لو علامة السحابة فشلت:
// الطلب كان بيرجع في القائمة ويتعمل له فاتورة تانية
const CONVERTED_KEY = 'mkp-online-converted'
const loadConverted = (): string[] => {
  try {
    const raw = localStorage.getItem(CONVERTED_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}
const rememberConverted = (id: string) => {
  try {
    const next = Array.from(new Set([id, ...loadConverted()])).slice(0, 300)
    localStorage.setItem(CONVERTED_KEY, JSON.stringify(next))
  } catch {
    /* private mode: the in-memory guard still holds */
  }
}

export default function OnlinePage() {
  const { tx } = useT()
  const { business, branch, data, update, can, myBranchIds, onlineToSale, cloud, forceUpload } = useApp()
  const toast = useToast()
  const accountNumber = business?.accountNumber || ''
  // hooks must run before the early return
  const [cloudOrders, setCloudOrders] = useState<{ id: string; payload: Record<string, unknown>; created_at: string }[]>([])
  // دبل كليك على «حوّل لفاتورة» كان بيعمل فاتورتين
  const converting = useRef<Set<string>>(new Set())
  const [hasCloudSession, setHasCloudSession] = useState<boolean | null>(null)
  // نافذة التحصيل: رقم العملية والمبلغ — مش prompt بتاع المتصفح
  const [collect, setCollect] = useState<{ orderId: string; number: string; amount: string; ref: string; err: string } | null>(null)
  // the re-upload button keeps its own status on the page: a toast disappears in
  // three seconds, and a slow upload looked like nothing happened at all
  const [upload, setUpload] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; msg: string; at?: string }>({
    state: 'idle',
    msg: ''
  })
  useEffect(() => {
    if (!accountNumber) return
    let alive = true
    setHasCloudSession(!!getSession())
    // the site can be live even when the local flag was never flipped: the public
    // page reads the cloud business row, so ask the cloud what a visitor gets
    fetchPublicSite(accountNumber)
      .then((res) => {
        if (!alive || !business || !res.business) return
        const live = (res.business.site?.published ?? true) !== false
        if (live && !(business.site?.published || false)) {
          update('businesses', business.id, { site: { ...(business.site || { delivery: true, pickup: true, deliveryFee: 0, minOrder: 0, showHours: true }), published: true } } as never)
        }
      })
      .catch(() => undefined)
    fetchSitePublished(accountNumber)
      .then((published) => {
        if (alive && published !== null && business && (business.site?.published || false) !== published) {
          update('businesses', business.id, { site: { ...(business.site || { delivery: true, pickup: true, deliveryFee: 0, minOrder: 0, showHours: true }), published } } as never)
        }
      })
      .catch(() => undefined)
    fetchOnlineOrders(accountNumber)
      .then((rows) => alive && setCloudOrders(rows.filter((r) => !loadConverted().includes(r.id))))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [accountNumber, business?.id])
  if (!business) return null
  const site = business.site || { delivery: true, pickup: true, deliveryFee: 0, minOrder: 0, showHours: true, published: false }
  const pm = business.paymob || { enabled: false }
  const setPm = (patch: Partial<NonNullable<typeof business.paymob>>) =>
    update('businesses', business.id, { paymob: { ...pm, ...patch } } as never)
  const set = (patch: Partial<NonNullable<typeof business.site>>) => update('businesses', business.id, { site: { ...site, ...patch } })
  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/site?b=${business.accountNumber}`
      : `/site?b=${business.accountNumber}`
  // الأونلاين بيتبع نفس قاعدة الفرع: اللي برّه النطاق مايظهرش
  const onlineOrders = data.sales.filter(
    (s) => s.businessId === business.id && s.source === 'online' && (myBranchIds === 'all' || !s.branchId || myBranchIds.includes(s.branchId))
  )

  // الشاشة دي مش من صلاحيات المستخدم: الناف بار بيخفيها، والحارس ده بيمنع الوصول بالرابط
  if (!can('products', branch?.id)) {
    return <NoAccess what={'ملك الأونلاين محتاج صلاحية «المنتجات والخدمات».'} />
  }
  return (
    <div className="space-y-3 max-w-[1100px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('ملك الأونلاين')}</h1>
        <p className="text-[12.5px] text-slate-400">
          {tx('موقع كامل لبيزنسك + الطلبات الأونلاين + منيو QR.')} · /menu?b={business.accountNumber}
        </p>
      </div>

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('موقعك الأونلاين')}
          hint={tx('صفحة عامة للعملاء: المنيو والسلة والطلب — توصيل أو استلام')}
          action={<Badge tone={site.published ? 'mint' : 'gold'}>{site.published ? tx('منشور') : tx('مش منشور')}</Badge>}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={site.published ? 'btn-dark' : 'btn-gold'}
            onClick={async () => {
              const next = !site.published
              set({ published: next })
              try {
                await setSitePublished(business.accountNumber, next)
                toast.push(next ? tx('الموقع بقى منشور ✓') : tx('تم إيقاف نشر الموقع'))
              } catch {
                toast.push(tx('اتحفظ محلياً — المزامنة مش مفعّلة عشان ينشر على النت'), 'err')
              }
            }}
          >
            <Icon name="eye" size={15} /> {site.published ? tx('إيقاف النشر') : tx('نشر الموقع')}
          </button>
          <a href={url} target="_blank" rel="noreferrer" className="btn-dark">
            <Icon name="chevron" size={15} /> {tx('افتح الموقع')}
          </a>
          <button
            className="btn-dark"
            title={tx('لو الأصناف مش ظاهرة على الموقع، ارفعها للسحابة تاني')}
            disabled={upload.state === 'busy'}
            onClick={async () => {
              const items = data.products.filter((p) => p.businessId === business.id).length
              setUpload({ state: 'busy', msg: tx('جاري رفع المنيو للسحابة…') + ' (' + items + ' ' + tx('صنف') + ')' })
              try {
                const r = await Promise.race([
                  forceUpload(),
                  new Promise<{ ok: boolean; error?: string }>((resolve) =>
                    setTimeout(() => resolve({ ok: false, error: tx('الرفع خد وقت أطول من المتوقع — جرّب تاني') }), 30000)
                  )
                ])
                setUpload({
                  state: r.ok ? 'ok' : 'err',
                  msg: r.ok
                    ? tx('اترفع المنيو للسحابة ✓') + ' — ' + items + ' ' + tx('صنف')
                    : tx('الرفع فشل') + ': ' + (r.error || tx('جرّب تاني')),
                  at: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
                })
              } catch (e) {
                setUpload({ state: 'err', msg: tx('الرفع فشل') + ': ' + String((e as Error)?.message || e), at: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) })
              }
            }}
          >
            <Icon name="refresh" size={15} /> {tx(upload.state === 'busy' ? 'بيرفع…' : 'إعادة رفع المنيو')}
          </button>
          <span className="text-[11.5px] text-slate-500" dir="ltr">{url}</span>
        </div>
        {upload.state !== 'idle' ? (
          <div
            className={`rounded-xl px-3 py-2 text-[12px] font-bold border ${
              upload.state === 'busy'
                ? 'bg-white/5 border-white/15 text-slate-200'
                : upload.state === 'ok'
                  ? 'bg-mint/10 border-mint/30 text-mint'
                  : 'bg-coral/10 border-coral/30 text-coral'
            }`}
          >
            {upload.state === 'busy' ? '⏳ ' : upload.state === 'ok' ? '✓ ' : '⚠ '}
            {upload.msg}
            {upload.at ? <span className="text-[11px] font-normal text-slate-400"> · {upload.at}</span> : null}
            {upload.state === 'err' ? (
              <button className="btn-dark px-2 py-0.5 text-[11px] ms-2" onClick={() => setUpload({ state: 'idle', msg: '' })}>
                {tx('مسح')}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="rounded-xl bg-sky-400/10 border border-sky-400/25 px-3 py-2 text-[11.5px] text-sky-200">
          {tx('أي تعديل هنا بيترفع للسحابة أول، وبيظهر على الموقع للعملاء خلال دقيقة تقريبًا — مش لازم تعمل حاجة تانية.')}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={tx('العنوان الرئيسي')} hint={tx('سطر تحت اسم النشاط')}>
            <input className="input" value={site.headline || ''} onChange={(e) => set({ headline: e.target.value })} placeholder={tx('أطلب أونلاين — توصيل أو استلام')} />
          </Field>
          <Field label={tx('صورة الغلاف')} hint={tx('لينك صورة أو ارفع من جهازك')}>
            <div className="flex gap-2">
              <input className="input flex-1" dir="ltr" value={site.hero || ''} onChange={(e) => set({ hero: e.target.value })} placeholder="https://" />
              <label className="btn-dark cursor-pointer whitespace-nowrap">
                <Icon name="file" size={14} /> {tx('رفع')}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const r = new FileReader()
                    r.onload = () => set({ hero: String(r.result) })
                    r.readAsDataURL(f)
                  }}
                />
              </label>
            </div>
          </Field>
          <div className="sm:col-span-2">
            <Field label={tx('نبذة عن النشاط')}>
              <textarea className="input" rows={2} value={site.about || ''} onChange={(e) => set({ about: e.target.value })} placeholder={tx('كلمتين عن المكان والأكل')} />
            </Field>
          </div>
        </div>
        <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-white/10">
          <Field label={tx('التوصيل')}>
            <select className="input" value={site.delivery ? 'yes' : 'no'} onChange={(e) => set({ delivery: e.target.value === 'yes' })}>
              <option value="yes">{tx('متاح')}</option>
              <option value="no">{tx('مقفول')}</option>
            </select>
          </Field>
          <Field label={tx('الاستلام من الفرع')}>
            <select className="input" value={site.pickup ? 'yes' : 'no'} onChange={(e) => set({ pickup: e.target.value === 'yes' })}>
              <option value="yes">{tx('متاح')}</option>
              <option value="no">{tx('مقفول')}</option>
            </select>
          </Field>
          <Field label={tx('رسوم التوصيل')}>
            <input className="input" type="number" dir="ltr" value={site.deliveryFee} onChange={(e) => set({ deliveryFee: Number(e.target.value) || 0 })} />
          </Field>
          <Field label={tx('أقل قيمة للطلب')} hint={tx('0 = بدون حد')}>
            <input className="input" type="number" dir="ltr" value={site.minOrder} onChange={(e) => set({ minOrder: Number(e.target.value) || 0 })} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-slate-300">
          <input type="checkbox" className="accent-gold-400" checked={!!site.showHours} onChange={(e) => set({ showHours: e.target.checked })} />
          {tx('اعرض مواعيد النهاردة على الموقع')}
        </label>
        <div className="rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-bold">{tx('استقبال طلبات أونلاين')}</span>
            <button
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-bold ${business.onlineOrdering ? 'bg-mint/15 text-mint' : 'bg-coral/15 text-coral'}`}
              onClick={() => {
                const next = !business.onlineOrdering
                update('businesses', business.id, { onlineOrdering: next })
                toast.push(next ? tx('استقبال الطلبات: مفتوح') : tx('استقبال الطلبات: مقفول'), next ? 'ok' : 'err')
              }}
            >
              {business.onlineOrdering ? tx('مفتوح') : tx('مقفول')}
            </button>
            <span className="text-[11px] text-slate-500">{tx('القفل ده بيوقف الطلب من الموقع والمنيو، والأصناف تفضل معروضة.')}</span>
          </div>
          <div className="text-[11.5px] text-slate-400">
            {tx('الطلبات الأونلاين بتيجي في الطلبات المعلّقة عند الكاشير، وبتتحوّل فاتورة بضغطة.')}
          </div>
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('الدفع الأونلاين — Paymob')}
          hint={tx('العميل يدفع بالبطاقة أو المحفظة من الموقع، والطلب يفضل «مش محصّل» لحد ما الدفع يتأكد')}
          action={<Badge tone={pm.enabled ? 'mint' : 'gold'}>{pm.enabled ? tx('مفعّل') : tx('مقفول الدفع')}</Badge>}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={`chip ${pm.enabled ? 'chip-on' : ''}`}
            onClick={() => {
              setPm({ enabled: !pm.enabled })
              toast.push(!pm.enabled ? tx('الدفع الأونلاين اتفعّل') : tx('الدفع الأونلاين اتقفل'))
            }}
          >
            {tx(pm.enabled ? 'الدفع الأونلاين مفعّل' : 'فعّل الدفع الأونلاين')}
          </button>
          <span className="text-[11.5px] text-slate-500">
            {tx('اللينكات من لوحة Paymob بتاعتك: Payment Links ← انسخ لينك البطاقة ولينك المحفظة.')}
          </span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={tx('لينك دفع البطاقة')} hint={tx('من لوحة Paymob — Payment Links')}>
            <input className="input" dir="ltr" placeholder="https://accept.paymob.com/..." value={pm.cardLink || ''} onChange={(e) => setPm({ cardLink: e.target.value.trim() })} />
          </Field>
          <Field label={tx('لينك دفع المحفظة')} hint={tx('فودافون كاش وغيرها — اختياري')}>
            <input className="input" dir="ltr" placeholder="https://accept.paymob.com/..." value={pm.walletLink || ''} onChange={(e) => setPm({ walletLink: e.target.value.trim() })} />
          </Field>
          <Field label={tx('كود التكامل (Integration ID)')} hint={tx('اختياري — للتوثيق وربط التأكيد التلقائي بعدين')}>
            <input className="input" dir="ltr" value={pm.integrationId || ''} onChange={(e) => setPm({ integrationId: e.target.value.trim() })} />
          </Field>
          <Field label={tx('رسالة للعميل على صفحة الدفع')} hint={tx('اختياري')}>
            <input className="input" value={pm.note || ''} onChange={(e) => setPm({ note: e.target.value })} placeholder={tx('مثال: لو الدفع مش راضي يعدي، كلّمنا')} />
          </Field>
        </div>
        <div className="rounded-xl bg-gold-400/10 border border-gold-400/25 px-3 py-2 text-[11.5px] text-gold-200 leading-relaxed">
          {tx('مفيش مفتاح سري بيتحفظ على الجهاز. الطلب بيتسجل «مش محصّل»، وانت بتأكد التحصيل من رقم العملية اللي في لوحة Paymob. التأكيد التلقائي (webhook) محتاج سيرفر بيستقبل إشعار Paymob — لما يبقى متاح، الحالة هتتغير لوحدها.')}
        </div>
      </Card>

      <Card className="card-pad space-y-2">
        <SectionTitle title={tx('الطلبات الأونلاين')} hint={tx('آخر الطلبات الجاية من الموقع')} action={<Badge tone="gold">{String(cloudOrders.length)}</Badge>} />
        {cloudOrders.length > 0 && (
          <div className="space-y-1.5 mb-2">
            <div className="text-[11.5px] text-slate-500">{tx('طلبات جديدة من الموقع (لسه ما اتحولتش لفواتير):')}</div>
            {cloudOrders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[12.5px]">
                <b>#{String(o.payload.number || '')}</b>
                <span className="truncate flex-1">{String(o.payload.customerName || '')} · {String(o.payload.note || '')}</span>
                <span className="text-gold-200 font-bold">{money(Number(o.payload.total) || 0, business.currency)}</span>
                {(() => {
                  const pay = o.payload.payment as { method?: string; status?: string; ref?: string } | undefined
                  if (!pay?.method) return <Badge tone="gold">{tx('كاش عند الاستلام')}</Badge>
                  if (pay.status === 'paid')
                    return (
                      <Badge tone="mint">
                        {tx('محصّل')} · {tx(pay.method === 'wallet' ? 'محفظة' : 'بطاقة')}
                        {pay.ref ? ` · ${pay.ref}` : ''}
                      </Badge>
                    )
                  return (
                    <>
                      <Badge tone="coral">{tx('مش محصّل')} · {tx(pay.method === 'wallet' ? 'محفظة' : 'بطاقة')}</Badge>
                      <button
                        className="btn-dark px-2 py-1 text-[11.5px]"
                        onClick={() =>
                          setCollect({
                            orderId: o.id,
                            number: String(o.payload.number || ''),
                            amount: String(Number(o.payload.total) || 0),
                            ref: '',
                            err: ''
                          })
                        }
                      >
                        {tx('تم التحصيل')}
                      </button>
                    </>
                  )
                })()}
                <button
                  className="btn-gold px-2 py-1 text-[11.5px]"
                  onClick={async () => {
                    if (converting.current.has(o.id) || loadConverted().includes(o.id)) return
                    converting.current.add(o.id)
                    const pl = o.payload as Record<string, unknown>
                    const sale = onlineToSale({
                      customerName: String(pl.customerName || ''),
                      note: String(pl.note || ''),
                      phone: String(pl.phone || ''),
                      address: String(pl.address || ''),
                      lines: (pl.lines || []) as { productId: string; name: string; price: number; qty: number }[],
                      mode: String(pl.mode || ''),
                      total: Number(pl.total) || 0,
                      payment: pl.payment as never
                    })
                    if (!sale) {
                      converting.current.delete(o.id)
                      return toast.push(tx('الطلب ناقص أصناف أو قيمته صفر — مش هينفع يتحوّل فاتورة'), 'err')
                    }
                    let flagged = true
                    try {
                      await markOrderTaken(o.id)
                    } catch {
                      flagged = false
                    }
                    // الجهاز بيفتكر الطلب ده اتحوّل، فمافيش فاتورة تانية لنفس الطلب
                    rememberConverted(o.id)
                    setCloudOrders((rows) => rows.filter((r) => r.id !== o.id))
                    converting.current.delete(o.id)
                    toast.push(
                      flagged
                        ? tx('اتحول لفاتورة') + ' #' + sale.number
                        : tx('اتحول لفاتورة') + ' #' + sale.number + ' · ' + tx('علامة السحابة لسه ما وصلتش — الطلب مش هيتحوّل تاني من الجهاز ده'),
                      flagged ? 'ok' : 'err'
                    )
                  }}
                >
                  {tx('حوّل لفاتورة')}
                </button>
              </div>
            ))}
          </div>
        )}
        {cloud.status === 'error' && /join|code/i.test(cloud.error || '') && (
          <div className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-[12px] text-coral mb-2">
            {tx('المزامنة مربوطة بحساب تاني على نفس الرقم — الطلبات مش هتوصلك لحد ما تكتب كود الربط من الإعدادات ← البيانات والمزامنة.')}
            <a href="/settings?tab=data" className="link ms-1 font-bold">
              {tx('افتح الإعدادات')}
            </a>
          </div>
        )}
        {cloud.status === 'error' && !/join|code/i.test(cloud.error || '') && (
          <div className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-[12px] text-coral mb-2">
            {tx('الرفع فشل — الطلبات الجديدة مش هتظهر هنا لحد ما يرجع.')} <bdi dir="ltr">{cloud.error}</bdi>
          </div>
        )}
        {hasCloudSession === false && (
          <div className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-[12px] text-coral mb-2">
            {tx('مش مسجّل دخول للسحابة — طلبات الموقع بتوصل للسحابة بس مش بتظهر هنا. سجّل الدخول من: الإعدادات ← البيانات والمزامنة.')}
            <a href="/settings?tab=data" className="link ms-1 font-bold">
              {tx('افتح الإعدادات')}
            </a>
          </div>
        )}
        {onlineOrders.length === 0 && cloudOrders.length === 0 ? (
          <div className="text-[12.5px] text-slate-500 py-4 text-center">
            {hasCloudSession === false ? tx('مش قادر أقرأ الطلبات من غير تسجيل دخول') : tx('مفيش طلبات أونلاين لسه')}
          </div>
        ) : (
          <div className="space-y-1.5">
            {onlineOrders.slice(0, 8).map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded-xl bg-ink-800/60 px-3 py-2 text-[12.5px]">
                <b>#{s.number}</b>
                <span className="truncate flex-1">{s.customerName} · {s.note}</span>
                <span className="text-gold-200 font-bold">{money(s.total, business.currency)}</span>
                <Badge tone={s.status === 'held' ? 'gold' : 'mint'}>{s.status === 'held' ? tx('معلّق') : tx('متحوّل فاتورة')}</Badge>
              </div>
            ))}
          </div>
        )}
        <Link href="/orders?src=online" className="text-[12px] link inline-flex items-center gap-1">
          <Icon name="file" size={13} /> {tx('كل طلبات الأونلاين')}
        </Link>
      </Card>

      <Modal
        open={!!collect}
        onClose={() => setCollect(null)}
        title={collect ? `${tx('تحصيل طلب')} #${collect.number}` : ''}
        footer={
          <>
            <button className="btn-dark" onClick={() => setCollect(null)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!collect) return
                const amount = Math.round((Number(collect.amount) || 0) * 100) / 100
                if (amount <= 0) return setCollect({ ...collect, err: tx('اكتب مبلغ أكبر من صفر') })
                if (!/^[A-Za-z0-9._-]{4,}$/.test(collect.ref.trim()))
                  return setCollect({ ...collect, err: tx('رقم العملية لازم 4 حروف/أرقام على الأقل') })
                const row = cloudOrders.find((r) => r.id === collect.orderId)
                const orderTotal = Math.round((Number(row?.payload.total) || 0) * 100) / 100
                if (orderTotal > 0 && amount > orderTotal + 0.01)
                  return setCollect({ ...collect, err: tx('المبلغ أكبر من قيمة الطلب — راجع المبلغ') })
                const pay = (row?.payload.payment || { method: 'card' }) as Record<string, unknown>
                const next = {
                  ...(row?.payload || {}),
                  payment: { ...pay, status: 'paid', amount, ref: collect.ref.trim(), paidAt: new Date().toISOString() }
                }
                const id = collect.orderId
                setCollect(null)
                setCloudOrders((rows) => rows.map((r) => (r.id === id ? { ...r, payload: next } : r)))
                try {
                  await setOrderPayment(id, next)
                  toast.push(tx('الطلب بقى محصّل ✓'))
                } catch {
                  toast.push(tx('اتحفظ على الجهاز — التحصيل مش متسجل على السحابة'), 'err')
                }
              }}
            >
              {tx('تأكيد التحصيل')}
            </button>
          </>
        }
      >
        {collect ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-gold-400/10 border border-gold-400/25 px-3 py-2 text-[12.5px] text-gold-200">
              {tx('اكتب رقم العملية من لوحة Paymob عشان الفاتورة تبقى مربوطة بدفع حقيقي.')}
            </div>
            <Field label={tx('المبلغ المحصّل')}>
              <input
                className="input"
                dir="ltr"
                inputMode="decimal"
                value={collect.amount}
                onChange={(e) => setCollect({ ...collect, amount: e.target.value.replace(/[^0-9.-]/g, '') })}
              />
            </Field>
            <Field label={tx('رقم العملية (Transaction ID)')} hint={tx('من لوحة Paymob — أو رقم إيصال المحفظة')}>
              <input
                className="input"
                dir="ltr"
                value={collect.ref}
                onChange={(e) => setCollect({ ...collect, ref: e.target.value })}
                placeholder="TX-9911"
              />
            </Field>
            {collect.err ? <div className="text-[12px] text-coral">{collect.err}</div> : null}
          </div>
        ) : null}
      </Modal>

      <div className="grid sm:grid-cols-2 gap-2">
        <Card className="card-pad">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[13px]">{tx('منيو QR')}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md ms-auto bg-mint/15 text-mint">{tx('جاهز')}</span>
          </div>
          <div className="text-[11.5px] text-slate-400 mt-1">{tx('كود لكل طاولة وفرع يفتح المنيو على موبايل العميل')}</div>
          <Link href="/qr" className="text-[11.5px] link mt-1 inline-flex items-center gap-1">
            <Icon name="qr" size={13} /> {tx('افتح')}
          </Link>
        </Card>
        <Card className="card-pad">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[13px]">{tx('صفحة الحجز الأونلاين')}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md ms-auto bg-mint/15 text-mint">{tx('جاهز')}</span>
          </div>
          <div className="text-[11.5px] text-slate-400 mt-1">{tx('عميل يحجز ميعاد من لينك بدون تدخل من الموظفين')}</div>
        </Card>
      </div>
    </div>
  )
}
