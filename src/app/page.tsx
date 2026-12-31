'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Logo } from '@/components/Logo'
import { Icon } from '@/components/icons'
import { LOCALES, localeMeta } from '@/i18n'
import { phrase } from '@/i18n/phrases'

/**
 * The public page: what the system is, what it does, and what it costs — before
 * anyone signs in. Arabic by default, and every word follows the picker.
 */
export default function LandingPage() {
  const [locale, setLocale] = useState('ar')

  useEffect(() => {
    const picked = localStorage.getItem('mkp-locale-picked')
    if (picked) setLocale(picked)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = localeMeta(locale).dir
    localStorage.setItem('mkp-locale-picked', locale)
  }, [locale])

  const tx = (text: string) => phrase(locale, text)

  const features: { icon: string; title: string; body: string }[] = [
    { icon: 'cart', title: 'كاشير سريع', body: 'بيع في ثانيتين، أصناف بصور، دفع كاش وكارت ومحفظة، وتقفيل وردية.' },
    { icon: 'qr', title: 'منيو QR وموقع', body: 'منيو إلكتروني وموقع للنشاط على لينك خاص، من غير أي إعداد تقني.' },
    { icon: 'layers', title: 'مخزون ومواد خام', body: 'كميات وحدود دنيا، حركات، جرد، وأوامر شراء — مع تكلفة كل صنف.' },
    { icon: 'chart', title: 'محاسبة مزدوجة', body: 'قيود تتولد أوتوماتيك من الفواتير والمصروفات، وميزان مراجعة وتقارير ضريبية.' },
    { icon: 'calendar', title: 'مواعيد وحجوزات', body: 'كراسي وموظفين، منع تعارض، ومواعيد عمل لكل فرع وكل يوم.' },
    { icon: 'users', title: 'موارد بشرية', body: 'موظفين وأدوار وصلاحيات، حضور ومرتبات، وسجل لكل عملية.' },
    { icon: 'spark', title: 'تسويق وولاء', body: 'ملف عميل كامل، نقاط، عروض، وتنبيهات أعياد الميلاد.' },
    { icon: 'box', title: 'يشتغل أوفلاين', body: 'البيع بيكمل لو النت قطع، والبيانات بتتزامن أول ما يرجع.' }
  ]

  const plans: { name: string; price: string; period: string; line: string; items: string[]; hot?: boolean }[] = [
    {
      name: 'الباقة المجانية',
      price: '0',
      period: 'للأبد',
      line: 'للبداية والتجربة الجدية',
      items: ['فرع واحد', 'مستخدم واحد', 'كاشير ومنتجات ومخزون', 'تقارير أساسية']
    },
    {
      name: 'باقة نمو',
      price: '499',
      period: 'شهريًا',
      line: 'للمطاعم والكافيهات اللي بتكبر',
      items: ['3 فروع', '8 مستخدمين', 'منيو QR وموقع', 'محاسبي كامل', 'مواعيد وطاولات'],
      hot: true
    },
    {
      name: 'الباقة الاحترافية',
      price: '999',
      period: 'شهريًا',
      line: 'للسلاسل والفروع المتعددة',
      items: ['10 فروع', '30 مستخدم', 'كل الموديولات', 'موارد بشرية ومرتبات', 'دعم أولوية']
    }
  ]

  return (
    <main className="min-h-screen bg-ink-950 text-slate-100">
      {/* top bar */}
      <header className="sticky top-0 z-30 bg-ink-950/85 backdrop-blur border-b border-white/5">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-3">
          <Logo size={36} />
          <div className="font-extrabold text-[16px]">Mina King POS</div>
          <div className="ms-auto flex items-center gap-2">
            <select
              className="input input-sm w-auto text-[12px]"
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
              aria-label={tx('اللغة')}
            >
              {LOCALES.filter((l) => l.complete).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <Link href="/login" className="btn-dark px-2.5 py-1.5 text-[12px] whitespace-nowrap">
              {tx('دخول')}
            </Link>
            <Link href="/register" className="btn-gold px-2.5 py-1.5 text-[12px] whitespace-nowrap">
              <span className="sm:hidden">{tx('ابدأ')}</span>
              <span className="hidden sm:inline">{tx('ابدأ الآن')}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="max-w-6xl mx-auto px-4 pt-12 pb-10 grid lg:grid-cols-2 gap-8 items-center">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-gold-400/10 border border-gold-400/30 px-3 py-1 text-[11.5px] text-gold-200">
            <Icon name="spark" size={13} /> {tx('نظام واحد لكل نشاطك — بيع ومخزون ومحاسبة وفريق')}
          </div>
          <h1 className="text-[30px] sm:text-[38px] font-black leading-tight">
            {tx('من أول فاتورة لحد تقفيل الشهر،')}
            <br />
            <span className="text-gold-300">{tx('كله في مكان واحد.')}</span>
          </h1>
          <p className="text-[14px] text-slate-300 max-w-lg leading-relaxed">
            {tx('Mina King POS نظام نقاط بيع وإدارة أعمال عربي بالكامل: كاشير سريع، منيو QR، مخزون، محاسبي مزدوج، مواعيد، موارد بشرية وتقارير — ويشتغل حتى بدون إنترنت.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/register" className="btn-gold px-4 py-2.5 text-[13.5px]">
              <Icon name="plus" size={15} /> {tx('اعمل حساب وابدأ')}
            </Link>
            <Link href="/demo" className="btn-dark px-4 py-2.5 text-[13.5px]">
              <Icon name="store" size={15} /> {tx('جرّب الديمو')}
            </Link>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-slate-400">
            <span>✓ {tx('بدون عقود')}</span>
            <span>✓ {tx('يشتغل أوفلاين')}</span>
            <span>✓ {tx('بياناتك ملكك وتقدر تصدّرها وقت ما تحب')}</span>
          </div>
        </div>

        {/* a small product preview, drawn with the same classes as the app */}
        <div className="card p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-[11.5px] text-slate-400">
            <span className="w-2 h-2 rounded-full bg-mint" /> {tx('الكاشير — شاشة حقيقية')}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['قهوة', 'كرواسون', 'عصير', 'سلطة', 'ساندوتش', 'كيك'].map((p) => (
              <div key={p} className="rounded-xl bg-ink-850 border border-white/5 p-2 text-center">
                <div className="text-[18px]">☕</div>
                <div className="text-[11px] text-slate-300 truncate">{tx(p)}</div>
              </div>
            ))}
          </div>
          <div className="rounded-xl bg-ink-850 border border-white/5 p-2.5 space-y-1.5">
            {[
              [tx('قهوة'), '25.00'],
              [tx('كرواسون'), '30.00']
            ].map(([n, v]) => (
              <div key={n} className="flex items-center justify-between text-[12px]">
                <span className="text-slate-300">{n}</span>
                <span className="tabular-nums text-slate-400" dir="ltr">{v}</span>
              </div>
            ))}
            <div className="flex items-center justify-between text-[13px] font-bold pt-1 border-t border-white/10">
              <span>{tx('الإجمالي')}</span>
              <span className="text-gold-200" dir="ltr">55.00</span>
            </div>
            <div className="btn-gold w-full text-center py-1.5 text-[12.5px]">{tx('الدفع')}</div>
          </div>
        </div>
      </section>

      {/* features */}
      <section className="max-w-6xl mx-auto px-4 py-10">
        <h2 className="text-[22px] font-black mb-1">{tx('كل اللي النشاط محتاجه')}</h2>
        <p className="text-[13px] text-slate-400 mb-5">{tx('موديولات شغالة مع بعض — مش برامج منفصلة بتتنقل بينها.')}</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {features.map((f) => (
            <div key={f.title} className="card card-pad space-y-1.5">
              <div className="w-9 h-9 rounded-xl bg-gold-400/10 border border-gold-400/25 grid place-items-center text-gold-200">
                <Icon name={f.icon} size={17} />
              </div>
              <div className="font-bold text-[13.5px]">{tx(f.title)}</div>
              <div className="text-[12px] text-slate-400 leading-relaxed">{tx(f.body)}</div>
            </div>
          ))}
        </div>
      </section>

      {/* pricing */}
      <section className="max-w-6xl mx-auto px-4 py-10">
        <h2 className="text-[22px] font-black mb-1">{tx('باقات واضحة، من غير مفاجآت')}</h2>
        <p className="text-[13px] text-slate-400 mb-5">{tx('ابدأ مجانًا، وارقّي لما نشاطك يكبر. الأسعار شهرية بالجنيه المصري.')}</p>
        <div className="grid md:grid-cols-3 gap-3">
          {plans.map((p) => (
            <div key={p.name} className={`card card-pad space-y-2.5 ${p.hot ? 'border-gold-400/50 ring-1 ring-gold-400/20' : ''}`}>
              <div className="flex items-center justify-between">
                <div className="font-black text-[15px]">{tx(p.name)}</div>
                {p.hot && <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-gold-400/15 text-gold-200 border border-gold-400/30">{tx('الأكثر اختيارًا')}</span>}
              </div>
              <div className="text-[12px] text-slate-400">{tx(p.line)}</div>
              <div className="flex items-end gap-1.5">
                <span className="text-[30px] font-black text-gold-200" dir="ltr">{p.price}</span>
                <span className="text-[12px] text-slate-400 mb-1">{tx('ج.م')} / {tx(p.period)}</span>
              </div>
              <ul className="space-y-1 text-[12px] text-slate-300">
                {p.items.map((it) => (
                  <li key={it} className="flex items-center gap-1.5">
                    <span className="text-mint">✓</span> {tx(it)}
                  </li>
                ))}
              </ul>
              <Link href="/register" className={`block text-center py-2 rounded-xl text-[12.5px] font-bold ${p.hot ? 'btn-gold' : 'btn-dark'}`}>
                {tx('ابدأ بالباقة دي')}
              </Link>
            </div>
          ))}
        </div>
        <div className="text-[11.5px] text-slate-500 mt-3">
          {tx('الأسعار والحدود قابلة للتعديل من إدارة المنصة، والدفع بالتحويل أو المحفظة — كلّمنا وهنفعّلك في نفس اليوم.')}
        </div>
      </section>

      {/* closing */}
      <section className="max-w-6xl mx-auto px-4 pb-14">
        <div className="card card-pad flex flex-wrap items-center gap-3 border-gold-400/30">
          <div className="flex-1 min-w-[220px]">
            <div className="font-black text-[16px]">{tx('جاهز تجرّب على بياناتك؟')}</div>
            <div className="text-[12.5px] text-slate-400">{tx('سجّل في دقيقة، أو افتح نسخة العرض الأول وشوف النظام شغال.')}</div>
          </div>
          <Link href="/register" className="btn-gold px-4 py-2 text-[13px]">{tx('اعمل حساب')}</Link>
          <Link href="/demo" className="btn-dark px-4 py-2 text-[13px]">{tx('نسخة العرض')}</Link>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="max-w-6xl mx-auto px-4 py-6 flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
          <Logo size={22} />
          <span>Mina King POS</span>
          <span className="ms-auto flex gap-3">
            <Link href="/login" className="hover:text-slate-300">{tx('دخول')}</Link>
            <Link href="/register" className="hover:text-slate-300">{tx('تسجيل')}</Link>
            <Link href="/demo" className="hover:text-slate-300">{tx('ديمو')}</Link>
          </span>
        </div>
      </footer>
    </main>
  )
}
