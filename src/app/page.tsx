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
 * The header always carries a way in: «تسجيل الدخول» when signed out, and
 * «لوحة التحكم» + «خروج» when this browser already has a session.
 */
export default function LandingPage() {
  const [locale, setLocale] = useState('ar')
  const [signedIn, setSignedIn] = useState(false)

  useEffect(() => {
    const picked = localStorage.getItem('mkp-locale-picked')
    if (picked) setLocale(picked)
    setSignedIn(!!localStorage.getItem('mkp.session'))
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = localeMeta(locale).dir
    localStorage.setItem('mkp-locale-picked', locale)
  }, [locale])

  const tx = (text: string) => phrase(locale, text)

  const signOut = () => {
    localStorage.removeItem('mkp.session')
    localStorage.removeItem('mkp-cloud-session')
    setSignedIn(false)
    window.location.href = '/'
  }

  const nav: { label: string; href: string }[] = [
    { label: 'المميزات', href: '#features' },
    { label: 'شوف التطبيق', href: '#shots' },
    { label: 'الباقات', href: '#plans' },
    { label: 'أسئلة شائعة', href: '#faq' }
  ]

  const features: { icon: string; title: string; body: string }[] = [
    { icon: 'cart', title: 'كاشير سريع', body: 'بيع في ثانيتين، دفع كاش وكارت ومحفظة، تقفيل وردية — ويشتغل حتى لو النت قطع.' },
    { icon: 'layers', title: 'مخزون ووصفات', body: 'مواد خام ووصفات، تكلفة كل صنف، حدود دنيا، جرد وأوامر شراء.' },
    { icon: 'chart', title: 'محاسبي كامل', body: 'قيود أوتوماتيك من كل فاتورة، أستاذ وميزان مراجعة وضرائب — والموارد البشرية والمرتبات جوه نفس الموديول.' },
    { icon: 'store', title: 'كينج أونلاين', body: 'منيو QR وموقع للنشاط على لينك خاص، طلبات أونلاين وتوصيل ودفع.' },
    { icon: 'printer', title: 'مطبخ وطابعات', body: 'شاشة مطبخ (KDS) للطلبات الشغالة، طابعات كاشير ومطبخ، باركود وإيصالات.' },
    { icon: 'users', title: 'فريق وصلاحيات', body: 'أدوار وصلاحيات لكل شاشة، PIN للكاشير على العمليات الحساسة، وسجل لكل حركة.' }
  ]

  const plans: { name: string; price: string; period: string; line: string; items: string[]; hot?: boolean }[] = [
    {
      name: 'التجربة المجانية',
      price: '0',
      period: '15 يوم',
      line: 'جرّب كل حاجة من غير كارت بنكي',
      items: ['15 يوم كاملة', 'فرع واحد', 'مستخدم واحد', 'كاشير ومنتجات ومخزون', 'تقارير أساسية']
    },
    {
      name: 'باقة النمو',
      price: '499',
      period: 'شهريًا',
      line: 'للمطاعم والكافيهات اللي بتكبر',
      items: ['3 فروع', '10 مستخدمين', 'منيو QR وموقع', 'محاسبي كامل (شامل الموارد البشرية والمرتبات)', 'مواعيد وطاولات'],
      hot: true
    },
    {
      name: 'الباقة الاحترافية',
      price: '1000',
      period: 'شهريًا',
      line: 'للسلاسل والفروع المتعددة',
      items: ['20 فرع', '50 مستخدم', 'كل الموديولات', 'محاسبي كامل + موارد بشرية ومرتبات', 'كينج باي والاشتراكات', 'دعم أولوية']
    },
    {
      name: 'الباقة الشاملة',
      price: '1999',
      period: 'شهريًا',
      line: 'كل حاجة من غير حدود',
      items: ['فروع ومستخدمين غير محدودة', 'كل الموديولات وكل منتجات كينج', 'مدير حساب مخصص', 'تركيب وتدريب لفريقك', 'دعم 24/7']
    }
  ]

  const faq: { q: string; a: string }[] = [
    { q: 'محتاج إنترنت عشان أبيع؟', a: 'لأ. البيع بيشتغل أوفلاين على الجهاز، وأول ما النت يرجع البيانات بتتزامن لوحدها.' },
    { q: 'بياناتي بتروح فين؟', a: 'بتتحفظ على حسابك على السحابة ونسخة على جهازك، وتقدر تصدّرها كلها في أي وقت.' },
    { q: 'أقدر أغير الباقة بعدين؟', a: 'آه، في أي وقت — الترقية بتفتح الموديولات الجديدة فورًا والفاتورة بتتحسب بالتناسب.' },
    { q: 'فيه أكتر من فرع؟', a: 'النمو 3 فروع، الاحترافية 20 فرع، والباقة الشاملة من غير حدود — وكل فرع بشاشة كاشير وورديات لوحده.' },
    { q: 'الموارد البشرية موديول منفصل؟', a: 'لأ، من أول 2027 الموارد البشرية والمرتبات بقت جوه المحاسبي — مفيش اشتراك إضافي.' }
  ]

  return (
    <main className="min-h-screen bg-ink-950 text-slate-100 overflow-x-hidden">
      {/* top bar */}
      <header className="sticky top-0 z-40 bg-ink-950/85 backdrop-blur border-b border-white/5">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-3">
          <Logo size={34} />
          <div className="font-extrabold text-[15px] whitespace-nowrap">Mina King POS</div>
          <nav className="hidden lg:flex items-center gap-1 ms-4 text-[12.5px] text-slate-400">
            {nav.map((n) => (
              <a key={n.href} href={n.href} className="px-2.5 py-1.5 rounded-lg hover:text-gold-200 hover:bg-white/5">
                {tx(n.label)}
              </a>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <select
              className="input input-sm w-auto text-[12px] hidden sm:block"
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
            {signedIn ? (
              <>
                <Link href="/dashboard" className="btn-gold px-3 py-2 text-[12.5px] whitespace-nowrap">
                  <Icon name="chart" size={14} /> {tx('لوحة التحكم')}
                </Link>
                <button onClick={signOut} className="btn-dark px-2.5 py-2 text-[12.5px] whitespace-nowrap" title={tx('خروج')}>
                  <Icon name="logout" size={14} />
                  <span className="hidden sm:inline ms-1">{tx('خروج')}</span>
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="btn-dark px-3 py-2 text-[12.5px] whitespace-nowrap">
                  <Icon name="lock" size={14} /> {tx('تسجيل الدخول')}
                </Link>
                <Link href="/register" className="btn-gold px-3 py-2 text-[12.5px] whitespace-nowrap">
                  {tx('جرّب مجانًا')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_0%,rgba(212,175,55,0.16),transparent_70%)]" />
        <div className="relative max-w-6xl mx-auto px-4 pt-10 sm:pt-14 pb-8 grid lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full bg-gold-400/10 border border-gold-400/30 px-3 py-1 text-[11.5px] text-gold-200">
              <Icon name="spark" size={13} /> {tx('نظام واحد لكل نشاطك — بيع ومخزون ومحاسبة وفريق')}
            </div>
            <h1 className="text-[30px] sm:text-[40px] font-black leading-[1.15]">
              {tx('من أول فاتورة لحد تقفيل الشهر،')}
              <br />
              <span className="text-gold-300">{tx('كله في مكان واحد.')}</span>
            </h1>
            <p className="text-[14px] sm:text-[15px] text-slate-300 max-w-xl leading-relaxed">
              {tx('Mina King POS نظام نقاط بيع وإدارة أعمال عربي بالكامل: كاشير سريع، منيو QR، مخزون ووصفات، محاسبي مزدوج بالموارد البشرية والمرتبات، مواعيد وتقارير — ويشتغل حتى بدون إنترنت.')}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/register" className="btn-gold px-4 py-2.5 text-[13.5px]">
                <Icon name="plus" size={15} /> {tx('جرّب مجانًا 15 يوم')}
              </Link>
              <Link href="/login" className="btn-dark px-4 py-2.5 text-[13.5px]">
                <Icon name="lock" size={15} /> {tx('تسجيل الدخول')}
              </Link>
              <Link href="/demo" className="btn-dark px-4 py-2.5 text-[13.5px]">
                <Icon name="store" size={15} /> {tx('شوف الديمو')}
              </Link>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-slate-400">
              <span>✓ {tx('بدون كارت بنكي')}</span>
              <span>✓ {tx('يشتغل أوفلاين')}</span>
              <span>✓ {tx('بياناتك ملكك وتقدر تصدّرها')}</span>
            </div>
          </div>

          {/* real screenshots of the app, in a phone frame */}
          <div className="relative flex justify-center lg:justify-end">
            <div className="relative w-[248px] sm:w-[272px] rounded-[34px] border border-white/12 bg-ink-900 p-2 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.9)]">
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-16 h-1 rounded-full bg-white/15" />
              <img
                src="/shots/dash-mobile.png"
                alt={tx('لقطة من لوحة تحكم Mina King POS على الموبايل')}
                className="w-full rounded-[26px]"
                loading="eager"
              />
            </div>
            <div className="hidden sm:block absolute -start-2 bottom-2 w-[170px] rounded-2xl border border-white/10 bg-ink-900 p-1.5 shadow-2xl">
              <img src="/shots/pos-mobile.png" alt={tx('لقطة من شاشة الكاشير')} className="w-full rounded-xl" />
              <div className="text-[10.5px] text-slate-400 px-1.5 py-1">{tx('الكاشير — شاشة حقيقية')}</div>
            </div>
          </div>
        </div>
      </section>

      {/* numbers */}
      <section className="max-w-6xl mx-auto px-4 pb-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            ['فاتورة في أقل من ثانية', 'clock'],
            ['يشتغل أوفلاين ويزامن لوحده', 'refresh'],
            ['عربي RTL بالكامل', 'check'],
            ['4 باقات تناسب كل حجم', 'tag']
          ].map(([label, icon]) => (
            <div key={label} className="card card-pad flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-gold-400/10 border border-gold-400/25 grid place-items-center text-gold-200 shrink-0">
                <Icon name={icon} size={15} />
              </span>
              <span className="text-[12px] text-slate-300 leading-snug">{tx(label)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* features */}
      <section id="features" className="max-w-6xl mx-auto px-4 py-10 scroll-mt-20">
        <h2 className="text-[22px] sm:text-[26px] font-black mb-1">{tx('كل اللي النشاط محتاجه')}</h2>
        <p className="text-[13px] text-slate-400 mb-5">{tx('موديولات شغالة مع بعض — مش برامج منفصلة بتتنقل بينها.')}</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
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

      {/* real screens */}
      <section id="shots" className="max-w-6xl mx-auto px-4 py-10 scroll-mt-20">
        <div className="flex flex-wrap items-end gap-2 mb-4">
          <div>
            <h2 className="text-[22px] sm:text-[26px] font-black mb-1">{tx('شوف التطبيق نفسه')}</h2>
            <p className="text-[13px] text-slate-400">{tx('لقطات حقيقية من النظام — مش رسومات.')}</p>
          </div>
          <Link href="/demo" className="btn-dark px-3 py-2 text-[12.5px] ms-auto">
            <Icon name="eye" size={14} /> {tx('افتح الديمو')}
          </Link>
        </div>
        <div className="rounded-2xl border border-white/10 bg-ink-900 p-2 sm:p-3 shadow-2xl">
          <div className="flex items-center gap-1.5 px-1.5 pb-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-300/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
            <span className="ms-2 text-[10.5px] text-slate-500" dir="ltr">
              minamagdy428.github.io/pos
            </span>
          </div>
          <img
            src="/shots/pos-desktop.png"
            alt={tx('لقطة من شاشة الكاشير على الديسكتوب')}
            className="w-full rounded-xl border border-white/5"
            loading="lazy"
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-2.5 mt-2.5">
          {[
            ['/shots/dash-desktop.png', 'لوحة التحكم — مبيعات اليوم وأهم الأرقام'],
            ['/shots/orders-desktop.png', 'الطلبات والفواتير — بحث وفلترة وتفاصيل']
          ].map(([src, label]) => (
            <div key={src} className="rounded-2xl border border-white/10 bg-ink-900 p-1.5">
              <img src={src} alt={tx(label)} className="w-full rounded-xl" loading="lazy" />
              <div className="text-[11px] text-slate-400 px-1.5 py-1.5">{tx(label)}</div>
            </div>
          ))}
        </div>
      </section>

      {/* pricing */}
      <section id="plans" className="max-w-6xl mx-auto px-4 py-10 scroll-mt-20">
        <h2 className="text-[22px] sm:text-[26px] font-black mb-1">{tx('باقات واضحة، من غير مفاجآت')}</h2>
        <p className="text-[13px] text-slate-400 mb-5">
          {tx('ابدأ بتجربة 15 يوم، وارقّي لما نشاطك يكبر. الأسعار شهرية بالجنيه المصري.')}
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {plans.map((p) => (
            <div key={p.name} className={`card card-pad space-y-2.5 flex flex-col ${p.hot ? 'border-gold-400/50 ring-1 ring-gold-400/20' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <div className="font-black text-[15px]">{tx(p.name)}</div>
                {p.hot && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gold-400/15 text-gold-200 border border-gold-400/30 whitespace-nowrap">
                    {tx('الأكثر اختيارًا')}
                  </span>
                )}
              </div>
              <div className="text-[12px] text-slate-400">{tx(p.line)}</div>
              <div className="flex items-end gap-1.5">
                <span className="text-[28px] font-black text-gold-200" dir="ltr">{p.price}</span>
                <span className="text-[12px] text-slate-400 mb-1">{tx('ج.م')} / {tx(p.period)}</span>
              </div>
              <ul className="space-y-1 text-[12px] text-slate-300 flex-1">
                {p.items.map((it) => (
                  <li key={it} className="flex items-start gap-1.5">
                    <span className="text-mint mt-0.5">✓</span>
                    <span>{tx(it)}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={p.price === '0' ? '/register' : '/register'}
                className={`block text-center py-2 rounded-xl text-[12.5px] font-bold ${p.hot ? 'btn-gold' : 'btn-dark'}`}
              >
                {p.price === '0' ? tx('ابدأ التجربة') : tx('اطلب الباقة دي')}
              </Link>
            </div>
          ))}
        </div>
        <div className="text-[11.5px] text-slate-500 mt-3">
          {tx('الأسعار والحدود بتتظبط من إدارة المنصة، والدفع بالتحويل أو المحفظة — كلّمنا وهنفعّلك في نفس اليوم.')}
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="max-w-3xl mx-auto px-4 py-10 scroll-mt-20">
        <h2 className="text-[22px] sm:text-[26px] font-black mb-4">{tx('أسئلة شائعة')}</h2>
        <div className="space-y-2">
          {faq.map((f) => (
            <details key={f.q} className="card card-pad group">
              <summary className="flex items-center gap-2 cursor-pointer list-none">
                <Icon name="chevron" size={14} />
                <span className="font-bold text-[13px]">{tx(f.q)}</span>
              </summary>
              <div className="text-[12.5px] text-slate-400 leading-relaxed mt-2 ps-6">{tx(f.a)}</div>
            </details>
          ))}
        </div>
      </section>

      {/* closing */}
      <section className="max-w-6xl mx-auto px-4 pb-14">
        <div className="card card-pad flex flex-wrap items-center gap-3 border-gold-400/30">
          <div className="flex-1 min-w-[220px]">
            <div className="font-black text-[16px]">{tx('جاهز تجرّب على بياناتك؟')}</div>
            <div className="text-[12.5px] text-slate-400">{tx('سجّل في دقيقة، أو افتح نسخة العرض الأول وشوف النظام شغال.')}</div>
          </div>
          <Link href="/register" className="btn-gold px-4 py-2 text-[13px]">{tx('جرّب مجانًا 15 يوم')}</Link>
          <Link href="/login" className="btn-dark px-4 py-2 text-[13px]">{tx('تسجيل الدخول')}</Link>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="max-w-6xl mx-auto px-4 py-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-6 text-[12px]">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Logo size={24} />
              <span className="font-extrabold text-[13px]">Mina King POS</span>
            </div>
            <div className="text-slate-500 leading-relaxed">
              {tx('نظام نقاط بيع وإدارة أعمال عربي بالكامل — كاشير، مخزون، محاسبي كامل، وأونلاين.')}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-slate-300 mb-1">{tx('المنتج')}</div>
            <a href="#features" className="block text-slate-500 hover:text-slate-300">{tx('المميزات')}</a>
            <a href="#plans" className="block text-slate-500 hover:text-slate-300">{tx('الباقات')}</a>
            <Link href="/demo" className="block text-slate-500 hover:text-slate-300">{tx('الديمو')}</Link>
            <Link href="/about" className="block text-slate-500 hover:text-slate-300">{tx('عن النظام')}</Link>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-slate-300 mb-1">{tx('الحساب')}</div>
            <Link href="/login" className="block text-slate-500 hover:text-slate-300">{tx('تسجيل الدخول')}</Link>
            <Link href="/register" className="block text-slate-500 hover:text-slate-300">{tx('حساب جديد')}</Link>
            <a href="#faq" className="block text-slate-500 hover:text-slate-300">{tx('أسئلة شائعة')}</a>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-slate-300 mb-1">{tx('الموديولات')}</div>
            <span className="block text-slate-500">كينج · كينج أونلاين</span>
            <span className="block text-slate-500">كينج أكاونتيد · كينج باي</span>
            <span className="block text-slate-500">كينج إديوكيشن</span>
          </div>
        </div>
        <div className="border-t border-white/5">
          <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span>© {new Date().getFullYear()} Mina King POS</span>
            <span className="ms-auto">{tx('صُنع في مصر — عربي أولًا')}</span>
          </div>
        </div>
      </footer>
    </main>
  )
}
