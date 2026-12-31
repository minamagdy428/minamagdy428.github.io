'use client'
import { useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { addDays, csvDownload, dateKey, fmtDate, money, uid, waLink } from '@/lib/utils'
import { DEFAULT_LOYALTY, loyaltyOf, pointsEarned, pointsValue } from '@/lib/loyalty'
import type { Coupon, Customer } from '@/lib/types'

export default function MarketingPage() {
  const { tx } = useT()
  const { data, business, rows, insert, update } = useApp()
  const toast = useToast()
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState<'birthdays' | 'coupons' | 'loyalty'>('birthdays')
  const [couponOpen, setCouponOpen] = useState(false)
  const [code, setCode] = useState('')
  const [ctype, setCtype] = useState<'percent' | 'fixed'>('percent')
  const [value, setValue] = useState(10)
  const [minTotal, setMinTotal] = useState(0)
  const [couponCat, setCouponCat] = useState('')
  const [couponFilter, setCouponFilter] = useState<'all' | 'active' | 'expired'>('all')
  const [target, setTarget] = useState<Customer | null>(null)
  const [tpl, setTpl] = useState('offer')
  const [tplCustomer, setTplCustomer] = useState('')

  const customers = rows<Customer>('customers')
  const coupons = rows<Coupon>('coupons')

  const birthdays = useMemo(() => {
    const out: { c: Customer; days: number }[] = []
    customers.forEach((c) => {
      if (!c.birthday) return
      const t = new Date()
      const bd = new Date(`${t.getFullYear()}-${c.birthday.slice(5)}T00:00:00`)
      if (bd < new Date(dateKey())) bd.setFullYear(t.getFullYear() + 1)
      out.push({ c, days: Math.round((+bd - +new Date(dateKey())) / 86400000) })
    })
    return out.sort((a, b) => a.days - b.days)
  }, [customers])

  const TEMPLATES: Record<string, { label: string; text: (name: string) => string }> = {
    offer: {
      label: 'عرض اليوم',
      text: (name) => tx('أهلًا') + ' ' + (name || tx('عميلنا العزيز')) + ' 👋 ' + tx('عندنا عرض النهاردة في') + ' ' + (business?.name || '') + ' ' + tx('— خصم خاص على المنيو. تحب نحجزلك؟')
    },
    winback: {
      label: 'وحشتنا',
      text: (name) => tx('وحشتنا يا') + ' ' + (name || tx('عميلنا العزيز')) + ' 🙌 ' + tx('عندك كوبون ترحيب في') + ' ' + (business?.name || '') + ' ' + tx('صالح') + ' ' + tx('أسبوع. نتشرف بزيارتك.')
    },
    thanks: {
      label: 'شكر بعد الزيارة',
      text: (name) => tx('شكرًا لزيارتك يا') + ' ' + (name || tx('عميلنا العزيز')) + ' ❤️ ' + tx('رأيك يهمنا، ولو عجبتك التجربة قول لأصحابك. مستنيينك تاني في') + ' ' + (business?.name || '') + '.'
    }
  }
  const tplCustomerObj = customers.find((c) => c.id === tplCustomer)
  const tplText = (TEMPLATES[tpl] || TEMPLATES.offer).text(tplCustomerObj?.name || '')
  const tplPhone = (tplCustomerObj?.phone || business?.whatsapp || '').replace(/\D/g, '')

  const thisWeek = birthdays.filter((b) => b.days <= 7)
  const topCustomers = customers.slice().sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 8)

  const sendOffer = (c: Customer) => {
    const c2 = data.coupons.find((x) => x.businessId === business?.id && x.customerId === c.id)
    if (!c2) {
      const newCode = `BD${(c.phone || '0000').slice(-4)}`
      insert('coupons', {
        id: uid('cp'),
        businessId: business!.id,
        code: newCode,
        type: 'percent',
        value: 15,
        minTotal: 0,
        active: true,
        usedCount: 0,
        customerId: c.id,
        expiresAt: dateKey(addDays(new Date(), 14))
      })
      toast.push(tx('تم إنشاء كود') + (newCode) + ' ' + tx('لـ') + (c.name))
    }
    const text = tx('كل سنة وأنت طيب يا') + (c.name) + '! 🎉 ' + tx('بمناسبة عيد ميلادك، عندك خصم') + '15% ' + tx('في') + (business?.name) + ' — ' + tx('كود') + ': BD' + ((c.phone || '0000').slice(-4)) + ' ' + tx('صالح') + '14 ' + tx('يوم') + '.'
    window.open(waLink(c.phone || business?.whatsapp || '', text), '_blank')
  }

  return (
    <div className="space-y-3 max-w-[1200px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('التسويق والولاء')}</h1>
        <p className="text-[12.5px] text-slate-400">{tx('أعياد ميلاد، أكواد خصم، وعملاء مميزين')}</p>
      </div>

      <Card className="card-pad space-y-3">
        <SectionTitle title={tx('قوالب واتساب جاهزة')} hint={tx('اختار قالب وعميل، وابعت بضغطة من غير ما تكتب')} />
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(TEMPLATES).map(([k, v]) => (
            <button key={k} className={`chip ${tpl === k ? 'chip-on' : ''}`} onClick={() => setTpl(k)}>
              {tx(v.label)}
            </button>
          ))}
        </div>
        <select className="input" value={tplCustomer} onChange={(e) => setTplCustomer(e.target.value)}>
          <option value="">{tx('بدون عميل محدد')}</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}{c.phone ? ` — ${c.phone}` : ''}</option>
          ))}
        </select>
        <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 text-[12.5px] leading-6 whitespace-pre-wrap">{tplText}</div>
        <div className="flex flex-wrap gap-1.5">
          <button
            className="btn-dark"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(tplText)
                toast.push(tx('تم نسخ الرسالة ✓'))
              } catch {
                toast.push(tx('مش قادر أنسخ — حدد النص وانسخه يدوي'), 'err')
              }
            }}
          >
            <Icon name="file" size={15} /> {tx('نسخ النص')}
          </button>
          <button
            className="btn-gold"
            onClick={() => {
              if (!tplPhone) return toast.push(tx('مفيش رقم واتساب — اختار عميل عنده رقم أو حدّث رقم النشاط'), 'err')
              window.open(waLink(tplPhone, tplText), '_blank')
            }}
          >
            {tx('فتح واتساب')}
          </button>
        </div>
      </Card>

      <div className="seg max-w-md">
        {[
          { k: 'birthdays', l: 'أعياد الميلاد' },
          { k: 'coupons', l: 'الكوبونات' },
          { k: 'loyalty', l: 'الولاء' }
        ].map((t) => (
          <button key={t.k} className={`seg-btn ${tab === t.k ? 'seg-btn-on' : ''}`} onClick={() => setTab(t.k as never)}>
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'birthdays' && (
        <>
          <Card className="card-pad border-gold-400/30">
            <SectionTitle
              title={(thisWeek.length) + ' ' + tx('عميل عيد ميلادهم خلال') + '7 ' + tx('أيام')}
              hint={tx('ابعتلهم كود خصم على واتساب بضغطة')}
              action={
                thisWeek.length > 0 ? (
                  <button
                    className="btn-dark px-2.5 py-1 text-[11.5px]"
                    onClick={async () => {
                      const text = thisWeek
                        .map((b) => {
                          const cp = coupons.find((c) => c.customerId === b.c.id)
                          const code = cp?.code || `BD${(b.c.phone || '0000').slice(-4)}`
                          return `${b.c.name}${b.c.phone ? ' — ' + b.c.phone : ''} | ${tx('كود')}: ${code}`
                        })
                        .join('\n')
                      try {
                        await navigator.clipboard.writeText(text)
                        toast.push(tx('تم نسخ الرسائل ✓'))
                      } catch {
                        toast.push(tx('مش قادر أنسخ'), 'err')
                      }
                    }}
                  >
                    <Icon name="file" size={13} /> {tx('نسخ الكل')}
                  </button>
                ) : null
              }
            />
            {thisWeek.length === 0 ? (
              <Empty text={tx('مفيش أعياد ميلاد قريبة')} icon="gift" />
            ) : (
              <div className="space-y-1.5">
                {thisWeek.map(({ c, days }) => (
                  <div key={c.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-ink-800/70">
                    <div className="w-9 h-9 rounded-full bg-pink-500/20 text-pink-300 grid place-items-center">
                      <Icon name="gift" size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[13px]">{c.name}</div>
                      <div className="text-[11.5px] text-slate-400">
                        {fmtDate(c.birthday!)} · {days === 0 ? 'النهاردة' : tx('بعد') + (days) + ' ' + tx('يوم')}
                      </div>
                    </div>
                    <button className="btn-soft px-3 py-1.5" onClick={() => sendOffer(c)}>
                      {tx('كود + واتساب')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="p-3 border-b border-white/10 text-[13px] font-bold">{tx('كل أعياد الميلاد')}</div>
            <div className="divide-y divide-white/5">
              {birthdays.slice(0, 20).map(({ c, days }) => (
                <div key={c.id} className="p-2.5 flex items-center justify-between text-[12.5px]">
                  <span className="font-bold">{c.name}</span>
                  <span className="text-slate-400">{fmtDate(c.birthday!)}</span>
                  <span className="text-slate-500">{tx('بعد')} {days} {tx('يوم')}</span>
                </div>
              ))}
              {birthdays.length === 0 && <Empty text={tx('مفيش تواريخ ميلاد مسجلة')} icon="users" />}
            </div>
          </Card>
        </>
      )}

      {tab === 'coupons' && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <button className="btn-gold" onClick={() => setCouponOpen(true)}>
              <Icon name="plus" size={16} /> {tx('كوبون جديد')}
            </button>
            <button
              className="btn-dark"
              onClick={() => {
                if (!coupons.length) return toast.push(tx('مفيش كوبونات'), 'err')
                csvDownload('coupons.csv', [
                  [tx('الكود'), tx('النوع'), tx('القيمة'), tx('حد أدنى'), tx('نشط'), tx('الاستخدام'), tx('ينتهي')],
                  ...coupons.map((c) => [c.code, c.type, c.value, c.minTotal, c.active ? tx('نشط') : tx('موقوف'), c.usedCount, c.expiresAt || ''])
                ])
              }}
            >
              <Icon name="download" size={14} /> CSV
            </button>
            {[
              { k: 'all', l: 'الكل' },
              { k: 'active', l: 'نشط' },
              { k: 'expired', l: 'منتهي' }
            ].map((f) => (
              <button
                key={f.k}
                className={`chip ${couponFilter === f.k ? 'chip-on' : ''}`}
                onClick={() => setCouponFilter(f.k as never)}
              >
                {tx(f.l)}
              </button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {coupons
              .filter((c) => {
                if (couponFilter === 'all') return true
                const expired = !!c.expiresAt && c.expiresAt < dateKey()
                if (couponFilter === 'expired') return expired || !c.active
                return !expired && c.active
              })
              .map((c) => (
              <Card key={c.id} className="card-pad">
                <div className="flex items-center justify-between">
                  <div className="font-black text-[16px] tracking-wide">{c.code}</div>
                  <Badge tone={c.active ? 'mint' : 'slate'}>{tx(c.active ? 'نشط' : 'موقوف')}</Badge>
                </div>
                <div className="text-[12px] text-slate-400 mt-1">
                  {c.type === 'percent' ? tx('خصم') + (c.value) + '%' : tx('خصم') + (money(c.value, cur))}
                  {c.minTotal ? ' · ' + tx('حد أدنى') + (money(c.minTotal, cur)) : ''}
                </div>
                <div className="text-[11.5px] text-slate-500 mt-1">
                  {tx('استُخدم')} {c.usedCount} {tx('مرة')}
                  {(() => {
                    const uses = data.sales.filter((x) => x.businessId === business?.id && (x.couponCode || '').toUpperCase() === c.code.toUpperCase()).length
                    if (!uses) return null
                    return ` · ${tx('في')} ${uses} ${tx('فاتورة')}`
                  })()}
                </div>
                <button className="btn-dark w-full mt-2" onClick={() => update('coupons', c.id, { active: !c.active })}>
                  {tx(c.active ? 'إيقاف' : 'تفعيل')}
                </button>
              </Card>
            ))}
            {coupons.length === 0 && (
              <Card className="card-pad">
                <Empty
                  text={tx('مفيش كوبونات')}
                  icon="tag"
                  action={<button className="btn-gold" onClick={() => setCouponOpen(true)}><Icon name="plus" size={16} /> {tx('كوبون')}</button>}
                />
              </Card>
            )}
          </div>
        </>
      )}

      {tab === 'loyalty' && (
        <Card className="card-pad border-gold-400/30 space-y-2">
          <SectionTitle
            title={tx('إعدادات الولاء')}
            hint={tx('قيمة النقطة والكسب والسقف — من غيرها النقاط مالهاش معنى')}
          />
          {(() => {
            const loy = loyaltyOf(business)
            const setLoy = (patch: Record<string, number>) =>
              update('businesses', business!.id, { loyalty: { ...DEFAULT_LOYALTY, ...loy, ...patch } } as never)
            return (
              <div className="grid sm:grid-cols-2 gap-2">
                <Field label={tx('كل كام من العملة = 1 نقطة')} hint={tx('مثال: 10 يعني كل 10 جنيه = نقطة')}>
                  <input
                    className="input tabular-nums"
                    dir="ltr"
                    inputMode="decimal"
                    value={loy.earnRate > 0 ? Math.round((1 / loy.earnRate) * 100) / 100 : 0}
                    onChange={(e) => {
                      const per = Number(e.target.value)
                      setLoy({ earnRate: per > 0 ? 1 / per : 0 })
                    }}
                  />
                </Field>
                <Field label={tx('قيمة النقطة (بالعملة)')} hint={tx('كام جنيه تساوي النقطة الواحدة لما تتصرف')}>
                  <input
                    className="input tabular-nums"
                    dir="ltr"
                    inputMode="decimal"
                    value={loy.pointValue}
                    onChange={(e) => setLoy({ pointValue: Number(e.target.value) || 0 })}
                  />
                </Field>
                <Field label={tx('أقصى نسبة من الفاتورة تتغطى بالنقاط')} hint={tx('من 0 لـ100 — الباقي لازم يتدفع كاش/كارت')}>
                  <input
                    className="input tabular-nums"
                    dir="ltr"
                    inputMode="decimal"
                    value={loy.maxRedeemPercent}
                    onChange={(e) => setLoy({ maxRedeemPercent: Math.min(100, Number(e.target.value) || 0) })}
                  />
                </Field>
                <Field label={tx('أقل عدد نقاط يتصرف')} hint={tx('0 = مفيش حد أدنى')}>
                  <input
                    className="input tabular-nums"
                    dir="ltr"
                    inputMode="decimal"
                    value={loy.minRedeemPoints}
                    onChange={(e) => setLoy({ minRedeemPoints: Number(e.target.value) || 0 })}
                  />
                </Field>
              </div>
            )
          })()}
          <div className="text-[11.5px] text-slate-400">
            {tx('مثال')}: {tx('فاتورة')} {money(100, cur)} → {pointsEarned(100, loyaltyOf(business))} {tx('نقطة')} ={' '}
            {money(pointsValue(pointsEarned(100, loyaltyOf(business)), loyaltyOf(business)), cur)}
          </div>
        </Card>
      )}

      {tab === 'loyalty' && (
        <Card>
          <div className="p-3 border-b border-white/10 text-[13px] font-bold">{tx('أفضل العملاء')}</div>
          <div className="divide-y divide-white/5">
            {topCustomers.map((c, i) => (
              <div key={c.id} className="p-2.5 flex items-center gap-3 text-[12.5px]">
                <span className="w-5 text-slate-500">{i + 1}</span>
                <span className="font-bold flex-1">{c.name}</span>
                <span className="text-slate-400">{c.visits} {tx('زيارة')}</span>
                <span className="font-bold text-gold-200">{money(c.totalSpent, cur)}</span>
                <button className="btn-dark px-2 py-1" onClick={() => setTarget(c)}>
                  {tx('رسالة')}
                </button>
              </div>
            ))}
            {topCustomers.length === 0 && <Empty text={tx('مفيش عملاء')} icon="users" />}
          </div>
        </Card>
      )}

      <Modal
        open={couponOpen}
        onClose={() => setCouponOpen(false)}
        title={tx('كوبون جديد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setCouponOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold"
              onClick={() => {
                if (!code.trim() || !business) return toast.push(tx('اكتب الكود'), 'err')
                if (!/^[A-Za-z0-9_-]{3,20}$/.test(code.trim())) return toast.push(tx('الكود 3–20 حرف إنجليزي أو رقم من غير مسافات'), 'err')
                if (data.coupons.some((c) => c.code.toUpperCase() === code.trim().toUpperCase())) return toast.push(tx('الكود ده موجود بالفعل'), 'err')
                if (ctype === 'percent' && (value <= 0 || value > 100)) return toast.push(tx('النسبة لازم تكون بين 1 و100'), 'err')
                if (ctype === 'fixed' && value <= 0) return toast.push(tx('اكتب مبلغ صحيح'), 'err')
                insert('coupons', {
                  id: uid('cp'),
                  businessId: business.id,
                  code: code.toUpperCase(),
                  type: ctype,
                  value,
                  minTotal,
                  active: true,
                  usedCount: 0,
                  categoryId: couponCat || undefined
                })
                setCouponOpen(false)
                setCode('')
                toast.push(tx('تم إنشاء الكوبون'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={tx('الكود')}>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="KING20" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={tx('النوع')}>
              <select className="input" value={ctype} onChange={(e) => setCtype(e.target.value as never)}>
                <option value="percent">{tx('نسبة %')}</option>
                <option value="fixed">{tx('مبلغ ثابت')}</option>
              </select>
            </Field>
            <Field label={tx('القيمة')}>
              <input className="input" type="number" dir="ltr" value={value} onChange={(e) => setValue(Number(e.target.value))} />
            </Field>
            <Field label={tx('حد أدنى')}>
              <input className="input" type="number" dir="ltr" value={minTotal} onChange={(e) => setMinTotal(Number(e.target.value))} />
            </Field>
          </div>
          <Field label={tx('مخصص لتصنيف (اختياري)')} hint={tx('لو اخترت تصنيف، الكوبون يشتغل بس لو الطلب فيه صنف منه')}>
            <select className="input" value={couponCat} onChange={(e) => setCouponCat(e.target.value)}>
              <option value="">{tx('كل الأصناف')}</option>
              {rows('categories').map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
        </div>
      </Modal>

      <Modal open={!!target} onClose={() => setTarget(null)} title={tx('رسالة لـ') + (target?.name || '')}>
        {target && (
          <div className="space-y-3">
            <p className="text-[12.5px] text-slate-300">
              {tx('رسالة ولاء: «شكراً لزيارتك')} {target.visits} {tx('مرة يا')} {target.name}! عندك {target.points} {tx('نقطة — استبدلها في زيارتك الجاية.»')}
            </p>
            <button
              className="btn-gold w-full"
              onClick={() => {
                window.open(waLink(target.phone || '', tx('شكراً لزيارتك') + (target.visits) + ' ' + tx('مرة يا') + (target.name) + '! ' + tx('عندك') + (target.points) + ' ' + tx('نقطة في') + (business?.name) + ' — ' + tx('استبدلها في زيارتك الجاية') + '.'), '_blank')
                setTarget(null)
              }}
            >
              {tx('فتح واتساب')}
            </button>
          </div>
        )}
      </Modal>
    </div>
  )
}
