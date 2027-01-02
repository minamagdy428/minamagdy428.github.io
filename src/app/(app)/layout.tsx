'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Crown, Icon } from '@/components/icons'
import { Logo } from '@/components/Logo'
import { ensureDemoFlag, exitDemo, isDemo } from '@/lib/demo-mode'
import { ConfirmProvider, ToastProvider } from '@/components/ui'
import ScreenBoundary from '@/components/ScreenBoundary'
import { BUSINESS_TYPES } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { LOCALES, localeMeta } from '@/i18n'
import { applyPrintPrefs } from '@/lib/print'
import { dailyBackup } from '@/lib/backup'
import { clearUnsynced, getUnsynced, type UnsyncedItem } from '@/lib/unsynced'
import { lastSyncResult, saveLastSync } from '@/lib/sync'
import { safeConfirm } from '@/lib/confirm'
import { hasActiveSubscription, sellingBlocked, trialDaysLeftOf } from '@/lib/trial'
import { AppProvider } from '@/state/store'

type Section = 'pos' | 'acc' | 'online' | 'all'
const SECTIONS: { key: Exclude<Section, 'all'>; label: string; icon: string; home: string; perm?: string }[] = [
  { key: 'pos', label: 'ملك الكاشير', icon: 'cart', home: '/dashboard', perm: 'pos' },
  { key: 'acc', label: 'ملك المحاسبي', icon: 'chart', home: '/accounting', perm: 'reports' },
  { key: 'online', label: 'ملك الأونلاين', icon: 'store', home: '/online', perm: 'online' }
]
const NAV: { href: string; label: string; key: string; icon: string; perm?: string; module?: string; ownerOnly?: boolean; sec?: Section }[] = [
  { href: '/profile', label: 'حسابي', key: 'nav.profile', icon: 'users', sec: 'all' },
  { href: '/dashboard', label: 'لوحة التحكم', key: 'nav.dashboard', icon: 'chart', sec: 'all' },
  { href: '/pos', label: 'ملك الكاشير', key: 'nav.pos', icon: 'cart', perm: 'pos', sec: 'pos' },
  { href: '/orders', label: 'الطلبات والفواتير', key: 'nav.orders', icon: 'file', perm: 'pos', sec: 'pos' },
  { href: '/kds', label: 'شاشة المطبخ', key: 'nav.kds', icon: 'chart', perm: 'pos', sec: 'pos' },
  { href: '/tables', label: 'الطاولات والحجوزات', key: 'nav.tables', icon: 'table', perm: 'tables', module: 'tables', sec: 'pos' },
  { href: '/appointments', label: 'المواعيد', key: 'nav.appointments', icon: 'calendar', perm: 'appointments', module: 'appointments', sec: 'pos' },
  { href: '/memberships', label: 'الاشتراكات', key: 'nav.memberships', icon: 'users', perm: 'memberships', module: 'memberships', sec: 'pos' },
  { href: '/sessions', label: 'الجلسات بالوقت', key: 'nav.sessions', icon: 'clock', perm: 'sessions', module: 'sessions', sec: 'pos' },
  { href: '/shifts', label: 'الورديات', key: 'nav.shifts', icon: 'clock', perm: 'pos', sec: 'pos' },
  { href: '/products', label: 'المنتجات والخدمات', key: 'nav.products', icon: 'box', perm: 'products', sec: 'pos' },
  { href: '/inventory', label: 'المخزون', key: 'nav.inventory', icon: 'layers', perm: 'inventory', sec: 'pos' },
  { href: '/customers', label: 'العملاء', key: 'nav.customers', icon: 'users', perm: 'customers', sec: 'pos' },
  { href: '/qr', label: 'منيو QR', key: 'nav.qr', icon: 'qr', perm: 'products', sec: 'online' },
  { href: '/marketing', label: 'التسويق والولاء', key: 'nav.marketing', icon: 'spark', perm: 'marketing', sec: 'pos' },
  { href: '/accounting', label: 'ملك المحاسبي', key: 'nav.accounting', icon: 'chart', perm: 'accounting', sec: 'acc' },
  { href: '/pay', label: 'ملك الدفع', key: 'nav.pay', icon: 'card', perm: 'accounting', sec: 'acc' },
  { href: '/hr', label: 'الموارد البشرية', key: 'nav.hr', icon: 'users', perm: 'staff', sec: 'acc' },
  { href: '/online', label: 'ملك الأونلاين', key: 'nav.online', icon: 'store', perm: 'online', sec: 'online' },
  { href: '/learn', label: 'ملك التعليم', key: 'nav.learn', icon: 'spark', sec: 'all' },
  { href: '/reports', label: 'التقارير', key: 'nav.reports', icon: 'chart', perm: 'reports', sec: 'all' },
  { href: '/staff', label: 'الموظفين', key: 'nav.staff', icon: 'users', perm: 'staff', sec: 'pos' },
  { href: '/chain', label: 'سلسلة التقارير', key: 'nav.chain', icon: 'users', perm: 'reports', sec: 'acc' },
  { href: '/admin', label: 'لوحة المنصة', key: 'nav.admin', icon: 'store', ownerOnly: true, sec: 'all' },
  { href: '/settings', label: 'الإعدادات', key: 'nav.settings', icon: 'gear', perm: 'settings', sec: 'all' },
  { href: '/backup', label: 'النسخ الاحتياطي', key: 'nav.backup', icon: 'download', perm: 'settings', sec: 'all' },
  { href: '/audit', label: 'سجل العمليات', key: 'nav.audit', icon: 'file', perm: 'settings', sec: 'all' },
  { href: '/about', label: 'حول النظام', key: 'nav.about', icon: 'box', sec: 'all' }
]

// 521: الستور بيتحمّل هنا بس (مسارات التطبيق) — مش في الـlayout الجذري
export default function AppLayout(props: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <AppShell {...props} />
    </AppProvider>
  )
}

