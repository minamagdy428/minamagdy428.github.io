'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppProvider, useApp } from '@/state/store'
import { phrase } from '@/i18n/phrases'
import { setDateLocale } from '@/lib/utils'
import { Card, Field } from '@/components/ui'
import { Icon } from '@/components/icons'
import { checkPassword } from '@/lib/password'
import { CURRENCIES, currencyName } from '@/lib/currencies'
import { LOCALES } from '@/i18n'

/** Self-serve signup: creates the business, its first branch and the owner account. */
// 521: الصفحة دي بتحمّل الستور بنفسها (مش في الـlayout الجذري)
export default function RegisterPage() {
  return (
    <AppProvider>
      <RegisterInner />
    </AppProvider>
  )
}

function RegisterInner() {
    const router = useRouter()
  const { registerBusiness } = useApp()
  const [form, setForm] = useState({ name: '', business: '', phone: '', email: '', password: '', currency: 'EGP', locale: 'ar' })
  const tx = (text: string) => phrase(form.locale, text)
  useEffect(() => {
    document.documentElement.lang = form.locale
    document.documentElement.dir = form.locale === 'ar' || form.locale === 'ur' ? 'rtl' : 'ltr'
    setDateLocale(form.locale)
  }, [form.locale])
  useEffect(() => {
    // the language picked on the sign-in screen carries over to signup
    const picked = typeof window !== 'undefined' ? localStorage.getItem('mkp-locale-picked') : null
    if (picked) setForm((f) => ({ ...f, locale: picked }))
  }, [])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!form.name.trim()) return setErr(tx('اكتب اسمك'))
    if (!form.business.trim()) return setErr(tx('اكتب اسم المطعم أو النشاط'))
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setErr(tx('الإيميل مش صحيح'))
    if (!checkPassword(form.password).ok) return setErr(tx('الباسورد 8 حروف على الأقل، فيهم حرف ورقم'))
    setBusy(true)
    let r: { ok: boolean; error?: string }
    try {
      r = await registerBusiness({
        ownerName: form.name.trim(),
        businessName: form.business.trim(),
        phone: form.phone.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        currency: form.currency,
        locale: form.locale
      })
    } catch (e) {
      // أي استثناء (زي التسجيل وانت في وضع الديمو) لازم يظهر للمستخدم، مش يسيب الزر معلّق
      setBusy(false)
      return setErr(tx('مش قادر أكمّل التسجيل') + ': ' + String((e as Error)?.message || e).slice(0, 80))
    }
    setBusy(false)
    if (!r.ok) return setErr(tx(r.error || 'مش قادر أكمّل التسجيل'))
    setDone(true)
  }

  if (done) {
    return (
      <main className="min-h-screen grid place-items-center p-4 bg-ink-950">
        <Card className="card-pad w-full max-w-[520px] text-center space-y-3">
          <div className="text-[34px]">✅</div>
          <h1 className="text-[17px] font-black">{tx('حسابك جاهز — تجربة 15 يوم، ابدأ تبيع دلوقتي')}</h1>
          <p className="text-[12.5px] text-slate-400">
            {tx('الكاشير والطلبات والتقارير شغالين من أول دقيقة. حط منيوك وأسعارك وابدأ تبيع — التفعيل اليدوي بقى للتمديد والترقية بس.')}
          </p>
          <button className="btn-gold w-full justify-center" onClick={() => router.push('/dashboard')}>
            {tx('ابدأ الإعداد')}
          </button>
        </Card>
      </main>
    )
  }

  return (
    <main className="min-h-screen grid place-items-center p-4 bg-ink-950">
      <Card className="card-pad w-full max-w-[520px]">
        <div className="flex items-center gap-2 mb-1">
          <Icon name="store" size={20} className="text-gold-300" />
          <h1 className="text-[18px] font-black">{tx('اعمل حساب مطعمك')}</h1>
        </div>
        <p className="text-[12px] text-slate-400 mb-4">{tx('دقيقة واحدة: بياناتك، بيانات المطعم، وتدخل على لوحة التحكم فوراً.')}</p>
        <form onSubmit={submit} className="space-y-3">
          <Field label={tx('اسمك')}>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
          </Field>
          <Field label={tx('اسم المطعم أو النشاط')}>
            <input className="input" value={form.business} onChange={(e) => setForm({ ...form, business: e.target.value })} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('التليفون')}>
              <input className="input" dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label={tx('العملة')} hint={tx('بتتغير من مالك المنصة')}>
              <select className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {currencyName(c, form.locale)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={tx('البريد الإلكتروني')}>
            <input className="input" dir="ltr" type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={tx('لغة النظام')} hint={tx('دي لغة الحساب كله — الفواتير والشاشات والتقارير')}>
            <select className="input" value={form.locale} onChange={(e) => { setForm({ ...form, locale: e.target.value }); localStorage.setItem('mkp-locale-picked', e.target.value) }}>
              {LOCALES.filter((l) => l.complete).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('الباسورد')} hint={tx('8 حروف على الأقل، فيهم حرف ورقم')}>
            <input className="input" dir="ltr" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          {err ? <div className="text-[12px] text-coral">{err}</div> : null}
          <button className="btn-gold w-full justify-center" type="submit" disabled={busy}>
            {busy ? tx('بيتعمل…') : tx('اعمل الحساب وابدأ')}
          </button>
          <div className="text-center text-[11.5px] text-slate-500">
            {tx('عندك حساب بالفعل؟')}{' '}
            <a href="/login" className="link">
              {tx('دخول')}
            </a>
          </div>
        </form>
      </Card>
    </main>
  )
}
