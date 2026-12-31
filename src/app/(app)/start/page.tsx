'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Card, Field, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { Logo } from '@/components/Logo'
import { useT } from '@/i18n/useT'
import { LOCALES } from '@/i18n'
import { CURRENCIES, currencyName } from '@/lib/currencies'
import { WEEK_DAYS, defaultWeekHours } from '@/lib/booking'
import { money, uid } from '@/lib/utils'
import type { Business, Branch } from '@/lib/types'

/**
 * First-run wizard: the five things a brand-new account needs before it can
 * sell. Every step can be skipped, the progress bar shows where you are, and
 * the whole thing disappears once it is finished (or the account already has
 * data — see the guard in the app layout).
 */
export default function StartPage() {
  const { tx, locale } = useT()
  const { ready, user, business, branch, branches, data, update, insert, openShift } = useApp()
  const router = useRouter()
  const toast = useToast()

  const [step, setStep] = useState(0)
  const [bizForm, setBizForm] = useState({ name: '', currency: 'EGP', locale: 'ar', logo: '' })
  const [brForm, setBrForm] = useState({ name: 'الفرع الرئيسي', address: '', phone: '', open: '10:00', close: '23:00' })
  const [closedDays, setClosedDays] = useState<number[]>([])
  const [tax, setTax] = useState<{ mode: 'none' | 'inclusive' | 'exclusive'; rate: string }>({ mode: 'none', rate: '14' })
  const [prod, setProd] = useState({ name: '', price: '', type: 'product' as 'product' | 'service' })
  const [cash, setCash] = useState('0')

  // the wizard is for a first run only: a business that finished it, skipped it,
  // or is still waiting for activation never sees it again
  useEffect(() => {
    if (!ready || !business) return
    if (business.onboardingDone || business.onboardingSkipped) router.replace('/dashboard')
  }, [ready, business?.id, business?.onboardingDone, business?.onboardingSkipped, business?.approval, router])

  useEffect(() => {
    if (!business) return
    setBizForm({
      name: business.name || '',
      currency: business.currency || 'EGP',
      locale: business.defaultLocale || locale || 'ar',
      logo: business.logo || ''
    })
    setTax({ mode: business.taxMode || 'none', rate: String(business.taxRate ?? 14) })
    if (branch) {
      const h = branch.hours?.['0']
      setBrForm({
        name: branch.name || 'الفرع الرئيسي',
        address: branch.address || '',
        phone: branch.phone || '',
        open: h?.open || '10:00',
        close: h?.close || '23:00'
      })
      const closed = WEEK_DAYS.map((_, i) => i).filter((i) => branch.hours?.[String(i)]?.closed)
      setClosedDays(closed)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id])

  const steps = useMemo(
    () => [
      { key: 'business', title: 'بيانات النشاط', hint: 'الاسم واللغة والعملة — بيتغيروا بعدين من الإعدادات' },
      { key: 'branch', title: 'الفرع', hint: 'العنوان ومواعيد العمل' },
      { key: 'tax', title: 'الضريبة', hint: 'طريقة الضريبة ونسبتها' },
      { key: 'product', title: 'أول صنف', hint: 'منتج أو خدمة تبدأ تبيع بيها' },
      { key: 'shift', title: 'أول وردية', hint: 'عشان المبيعات تتسجل في تقفيل الصندوق' }
    ],
    []
  )

  const finish = () => {
    if (business) update('businesses', business.id, { onboardingDone: true } as never)
    toast.push(tx('تمام — الحساب جاهز للشغل ✓'))
    router.replace('/dashboard')
  }

  const skipAll = () => {
    if (business) update('businesses', business.id, { onboardingSkipped: true } as never)
    router.replace('/dashboard')
  }

  const saveBusiness = () => {
    if (!business) return
    if (!bizForm.name.trim()) return toast.push(tx('اسم النشاط مطلوب'), 'err')
    update('businesses', business.id, {
      name: bizForm.name.trim(),
      currency: bizForm.currency,
      defaultLocale: bizForm.locale,
      logo: bizForm.logo || business.logo
    } as never)
    toast.push(tx('اتحفظ ✓'))
    setStep(1)
  }

  const saveBranch = () => {
    if (!branch) return
    const hours = defaultWeekHours()
    WEEK_DAYS.forEach((_, i) => {
      hours[String(i)] = { open: brForm.open, close: brForm.close, closed: closedDays.includes(i) }
    })
    update('branches', branch.id, {
      name: brForm.name.trim() || branch.name,
      address: brForm.address,
      phone: brForm.phone,
      hours
    } as never)
    toast.push(tx('اتحفظ ✓'))
    setStep(2)
  }

  const saveTax = () => {
    if (!business) return
    const rate = tax.mode === 'none' ? 0 : Number(tax.rate) || 0
    update('businesses', business.id, { taxMode: tax.mode, taxRate: rate, taxInclusive: tax.mode === 'inclusive' } as never)
    toast.push(tx('اتحفظ ✓'))
    setStep(3)
  }

  const saveProduct = () => {
    if (!business) return
    if (!prod.name.trim()) return toast.push(tx('اسم الصنف مطلوب'), 'err')
    insert('products', {
      id: uid('pr'),
      businessId: business.id,
      name: prod.name.trim(),
      price: Number(prod.price) || 0,
      cost: 0,
      stock: prod.type === 'product' ? 0 : 0,
      minQty: 0,
      type: prod.type,
      active: true,
      categoryId: '',
      createdAt: new Date().toISOString()
    } as never)
    toast.push(tx('اتحفظ ✓'))
    setStep(4)
  }

  const doShift = () => {
    openShift(Number(cash) || 0)
    finish()
  }

  const skipStep = () => {
    if (step === 4) return finish()
    setStep(step + 1)
  }

  const next = () => {
    if (step === 0) return saveBusiness()
    if (step === 1) return saveBranch()
    if (step === 2) return saveTax()
    if (step === 3) return saveProduct()
    return doShift()
  }

  if (!ready) return <div className="p-8 text-slate-400">{tx('بنجهز حسابك…')}</div>
  if (!business || !user) return <div className="p-8 text-slate-400">{tx('محتاج تسجيل دخول')}</div>

  const pct = Math.round(((step + 1) / steps.length) * 100)

  return (
    <div className="min-h-screen bg-ink-950 text-slate-100">
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">
        <div className="flex items-center gap-3">
          <Logo size={38} />
          <div>
            <div className="font-black text-[17px]">{tx('يلا نجهّز نشاطك')}</div>
            <div className="text-[12px] text-slate-400">{tx('خمس خطوات صغيرة وبعدها تقدر تبيع. أي خطوة تقدر تتخطاها.')}</div>
          </div>
          <button className="btn-dark ms-auto px-3 py-1.5 text-[12px]" onClick={skipAll}>
            {tx('تخطي الكل')}
          </button>
        </div>

        {/* progress */}
        <div className="space-y-1.5">
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-gold-400 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex flex-wrap gap-2 text-[11.5px]">
            {steps.map((s, i) => (
              <button
                key={s.key}
                onClick={() => setStep(i)}
                className={`px-2 py-0.5 rounded-full border ${
                  i === step ? 'bg-gold-400/20 border-gold-400/40 text-gold-200' : i < step ? 'border-mint/30 text-mint' : 'border-white/10 text-slate-500'
                }`}
              >
                {i + 1}. {tx(s.title)}
              </button>
            ))}
          </div>
        </div>

        <Card className="card-pad space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-gold-400/15 border border-gold-400/30 grid place-items-center text-gold-200 text-[13px] font-black">{step + 1}</span>
            <div>
              <div className="font-bold text-[14.5px]">{tx(steps[step].title)}</div>
              <div className="text-[11.5px] text-slate-400">{tx(steps[step].hint)}</div>
            </div>
          </div>

          {step === 0 && (
            <div className="space-y-3">
              <Field label={tx('اسم النشاط')} required>
                <input className="input" value={bizForm.name} onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })} />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label={tx('العملة')}>
                  <select className="input" value={bizForm.currency} onChange={(e) => setBizForm({ ...bizForm, currency: e.target.value })}>
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {currencyName(c, locale)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={tx('لغة النظام')} hint={tx('بتغيّر لغة الفواتير والشاشات')}>
                  <select className="input" value={bizForm.locale} onChange={(e) => setBizForm({ ...bizForm, locale: e.target.value })}>
                    {LOCALES.filter((l) => l.complete).map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={tx('لوجو النشاط')} hint={tx('صورة صغيرة بتظهر في الفاتورة والشاشات — تقدر تضيفها بعدين')}>
                <input
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const reader = new FileReader()
                    reader.onload = () => setBizForm((s) => ({ ...s, logo: String(reader.result || '') }))
                    reader.readAsDataURL(f)
                  }}
                />
              </Field>
              {bizForm.logo && <img src={bizForm.logo} alt="" className="h-14 rounded-lg border border-white/10" />}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label={tx('اسم الفرع')}>
                  <input className="input" value={brForm.name} onChange={(e) => setBrForm({ ...brForm, name: e.target.value })} />
                </Field>
                <Field label={tx('تليفون الفرع')}>
                  <input className="input" dir="ltr" value={brForm.phone} onChange={(e) => setBrForm({ ...brForm, phone: e.target.value })} />
                </Field>
              </div>
              <Field label={tx('العنوان')}>
                <input className="input" value={brForm.address} onChange={(e) => setBrForm({ ...brForm, address: e.target.value })} />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label={tx('يفتح')}>
                  <input className="input" type="time" dir="ltr" value={brForm.open} onChange={(e) => setBrForm({ ...brForm, open: e.target.value })} />
                </Field>
                <Field label={tx('يقفل')}>
                  <input className="input" type="time" dir="ltr" value={brForm.close} onChange={(e) => setBrForm({ ...brForm, close: e.target.value })} />
                </Field>
              </div>
              <div>
                <span className="label">{tx('أيام الإجازة')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK_DAYS.map((d, i) => {
                    const on = closedDays.includes(i)
                    return (
                      <button
                        key={d}
                        className={`chip ${on ? 'chip-on' : ''}`}
                        onClick={() => setClosedDays(on ? closedDays.filter((x) => x !== i) : [...closedDays, i])}
                      >
                        {tx(d)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-3 gap-2">
                {[
                  { k: 'none' as const, t: 'مفيش ضريبة' },
                  { k: 'exclusive' as const, t: 'ضريبة تتضاف على السعر' },
                  { k: 'inclusive' as const, t: 'الضريبة داخل السعر' }
                ].map((o) => (
                  <button
                    key={o.k}
                    className={`card card-pad text-[12.5px] text-start ${tax.mode === o.k ? 'border-gold-400/50 ring-1 ring-gold-400/20' : ''}`}
                    onClick={() => setTax({ ...tax, mode: o.k })}
                  >
                    <div className="font-bold">{tx(o.t)}</div>
                  </button>
                ))}
              </div>
              {tax.mode !== 'none' && (
                <Field label={tx('نسبة الضريبة %')}>
                  <input className="input w-32" dir="ltr" inputMode="decimal" value={tax.rate} onChange={(e) => setTax({ ...tax, rate: e.target.value.replace(/[^\d.]/g, '') })} />
                </Field>
              )}
              <div className="text-[11.5px] text-slate-500">
                {tx('لو مش متأكد، اختار «مفيش ضريبة» وتقدر تظبطها من الإعدادات في أي وقت.')}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label={tx('اسم الصنف')} required>
                  <input className="input" value={prod.name} onChange={(e) => setProd({ ...prod, name: e.target.value })} placeholder={tx('مثال: قهوة تركي')} />
                </Field>
                <Field label={tx('السعر')}>
                  <input className="input" dir="ltr" inputMode="decimal" value={prod.price} onChange={(e) => setProd({ ...prod, price: e.target.value.replace(/[^\d.]/g, '') })} />
                </Field>
              </div>
              <div className="flex gap-2">
                {[
                  { k: 'product' as const, t: 'منتج' },
                  { k: 'service' as const, t: 'خدمة (مواعيد)' }
                ].map((o) => (
                  <button key={o.k} className={`chip ${prod.type === o.k ? 'chip-on' : ''}`} onClick={() => setProd({ ...prod, type: o.k })}>
                    {tx(o.t)}
                  </button>
                ))}
              </div>
              <div className="text-[11.5px] text-slate-500">{tx('تقدر تضيف باقي المنيو من «المنتجات والخدمات» أو ترفعه من ملف.')}</div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <Field label={tx('النقدية الافتتاحية في الدرج')} hint={tx('بتتسجل في تقفيل الوردية — اكتب 0 لو الدرج فاضي')}>
                <input className="input w-40" dir="ltr" inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d.]/g, ''))} />
              </Field>
              <div className="rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[12px] text-gold-200">
                {tx('بعد فتح الوردية هتقدر تبيع من شاشة الكاشير، وتقفل الوردية في آخر اليوم.')}
              </div>
              <div className="text-[12px] text-slate-400">
                {tx('الإجمالي اللي هيبدأ بيه الدرج:')} <b className="text-gold-200">{money(Number(cash) || 0, business.currency)}</b>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {step > 0 && (
              <button className="btn-dark px-3 py-1.5 text-[12.5px]" onClick={() => setStep(step - 1)}>
                {tx('السابق')}
              </button>
            )}
            <button className="btn-dark px-3 py-1.5 text-[12.5px]" onClick={skipStep}>
              {tx(step === 4 ? 'تخطي وابدأ' : 'تخطي الخطوة')}
            </button>
            <button className="btn-gold px-4 py-1.5 text-[12.5px] ms-auto" onClick={next}>
              {tx(step === 4 ? 'افتح الوردية وابدأ' : 'حفظ وكمّل')}
            </button>
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
          <span>{tx('الحساب:')} {business.accountNumber} · {business.name}</span>
          <Link href="/dashboard" className="hover:text-slate-300">{tx('ادخل على النظام من غير الوينزارد')}</Link>
          <span className="ms-auto">{tx('الفرع:')} {branch?.name || branches[0]?.name || '—'}</span>
        </div>
      </div>
    </div>
  )
}