function AppShell({ children }: { children: React.ReactNode }) {
  const { t , tx } = useT()
  const { booting, cloudEmpty, storageWarn, ready, user, business, branch, businesses, branches, switchBusiness, switchBranch, myBranchIds, logout, can, online, pendingCount, cloud, alerts, flushOutbox, data, currentShift, setLocale, demoNotice, ackDemoNotice, changeOwnPassword, cloudSync } = useApp()
  const locale = user?.locale || business?.defaultLocale || 'ar'
  // الفروع اللي المستخدم شايفها بس — منتقي الفرع مايعرضش فرع برّه نطاقه
  const allowedBranches = myBranchIds === 'all' ? branches : branches.filter((b) => myBranchIds.includes(b.id))
  // a cashier tied to one branch stays on it: no branch switcher for them
  const canSeeAllBranches =
    !user || !!user.isPlatformOwner || user.role === 'owner' || user.role === 'manager' || allowedBranches.length > 1
  // الفرع المختار لازم يبقى جوه النطاق: لو اتشال من نطاقه بنرجع لأول فرع مسموح
  useEffect(() => {
    if (!user || !branch || myBranchIds === 'all') return
    if (myBranchIds.includes(branch.id)) return
    if (allowedBranches[0]) switchBranch(allowedBranches[0].id)
  }, [user, branch, myBranchIds, allowedBranches, switchBranch])
  // the app follows the account's language on every screen, direction included
  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.lang = locale
    document.documentElement.dir = localeMeta(locale).dir
    localStorage.setItem('mkp-locale-picked', locale)
  }, [locale])
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [bellOpen, setBellOpen] = useState(false)
  useEffect(() => {
    setLastSync(typeof window !== 'undefined' ? localStorage.getItem('mkp-last-sync') : null)
    const t = setInterval(() => setLastSync(typeof window !== 'undefined' ? localStorage.getItem('mkp-last-sync') : null), 5000)
    return () => clearInterval(t)
  }, [pendingCount])
  // عدادات الهيدر بتتبع الفرع المختار كمان، مش النشاط كله
  const lowStock = (data.stockItems || []).filter(
    (i) => i.businessId === business?.id && i.active && i.qty <= i.minQty && (!branch || !i.branchId || i.branchId === branch.id)
  ).length
  const heldCount = (data.sales || []).filter(
    (x) => x.businessId === business?.id && x.status === 'held' && (!branch || !x.branchId || x.branchId === branch.id)
  ).length
  const shift = currentShift ? currentShift() : null
  const openShiftHours = shift ? Math.floor((Date.now() - new Date(shift.openedAt).getTime()) / 3600000) : 0
  const router = useRouter()
  const pathname = usePathname() || ''
  const PAGE_PERM: Record<string, string> = {
    '/pos': 'pos', '/orders': 'pos', '/kds': 'pos', '/tables': 'tables', '/appointments': 'appointments',
    '/memberships': 'memberships', '/sessions': 'sessions', '/products': 'products',
    '/inventory': 'inventory', '/customers': 'customers', '/marketing': 'marketing',
    '/reports': 'reports', '/staff': 'staff', '/settings': 'settings', '/qr': 'products',
    '/accounting': 'accounting', '/hr': 'accounting', '/pay': 'accounting', '/audit': 'settings', '/online': 'online',
    '/backup': 'settings'
  }
  // 369/361: أي موديول غير مستحق في باقة الحساب بيتقفل بعلامة قفل وشاشة ترقية
const MODULE_OF: Record<string, string> = {
  '/pos': 'pos', '/kds': 'pos', '/orders': 'pos', '/qr': 'qr', '/products': 'products',
  '/inventory': 'inventory', '/customers': 'customers', '/marketing': 'marketing',
  '/reports': 'reports', '/accounting': 'reports', '/tables': 'tables',
  '/appointments': 'appointments', '/memberships': 'memberships', '/sessions': 'sessions',
  '/delivery': 'delivery', '/pay': 'pay'
}

