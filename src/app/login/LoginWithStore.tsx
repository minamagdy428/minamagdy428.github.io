'use client'
// 518: الشاشة اللي بتستخدم الستور معزولة في ملف لوحده، وبتتحمّل **بعد** ما
// الشكل الأساسي يترسم (next/dynamic). ده بيشيل 208 كيلو ستور + 46 كيلو مزامنة
// من أول رسمة على /login — والأرقام الحقيقية عند المراجع.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppProvider, useApp } from '@/state/store'
import { Icon } from '@/components/icons'
import { LOCALES, localeMeta, translate } from '@/i18n'
import { phrase } from '@/i18n/phrases'
import { Logo } from '@/components/Logo'
import { setDateLocale } from '@/lib/utils'

/** رقم واتساب مالك المنصة — البديل لو إيميل إعادة التعيين ماطلعش */
const SUPPORT_PHONE = '201211789332'

export default function LoginWithStore() {
  // 521: الستور بقى هنا مش في الـlayout الجذري — الشاشة دي بتحمّله بعد الرسم
  return (
    <AppProvider>
      <LoginInner />
    </AppProvider>
  )
}

function LoginInner() {

  const { login, restoreFromCloud, loginWithPin, user, ready, data } = useApp()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [locale, setLocaleState] = useState('ar')
  const [error, setError] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  // 465: قبل ما React يشتغل (hydration) الزرار مش مربوط بأي معالج — أول كليك
  // كان بيروح على الأرض والناس تضغط تاني. بنعرض «جاري التحميل» لحد ما يبقى جاهز.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  // 468: الشاشة كانت بترجع من /dashboard بـ`?reason=no-account` وبتتجاهله،
  // فالمستخدم يشوف /login من غير أي سبب. بقت تقول السبب صريح.
  useEffect(() => {
    try {
      const reason = new URLSearchParams(window.location.search).get('reason')
      if (!reason) return
      const msg: Record<string, string> = {
        'no-account': 'الجلسة موجودة بس بيانات الحساب مش موجودة على الجهاز — سجّل الدخول تاني.',
        'signed-out': 'الجلسة انتهت — سجّل الدخول تاني.'
      }
      setError(msg[reason] || 'محتاج تسجل الدخول تاني.')
    } catch {
      /* ignore */
    }
  }, [])
  const [resetSent, setResetSent] = useState(false)
  const [help, setHelp] = useState(false)
  const [choices, setChoices] = useState<{ key: string; name: string }[] | null>(null)
  // 365: المتصفح ممكن يمنع التخزين — نقول السبب ومخرج بدل شاشة بيضة
  const [storageOff, setStorageOff] = useState(false)
  // 380: دخول سريع بـPIN للكاشير على جهاز المتجر
  const [pinMode, setPinMode] = useState(false)
  const [pin, setPin] = useState('')
  const [pinBusy, setPinBusy] = useState(false)

  useEffect(() => {
    // never leave while a sign-in is still linking the cloud: the navigation
    // would abort the request half way
    if (ready && user && !busy) window.location.href = '/dashboard'
  }, [ready, user, busy])

  useEffect(() => {
    // شاشة الدخول بتقول سبب رجوعها هنا: حراس اللوحة بيرجّعوا /login?reason=…
    const reason = new URLSearchParams(window.location.search).get('reason')
    if (reason === 'no-account')
      setError('الجلسة كانت محفوظة بس بيانات الحساب مش موجودة على الجهاز ده — ادخل تاني بنفس الباسورد.')
    else if (reason === 'signed-out') setError('')
  }, [])

  useEffect(() => {
    // only a language this person actually picked here wins; otherwise the
    // sign-in screen starts in Arabic like the rest of the product
    let picked: string | null = null
    try {
      picked = localStorage.getItem('mkp-locale-picked')
      localStorage.setItem('__mkp_probe__', '1')
      localStorage.removeItem('__mkp_probe__')
    } catch {
      setStorageOff(true)
    }
    if (picked) setLocaleState(picked)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = localeMeta(locale).dir
    // dates on this screen follow the language picked here too
    setDateLocale(locale)
    try {
      localStorage.setItem('mkp-locale', locale)
    } catch {
      setStorageOff(true)
    }
  }, [locale])

  const t = (k: string) => translate(locale, k)
  // every literal on this screen (hero, marketing, demo card, errors) follows the
  // language picked right here — it used to read the signed-in user and stayed Arabic
  const tx = (text: string) => phrase(locale, text)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    // the cloud link (owner joins its own business, then the first sync) runs
    // before we leave this page: a reload would cut it off half way
    // 434: أي استثناء في مسار الدخول كان بيسيب الشاشة على السبينر للأبد من غير
    // أي رسالة (وده اللي خلّى حساب جديد «مش بيدخل»). بنمسك الغلط ونقوله.
    let res: Awaited<ReturnType<typeof login>>
    try {
      // 467: نداء السحابة كان ممكن يعلّق من غير مهلة، فالزرار يفضل معطّل للأبد
      // (وده «الزرار disabled» اللي المستخدم بيشوفه). مهلة صريحة + reset دايماً.
      res = await Promise.race([
        login(email, password),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
      ])
    } catch (e) {
      setBusy(false)
      const msg = String((e as Error)?.message || e)
      setError(
        msg === 'timeout'
          ? 'الدخول واخد وقت أطول من المعتاد — النت بطيء. جرّب تاني.'
          : 'الدخول وقف في النص: ' + msg.slice(0, 140) + ' — جرّب تاني'
      )
      return
    }
    if (res.ok) {
      // 465: لو الجهاز منع تخزين الجلسة، التحويل بيرجع لـ/login من غير أي رسالة.
      // بنتأكد إن الجلسة اتكتبت فعلًا قبل ما نسيب الشاشة.
      let saved = ''
      try {
        saved = localStorage.getItem('mkp.session') || ''
      } catch {
        saved = ''
      }
      if (!saved) {
        setBusy(false)
        setError('الجهاز منع تخزين الجلسة (وضع خاص/تخزين مقفول) — افتح الموقع في نافذة عادية وجرّب تاني')
        return
      }
      window.location.href = '/dashboard'
      return
    }
    if (res.choices?.length) {
      // more than one shop on this email: let the person pick, never guess
      setChoices(res.choices)
      setBusy(false)
      return
    }
    setBusy(false)
    setError(res.error || 'تعذر الدخول')
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-bl from-ink-950 via-ink-900 to-ink-800 p-10 border-s border-white/5">
        <a href="/" className="flex items-center gap-3 cursor-pointer hover:opacity-90 transition-opacity min-h-[48px]" aria-label="Mina King POS — الرئيسية">
          <Logo size={48} className="shadow-lg" />
          <div>
            <div className="font-extrabold text-[19px] leading-tight">Mina King POS</div>
            <div className="text-[12px] text-gold-200/80">{tx('نقطة بيع وإدارة أعمال — نسخة احترافية')}</div>
          </div>
        </a>
        <div className="space-y-5 max-w-md">
          <div className="inline-flex items-center gap-2 rounded-full bg-gold-400/10 border border-gold-400/30 px-3 py-1 text-[11.5px] text-gold-200">
            <Icon name="spark" size={13} /> {tx('نظام واحد لكل نشاطك — بيع ومخزون ومحاسبة وفريق')}
          </div>
          <h1 className="text-[30px] font-black leading-tight">
            {tx('من أول فاتورة لحد تقفيل الشهر،')}
            <br />
            <span className="text-gold-300">{tx('كله في مكان واحد.')}</span>
          </h1>
          <p className="text-[13.5px] text-slate-300 leading-relaxed">
            {tx('Mina King POS نظام نقاط بيع وإدارة أعمال عربي بالكامل: كاشير سريع، منيو QR، مخزون، محاسبي مزدوج، مواعيد، موارد بشرية وتقارير — ويشتغل حتى بدون إنترنت.')}
          </p>
          <ul className="space-y-2 text-[13px] text-slate-300">
            {['كاشير سريع', 'مخزون ومواد خام', 'محاسبة مزدوجة', 'مواعيد وحجوزات', 'يشتغل أوفلاين'].map((f) => (
              <li key={f} className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-gold-400/15 text-gold-300 grid place-items-center">
                  <Icon name="check" size={12} />
                </span>
                {tx(f)}
              </li>
            ))}
          </ul>
          <a href="/" className="inline-block text-[12px] text-gold-200/90 underline">
            {tx('شوف كل المميزات والباقات')}
          </a>
        </div>
        <div className="text-[11.5px] text-slate-500">{tx('نسخة تجريبية محلية — البيانات محفوظة على جهازك')}</div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <a href="/" className="lg:hidden flex items-center gap-3 mb-8 cursor-pointer min-h-[44px]" aria-label="Mina King POS — الرئيسية">
            <Logo size={44} />
            <div className="font-extrabold text-[17px]">Mina King POS</div>
          </a>
          <div className="flex items-center justify-between gap-2">
            <a href="/" className="text-[11.5px] text-slate-400 hover:text-gold-200">{tx('الرئيسية')}</a>
            <h2 className="text-[22px] font-extrabold">{t('login.title')}</h2>
            <select
              className="input input-sm w-auto text-[12px]"
              value={locale}
              onChange={(e) => {
                setLocaleState(e.target.value)
                localStorage.setItem('mkp-locale-picked', e.target.value)
              }}
              aria-label={t('common.language')}
            >
              {LOCALES.filter((l) => l.complete).map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>
          <p className="text-[12.5px] text-slate-400 mt-1 mb-6">{t('login.sub')}</p>

          <label className="block mb-3">
            <span className="label">{t('login.emailLabel')}</span>
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" autoComplete="username" />
          </label>
          <label className="block mb-2">
            <span className="label">{t('login.passwordLabel')}</span>
            <div className="relative">
              <input
                className="input pe-11"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-slate-200"
                aria-label={tx('إظهار كلمة المرور')}
              >
                <Icon name={show ? 'eyeOff' : 'eye'} size={16} />
              </button>
            </div>
          </label>
          {choices && (
            <div className="mt-3 rounded-xl border border-gold-400/40 bg-gold-400/10 p-2.5 space-y-1.5">
              <div className="text-[12px] font-bold text-gold-100">{tx('الإيميل ده عليه أكتر من نشاط — اختار اللي تفتحه:')}</div>
              {choices.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="btn-dark w-full justify-between text-[12px]"
                  onClick={async () => {
                    setBusy(true)
                    const r = await restoreFromCloud(email, password, c.key)
                    setBusy(false)
                    if (r.ok) window.location.href = '/dashboard'
                    else setError(r.error || 'تعذر فتح النشاط')
                  }}
                >
                  <span>{c.name}</span>
                  <bdi dir="ltr" className="text-slate-400">{c.key}</bdi>
                </button>
              ))}
            </div>
          )}
          {storageOff && (
            <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2 mt-2 text-[12px] font-bold text-orange-300">
              {tx('المتصفح بيمنع التخزين — افتح تصفح عادي (مش خاص) أو اسمح بالبيانات لهذا الموقع، وبعدها اضغط «حاول تاني».')}
              <button
                type="button"
                className="btn-dark mt-2 px-2.5 py-1 text-[12px]"
                onClick={() => {
                  try {
                    localStorage.setItem('__mkp_probe__', '1')
                    localStorage.removeItem('__mkp_probe__')
                    setStorageOff(false)
                    window.location.reload()
                  } catch {
                    setStorageOff(true)
                  }
                }}
              >
                {tx('حاول تاني')}
              </button>
            </div>
          )}
          {error && <p className="text-[12.5px] text-coral mt-2">{error}</p>}
          <button className="btn-gold w-full mt-5" type="submit" disabled={busy || !mounted}>
            {!mounted ? '…' : busy ? '…' : t('login.signIn')}
          </button>

          <button
            type="button"
            className="link text-[12px] mt-2 mx-auto block"
            onClick={async () => {
              setError('')
              if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(tx('اكتب إيميلك الأول فوق وأنا أبعتلك لينك إعادة التعيين'))
              try {
                const { requestPasswordReset } = await import('@/lib/sync')
                await requestPasswordReset(email.trim())
                setResetSent(true)
                setError('')
              } catch {
                setResetSent(false)
                setHelp(true)
              }
            }}
          >
            {tx('نسيت كلمة المرور؟')}
          </button>
          {(() => {
            // 383: مفيش حساب على الجهاز = الزرار باهت ومش بيدوس
            const hasLocal = (data.businesses || []).length > 0
            return (
              <>
                <button
                  type="button"
                  disabled={!hasLocal}
                  title={!hasLocal ? tx('سجّل الدخول بالإيميل مرة واحدة الأول') : ''}
                  className={`text-[12px] mt-2 w-full ${hasLocal ? 'text-gold-300' : 'text-slate-500 cursor-not-allowed'}`}
                  onClick={() => {
                    setPinMode((v) => !v)
                    setError('')
                  }}
                >
                  {pinMode ? tx('رجوع للدخول بالإيميل') : tx('دخول سريع بـPIN (كاشير)')}
                </button>
                {!hasLocal && (
                  <p className="text-[11px] text-slate-500 mt-1">{tx('سجّل الدخول بالإيميل مرة واحدة الأول عشان الـPIN يشتغل على الجهاز ده.')}</p>
                )}
              </>
            )
          })()}
          {pinMode && (
            <div className="mt-2 rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-2">
              <p className="text-[11.5px] text-slate-400">
                {tx('اكتب الـPIN بتاعك — الجهاز لازم يكون متسجل عليه الحساب قبل كده.')}
              </p>
              <input
                className="input text-center tabular-nums"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="btn-gold w-full justify-center"
                disabled={pinBusy || pin.length < 4}
                onClick={async () => {
                  setPinBusy(true)
                  setError('')
                  const r = await loginWithPin(pin)
                  setPinBusy(false)
                  if (!r.ok) return setError(r.error || tx('الـPIN مش مطابق'))
                  window.location.href = '/pos'
                }}
              >
                {pinBusy ? tx('بيتحقق…') : tx('دخول بالـPIN')}
              </button>
            </div>
          )}
          {resetSent && (
            <p className="text-[12px] text-mint mt-2">
              {tx('بعتنالك لينك إعادة تعيين كلمة المرور على إيميلك — شوف البريد (وكمان الـSpam).')}
            </p>
          )}
          {help && (
            <div className="mt-2 rounded-xl border border-gold-400/40 bg-gold-400/10 p-2.5 text-[11.5px] text-gold-100">
              {tx('مش قادرين نبعت لينك لإيميلك دلوقتي. كلّم مالك المنصة وهو هيعيدلك الدخول.')}
              <a
                className="btn-gold w-full justify-center mt-2 text-[12px]"
                href={`https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(
                  tx('عايز أستعيد كلمة المرور') + ' — ' + (email.trim() || tx('إيميلي'))
                )}`}
                target="_blank"
                rel="noreferrer"
              >
                {tx('كلّم مالك المنصة على واتساب')}
              </a>
            </div>
          )}

          <div className="mt-6 card card-pad">
            <div className="text-[12px] font-bold text-slate-300 mb-1">{tx('حساب «مثال» التجريبي')}</div>
            <p className="text-[11px] text-slate-500 mb-2">
              {tx('حساب واحد فيه كل حاجة: منيو ومخزون وطاولات ومواعيد واشتراكات وجلسات ومبيعات وشهور تقارير.')}
            </p>
            <button
              type="button"
              className="btn-dark w-full justify-center"
              onClick={() => {
                window.location.href = '/demo'
              }}
            >
              {tx('افتح الحساب التجريبي')}
            </button>
            <div className="mt-3 pt-3 border-t border-white/10 text-[11.5px] text-slate-400">
              {tx('صاحب مطعم وعايز حساب؟')}{' '}
              <a href="/register" className="link font-bold">
                {tx('سجّل حسابك')}
              </a>
            </div>
          </div>
        </form>
      </div>
    </main>
  )
}