const NEED_LABEL: Record<string, string> = {
    pos: 'شاشة الكاشير', accounting: 'المحاسبي', online: 'الأونلاين', tables: 'الطاولات والحجوزات', appointments: 'المواعيد', memberships: 'الاشتراكات',
    sessions: 'الجلسات بالوقت', products: 'المنتجات والخدمات', inventory: 'المخزون', customers: 'العملاء',
    marketing: 'التسويق والولاء', reports: 'التقارير', staff: 'الموظفين', settings: 'الإعدادات'
  }
  const planModules = useMemo(() => {
    const plan = business?.plan ? data.platform?.plans?.find((p) => p.id === business.plan) : undefined
    return plan && plan.modules && plan.modules.length ? plan.modules : null
  }, [business?.plan, data.platform])
  const moduleOf = (p: string) => MODULE_OF[p.replace(/\/$/, '')] || ''
  const lockedModule = (p: string) => {
    if (!planModules || user?.isPlatformOwner || isDemo()) return ''
    const mod = moduleOf(p)
    return mod && !planModules.includes(mod) ? mod : ''
  }
  // 384: سجل العمليات إداري — بيتقفل بصلاحية «الإعدادات» زي /settings بالظبط،
  // والفحص على الراوت نفسه مش على ظهور اللينك في القائمة
  const need = PAGE_PERM[pathname.replace(/\/$/, '')] || ''
  const canManagePlan = !!user?.isPlatformOwner || user?.role === 'owner'
  const pendingPath = ['/pos', '/orders', '/online', '/reports', '/accounting', '/hr', '/sessions', '/tables'].some((p) =>
    pathname.startsWith(p)
  )
  // 360: تجربة 15 يوم — البيع شغال لحد نهاية التجربة حتى لو التفعيل لسه معلّق.
  // بعد كده بس الشاشات دي تتقفل، وبرسالة فيها مخرج («كمّل الاشتراك»).
  const trialDaysLeft = trialDaysLeftOf(business)
  const subscribed = hasActiveSubscription(business)
  const trialOver = !user?.isPlatformOwner && !isDemo() && sellingBlocked(business)
  const trialActive = !trialOver && trialDaysLeft > 0
  const waitingApproval = business?.approval === 'pending' && !trialActive && !trialOver
  const ownerOnlyPath = pathname === '/admin' || pathname.startsWith('/admin/') || pathname.replace(/\/$/, '') === '/accounts'
  const pageLockedModule = lockedModule(pathname)
  // 386: الصلاحية الأول وبعدها الباقة. شاشة «الموديول مش في باقتك» متظهرش
  // لحد أصلًا مش من صلاحياته — الرفض بصلاحية أوضح وأمنع للتضليل.
  const permDenied = !!need && !can(need as never)
  const allowedPage = ownerOnlyPath
    ? !!user?.isPlatformOwner
    : permDenied
      ? false
      : pageLockedModule
        ? false
        : (waitingApproval || trialOver) && pendingPath
          ? false
          : true
  // 308: لحظة تغيير الفرع كانت الشاشة بتعرض أرقام الفرع القديم تحت اسم الفرع
  // الجديد — بنخفي المحتوى لحظة قصيرة بدل ما نعرض رقم غلط
  // 364: الحاجات المعلّقة (محفوظة على الجهاز ولسه ما اترفعتش) بتفضل ظاهرة في مكان ثابت
  const [unsynced, setUnsynced] = useState<UnsyncedItem[]>([])
  useEffect(() => {
    // 501: خطأ آخر مزامنة محفوظ — الشاشة بتقراه وبتعرضه بدل ما تقول «بيتزامن» بس
    const r = lastSyncResult()
    if (r && r.kind === 'push' && !r.ok && r.error) setLastPushError(r.error)
  }, [])
  const [unsyncing, setUnsyncing] = useState(false)
  /** 494: نص خطأ الرفع — بيتعرض جوه اللافتة، مش في الكونسول */
  const [pushErr, setPushErr] = useState('')
  /** 501: آخر خطأ رفع محفوظ — بيفضل ظاهر بعد التنقل، مش في الذاكرة بس */
  const [lastPushError, setLastPushError] = useState('')
  useEffect(() => {
    setUnsynced(getUnsynced())
  }, [pathname, pendingCount])
  const [branchFlash, setBranchFlash] = useState(false)
  const branchSeen = useRef<string | null>(null)
  useEffect(() => {
    const id = branch?.id || null
    if (branchSeen.current === null || branchSeen.current === id) {
      branchSeen.current = id
      return
    }
    branchSeen.current = id
    setBranchFlash(true)
    const t = setTimeout(() => setBranchFlash(false), 450)
    return () => clearTimeout(t)
  }, [branch?.id])
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [demo, setDemo] = useState(false)
  useEffect(() => {
    // جلسة ديمو ضاع فلاجها بترجع ديمو، مش حساب حقيقي
    ensureDemoFlag()
    setDemo(isDemo())
  }, [])
  const [section, setSection] = useState<Exclude<Section, 'all'>>(() => {
    if (typeof window === 'undefined') return 'pos'
    const saved = localStorage.getItem('mkp-section') as Exclude<Section, 'all'> | null
    return saved === 'acc' || saved === 'online' || saved === 'pos' ? saved : 'pos'
  })
  const sectionFromPath = (path: string): Exclude<Section, 'all'> => {
    const p = path.replace(/\/$/, '')
    if (p.startsWith('/accounting') || p.startsWith('/hr') || p.startsWith('/pay')) return 'acc'
    if (p.startsWith('/online') || p.startsWith('/qr')) return 'online'
    return 'pos'
  }
  useEffect(() => {
    const p = pathname.replace(/\/$/, '')
    if (p === '/dashboard' || p === '') return
    const sec = sectionFromPath(p)
    setSection((cur) => {
      if (cur === sec) return cur
      localStorage.setItem('mkp-section', sec)
      return sec
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  const switchSection = (key: Exclude<Section, 'all'>) => {
    setSection(key)
    localStorage.setItem('mkp-section', key)
    const target = SECTIONS.find((x) => x.key === key)?.home || '/dashboard'
    router.push(target)
    setOpen(false)
  }

  useEffect(() => {
    if (!ready || user) return
    // كل خروج لشاشة الدخول بيقول سببه: جلسة موجودة وبيانات الحساب مش على
    // الجهاز حاجة تانية خالص غير «مفيش حد داخل»
    const hadSession = typeof window !== 'undefined' && !!localStorage.getItem('mkp.session')
    window.location.href = hadSession ? '/login?reason=no-account' : '/login'
  }, [ready, user])

  // a brand-new account lands in the first-run wizard: it comes back on every
  // screen until the five steps are done or skipped, and it also reappears for
  // an account that still has nothing in it (no products and no sales)
  useEffect(() => {
    if (!ready || !user || !business) return
    const path = window.location.pathname.replace(/\/$/, '')
    if (path === '/start') return
    // 473 (P0): لسه بنسحب بيانات الحساب من السحابة — مفيش تحويل لمعالج التأسيس
    // قبل ما السحب يخلص ويرجع صفر. «مطعم فاضي» قرار بيتاخد بعد السحب مش قبله.
    if (booting) return
    // 473.4: الوييزارد مش بيظهر غير لما السحابة تأكد إن الحساب فاضي فعلًا
    if (!cloudEmpty) return
    if (user.isPlatformOwner) return
    // الوييزارد للمالك بس: الكاشير بيدخل على شاشة الكاشير على طول
    if (user.role !== 'owner') return
    // an account still waiting for activation is not pushed into the wizard: it
    // can open /start itself and prepare, but the activation notice comes first
    if (business.approval === 'pending') return
    const empty = !data.products.some((p) => p.businessId === business.id) && !data.sales.some((x) => x.businessId === business.id)
    // only an account that is still empty goes to the wizard: an account that
    // already sells is never interrupted by it
    if (empty && !business.onboardingDone && !business.onboardingSkipped) window.location.href = '/start'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, business?.id, business?.onboardingDone, business?.onboardingSkipped])

  // 483: تحذير التخزين ظاهر في كل الشاشات — مش رسالة في الكونسول
  const storageBanner = storageWarn ? (
    <div className="mx-3 mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] font-bold text-amber-200" role="alert">
      {storageWarn}
    </div>
  ) : null

  useEffect(() => {
    applyPrintPrefs()
    dailyBackup()
  }, [])

  const items = useMemo(() => {
    const modules = business?.modules?.length ? business.modules : BUSINESS_TYPES.find((t) => t.key === business?.type)?.modules || []
    return NAV.filter((n) => {
      if (n.ownerOnly && !user?.isPlatformOwner) return false
      if (n.perm && !can(n.perm as never)) return false
      if (n.module && !modules.includes(n.module)) return false
      const sec = n.sec || 'all'
      if (sec !== 'all' && sec !== section) return false
      return true
    })
  }, [business, can, user, section])

  // حساب لسه متفعّلش: بيدخل ويشوف الشاشة دي، مش يرجع /login من غير رسالة
  if (ready && user && user.active === false) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <div className="max-w-md card card-pad text-center">
          <div className="text-[16px] font-black text-gold-300">{tx('حسابك مستني تفعيل مالك المنصة')}</div>
          <p className="text-[12.5px] text-slate-400 mt-2">
            {tx('الحساب ده لسه متفعّلش من مالك المنصة. البيانات محفوظة، وأول ما يتفعّل كل حاجة بتفتح.')}
          </p>
          <button
            type="button"
            className="btn-dark mt-4"
            onClick={() => {
              logout()
              window.location.href = '/login?reason=signed-out'
            }}
          >
            {tx('خروج')}
          </button>
        </div>
      </div>
    )
  }

  // 434: `ready` خلص والجلسة مش مربوطة بحساب = كانت شاشة تحميل أبدية.
  // بنقول الحقيقة وبنرجّع لشاشة الدخول بدل السبينر.
  if (ready && !user) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <div className="card card-pad max-w-[460px] text-center space-y-3">
          <div className="text-[15px] font-black">{tx('مش قادر أفتح حسابك على الجهاز ده')}</div>
          <p className="text-[12.5px] text-slate-400">
            {tx('الجلسة اللي على الجهاز مش مربوطة بحساب موجود. سجّل الدخول تاني — بياناتك على السيرفر زي ما هي.')}
          </p>
          <a
            className="btn-gold justify-center"
            href="/login"
            onClick={() => {
              try {
                localStorage.removeItem('mkp.session')
              } catch {
                /* ignore */
              }
            }}
          >
            {tx('تسجيل الدخول')}
          </a>
        </div>
      </div>
    )
  }

  if (!ready || !user) {
    return (
      <div className="min-h-screen p-4 lg:p-6">
        <div className="max-w-[1200px] mx-auto space-y-3 animate-pulse">
          <div className="h-14 rounded-2xl bg-white/5" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-white/5" />)}
          </div>
          <div className="grid lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 h-64 rounded-2xl bg-white/5" />
            <div className="h-64 rounded-2xl bg-white/5" />
          </div>
          <div className="flex items-center justify-center gap-2 text-slate-500 text-[12px] pt-2">
            <Icon name="refresh" size={14} className="animate-spin" /> {tx('جاري التحميل…')}
          </div>
        </div>
      </div>
    )
  }

  // شاشة إجبارية: حساب لسه على الباسورد الافتراضي القديم لازم يغيّره قبل أي حاجة.
  // (بعد كل الـhooks — الشرط مش بيكسر ترتيب الـhooks، ومكانه هنا فمفيش route بيفلت منه)
  if (user.mustChangePassword) return <ForcePasswordChange changeOwnPassword={changeOwnPassword} />

  return (
    <ToastProvider>
      <ConfirmProvider>
      <div className="min-h-screen overflow-x-hidden lg:grid lg:grid-cols-[268px_1fr]">
        {/* sidebar */}
        <aside
          className={`no-print fixed lg:sticky top-0 h-screen w-[268px] z-40 bg-ink-950/95 backdrop-blur border-e border-white/5 flex flex-col transition-transform lg:translate-x-0 ${
            open ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          {/* اللوجو + اسم المنصة = زرار للرئيسية (داخل الحساب ⇒ /dashboard) */}
          <a
            href="/dashboard"
            className="p-4 flex items-center gap-3 border-b border-white/5 cursor-pointer hover:bg-white/5 transition-colors min-h-[56px]"
            aria-label="Mina King POS — الرئيسية"
          >
            <Logo size={40} />
            <div className="min-w-0">
              <div className="font-extrabold text-[14px] leading-tight truncate">{data.platform?.brandName || 'Mina King POS'}</div>
              <div className="text-[11px] text-slate-500">{business?.accountNumber}</div>
            </div>
          </a>

          <div className="px-2 pt-2 pb-1 grid grid-cols-3 gap-1">
            {SECTIONS.filter((sec) => !sec.perm || can(sec.perm as never)).map((sec) => (
              <button
                key={sec.key}
                onClick={() => switchSection(sec.key)}
                className={`rounded-xl px-1 py-2 text-[10.5px] font-bold flex flex-col items-center gap-1 border transition ${
                  section === sec.key
                    ? 'bg-gold-400/20 border-gold-400/50 text-gold-100'
                    : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                }`}
                title={tx(sec.label)}
              >
                <Icon name={sec.icon} size={16} />
                <span className="truncate max-w-full">{tx(sec.label)}</span>
              </button>
            ))}
          </div>

          <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {items
              .filter((n) => n.href === '/admin')
              .map((n) => {
                const active = pathname === n.href
                return (
                  <Link prefetch={false}
                    key={n.href}
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 mb-2 rounded-xl text-[13px] font-bold border ${
                      active
                        ? 'bg-gold-400 on-accent border-gold-300 shadow-[0_10px_24px_-14px_rgba(220,170,69,.9)]'
                        : 'bg-gold-400/12 text-gold-200 border-gold-400/40 hover:bg-gold-400/20'
                    }`}
                  >
                    <Crown size={17} />
                    <span className="truncate flex-1">{navLabel(t, n.key, n.label)}</span>
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-black/20">{t('common.admin')}</span>
                  </Link>
                )
              })}
            {items.filter((n) => n.href !== '/admin').map((n) => {
              const active = pathname === n.href
              return (
                <Link prefetch={false}
                  key={n.href}
                  href={n.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition ${
                    active ? 'bg-gold-400/15 text-gold-200 border border-gold-400/25' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon name={n.icon} size={17} />
                  <span className="truncate">{navLabel(t, n.key, n.label)}</span>
                  {lockedModule(n.href) ? <Icon name="lock" size={13} className="ms-auto text-slate-500" /> : null}
                </Link>
              )
            })}
          </nav>

          <div className="p-3 border-t border-white/5 space-y-2">
            {(() => {
              // 484 (P0): «متصل» كانت معناها `navigator.onLine` بس — جهاز من غير
              // جلسة سحابة كان بيقول متصل وهو مش بيرفع ولا صف. الحالة بقت من
              // **جلسة السحابة + آخر مزامنة ناجحة + الصفوف المعلّقة**.
              // 512: «داخل» معناها جلسة حقيقية على الجهاز — مش إيميل محفوظ في الإعدادات
              let hasSession = false
              try {
                const raw = typeof window !== 'undefined' ? localStorage.getItem('mkp-cloud-session') : null
                hasSession = !!raw && !!JSON.parse(raw)?.access_token
              } catch {
                hasSession = false
              }
              const signedIn = hasSession || !!cloud?.email
              const lastOk = cloud?.lastSync ? new Date(cloud.lastSync).getTime() : 0
              const stale = lastOk ? Date.now() - lastOk > 5 * 60 * 1000 : true
              // 502: الترتيب مهم — من غير جلسة مفيش «بيتزامن»، والمعلّق بيغلب «متأخر»
              const state = !signedIn ? 'nosession' : !online ? 'offline' : pendingCount > 0 ? 'waiting' : stale ? 'stale' : 'ok'
              const label =
                state === 'ok'
                  ? t('common.online')
                  : state === 'offline'
                    ? t('common.offline')
                    : state === 'nosession'
                      ? tx('مفيش مزامنة — البيعة بتتسجل على الجهاز بس')
                      : state === 'stale'
                        ? tx('آخر مزامنة من أكتر من 5 دقايق')
                        : tx('فيه صفوف لسه مرفوعتش')
              const tone = state === 'ok' ? 'text-mint' : 'text-amber-300'
              const dot = state === 'ok' ? 'bg-mint' : 'bg-amber-400'
              return (
                <div className={`flex items-center gap-2 text-[11.5px] px-2 ${tone}`} title={label}>
                  <span className={`w-2 h-2 rounded-full ${dot}`} />
                  <span className="leading-tight">{label}</span>
                  {pendingCount > 0 && <span className="badge bg-amber-400/15 text-amber-200">{pendingCount} {t('common.pending')}</span>}
                  {/* 501: سبب الفشل لازم يبان هنا — كان بيتكتب في التخزين بس */}
                  {(pushErr || lastPushError) && (
                    <span className="block mt-1 text-coral font-bold leading-tight" dir="auto">
                      {(() => {
                        /**
                         * 559: **مفيش رسالة إنجليزي خام في واجهة عربي.** كان
                         * بيظهر «Failed to fetch» ورسائل المتصفح زي ما هي.
                         */
                        const raw = String(pushErr || lastPushError || '')
                        if (/failed to fetch|networkerror|load failed|fetch/i.test(raw)) return tx('مفيش اتصال بالسيرفر — هيتم المحاولة تاني لوحده')
                        if (/timeout/i.test(raw)) return tx('السيرفر اتأخر في الرد — هيتم المحاولة تاني')
                        if (/quota|storage/i.test(raw)) return tx('مساحة التخزين على الجهاز امتلت — نضّف مساحة وهيتم المحاولة تاني')
                        return raw.slice(0, 160)
                      })()}
                    </span>
                  )}
                </div>
              )
            })()}
            <button
              onClick={async () => {
                // 507: الخروج من القائمة الجانبية كان بيعدّي من غير أي سؤال
                if (isDemo()) {
                  const go = await safeConfirm(tx('انت في وضع العرض — الخروج هيرجّعك لحسابك الحقيقي (لو فيه). تحب تخرج؟'), {
                    ok: tx('اخرج من الديمو')
                  })
                  if (go) {
                    await exitDemo()
                    window.location.href = '/login?reason=signed-out'
                  }
                  return
                }
                logout()
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12.5px] text-slate-400 hover:bg-white/5"
            >
              <Icon name="logout" size={16} /> {t('common.logout')}
            </button>
          </div>
        </aside>

        {open && <div className="fixed inset-0 bg-black/60 z-30 lg:hidden" onClick={() => setOpen(false)} />}

        <div className="min-w-0 flex flex-col">
          {/* topbar */}
          <header className="no-print app-header sticky top-0 z-20 bg-ink-900/85 backdrop-blur border-b border-white/5">
            <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 min-h-14 py-1.5 sm:py-0 sm:h-14">
              <button className="lg:hidden p-2 -ms-1 rounded-lg hover:bg-white/5" onClick={() => setOpen(true)} aria-label={tx('القائمة')}>
                <Icon name="menu" size={20} />
              </button>

              <div className="relative">
                <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5 border border-white/10">
                  <Icon name="store" size={16} className="text-gold-300" />
                  <span className="text-[13px] font-bold max-w-[34vw] sm:max-w-[200px] truncate">{business?.name}</span>
                  <Icon name="chevron" size={14} className="rotate-90 text-slate-500" />
                </button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
                    <div className="absolute z-40 mt-2 w-64 card p-1.5 shadow-2xl">
                      <div className="px-2 py-1.5 text-[11px] text-slate-500 font-bold">{tx('الأنشطة (')}{businesses.length})</div>
                      {businesses.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => {
                            switchBusiness(b.id)
                            setMenu(false)
                          }}
                          className={`w-full text-start px-2.5 py-2 rounded-lg text-[13px] flex items-center justify-between ${
                            b.id === business?.id ? 'bg-gold-400/15 text-gold-200' : 'hover:bg-white/5 text-slate-300'
                          }`}
                        >
                          <span className="truncate">{b.name}</span>
                          <span className="text-[10.5px] text-slate-500">{b.accountNumber}</span>
                        </button>
                      ))}
                      <Link prefetch={false} href="/settings" onClick={() => setMenu(false)} className="w-full text-start px-2.5 py-2 rounded-lg text-[12px] text-slate-400 hover:bg-white/5 flex items-center gap-2">
                        <Icon name="plus" size={14} /> {tx('إدارة الأنشطة')}
                      </Link>
                    </div>
                  </>
                )}
              </div>

              {allowedBranches.length > 1 && canSeeAllBranches && (
                <select
                  value={branch?.id || ''}
                  onChange={(e) => switchBranch(e.target.value)}
                  className="input input-sm order-last w-full sm:order-none sm:w-auto sm:max-w-[220px] bg-ink-850"
                  aria-label={tx('الفرع')}
                >
                  {allowedBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex-1" />

              <div
                className="hidden sm:flex items-center gap-1.5 text-[10.5px] text-slate-500"
                title={tx('آخر مزامنة')}
                role="status"
                aria-label={tx('آخر مزامنة')}
              >
                <Icon name="refresh" size={12} />
                <span>{lastSync ? new Date(lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'}</span>
              </div>

              {openShiftHours >= 8 && (
                <Link prefetch={false} href="/pos" className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gold-400/12 border border-gold-400/30 text-gold-200 text-[10.5px] font-bold" title={tx('وردية مفتوحة من فترة طويلة')} aria-label={tx('وردية مفتوحة من فترة طويلة')}>
                  <Icon name="clock" size={12} /> {openShiftHours}{tx('س')}
                </Link>
              )}

              {heldCount > 0 && (
                <Link prefetch={false} href="/orders" className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gold-400/12 border border-gold-400/30 text-gold-200 text-[10.5px] font-bold" title={tx('طلبات معلّقة')} aria-label={tx('طلبات معلّقة') + ': ' + heldCount}>
                  <Icon name="file" size={12} /> {heldCount}
                </Link>
              )}

              {lowStock > 0 && (
                <Link prefetch={false} href="/inventory" className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-coral/12 border border-coral/30 text-coral text-[10.5px] font-bold" title={tx('مواد تحت الحد الأدنى')} aria-label={tx('مواد تحت الحد الأدنى') + ': ' + lowStock}>
                  <Icon name="box" size={12} /> {lowStock}
                </Link>
              )}

              {user.isPlatformOwner &&
                (business?.linktreeUrl ? (
                  <a
                    href={business.linktreeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden sm:grid w-9 h-9 rounded-full bg-gradient-to-b from-sky-400/25 to-sky-600/25 border border-sky-400/40 place-items-center hover:opacity-90"
                    title={tx('شرح ملك — فيديوهات تعليمية')}
                    aria-label={tx('شرح ملك')}
                  >
                    <Icon name="users" size={16} className="text-sky-200" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => router.push('/settings')}
                    className="hidden sm:grid w-9 h-9 rounded-full bg-gradient-to-b from-sky-400/15 to-sky-600/15 border border-sky-400/30 place-items-center opacity-70 hover:opacity-100"
                    title={tx('شرح ملك — ضيف اللينك من الإعدادات')}
                    aria-label={tx('شرح ملك')}
                  >
                    <Icon name="users" size={16} className="text-sky-200" />
                  </button>
                ))}

              <select
                className="input input-sm w-auto text-[11.5px] py-1 px-1.5"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                aria-label={tx('لغة النظام')}
                title={tx('لغة النظام')}
              >
                {LOCALES.filter((l) => l.complete).map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBellOpen((v) => !v)}
                  className="p-2 rounded-lg hover:bg-white/5 relative inline-block"
                  aria-label={tx('التنبيهات') + ': ' + alerts.length}
                  aria-expanded={bellOpen}
                >
                  <Icon name="bell" size={18} className="text-slate-300" />
                  {alerts.length > 0 && (
                    <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-coral text-[9px] font-bold grid place-items-center text-white">
                      {alerts.length}
                    </span>
                  )}
                </button>
                {bellOpen && (
                  <div className="absolute end-0 mt-2 w-[290px] z-[70] card card-pad space-y-2 shadow-2xl">
                    <div className="flex items-center justify-between">
                      <b className="text-[13px]">{tx('التنبيهات')}</b>
                      <span className="text-[11px] text-slate-500">{alerts.length}</span>
                    </div>
                    {alerts.length === 0 ? (
                      <p className="text-[12px] text-slate-400">{tx('كل حاجة تمام — مفيش تنبيهات دلوقتي')}</p>
                    ) : (
                      <div className="space-y-2 max-h-[280px] overflow-y-auto">
                        {alerts.map((a) => (
                          <div key={a.id} className="rounded-lg bg-white/5 px-2 py-1.5">
                            <div className="text-[12px] font-bold">{a.title}</div>
                            <div className="text-[11px] text-slate-400 truncate">{a.body}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    <Link prefetch={false}
                      href="/dashboard#alerts"
                      className="btn-dark w-full justify-center py-1 text-[11.5px]"
                      onClick={() => setBellOpen(false)}
                    >
                      {tx('افتح صفحة التنبيهات')}
                    </Link>
                  </div>
                )}
              </div>
              <Link prefetch={false} href="/profile" className="flex items-center gap-2 ps-2 border-s border-white/10 hover:opacity-90" aria-label={tx('حسابي')}>
                <div className="w-8 h-8 rounded-full bg-gold-400/20 text-gold-200 grid place-items-center text-[12px] font-extrabold overflow-hidden">
                  {user.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : user.name.slice(0, 2)}
                </div>
                <div className="hidden sm:block leading-tight">
                  <div className="text-[12px] font-bold">{user.name}</div>
                  <div className="text-[10.5px] text-slate-500">{tx(user.isPlatformOwner ? 'مالك المنصة' : user.role === 'owner' ? 'صاحب النشاط' : user.role === 'manager' ? 'مدير' : user.role === 'accountant' ? 'محاسب' : user.role === 'cashier' ? 'كاشير' : 'موظف')}</div>
                </div>
              </Link>
            </div>
          </header>

          {/* 333: أي رفع مرفوض لازم يبان — التعديل محفوظ على الجهاز بس، ومش «تم» */}
          {!demo && cloud?.status === 'error' && !!cloud.error && (
            <div className="px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 text-[12px] border-b bg-coral/15 border-coral/40 text-coral">
              <Icon name="bell" size={15} />
              <span className="font-black">{tx('محفوظ على الجهاز — لسه مش مرفوع للسحابة (البيع شغال عادي)')}</span>
              <span className="text-slate-100">{cloud.error}</span>
              <button className="ms-auto btn-dark py-1 px-2 text-[11.5px]" onClick={() => flushOutbox()}>
                {tx('جرّب ترفع تاني')}
              </button>
            </div>
          )}

          {pendingCount > 0 && (
            <div className={`px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 text-[12px] border-b ${online ? 'bg-sky-400/10 border-sky-400/30 text-sky-200' : 'bg-coral/12 border-coral/30 text-coral'}`}>
              <Icon name="refresh" size={14} className={online ? 'animate-spin' : ''} />
              <span className="font-bold">{online ? tx('فيه صفوف مستنية الرفع') : tx('أنت أوفلاين — الشغل بيكمل ويتزامن لوحده')}</span>
              <span className="text-slate-300">{pendingCount} {tx('في الانتظار')}</span>
              <button className="ms-auto btn-dark py-1 px-2 text-[11.5px]" onClick={() => flushOutbox()} disabled={!online}>
                {tx('زامن دلوقتي')}
              </button>
            </div>
          )}

          {demo && (
            // 507: شريط الديمو ثابت فوق كل الشاشات وبيلزق مع السكرول — علامة
            // مفيش بعدها لبس: أي شغل هنا على بيانات العرض، مش على نشاط حقيقي.
            <div
              className={`sticky top-0 z-30 border-b px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 text-[12px] shadow-lg ${
                demoNotice ? 'bg-coral/20 border-coral/60' : 'bg-gold-400/20 border-gold-400/50'
              }`}
            >
              <span className={`inline-flex items-center gap-1.5 font-black ${demoNotice ? 'text-coral' : 'text-gold-100'}`}>
                <Icon name="eye" size={15} /> {tx(demoNotice ? 'وضع الديمو — مش بيتحفظ على السحابة' : 'وضع عرض — بيانات تجريبية')}
              </span>
              {business ? (
                <span className="text-[11.5px] font-bold text-slate-100" dir="auto">
                  {business.name} · {business.accountNumber}
                </span>
              ) : null}
              <span className={demoNotice ? 'text-slate-100' : 'text-slate-300'}>
                {tx(
                  demoNotice
                    ? 'أي تعديل دلوقتي محفوظ على الجهاز ده بس — مش بيترفع ولا بيوصل لأي حساب حقيقي.'
                    : 'جرّب براحتك: أي تعديل هنا محفوظ على الجهاز ده بس — مش بيترفع ولا بيوصل لأي حساب حقيقي، ومش بيتزامن.'
                )}
              </span>
              {demoNotice ? (
                <button className="btn-dark py-1 px-2 text-[11px] shrink-0" onClick={ackDemoNotice}>
                  {tx('فهمت')}
                </button>
              ) : null}
              <button
                className="btn-dark py-1 px-2 text-[11.5px] ms-auto"
                onClick={async () => {
                  await exitDemo()
                  window.location.href = '/login?reason=signed-out'
                }}
              >
                <Icon name="logout" size={14} /> {tx('خروج من الديمو')}
              </button>
            </div>
          )}

          {user.isPlatformOwner && business && (
            <div className="bg-gold-400/12 border-b border-gold-400/30 px-3 sm:px-4 py-2 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-gold-200">
                <Crown size={15} /> {t('common.platformView')}
              </span>
              <span className="text-slate-300">
                {t('common.platformOn')} {business.accountNumber} — {business.name}
              </span>
              <span className="text-[11px] text-slate-500">{t('common.noLimits')}</span>
              <div className="flex-1" />
              <Link prefetch={false} href="/admin" className="chip chip-on text-[11.5px]">
                <Icon name="store" size={14} /> {t('nav.admin')}
              </Link>
            </div>
          )}

          <main className="p-3 sm:p-4 lg:p-6 min-w-0 flex-1">
            {storageBanner}
            {!allowedPage ? (
              <div className="max-w-md mx-auto mt-16 card card-pad text-center">
                {permDenied ? (
                  <>
                    <div className="text-[16px] font-black text-coral">{tx('مش مسموح بالدخول')}</div>
                    <p className="text-[12.5px] text-slate-400 mt-2">
                      {need
                        ? tx('الصفحة دي محتاجة صلاحية «') + (NEED_LABEL[need] || need) + tx('» ومش متاحة لدورك. كلّم صاحب النشاط لو محتاجها.')
                        : tx('الصفحة دي مش متاحة لدورك. كلّم صاحب النشاط لو محتاجها.')}
                    </p>
                    <Link prefetch={false} href="/dashboard" className="btn-gold inline-flex mt-4">{tx('رجوع للوحة التحكم')}</Link>
                  </>
                ) : pageLockedModule ? (
                  <>
                    <div className="text-[16px] font-black text-gold-300">
                      {tx('الموديول ده مش في باقتك')}
                    </div>
                    <p className="text-[12.5px] text-slate-400 mt-2">
                      {tx('الباقة الحالية مفيهاش «')}
                      {(NEED_LABEL[pageLockedModule] || pageLockedModule)}
                      {tx('». رقّي الباقة عشان تفتحه — بياناتك كلها زي ما هي.')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                      <Link prefetch={false} href="/profile" className="btn-gold">{tx('رقّي الباقة')}</Link>
                      <Link prefetch={false} href="/dashboard" className="btn-dark">{tx('رجوع للوحة التحكم')}</Link>
                    </div>
                  </>
                ) : trialOver ? (
                  <>
                    <div className="text-[16px] font-black text-coral">{tx('تجربتك خلصت — كمّل الاشتراك عشان تكمّل بيع')}</div>
                    <p className="text-[12.5px] text-slate-300 mt-2">
                      {tx('كل بياناتك محفوظة زي ما هي — المنتجات والفواتير والتقارير بتتفرج عليها عادي، اللي متقفل هو البيع بس.')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                      {canManagePlan ? (
                        <Link prefetch={false} href="/profile" className="btn-gold">{tx('كمّل الاشتراك')}</Link>
                      ) : (
                        <span className="text-[12px] text-slate-400">{tx('الاشتراك بيتدار من صاحب النشاط')}</span>
                      )}
                      <Link prefetch={false} href="/dashboard" className="btn-dark">{tx('رجوع للوحة التحكم')}</Link>
                    </div>
                    <p className="text-[11.5px] text-slate-500 mt-3">{tx('التفعيل بيتم مع مالك المنصة.')}</p>
                  </>
                ) : waitingApproval ? (
                  <>
                    <div className="text-[16px] font-black text-gold-300">{tx('تجربتك خلصت — كمّل الاشتراك عشان تكمّل بيع')}</div>
                    <p className="text-[12.5px] text-slate-400 mt-2">
                      {tx('التجربة 15 يوم مجانًا وخلصت. بياناتك وفواتيرك محفوظة زي ما هي — التفعيل بيتم مع مالك المنصة، وبيعود كل حاجة تشتغل من أول دقيقة بعد التفعيل.')}
                    </p>
                    <Link prefetch={false} href="/dashboard" className="btn-gold mt-4 inline-flex">
                      {tx('رجوع للوحة التحكم')}
                    </Link>
                  </>
                ) : null}
              </div>
            ) : branchFlash ? (
              <div className="space-y-3 animate-pulse" aria-busy="true">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-white/5" />)}
                </div>
                <div className="h-64 rounded-2xl bg-white/5" />
              </div>
            ) : (
              <>
                {unsynced.length > 0 && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-400/40 bg-gold-400/10 px-3 py-2 text-[12px] text-gold-100">
                    <span>
                      <b>{tx('معلّق — محتاج رفع للسيرفر')}</b>{' · '}
                      {unsynced.map((u) => u.label).join(' · ')}
                      {' — '}
                      {tx('الحفظ على الجهاز ده بس، ومش هيبان على جهاز تاني لحد ما الرفع ينجح.')}
                      {pushErr ? (
                        <span className="block mt-1 text-coral font-bold" dir="auto">
                          {pushErr}
                        </span>
                      ) : null}
                    </span>
                    <button
                      className="btn-dark px-2.5 py-1 text-[11.5px]"
                      disabled={unsyncing}
                      onClick={async () => {
                        // 507: في وضع العرض مفيش رفع — نسأل الأول قبل ما نكمل
                        if (isDemo()) {
                          const go = await safeConfirm(tx('انت في وضع العرض — مفيش رفع للسحابة. تحب تخرج من الديمو؟'), {
                            ok: tx('اخرج من الديمو')
                          })
                          if (go) {
                            await exitDemo()
                            window.location.href = '/login?reason=signed-out'
                          }
                          return
                        }
                        setUnsyncing(true)
                        setPushErr('')
                        // 494: الزرار كان بيفضل «بيرفع…» للأبد لو الدورة علّقت.
                        // دلوقتي: مهلة 25 ثانية، والخطأ الحقيقي بيتكتب في اللافتة
                        // وفي `mkp-last-sync-result` — والزرار بيرجع لحالته في كل الحالات.
                        const guard = new Promise<{ ok: boolean; error?: string }>((resolve) =>
                          setTimeout(() => resolve({ ok: false, error: 'الرفع واخد أكتر من 25 ثانية — النت بطيء أو السيرفر مش بيرد. جرّب تاني بعد شوية.' }), 25_000)
                        )
                        void Promise.race([cloudSync(), guard])
                          .then((r) => {
                            if (r.ok) {
                              clearUnsynced()
                              setUnsynced([])
                              setPushErr('')
                            } else {
                              const msg = r.error || 'الرفع ماحصلش — من غير رسالة من السيرفر.'
                              setPushErr(msg)
                              saveLastSync({ at: new Date().toISOString(), kind: 'push', ok: false, error: msg })
                            }
                          })
                          .catch((e) => {
                            const msg = String((e as Error)?.message || e).slice(0, 200) || 'الرفع فشل.'
                            setPushErr(msg)
                            saveLastSync({ at: new Date().toISOString(), kind: 'push', ok: false, error: msg })
                          })
                          .finally(() => setUnsyncing(false))
                      }}
                    >
                      <Icon name="refresh" size={14} /> {unsyncing ? tx('بيرفع…') : tx('ارفع دلوقتي')}
                    </button>
                  </div>
                )}
                {/* 360: بانر التجربة — صاحب المطعم لازم يعرف إنه في تجربة وإمتى بتخلص */}
                {business && subscribed && !user?.isPlatformOwner && !isDemo() && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mint/30 bg-mint/10 px-3 py-2 text-[12.5px] font-bold text-mint">
                    <span className="flex items-center gap-2">
                      <Icon name="check" size={15} />
                      <span>
                        {tx('اشتراكك نشط')} — {data.platform?.plans?.find((p) => p.id === business.plan)?.name || tx('باقة')}
                        {business.subscriptionEnd ? ' · ' + tx('لحد') + ' ' + business.subscriptionEnd : ''}
                      </span>
                    </span>
                    <Link prefetch={false} href="/profile" className="text-[12px] underline">{tx('تفاصيل الاشتراك')}</Link>
                  </div>
                )}
                {business && trialActive && !subscribed && !user?.isPlatformOwner && !isDemo() && (
                  <Link prefetch={false}
                    href="/profile"
                    className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[12.5px] font-bold ${
                      trialDaysLeft <= 3
                        ? 'bg-coral/15 border-coral/50 text-coral'
                        : trialDaysLeft <= 7
                          ? 'bg-orange-500/10 border-orange-500/40 text-orange-300'
                          : 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon name="clock" size={15} />
                      <span>
                        {tx('تجربة')} — {tx('فاضل')}{' '}
                        {trialDaysLeft === 2 ? (
                          tx('يومين')
                        ) : (
                          <>
                            <b className="tabular-nums">{trialDaysLeft}</b>{' '}
                            {trialDaysLeft === 1 ? tx('يوم') : trialDaysLeft <= 10 ? tx('أيام') : tx('يوم')}
                          </>
                        )}
                        {trialDaysLeft <= 3 ? ' · ' + tx('آخر أيام التجربة — كمّل الاشتراك عشان البيع مايقفش') : ''}
                      </span>
                    </span>
                    {canManagePlan ? (
                      <span className={trialDaysLeft <= 3 ? 'btn-gold px-2.5 py-1 text-[12px]' : 'text-[12px] underline'}>
                        {tx('كمّل الاشتراك')}
                      </span>
                    ) : (
                      <span className="text-[11.5px] text-slate-400">{tx('الاشتراك بيتدار من صاحب النشاط')}</span>
                    )}
                  </Link>
                )}
                <ScreenBoundary label={tx('حصل خطأ في الشاشة دي')}>{children}</ScreenBoundary>
              </>
            )}
          </main>
        </div>
      </div>
      </ConfirmProvider>
    </ToastProvider>
  )
}


/** A missing dictionary entry shows the Arabic label, never the raw key. */
function navLabel(t: (k: string) => string, key: string, label: string): string {
  const out = t(key)
  return !out || out === key ? label : out
}

/** شاشة إجبارية لتغيير الباسورد — مفيش تخطي، ومفيش بيانات بتتمس */
function ForcePasswordChange({ changeOwnPassword }: { changeOwnPassword: (p: string) => Promise<{ ok: boolean; error?: string }> }) {
  const { tx } = useT()
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setErr('')
    if (p1 !== p2) return setErr(tx('الباسوردين مش زي بعض'))
    setBusy(true)
    const r = await changeOwnPassword(p1)
    setBusy(false)
    if (!r.ok) return setErr(tx('الباسورد 8 حروف على الأقل، فيهم حرف ورقم'))
    window.location.reload()
  }
  return (
    <div className="min-h-screen grid place-items-center p-4 bg-ink-950">
      <div className="card card-pad w-full max-w-[460px] space-y-3">
        <div className="text-[16px] font-black">{tx('لأسباب أمنية لازم تغيّر باسورد حسابك قبل ما تكمل')}</div>
        <p className="text-[12.5px] text-slate-400">
          {tx('حسابك كان على باسورد افتراضي معروف في الكود — غيّره دلوقتي وكل بياناتك وفواتيرك هتفضل زي ما هي.')}
        </p>
        <label className="label">{tx('الباسورد الجديد')}</label>
        <input className="input" dir="ltr" type="password" value={p1} onChange={(e) => setP1(e.target.value)} />
        <label className="label">{tx('تأكيد الباسورد')}</label>
        <input className="input" dir="ltr" type="password" value={p2} onChange={(e) => setP2(e.target.value)} />
        <div className="text-[11px] text-slate-500">{tx('8 حروف على الأقل، فيهم حرف ورقم')}</div>
        {err ? <div className="text-[12px] text-coral font-bold">{err}</div> : null}
        <button className="btn-gold w-full justify-center" disabled={busy} onClick={submit}>
          {busy ? tx('بيتحفظ…') : tx('غيّر الباسورد وكمّل')}
        </button>
      </div>
    </div>
  )
}
