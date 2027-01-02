'use client'
import { safeConfirm } from '@/lib/confirm'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { BUSINESS_TYPES, type Brand, type Business, type Branch } from '@/lib/types'
import { ACCENTS, isHexAccent } from '@/lib/color'
import { WEEK_DAYS, defaultWeekHours } from '@/lib/booking'
import { fmtDate, money, uid } from '@/lib/utils'
import { useT } from '@/i18n/useT'
import { COPIES_MAX, COPIES_MIN, FONT_SIZES, getPrintPrefs, setPrintPrefs, type PrintPrefs } from '@/lib/print'
import { getBackups, type Snapshot } from '@/lib/backup'
import { DEFAULT_LOGO } from '@/components/Logo'
import { fileToLogo } from '@/lib/logo'
import { isDemo } from '@/lib/demo-mode'
import { clearOverwritten, openConflicts, lastSyncResult, lastSyncError, saveLastSync, type OpenConflict } from '@/lib/sync'
import { taxModeOf } from '@/lib/cart'
import { buildUblXml, certificatePublicKey, signInvoice, verifyPrivateKey, zatcaReady, type ZatcaConfig } from '@/lib/zatca'
import { clearZatcaKeys, getZatcaKeys, keyFingerprint, setZatcaKeys } from '@/lib/zatca-keys'
import EtaPanel from '@/components/EtaPanel'
import { PrintTest } from '@/components/PrintTest'
import { HardwarePanel } from '@/components/HardwarePanel'

export default function SettingsPage() {
  const { tx } = useT()
  /**
   * 507: وانت في وضع العرض، أي محاولة مزامنة أو خروج أو إعادة تحميل لازم تسأل
   * الأول — المالك ممكن يكون فاكر نفسه على نشاطه الحقيقي. الحفظ مش ممنوع،
   * بس التنبيه بييجي قبل أي حاجة بتلمس السحابة.
   */
  const demoGuard = async (): Promise<boolean> => {
    if (!isDemo()) return true
    const out = await safeConfirm(tx('انت في وضع العرض — بياناتك هنا تجريبية ومش بتترفع. تحب تخرج من الديمو؟'), {
      ok: tx('اخرج من الديمو')
    })
    if (out) {
      const { exitDemo } = await import('@/lib/demo-mode')
      await exitDemo()
      window.location.href = '/login?reason=signed-out'
    }
    return false
  }

  const { business, businesses, branches, data, user, can, switchBusiness, update, insert, remove, resetDemo, setTheme, persistMany, cloud, setCloud, cloudSignIn, cloudSignUp, cloudSignOut, cloudSync, cloudJoin, reloadFromCloud, currentBlock, pendingCount } = useApp()
  const toast = useToast()
  // 405: المفتاح المحفوظ **مايتعرضش** في الخانة ولا في الـDOM — الخانة للكتابة بس
  // 473: سحب كامل من السحابة
  const [reloading, setReloading] = useState(false)
  const [reloadMsg, setReloadMsg] = useState('')
  // 519: آخر نتيجة مزامنة محفوظة على القرص — تتقرا عند الفتح وبتتحدث بعد كل عملية
  const [lastRes, setLastRes] = useState<ReturnType<typeof lastSyncResult>>(null)
  // 531: آخر خطأ رفع بالكود والنص الخام من السيرفر — بيتعرض زي ما هو
  const [lastErr, setLastErr] = useState<ReturnType<typeof lastSyncError>>(null)
  const [showRaw, setShowRaw] = useState(false)
  useEffect(() => {
    setLastRes(lastSyncResult())
    // 527: النتيجة المحفوظة بتتقرا كل 5 ثواني — عشان السطر يقول **أحدث** دورة،
    // مش نتيجة قديمة من ساعة والمراجع فاكرها الحالة الحالية
    setLastErr(lastSyncError())
    const t = setInterval(() => {
      const next = lastSyncResult()
      setLastRes((prev) => (prev?.at === next?.at ? prev : next))
      const ne = lastSyncError()
      // 576: دورة ناجحة = مفيش خطأ معروض، حتى لو فيه خطأ قديم مسجل
      setLastErr((prev) => (next?.ok ? null : prev?.at === ne?.at ? prev : ne))
    }, 5000)
    return () => clearInterval(t)
  }, [])
  const [aiKeyDraft, setAiKeyDraft] = useState<string>('')
  // 390: لو تعديل على الجهاز ده اتغطى بتعديل أحدث من جهاز تاني — لازم يعرف
  const [overwritten, setOverwritten] = useState<OpenConflict[]>([])
  // ZATCA phase 2: the three steps the integration asks for, kept on the business
  const blankZatca: ZatcaConfig = {
    enabled: false,
    env: 'sandbox',
    sellerNameAr: '',
    sellerNameEn: '',
    vatNumber: business?.taxNumber || '',
    crNumber: business?.commercialRegister || '',
    buildingNumber: '',
    street: '',
    district: '',
    city: '',
    postalCode: '',
    country: 'SA',
    csidSerial: '',
    certificate: '',
    privateKey: ''
  }
  // الشهادة والمفتاح **مش** جزء من الإعداد المتزامن: بيتخزّنوا على الجهاز بس
  const [zc, setZc] = useState<ZatcaConfig>({ ...blankZatca, ...(business?.zatca || {}), certificate: '', privateKey: '' })
  const [localKeys, setLocalKeys] = useState(() => getZatcaKeys(business?.id))
  const [certDraft, setCertDraft] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [showKeyEditor, setShowKeyEditor] = useState(false)
  // الأجهزة اللي حفظت المفتاح قبل الفصل ده: بننقله لمخزن الجهاز ونمسحه من صف النشاط
  useEffect(() => {
    if (!business?.zatca?.privateKey) return
    if (!getZatcaKeys(business.id)) {
      setZatcaKeys(business.id, { certificate: business.zatca.certificate || '', privateKey: business.zatca.privateKey })
      setLocalKeys(getZatcaKeys(business.id))
    }
    update('businesses', business.id, { zatca: { ...business.zatca, privateKey: '', certificate: '' } } as never)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id])
  const [zcMsg, setZcMsg] = useState('')
  const [zcBusy, setZcBusy] = useState(false)
  const [aiKeyMsg, setAiKeyMsg] = useState('')
  const [aiKeyTesting, setAiKeyTesting] = useState(false)
  const [tab, setTab] = useState(() => {
    // /settings?tab=data lands straight on the cloud section
    if (typeof window === 'undefined') return 'business'
    const wanted = new URLSearchParams(window.location.search).get('tab')
    return wanted || 'business'
  })
  // a business saved with a rate but no mode is shown as the mode it actually
  // charges, not as "no tax"
  const [form, setForm] = useState<Business | null>(
    business ? { ...business, taxMode: taxModeOf(business), taxLater: !!business.taxDeferred } : null
  )
  const [branchEdit, setBranchEdit] = useState<Branch | null>(null)
  const [customHex, setCustomHex] = useState('#22c55e')
  const [brandEdit, setBrandEdit] = useState<Brand | null>(null)
  const [pp, setPp] = useState<PrintPrefs>(() => getPrintPrefs())
  const [snaps, setSnaps] = useState<Snapshot[]>([])
  const [cloudUrl, setCloudUrl] = useState('')
  const [cloudKey, setCloudKey] = useState('')
  const [cloudEmail, setCloudEmail] = useState('')
  const [cloudPass, setCloudPass] = useState('')
  const [cloudBusy, setCloudBusy] = useState(false)
  // 520: سطر حالة المزامنة — «الدورة جارية» أو سبب الفشل، مش زرار معطّل بس
  const [syncNote, setSyncNote] = useState('')
  // 520: حرس مستقل — لو أي دورة علّقت، الزرار بيرجع شغال بعد 30 ثانية مهما حصل
  useEffect(() => {
    if (!cloudBusy) return
    const t = setTimeout(() => {
      setCloudBusy(false)
      setSyncNote(tx('الدورة طالت — الزرار رجع شغال، والنتيجة بتتحدث لما تخلص'))
    }, 30_000)
    return () => clearTimeout(t)
  }, [cloudBusy])
  /** 509: نتيجة محاولة الدخول للسحابة — مكتوبة تحت الفورم، مش توست بيطير */
  const [signMsg, setSignMsg] = useState('')
  /**
   * 509: «الجلسة» الحقيقية هي `mkp-cloud-session` على الجهاز — مش `cloud.email`
   * (اللي بيجي من إعدادات المشروع المحفوظة). من غير جلسة، لازم يبان فورم
   * تسجيل الدخول مهما كانت الإعدادات القديمة.
   */
  const [sessionEmail, setSessionEmail] = useState('')
  /** 512: «فيه جلسة» = التوكن موجود فعلًا على الجهاز (مصدر واحد لكل الشاشة) */
  const linked = !!sessionEmail
  // 523: مصدر واحد للحقيقة — لو الستور قال «مفيش جلسة» (توكن مرفوض/refresh فشل)
  // الشاشة مالهاش حق تقول «متصل» لأنها بتقرا نسخة قديمة من التخزين
  useEffect(() => {
    if (cloud.status === 'signed-out' || /signed-out/.test(cloud.error || '')) setSessionEmail('')
  }, [cloud.status, cloud.error])
  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem('mkp-cloud-session')
        const ses = raw ? (JSON.parse(raw) as { email?: string }) : null
        setSessionEmail(ses?.email || '')
      } catch {
        setSessionEmail('')
      }
    }
    read()
    const id = setInterval(read, 5000)
    return () => clearInterval(id)
  }, [])
  const [joinCode, setJoinCode] = useState('')

  useEffect(() => {
    getBackups().then(setSnaps)
  }, [])

  if (!business || !form) return null

  // the screen must show the same mode the cashier actually charges: both read
  // taxModeOf, so a stored rate can never look switched off here
  const taxMode: 'none' | 'inclusive' | 'exclusive' = form.taxMode || taxModeOf(form)
  // 394: **لون البراند مصدره النشاط** (بيتزامن ويظهر على الفاتورة)، والوضع (فاتح/غامق)
  // تفضيل شخصي على الجهاز. قبل كده `user.theme` كان بيغلب، فأي لون بيتحفظ على
  // صف النشاط ماكانش بيبان أبدًا — والشاشة ترجع للقيمة القديمة بعد أي reload.
  const deviceMode = (typeof window !== 'undefined' ? (localStorage.getItem('mkp-device-theme') as 'dark' | 'light' | null) : null) || null
  const themeNow = {
    mode: (deviceMode || user?.theme?.mode || business.theme?.mode || 'dark') as 'dark' | 'light',
    accent: business.theme?.accent || 'gold'
  }
  const mode = themeNow.mode
  const accent = themeNow.accent || 'gold'

  const saveBusiness = () => {
    if (!form.name.trim()) return toast.push(tx('اسم البيزنس مطلوب'), 'err')
    const hasTaxId = !!(form.taxNumber || '').trim()
    const hasRegister = !!(form.commercialRegister || '').trim()
    const exempt = !!form.taxExemptCert || !!form.taxLater
    // 379: البيانات الضريبية مش شرط للبيع — مطلوبة قبل الفاتورة الإلكترونية بس.
    // مطعم لسه مسجلش ضريبيًا لازم يكمّل ويبيع، و«هسجل بعدين» مخرج واضح.
    if (!exempt && (hasTaxId !== hasRegister)) {
      return toast.push(
        tx('الرقم الضريبي والسجل التجاري بيتملّوا مع بعض — كمّل التاني، أو علّم «هسجل بعدين» وكمّل شغلك') ,
        'err'
      )
    }
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) return toast.push(tx('الإيميل مش صحيح'), 'err')
    const patch = {
      ...form,
      taxMode,
      taxInclusive: taxMode === 'inclusive',
      // "no tax" means no rate: leaving a rate behind made the switch lie
      taxRate: taxMode === 'none' ? 0 : form.taxRate,
      // 379: «هسجل بعدين» بيبقى علامة محفوظة — ولما يدخل رقم ضريبي بتتشال
      taxDeferred: hasTaxId ? false : form.taxLater ? true : false,
      taxDeferredAt: hasTaxId ? undefined : form.taxLater ? form.taxDeferredAt || new Date().toISOString() : undefined,
      taxNumber: hasTaxId ? form.taxNumber : '',
      commercialRegister: hasRegister ? form.commercialRegister : '',
      taxExempt: !hasTaxId && !hasRegister && exempt
    }
    update('businesses', form.id, patch)
    // 381: الفورم بيتزامن مع اللي اتحفظ في نفس اللحظة — الشريحة بتتصفّر قبل أي refresh
    setForm({ ...form, ...patch, taxLater: !!patch.taxDeferred } as typeof form)
    // 388: نقول الحقيقة — محلي ولا متزامن
    toast.push(linked ? tx('اتحفظ على الجهاز — بيرفع للسيرفر دلوقتي') : tx('تم حفظ بيانات البيزنس ✓'))
  }

  const myBrands = (data.brands || []).filter((b) => b.businessId === business.id)
  const brandLimit = business.maxBrands || 1

  const saveBrand = () => {
    if (!brandEdit) return
    if (!brandEdit.name.trim()) return toast.push(tx('اسم البراند مطلوب'), 'err')
    const exists = myBrands.some((b) => b.id === brandEdit.id)
    if (!exists && !user?.isPlatformOwner && myBrands.length >= brandLimit) {
      return toast.push(tx('وصلت للحد الأقصى من البراندات في اشتراكك — كلّم مالك المنصة'), 'err')
    }
    if (exists) update('brands', brandEdit.id, brandEdit)
    else insert('brands', brandEdit)
    setBrandEdit(null)
    toast.push(tx('تم حفظ البراند ✓'))
  }

  const saveBranch = () => {
    if (!branchEdit) return
    if (!user?.isPlatformOwner && !branches.some((b) => b.id === branchEdit.id) && branches.length >= (business.maxBranches || 1)) {
      toast.push(tx('وصلت للحد الأقصى من الفروع المسموح في اشتراكك — كلّم مالك المنصة'), 'err')
      return
    }
    if (branches.some((b) => b.id === branchEdit.id)) update('branches', branchEdit.id, branchEdit)
    else insert('branches', branchEdit)
    setBranchEdit(null)
    toast.push(tx('تم حفظ الفرع'))
  }

  // 359: زرار «+ فرع» ميكونش مفعّل وهو مش قادر يضيف — الرسالة تقول السبب والحل
  const branchLimit = business.maxBranches || 1
  const branchAtLimit = !user?.isPlatformOwner && branches.length >= branchLimit

  // الإعدادات مش لأي حد: من غير صلاحية «الإعدادات» الصفحة مش بتتفتح حتى باللينك المباشر
  if (!can('settings')) {
    return (
      <div className="max-w-[560px] mx-auto card card-pad text-center space-y-2">
        <div className="text-[15px] font-black">{tx('الإعدادات مش من صلاحياتك')}</div>
        <p className="text-[12.5px] text-slate-400">{tx('كلّم مالك الحساب لو محتاج صلاحية الإعدادات.')}</p>
        <a className="btn-dark justify-center" href="/dashboard">
          {tx('رجوع للوحة التحكم')}
        </a>
      </div>
    )
  }

  // 391: التعارض بيتحسب **لحظة العرض** من فرق فعلي حقل بحقل — مفيش عدّاد تاريخي،
  // ولو مفيش فرق مفيش تحذير خالص (حتى لو فيه تعارضات قديمة).
  useEffect(() => {
    setOverwritten(openConflicts(data))
  }, [cloud.lastSync, cloud.status, data])

  return (
    <div className="space-y-3 max-w-[1100px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('الإعدادات')}</h1>
        <p className="text-[12.5px] text-slate-400">
          {business.name} · {tx('رقم الحساب')} {business.accountNumber}
        </p>
        {/* 388: حالة الحفظ بصدق — «محفوظ» لوحده مش كفاية لو الرفع لسه ما حصلش */}
        {/* 400: جهاز مش مربوط بالسحابة لازم يقولها — بدل ما يبان محفوظ ومتزامن */}
        {!linked && !(cloud.lastSync && cloud.status !== 'error') ? (
          <p className="text-[11.5px] mt-0.5 text-gold-300">
            {tx('مش متزامن — مفيش جلسة سحابة على الجهاز ده. التعديلات محفوظة هنا بس ومش بتوصل لجهاز تاني')}
          </p>
        ) : null}
        {/* 508: مزامنة نجحت فعلًا = «متزامن» حتى لو الإيميل مش ظاهر في الحالة */}
        {!linked && cloud.lastSync && cloud.status !== 'error' ? (
          <p className="text-[11.5px] mt-0.5 text-mint">
            {tx('متزامن مع السحابة')} — {tx('آخر رفع/سحب ناجح')} {new Date(cloud.lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
          </p>
        ) : null}
        {linked ? (
          <p className={`text-[11.5px] mt-0.5 ${cloud.status === 'ok' ? 'text-mint' : cloud.status === 'error' ? 'text-coral' : 'text-gold-300'}`}>
            {cloud.status === 'pending'
              ? tx('فيه تعديلات لسه مرفوعة للسيرفر — استنى لحظة')
              : cloud.status === 'ok'
              ? overwritten.length
                ? tx('اتزامن — بس فيه تعديل من الجهاز ده اتغطى بتعديل أحدث من جهاز تاني')
                : tx('متزامن — كل تعديلاتك على السيرفر ✓')
              : cloud.status === 'error'
                ? tx('محفوظ على الجهاز — الرفع فشل، بيحاول تاني لوحده')
                : tx('محفوظ على الجهاز — مستني الرفع للسيرفر')}
          </p>
        ) : null}
        {overwritten.length ? (
          <div className="mt-1 space-y-0.5 text-[11.5px] text-coral">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {tx('فيه اختلاف لسه ما اتزامنش')} ({overwritten.length})
              </span>
              <Link href="/audit" className="underline">
                {tx('شوف سجل العمليات')}
              </Link>
              <button
                type="button"
                className="underline text-slate-400"
                onClick={async () => {
                  clearOverwritten()
                  setOverwritten([])
                }}
              >
                {tx('فهمت')}
              </button>
            </div>
            {/* 391: بالحقل — القيمة عندك والقيمة على السيرفر */}
            {overwritten.slice(0, 2).map((c, i) => (
              <div key={c.rowId + c.field + i} className="text-slate-400" dir="auto">
                {/* 525: الأرقام كانت بتبان كأنها آلاف — 151.181 دي كمية عشرية */}
                {c.field}: {(c.local || '(فاضي)').replace(/^"|"$/g, '').slice(0, 30)} ← {(c.remote || '(فاضي)').replace(/^"|"$/g, '').slice(0, 30)}
                {/كمية|مخزون/.test(c.field) ? ' ' + tx('(كمية عشرية — مش آلاف)') : ''}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <Tabs
        tabs={[
          { key: 'business', label: 'النشاط' },
          { key: 'branches', label: 'الفروع', badge: branches.length },
          { key: 'brands', label: 'البراندات', badge: (data.brands || []).filter((b) => b.businessId === business.id).length },
          { key: 'accounts', label: 'الأنشطة والحسابات', badge: businesses.length },
          { key: 'theme', label: 'المظهر' },
          { key: 'identity', label: 'الهوية واللوجو' },
          { key: 'zatca', label: 'ZATCA' },
          { key: 'eta', label: 'الفاتورة الإلكترونية' },
          { key: 'data', label: 'البيانات والمزامنة' }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'business' && (
        <div className="space-y-3">
          <Card className="card-pad space-y-3">
            <SectionTitle title={tx('بيانات البيزنس')} hint={tx('الاسم والرقم الضريبي والسجل التجاري — تظهر على الفاتورة والتقارير الرسمية')} />
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('اسم البيزنس')} required>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label={tx('النشاط')} hint={tx('بيحدده مالك المنصة — مش قابل للتغيير من هنا')}>
                <div className="input flex items-center justify-between text-slate-300">
                  <span>{tx(BUSINESS_TYPES.find((t) => t.key === form.type)?.label || '')}</span>
                  <span className="text-[11px] text-slate-500">{tx('مقفول')}</span>
                </div>
              </Field>
              <Field label={tx('الرقم الضريبي')} hint={tx('اختياري — بس بيتملّى مع السجل التجاري. مطلوب قبل الفاتورة الإلكترونية، تقدر تكمّله بعدين')}>
                <input
                  className="input"
                  dir="ltr"
                  placeholder="3xx-xxx-xxx"
                  value={form.taxNumber || ''}
                  onChange={(e) => setForm({ ...form, taxNumber: e.target.value })}
                />
              </Field>
              <Field label={tx('السجل التجاري')} hint={tx('اختياري — بس بيتملّى مع الرقم الضريبي. مطلوب قبل الفاتورة الإلكترونية، تقدر تكمّله بعدين')}>
                <input
                  className="input"
                  dir="ltr"
                  placeholder={tx('رقم السجل')}
                  value={form.commercialRegister || ''}
                  onChange={(e) => setForm({ ...form, commercialRegister: e.target.value })}
                />
              </Field>
            </div>
            {/* 379: مخرج واضح لمطعم لسه مسجلش ضريبيًا */}
            <div className={`rounded-xl border p-3 space-y-1.5 ${form.taxLater ? 'border-gold-400/50 bg-gold-400/10' : 'border-white/10 bg-ink-850/50'}`}>
              <label className="flex items-center gap-2 cursor-pointer text-[12.5px] font-bold">
                <input
                  type="checkbox"
                  checked={!!form.taxLater}
                  onChange={(e) => setForm({ ...form, taxLater: e.target.checked })}
                />
                {tx('هسجل بعدين')}
              </label>
              <p className="text-[11.5px] text-slate-400">
                {tx('مطلوبة قبل الفاتورة الإلكترونية بس — تقدر تكمّلها بعدين والبيع شغال عادي.')}
              </p>
              {business?.taxDeferred && business.taxDeferredAt && !(form.taxNumber || '').trim() && (
                <p className="text-[11.5px] text-gold-200">
                  {tx('مسجّل عندنا إنك هتسجل بعدين')} — {fmtDate(business.taxDeferredAt)}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-white/10 bg-ink-850/50 p-3 space-y-2">
              <div className="text-[12.5px] font-bold">{tx('شهادة الإعفاء الضريبي / عدم الخضوع')}</div>
              <p className="text-[11.5px] text-slate-400">
                {tx('لو عندك شهادة إعفاء ارفعها هنا — بديل عن الرقم الضريبي والسجل التجاري.')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="btn-dark cursor-pointer">
                  <Icon name="file" size={15} /> {tx('ارفع الشهادة')}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const reader = new FileReader()
                      reader.onload = () => setForm({ ...form, taxExemptCert: String(reader.result), taxExemptCertName: file.name })
                      reader.readAsDataURL(file)
                    }}
                  />
                </label>
                {form.taxExemptCert ? (
                  <>
                    <span className="text-[11.5px] text-mint">{form.taxExemptCertName || tx('شهادة مرفوعة')}</span>
                    <button className="text-[11.5px] text-coral" onClick={() => setForm({ ...form, taxExemptCert: undefined, taxExemptCertName: undefined })}>
                      {tx('مسح')}
                    </button>
                  </>
                ) : (
                  <span className="text-[11.5px] text-slate-500">{tx('مفيش شهادة مرفوعة')}</span>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-white/5">
              <Field label={tx('العنوان')} hint={tx('اختياري — بس مستحسن تكمّله')}>
                <input className="input" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </Field>
              <Field label={tx('التليفون')} hint={tx('اختياري — مستحسن')}>
                <input className="input" dir="ltr" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label={tx('الإيميل')} hint={tx('اختياري — مستحسن')}>
                <input className="input" dir="ltr" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
            </div>
            <p className="text-[11px] text-slate-500">{tx('مستحسن تكمّل العنوان والتليفون والإيميل — بيظهروا للعميل على المنيو والفاتورة.')}</p>
          </Card>

          <Card className="card-pad space-y-3">
            <SectionTitle title={tx('إعدادات الفاتورة والضريبة')} hint={tx('العملة بيحددها مالك المنصة — الباقي من عندك')} />
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('العملة')} hint={tx('بتتحدد من مالك المنصة')}>
                <div className="input flex items-center justify-between text-slate-300">
                  <span>{form.currency}</span>
                  <span className="text-[11px] text-slate-500">{tx('مقفول')}</span>
                </div>
              </Field>
              <Field
                label={tx('طريقة الضريبة')}
                hint={
                  taxMode === 'none'
                    ? tx('مفيش ضريبة: النظام مش بيضيف أي ضريبة على الأسعار.')
                    : taxMode === 'inclusive'
                      ? tx('السعر اللي بتدخله فيه الضريبة — النظام يستخرجها ويعرض قبل الضريبة + الضريبة + الإجمالي.')
                      : tx('السعر اللي بتدخله صافي — النظام يضيف الضريبة ويطلع الإجمالي.')
                }
              >
                <select
                  className="input"
                  value={taxMode}
                  onChange={(e) => setForm({ ...form, taxMode: e.target.value as 'none' | 'inclusive' | 'exclusive' })}
                >
                  <option value="none">{tx('مفيش ضريبة')}</option>
                  <option value="inclusive">{tx('السعر شامل الضريبة')}</option>
                  <option value="exclusive">{tx('السعر غير شامل الضريبة')}</option>
                </select>
              </Field>
              <Field label={tx('نسبة الضريبة %')} hint={taxMode === 'none' ? tx('لسه محددش ضريبة — اختار طريقة الضريبة الأول لو نشاطك عليه ضريبة') : undefined}>
                <input
                  className="input"
                  type="number"
                  dir="ltr"
                  disabled={taxMode === 'none'}
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
                />
              </Field>
              <Field label={tx('توقيت النشاط')} hint={tx('كل تجميع يومي وتقرير وردية بيتحسب بالتوقيت ده — مش بتوقيت الجهاز')}>
                <select
                  className="input"
                  value={form.timezone || 'Africa/Cairo'}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                >
                  {[
                    ['Africa/Cairo', 'مصر'],
                    ['Asia/Riyadh', 'السعودية'],
                    ['Asia/Dubai', 'الإمارات'],
                    ['Asia/Kuwait', 'الكويت'],
                    ['Asia/Qatar', 'قطر'],
                    ['Asia/Bahrain', 'البحرين'],
                    ['Asia/Amman', 'الأردن'],
                    ['Asia/Beirut', 'لبنان'],
                    ['Africa/Casablanca', 'المغرب'],
                    ['Africa/Tunis', 'تونس'],
                    ['Africa/Algiers', 'الجزائر'],
                    ['UTC', 'UTC']
                  ].map(([tz, label]) => (
                    <option key={tz} value={tz}>{tx(label)} — {tz}</option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2 rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2 text-[11.5px] text-slate-300">
                {taxMode === 'none' ? (
                  <span>{tx('مفيش ضريبة: السعر اللي بتدخله هو الإجمالي اللي العميل بيدفعه.')}</span>
                ) : taxMode === 'inclusive' ? (
                  <span>
                    {tx('السعر شامل: لو حطيت 115.00 بـ')} {form.taxRate}% {tx('يبقى قبل الضريبة')} {money(115 / (1 + form.taxRate / 100), form.currency)} · {tx('الضريبة')}{' '}
                    {money(115 - 115 / (1 + form.taxRate / 100), form.currency)} · {tx('الإجمالي')} {money(115, form.currency)}
                  </span>
                ) : (
                  <span>
                    {tx('السعر غير شامل: لو حطيت 100.00 بـ')} {form.taxRate}% {tx('يبقى قبل الضريبة')} {money(100, form.currency)} · {tx('الضريبة')}{' '}
                    {money((100 * form.taxRate) / 100, form.currency)} · {tx('الإجمالي')} {money(100 + (100 * form.taxRate) / 100, form.currency)}
                  </span>
                )}
              </div>
              <Field label={tx('رابط المنيو (slug)')}>
                <input className="input" dir="ltr" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Field label={tx('تذييل الفاتورة')}>
                  <input className="input" value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} />
                  <div className="mt-2 rounded-xl bg-white text-black p-3 text-[11.5px] text-center" dir="rtl">
                    <div className="font-extrabold text-[13px]">{form.name || tx('اسم النشاط')}</div>
                    <div>{form.address || tx('العنوان')}</div>
                    <div dir="ltr">{form.phone || ''}</div>
                    <div>{form.accountNumber}</div>
                    <div className="border-t border-dashed my-1.5" />
                    <div className="text-slate-600">{tx('فاتورة #1001 · مثال')}</div>
                    <div className="border-t border-dashed my-1.5" />
                    <div className="text-[10.5px] text-gray-600">{form.receiptFooter || tx('نص أسفل الفاتورة')}</div>
                  </div>
                </Field>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-slate-500">{tx('الحفظ يدوي — مفيش حفظ تلقائي')}</span>
              <button className="btn-gold" onClick={saveBusiness}>
                {tx('حفظ بيانات البيزنس')}
              </button>
            </div>
          </Card>
        </div>
      )}

      {tab === 'brands' && (
        <div className="space-y-3">
          <Card className="card-pad space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionTitle
                title={tx('البراندات')}
                hint={tx('البراند كيان مستقل عن البيزنس') + '— ' + tx('لكل براند شعاره واسمه وألوانه، والفاتورة تطلع ببراند الفرع')}
              />
              <button
                className="btn-gold shrink-0"
                onClick={() =>
                  setBrandEdit({
                    id: uid('brd'),
                    businessId: business.id,
                    name: '',
                    primaryColor: '#dcaa45',
                    secondaryColor: '#0b1220',
                    active: true
                  })
                }
              >
                <Icon name="plus" size={15} /> {tx('براند')}
              </button>
            </div>
            <div className="text-[11.5px] text-slate-500">
              {tx('البراندات:')} {myBrands.length}/{brandLimit}
              {user?.isPlatformOwner ? ' — ' + tx('مالك المنصة: بدون حد') : myBrands.length >= brandLimit ? ' — ' + tx('وصلت للحد المسموح') : ''}
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {myBrands.map((b) => {
                const used = branches.filter((x) => x.brandId === b.id).length
                return (
                  <div key={b.id} className="rounded-xl border border-white/10 p-3 flex items-center gap-2">
                    <div
                      className="w-10 h-10 rounded-xl grid place-items-center overflow-hidden text-[12px] font-black"
                      style={{ background: b.logo ? 'transparent' : b.primaryColor || '#dcaa45', color: b.secondaryColor || '#0b1220' }}
                    >
                      {b.logo ? <img src={b.logo} alt="" className="w-full h-full object-cover" /> : b.name.slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[12.5px] truncate">{b.name}</div>
                      <div className="text-[10.5px] text-slate-500">{used} {tx('فرع ·')} {tx(b.active ? 'نشط' : 'موقوف')}</div>
                    </div>
                    <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setBrandEdit({ ...b })}>
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      className="p-1.5 rounded-lg hover:bg-white/10 text-coral"
                      onClick={async () => {
                        if (used) return toast.push(tx('البراند مربوط بفرع — غيّر براند الفرع الأول'), 'err')
                        if (!await safeConfirm(tx('حذف براند') + '«' + (b.name) + '»' + tx('؟'))) return
                        remove('brands', b.id)
                        toast.push(tx('تم حذف البراند'))
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                )
              })}
              {myBrands.length === 0 && <div className="text-[11.5px] text-slate-500">{tx('مفيش براندات — ضيف «+ براند»')}</div>}
            </div>
          </Card>

          <Card className="card-pad space-y-2">
            <SectionTitle title={tx('براند كل فرع')} hint={tx('الفاتورة والإيصال بيطلعوا باسم وشعار براند الفرع')} />
            {branches.map((br) => (
              <div key={br.id} className="flex flex-wrap items-center gap-2 justify-between border-b border-white/5 pb-2 last:border-0">
                <span className="text-[12.5px] font-bold">{br.name}</span>
                <select
                  className="input input-sm w-auto"
                  value={br.brandId || ''}
                  onChange={(e) => {
                    update('branches', br.id, { brandId: e.target.value || undefined })
                    toast.push(tx('تم ربط البراند بالفرع ✓'))
                  }}
                >
                  <option value="">{tx('بدون براند')}</option>
                  {myBrands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'business' && (
        <Card className="card-pad">
          <SectionTitle title={tx('الموديولات')} hint={tx('شغّل/اقفل الشاشات اللي بتظهر في القائمة')} />
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {[
              { k: 'pos', l: 'الكاشير' },
              { k: 'tables', l: 'الطاولات والحجوزات' },
              { k: 'appointments', l: 'المواعيد' },
              { k: 'memberships', l: 'الاشتراكات' },
              { k: 'sessions', l: 'الجلسات بالوقت' },
              { k: 'products', l: 'المنتجات والخدمات' },
              { k: 'inventory', l: 'المخزون' },
              { k: 'customers', l: 'العملاء' },
              { k: 'marketing', l: 'التسويق والولاء' },
              { k: 'reports', l: 'التقارير' },
              { k: 'qr', l: 'منيو QR' }
            ].map((m) => {
              const on = (business.modules || []).includes(m.k)
              return (
                <button
                  key={m.k}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-[12.5px] ${on ? 'border-gold-400/50 bg-gold-400/10 text-gold-100' : 'border-white/10 bg-ink-800/60 text-slate-300'}`}
                  onClick={async () => {
                    const next = on ? (business.modules || []).filter((x) => x !== m.k) : [...(business.modules || []), m.k]
                    update('businesses', business.id, { modules: next })
                    toast.push(tx('تم التحديث'))
                  }}
                >
                  <span>{tx(m.l)}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${on ? 'bg-mint/20 text-mint' : 'bg-white/5 text-slate-500'}`}>{tx(on ? 'مفعّل' : 'مطفي')}</span>
                </button>
              )
            })}
          </div>
        </Card>
      )}

      {tab === 'branches' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={branchAtLimit ? 'btn-gold opacity-40 cursor-not-allowed' : 'btn-gold'}
              disabled={branchAtLimit}
              title={branchAtLimit ? tx('وصلت لحد الباقة — رقّي الباقة عشان تفتح فروع أكتر') : ''}
              onClick={async () => {
                setBranchEdit({ id: uid('br'), businessId: business.id, name: '', chairs: business.type === 'salon' ? 3 : 0, hours: defaultWeekHours(), active: true })
              }}
            >
              <Icon name="plus" size={16} /> {tx('فرع')}
            </button>
            <span className={`text-[12px] ${!user?.isPlatformOwner && branches.length >= (business.maxBranches || 1) ? 'text-coral font-bold' : 'text-slate-500'}`}>
              {tx('الفروع:')} {branches.length}/{branchLimit}
              {user?.isPlatformOwner
                ? ' — ' + tx('مالك المنصة: بدون حد')
                : branchAtLimit
                  ? ' — ' + tx('وصلت لحد الباقة — رقّي الباقة عشان تضيف فرع')
                  : ''}
            </span>
          </div>
          <div className="space-y-2.5">
            {branches.map((b) => (
              <Card key={b.id} className="card-pad">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <div className="font-bold text-[13.5px]">{b.name}</div>
                    <div className="text-[11.5px] text-slate-400">
                      {b.address || tx('بدون عنوان')} · {b.chairs || 1} {tx('كرسي')}
                      {b.chairs ? '' : ' ' + tx('(افتراضي — ظبطه من تعديل الفرع)')} · {data.tables.filter((t) => t.branchId === b.id).length} {tx('طاولة')} · {data.sales.filter((x) => x.branchId === b.id && x.status === 'paid').length} {tx('فاتورة')}
                      {' · '}
                      {tx('ترقيم الفواتير:')} <b dir="ltr">{b.invoicePrefix || ''}{b.invoiceStart || 1001}</b> {tx('وبيزيد لوحده')}
                    </div>
                    <div className="text-[11.5px] text-slate-500 mt-0.5">
                      {tx('مواعيد العمل:')}{' '}
                      {(() => {
                        const days = WEEK_DAYS.map((d, i) => ({ d, h: b.hours?.[String(i)] }))
                        const open = days.filter((x) => x.h && !x.h.closed)
                        if (!open.length) return <span className="text-coral">{tx('مش مظبوطة — اضغط «مواعيد العمل»')}</span>
                        const first = open[0].h!
                        const same = open.every((x) => x.h!.open === first.open && x.h!.close === first.close)
                        return (
                          <b className="text-slate-300" dir="ltr">
                            {same ? `${first.open} — ${first.close}` : `${open.length} ${open.length === 1 ? tx('يوم') : tx('أيام')} ${tx('بأوقات مختلفة')}`}
                          </b>
                        )
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button className="btn-dark px-2 py-1 text-[11.5px]" onClick={() => setBranchEdit({ ...b, hours: b.hours || defaultWeekHours() })}>
                      <Icon name="clock" size={13} /> {tx('مواعيد العمل')}
                    </button>
                    <button className="p-1.5 rounded-lg hover:bg-white/10" aria-label={tx('تعديل الفرع')} onClick={() => setBranchEdit({ ...b, hours: b.hours || defaultWeekHours() })}>
                      <Icon name="edit" size={15} />
                    </button>
                    {branches.length > 1 && (
                      <button className="p-1.5 rounded-lg hover:bg-white/10 text-coral" onClick={async () => { if (!await safeConfirm(tx('حذف') + ' «' + b.name + '» ' + tx('؟'))) return; remove('branches', b.id) }}>
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {tab === 'accounts' && (
        <>
          <Card className="card-pad">
            <SectionTitle title={tx('أنشطتك')} hint={tx('كل نشاط له رقم حساب مستقل وعزل كامل في البيانات')} />
            <div className="space-y-1.5">
              {businesses.map((b) => (
                <div key={b.id} className={`flex items-center gap-2 p-2.5 rounded-xl ${b.id === business.id ? 'bg-gold-400/10 border border-gold-400/30' : 'bg-ink-800/60'}`}>
                  <div className="flex-1">
                    <div className="font-bold text-[13px]">{b.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {b.accountNumber} · {tx(BUSINESS_TYPES.find((t) => t.key === b.type)?.label || '')}
                    </div>
                  </div>
                  {b.id === business.id ? <Badge tone="gold">{tx('الحالي')}</Badge> : <button className="btn-dark px-2 py-1" onClick={() => switchBusiness(b.id)}>{tx('تبديل')}</button>}
                </div>
              ))}
            </div>
            <p className="text-[11.5px] text-slate-500 mt-3">
              {tx('إنشاء حساب نشاط جديد ورقم حسابه متاح من صفحة «إدارة الحسابات» لمالك المنصة فقط.')}
            </p>
          </Card>
        </>
      )}

      {tab === 'theme' && (
        <Card className="card-pad space-y-4">
          <SectionTitle title={tx('المظهر')} hint={tx('الاختيار بيتحفظ لحسابك ويفضل بعد إعادة التحميل')} />
          <div>
            <div className="label">{tx('الوضع')}</div>
            <div className="seg w-fit">
              {[
                { k: 'dark', label: 'غامق' },
                { k: 'light', label: 'فاتح' },
                { k: 'auto', label: 'تلقائي (النظام)' }
              ].map((m) => (
                <button
                  key={m.k}
                  className={`seg-btn ${(user?.theme?.mode || business.theme?.mode || 'dark') === m.k ? 'seg-btn-on' : ''}`}
                  onClick={() => setTheme({ mode: m.k as never, accent: user?.theme?.accent || business.theme?.accent || 'gold' })}
                >
                  {tx(m.label)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="label">{tx('اللون الأساسي')}</div>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => {
                const active = accent === a.k
                return (
                  <button
                    key={a.k}
                    onClick={() => setTheme({ mode: mode as never, accent: a.k })}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[12.5px] ${active ? 'border-white/40 bg-white/10' : 'border-white/10 bg-ink-800/60'}`}
                  >
                    <span className="w-4 h-4 rounded-full ring-1 ring-black/20" style={{ background: a.c }} />
                    {tx(a.label)}
                    {active && <Icon name="check" size={14} />}
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <div className="label">{tx('لون مخصص')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={customHex}
                onChange={(e) => setTheme({ mode: mode as never, accent: e.target.value })}
                className="h-11 w-14 rounded-xl border border-white/15 bg-ink-800/60 p-1 cursor-pointer"
                aria-label={tx('اختيار لون مخصص')}
              />
              <input
                className="input w-32 text-center font-mono"
                value={customHex}
                onChange={(e) => {
                  const v = e.target.value
                  setCustomHex(v)
                  if (/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(v.trim())) setTheme({ mode: mode as never, accent: v.trim() })
                }}
                placeholder="#22c55e"
              />
              {isHexAccent(accent) && (
                <span className="chip chip-on text-[11.5px]">
                  <Icon name="check" size={13} /> {tx('اللون المخصص شغّال')}
                </span>
              )}
              <button
                className="btn-ghost text-[12px]"
                onClick={async () => {
                  setCustomHex('#22c55e')
                  setTheme({ mode: mode as never, accent: 'gold' })
                }}
              >
                {tx('رجوع للذهبي')}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">{tx('اكتب كود اللون (HEX) أو اختار من عجلة الألوان — التباين بيتظبط أوتوماتيك في الفاتح والغامق.')}</p>
          </div>
          <p className="text-[11.5px] text-slate-500">{tx('اللون بيتطبق على الأزرار والهيدر والجرافات والشرائط في كل الشاشات.')}</p>
          <div className="pt-3 border-t border-white/10">
            <SectionTitle title={tx('إعدادات الطباعة')} hint={tx('مقاس ورق الفاتورة وعدد النسخ وحجم الخط')} />
            <div className="grid sm:grid-cols-3 gap-2 mt-2">
              <div>
                <div className="label">{tx('مقاس الورق')}</div>
                <select
                  className="input"
                  value={pp.paper}
                  onChange={(e) => {
                    const next = { ...pp, paper: e.target.value as PrintPrefs['paper'] }
                    setPp(next)
                    setPrintPrefs(next)
                  }}
                >
                  <option value="58">58mm</option>
                  <option value="80">80mm</option>
                  <option value="a4">A4</option>
                </select>
              </div>
              <div>
                <div className="label">{tx('عدد النسخ')}</div>
                <input
                  className="input"
                  type="number"
                  dir="ltr"
                  min={COPIES_MIN}
                  max={COPIES_MAX}
                  value={pp.copies}
                  onChange={(e) => {
                    const n = Math.min(COPIES_MAX, Math.max(COPIES_MIN, Math.round(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : 1)))
                    const next = { ...pp, copies: n }
                    setPp(next)
                    setPrintPrefs(next)
                  }}
                />
                <div className="text-[10.5px] text-slate-500 mt-1">{tx('من 0 لـ 100 نسخة — الافتراضي 1')}</div>
              </div>
              <div>
                <div className="label">{tx('حجم الخط')}</div>
                <select
                  className="input"
                  value={pp.fontSize}
                  onChange={(e) => {
                    const next = { ...pp, fontSize: Number(e.target.value) }
                    setPp(next)
                    setPrintPrefs(next)
                  }}
                >
                  {FONT_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <div className="text-[10.5px] text-slate-500 mt-1">{tx('نفس مقاسات الوورد والإكسل — أصغر مقاس 5')}</div>
              </div>
            </div>
            <p className="text-[11.5px] text-slate-500 mt-2">
              {tx('الإعداد بيتحفظ على الجهاز ده، وبيتطبق على طباعة الفواتير من الكاشير والطلبات.')}
            </p>
          </div>
          <PrintTest
            shopName={business?.name || 'Mina King POS'}
            vatNumber={business?.taxNumber}
            paper={(pp.paper === '58' ? '58' : pp.paper === 'a4' ? 'a4' : '80') as '58' | '80' | 'a4'}
          />
          <HardwarePanel />
        </Card>
      )}



      {tab === 'identity' && (
        <Card className="card-pad space-y-3">
          <SectionTitle
            title={tx('لوجو النشاط')}
            hint={tx('اللوجو بيظهر في شريط التطبيق وشاشة الدخول والفاتورة')}
          />
          {user?.isPlatformOwner && (
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="text-[12.5px] font-bold">{tx('لينك فيديوهات الشرح (Linktree)')}</div>
              <p className="text-[11.5px] text-slate-400">{tx('الزرار بيفتح من الأيقونة الجنب الإشعارات، وبيظهر لمالك الحساب بس.')}</p>
              <input
                className="input"
                dir="ltr"
                placeholder={tx('حط اللينك هنا لما تجهزه')}
                value={business.linktreeUrl || ''}
                onChange={(e) => update('businesses', business.id, { linktreeUrl: e.target.value })}
              />
            </div>
          )}
          <div className="rounded-xl border border-gold-400/25 bg-gold-400/5 p-3 space-y-2">
            <div className="text-[12.5px] font-bold">{tx('مساعد ملك التعليم — مفتاح Gemini')}</div>
            <p className="text-[11.5px] text-slate-400 leading-6">
              {tx('المساعد بيجاوب من محتوى «ملك التعليم» من غير مفتاح. لو حطيت مفتاح Gemini المجاني بتاعك، بيرد ردود أذكى على أسئلة فريقك.')}
            </p>
            {business.aiKey ? (
              <div className="flex items-center gap-2">
                <code dir="ltr" className="px-2 py-1 rounded-lg bg-black/40 text-[12px] tracking-widest">
                  ••••{(business.aiKey || '').slice(-4)}
                </code>
                <span className="text-[11px] text-slate-400">{tx('مفتاح محفوظ — مش بيتعرض')}</span>
                <button
                  className="btn-dark py-1 px-2.5 text-[11.5px]"
                  onClick={async () => {
                    setAiKeyDraft(' ')
                    setAiKeyMsg('')
                  }}
                >
                  {tx('استبدال المفتاح')}
                </button>
              </div>
            ) : null}
            {!business.aiKey || aiKeyDraft.trim() ? (
              <input
                className="input"
                dir="ltr"
                placeholder="AIza..."
                value={aiKeyDraft.trim() ? aiKeyDraft : ''}
                onChange={(e) => {
                  setAiKeyDraft(e.target.value)
                  setAiKeyMsg('')
                }}
              />
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="btn-gold py-1 px-2.5 text-[11.5px]"
                onClick={async () => {
                  update('businesses', business.id, { aiKey: aiKeyDraft.trim() })
                  setAiKeyDraft('')
                  setAiKeyMsg(tx('تم حفظ المفتاح على الحساب'))
                  toast.push(tx('تم حفظ المفتاح'))
                }}
              >
                {tx('حفظ المفتاح')}
              </button>
              <button
                className="btn-dark py-1 px-2.5 text-[11.5px]"
                disabled={aiKeyTesting || !aiKeyDraft.trim()}
                onClick={async () => {
                  setAiKeyTesting(true)
                  setAiKeyMsg('')
                  try {
                    const res = await fetch(
                      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(aiKeyDraft.trim())}`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'قول تمام بس' }] }] })
                      }
                    )
                    if (res.ok) setAiKeyMsg(tx('الاتصال شغال ✓ — المفتاح مقبول'))
                    else if (res.status === 400 || res.status === 403) setAiKeyMsg(tx('المفتاح مرفوض — راجع إنك نسخته كامل'))
                    else setAiKeyMsg(`${tx('رد غير متوقع')} (${res.status})`)
                  } catch {
                    setAiKeyMsg(tx('مش قادر أوصل لجوجل — راجع النت'))
                  }
                  setAiKeyTesting(false)
                }}
              >
                {aiKeyTesting ? tx('بيختبر...') : tx('اختبار الاتصال')}
              </button>
              {business.aiKey ? (
                <button
                  className="btn-dark py-1 px-2.5 text-[11.5px] text-coral-300"
                  onClick={async () => {
                    update('businesses', business.id, { aiKey: undefined })
                    setAiKeyDraft('')
                    setAiKeyMsg(tx('اتمسح — المساعد رجع للبحث المحلي'))
                  }}
                >
                  {tx('امسح المفتاح')}
                </button>
              ) : null}
            </div>
            {aiKeyMsg && <div className="text-[11.5px] text-gold-200">{aiKeyMsg}</div>}
            <p className="text-[11px] text-slate-500 leading-6">
              {tx('المفتاح بيتحفظ مع إعدادات حسابك (زي باقي بيانات الحساب) وبيستخدم من المتصفح بس. تقدر تمسحه في أي وقت.')}
            </p>
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-[11.5px] text-gold-300 underline">
              {tx('هات مفتاح Gemini مجاني من Google AI Studio')}
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-24 h-24 rounded-2xl bg-ink-850 border border-white/10 grid place-items-center overflow-hidden">
              <img src={business.logo || DEFAULT_LOGO} alt="logo" className="w-full h-full object-contain" />
            </div>
            <div className="flex-1 min-w-[220px] space-y-2">
              <p className="text-[12px] text-slate-400">
                {tx('ارفع صورة مربعة (PNG أو JPG). بنصغّرها تلقائيًا لـ512 بكسل وبتتحفظ على الجهاز — مش محتاج نت.')}
              </p>
              <div className="flex flex-wrap gap-2">
                <label className="btn-gold cursor-pointer">
                  <Icon name="download" size={16} /> {tx('ارفع لوجو')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.currentTarget.value = ''
                      if (!file || !business) return
                      if (!file.type.startsWith('image/')) {
                        toast.push(tx('الملف لازم يكون صورة'), 'err')
                        return
                      }
                      try {
                        const dataUrl = await fileToLogo(file)
                        update('businesses', business.id, { logo: dataUrl })
                        setForm((f) => (f ? { ...f, logo: dataUrl } : f))
                        toast.push(tx('تم تحديث اللوجو ✓'))
                      } catch {
                        toast.push(tx('مش قادر أقرأ الصورة — جرّب صورة تانية'), 'err')
                      }
                    }}
                  />
                </label>
                {business.logo && (
                  <button
                    className="btn-dark"
                    onClick={async () => {
                      update('businesses', business.id, { logo: undefined })
                      setForm((f) => (f ? { ...f, logo: undefined } : f))
                      toast.push(tx('رجعنا اللوجو الافتراضي'))
                    }}
                  >
                    <Icon name="refresh" size={15} /> {tx('اللوجو الافتراضي')}
                  </button>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                {business.logo ? tx('اللوجو الحالي مرفوع من جهازك') : tx('دلوقتي بتستخدم لوجو Mina King POS')}
              </div>
            </div>
          </div>
        </Card>
      )}

      {tab === 'zatca' && (() => {
        const cfg = business?.zatca || null
        const ready = zatcaReady(cfg, localKeys)
        const unsigned = data.sales
          .filter((x) => x.businessId === business?.id && x.status === 'paid' && !x.zatca)
          .slice(-50)
        const signed = data.sales
          .filter((x) => x.businessId === business?.id && !!x.zatca)
          .slice(-10)
          .reverse()
        // 518: سلسلة ZATCA — كل فاتورة مدفوعة ليها UUID وICV وهاش، وPIH بتاعها
        // لازم يساوي هاش اللي قبلها بالترتيب. الفحص ده هو الدليل، مش الوعد.
        /**
         * 557: **كل مستندات السلسلة** — الفواتير (مدفوعة/مرتجعة/ملغاة) وإشعارات
         * الدائن، مرتبة بالـICV. قبل كده الفواتير المرتجعة كانت تختفي من العرض
         * فيبان فراغ في الترقيم و«السلسلة سليمة» مضللة.
         */
        type ChainDoc = {
          key: string
          kind: 'invoice' | 'credit'
          icv: number
          uuid: string
          hash: string
          pih: string
          at: string
          number: number
          state: 'paid' | 'refunded' | 'void' | 'credit'
          amount: number
          sent: boolean
        }
        const chainDocs: ChainDoc[] = []
        for (const x of data.sales) {
          if (x.businessId !== business?.id) continue
          if (x.zatcaChain) {
            chainDocs.push({
              key: x.id,
              kind: 'invoice',
              icv: Number(x.icv) || 0,
              uuid: x.zatcaChain.uuid,
              hash: x.zatcaChain.hash,
              pih: x.zatcaChain.pih,
              at: x.zatcaChain.at || x.at,
              number: Number(x.number) || 0,
              state: x.status === 'void' ? 'void' : x.status === 'refunded' ? 'refunded' : 'paid',
              amount: x.total,
              sent: x.zatca?.status === 'sent'
            })
          }
          for (const [i, c] of (x.creditNotes || []).entries()) {
            chainDocs.push({
              key: `${x.id}-cn${i}`,
              kind: 'credit',
              icv: Number(c.icv) || 0,
              uuid: c.uuid,
              hash: c.hash,
              pih: c.pih,
              at: c.at,
              number: Number(x.number) || 0,
              state: 'credit',
              amount: c.amount,
              sent: c.status === 'sent'
            })
          }
        }
        chainDocs.sort((a, b) => a.icv - b.icv)
        const chainBroken: number[] = []
        chainDocs.forEach((x, i) => {
          if (i === 0) return
          const prev = chainDocs[i - 1]
          if ((x.pih || '') !== (prev.hash || '')) chainBroken.push(x.icv)
        })
        const lastChain = chainDocs[chainDocs.length - 1]
        const chainSales = chainDocs
        const saveZc = (patch: Partial<ZatcaConfig>) => {
          // المفتاح والشهادة بيتمسحوا من النسخة اللي بتتزامن قبل الحفظ
          const next = { ...zc, ...patch, certificate: '', privateKey: '' }
          setZc(next)
          if (business) update('businesses', business.id, { zatca: next } as never)
        }
        const saveKeysOnDevice = async () => {
          if (!business) return
          if (!certDraft.trim() || !keyDraft.trim()) return toast.push(tx('الصق الشهادة والمفتاح الأول'), 'err')
          setZcBusy(true)
          const k = await verifyPrivateKey(keyDraft)
          const c = await certificatePublicKey(certDraft)
          setZcBusy(false)
          if (!k.ok) return setZcMsg(k.error || '')
          if (!c.ok) return setZcMsg(c.error || '')
          setZatcaKeys(business.id, { certificate: certDraft.trim(), privateKey: keyDraft.trim() })
          setLocalKeys(getZatcaKeys(business.id))
          setCertDraft('')
          setKeyDraft('')
          setShowKeyEditor(false)
          setZcMsg(tx('المفتاح والشهادة محفوظين على الجهاز ✓'))
          saveZc({ verifiedAt: new Date().toISOString() })
          toast.push(tx('المفتاح والشهادة محفوظين على الجهاز ✓'))
        }
        const checkKeys = async () => {
          const keys = localKeys || (keyDraft ? { privateKey: keyDraft, certificate: certDraft } : null)
          if (!keys?.privateKey) return setZcMsg(tx('مفيش مفتاح محفوظ على الجهاز'))
          setZcBusy(true)
          const k = await verifyPrivateKey(keys.privateKey)
          const c = await certificatePublicKey(keys.certificate)
          setZcBusy(false)
          if (!k.ok) return setZcMsg(k.error || '')
          if (!c.ok) return setZcMsg(c.error || '')
          setZcMsg(tx('المفتاح والشهادة مقروءين ✓'))
        }
        const signPending = async () => {
          if (!cfg || !ready || !localKeys) return toast.push(tx('كمّل الخطوة التانية (الشهادة والمفتاح) الأول'), 'err')
          if (!unsigned.length) return toast.push(tx('مفيش فواتير محتاجة توقيع'), 'err')
          setZcBusy(true)
          let done = 0
          for (const sale of unsigned) {
            try {
              const xml = buildUblXml({
                cfg,
                number: sale.number,
                at: sale.at,
                sellerName: cfg.sellerNameAr || business?.name || '',
                lines: (sale.lines || []).map((l) => ({ name: l.name, qty: l.qty, price: l.price })),
                subtotal: sale.subtotal,
                discount: sale.discount,
                tax: sale.tax,
                total: sale.total - (sale.tip || 0)
              })
              // eslint-disable-next-line no-await-in-loop
              const signedSale = await signInvoice({
                cfg,
                privateKey: localKeys.privateKey,
                certificate: localKeys.certificate,
                xml,
                at: sale.at,
                totalWithVat: sale.total - (sale.tip || 0),
                vatAmount: sale.tax || 0,
                sellerName: cfg.sellerNameAr || business?.name || ''
              })
              update('sales', sale.id, { zatca: signedSale } as never)
              done++
            } catch (e) {
              update('sales', sale.id, {
                zatca: { hash: '', signature: '', qr: '', signedAt: new Date().toISOString(), status: 'failed', note: String((e as Error)?.message || e).slice(0, 120) }
              } as never)
            }
          }
          setZcBusy(false)
          toast.push(`${tx('اتوقعت')} ${done} ${tx('فاتورة')}`)
        }
        return (
          <>
            <Card className="card-pad space-y-3">
              <SectionTitle
                title={tx('ZATCA — الخطوة 1: بيانات المنشأة')}
                hint={tx('نفس البيانات اللي في شهادة التسجيل الضريبي — بتتحط في الفاتورة الإلكترونية')}
                action={
                  <Badge tone={zc.vatNumber && zc.sellerNameAr ? 'mint' : 'gold'}>
                    {zc.vatNumber && zc.sellerNameAr ? tx('متظبطة') : tx('ناقصة')}
                  </Badge>
                }
              />
              <div className="grid sm:grid-cols-2 gap-2">
                <Field label={tx('اسم البائع بالعربي')}>
                  <input
                    className="input"
                    value={zc.sellerNameAr}
                    onChange={(e) => {
                      // 397: الحفظ في صف النشاط **مع الكتابة** — onBlur كان بياخد
                      // نسخة قديمة من الحالة فالاسم كان بيضيع
                      const next = { ...zc, sellerNameAr: e.target.value }
                      setZc(next)
                      if (business) update('businesses', business.id, { zatca: { ...next, certificate: '', privateKey: '' } } as never)
                    }}
                  />
                </Field>
              <Field label={tx('حد اعتماد الخصم — نسبة %')}>
                <input
                  className="input tabular-nums"
                  dir="ltr"
                  inputMode="decimal"
                  value={String(business.discountApprovalPct ?? 20)}
                  onChange={(e) => update('businesses', business.id, { discountApprovalPct: Number(e.target.value) || 0 } as never)}
                />
              </Field>
              <Field label={tx('حد اعتماد الخصم — مبلغ')}>
                <input
                  className="input tabular-nums"
                  dir="ltr"
                  inputMode="decimal"
                  value={String(business.discountApprovalAmount ?? 50)}
                  onChange={(e) => update('businesses', business.id, { discountApprovalAmount: Number(e.target.value) || 0 } as never)}
                />
              </Field>
              <Field label={tx('السماح بالبيع من غير وردية مفتوحة')}>
                <select
                  className="input"
                  value={business.allowSaleWithoutShift ? '1' : '0'}
                  onChange={(e) => update('businesses', business.id, { allowSaleWithoutShift: e.target.value === '1' } as never)}
                >
                  <option value="0">{tx('لأ — لازم وردية')}</option>
                  <option value="1">{tx('نعم — مسموح')}</option>
                </select>
              </Field>
                <Field label={tx('اسم البائع بالإنجليزي')}>
                  <input
                    className="input"
                    dir="ltr"
                    value={zc.sellerNameEn}
                    onChange={(e) => {
                      const next = { ...zc, sellerNameEn: e.target.value }
                      setZc(next)
                      if (business) update('businesses', business.id, { zatca: { ...next, certificate: '', privateKey: '' } } as never)
                    }}
                  />
                </Field>
                <Field label={tx('الرقم الضريبي')}>
                  <input className="input" dir="ltr" value={zc.vatNumber} onChange={(e) => setZc({ ...zc, vatNumber: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('السجل التجاري')}>
                  <input className="input" dir="ltr" value={zc.crNumber} onChange={(e) => setZc({ ...zc, crNumber: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('رقم المبنى')}>
                  <input className="input" dir="ltr" value={zc.buildingNumber} onChange={(e) => setZc({ ...zc, buildingNumber: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('الشارع')}>
                  <input className="input" value={zc.street} onChange={(e) => setZc({ ...zc, street: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('الحي')}>
                  <input className="input" value={zc.district} onChange={(e) => setZc({ ...zc, district: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('المدينة')}>
                  <input className="input" value={zc.city} onChange={(e) => setZc({ ...zc, city: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('الرمز البريدي')}>
                  <input className="input" dir="ltr" value={zc.postalCode} onChange={(e) => setZc({ ...zc, postalCode: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
                <Field label={tx('الدولة')} hint={tx('كود الدولة بحرفين')}>
                  <input className="input" dir="ltr" value={zc.country} onChange={(e) => setZc({ ...zc, country: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
              </div>
            </Card>

            <Card className="card-pad space-y-3">
              <SectionTitle
                title={tx('ZATCA — الخطوة 2: الشهادة والمفتاح')}
                hint={tx('بتطلع من بوابة فاتورة (CSID). المفتاح والشهادة بيتحفظوا على الجهاز ده — المفتاح مش بيتزامن أبدًا')}
                action={<Badge tone={localKeys ? 'mint' : 'gold'}>{localKeys ? tx('محفوظ على الجهاز') : tx('مش محفوظ')}</Badge>}
              />
              <div className="grid sm:grid-cols-2 gap-2">
                <Field label={tx('البيئة')}>
                  <select className="input" value={zc.env} onChange={(e) => saveZc({ env: e.target.value as ZatcaConfig['env'] })}>
                    <option value="sandbox">{tx('تجريبية (Simulation)')}</option>
                    <option value="production">{tx('إنتاج (Production)')}</option>
                  </select>
                </Field>
                <Field label={tx('رقم الشهادة (CSID Serial)')}>
                  <input className="input" dir="ltr" value={zc.csidSerial} onChange={(e) => setZc({ ...zc, csidSerial: e.target.value })} onBlur={() => saveZc({})} />
                </Field>
              </div>
              {localKeys && !showKeyEditor ? (
                <div className="rounded-xl border border-white/10 bg-ink-800/50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="mint">{tx('محفوظ على الجهاز')}</Badge>
                    <span className="text-[11.5px] text-slate-400">
                      {tx('بصمة المفتاح:')} <b dir="ltr">{keyFingerprint(localKeys)}</b>
                    </span>
                    <span className="text-[11.5px] text-slate-500">••••••••••••••••</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {tx('المفتاح الخاص بيتخزّن على الجهاز ده بس — مش بيتزامن ولا بيترفع للسحابة. على جهاز تاني هتلزق الشهادة والمفتاح من جديد.')}
                  </p>
                  <div className="flex gap-1.5">
                    <button className="chip" onClick={() => setShowKeyEditor(true)}>
                      {tx('تغيير المفتاح')}
                    </button>
                    <button
                      className="chip text-coral-300"
                      onClick={async () => {
                        if (!business) return
                        if (!await safeConfirm(tx('مسح المفتاح والشهادة من الجهاز ده؟ التوقيع هيقف لحد ما تلزقهم تاني.'))) return
                        clearZatcaKeys(business.id)
                        setLocalKeys(null)
                        setZcMsg(tx('اتمسحوا من الجهاز'))
                      }}
                    >
                      {tx('مسح من الجهاز')}
                    </button>
                    <button className="chip" disabled={zcBusy} onClick={checkKeys}>
                      {tx('تحقق من المفتاح والشهادة')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <Field label={tx('الشهادة (PEM)')} hint={tx('BEGIN CERTIFICATE')}>
                    <textarea className="input font-mono text-[11px] h-24" dir="ltr" value={certDraft} onChange={(e) => setCertDraft(e.target.value)} />
                  </Field>
                  <Field label={tx('المفتاح الخاص (PKCS#8)')} hint={tx('BEGIN PRIVATE KEY — بيتحفظ على الجهاز ده بس، مش في السحابة')}>
                    <textarea className="input font-mono text-[11px] h-24" dir="ltr" value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} />
                  </Field>
                  <div className="flex items-center gap-2">
                    <button className="btn-gold" disabled={zcBusy} onClick={saveKeysOnDevice}>
                      {tx('احفظ على الجهاز')}
                    </button>
                    {localKeys ? (
                      <button className="btn-dark" onClick={() => setShowKeyEditor(false)}>
                        {tx('إلغاء')}
                      </button>
                    ) : null}
                    {zcMsg ? <span className="text-[11.5px] text-slate-400">{tx(zcMsg)}</span> : null}
                  </div>
                </>
              )}
            </Card>

            <Card className="card-pad space-y-3">
              <SectionTitle
                title={tx('ZATCA — الخطوة 3: التوقيع والإرسال')}
                hint={tx('التوقيع بيحصل على جهازك بمفتاحك — الفاتورة الموقعة بتحمل hash وتوقيع وQR تسعة حقول')}
                action={
                  <Badge tone={ready ? 'mint' : 'coral'}>
                    {ready
                      ? tx('جاهز للتوقيع')
                      : tx('محتاج كمان') +
                        ': ' +
                        [
                          !(cfg?.vatNumber || zc.vatNumber) ? tx('الرقم الضريبي') : '',
                          !localKeys ? tx('الشهادة والمفتاح') : '',
                          !cfg?.enabled ? tx('تفعيل التوقيع') : ''
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </Badge>
                }
              />
              <div className="flex flex-wrap items-center gap-2">
                <button className={`chip ${zc.enabled ? 'chip-on' : ''}`} onClick={() => saveZc({ enabled: !zc.enabled })}>
                  {tx(zc.enabled ? 'التوقيع مفعّل' : 'فعّل التوقيع')}
                </button>
                <button className="btn-gold" disabled={zcBusy || !ready} onClick={signPending}>
                  {tx('وقّع الفواتير غير الموقعة')} ({unsigned.length})
                </button>
              </div>
              {!ready ? (
                <p className="text-[11.5px] text-slate-500">
                  {tx('لازم بيانات المنشأة + الشهادة + المفتاح + تفعيل التوقيع عشان الفواتير تتوقع.')}
                </p>
              ) : null}
              {signed.length ? (
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-500">{tx('آخر الفواتير الموقعة')}</div>
                  {signed.map((x) => (
                    <div key={x.id} className="flex items-center justify-between text-[12px] px-2 py-1.5 rounded-lg bg-ink-800/50">
                      <span className="font-bold">#{x.number}</span>
                      <span className="text-slate-500 text-[11px] truncate max-w-[140px]" dir="ltr">
                        {x.zatca?.hash?.slice(0, 16)}…
                      </span>
                      <Badge tone={x.zatca?.status === 'sent' ? 'mint' : x.zatca?.status === 'failed' ? 'coral' : 'gold'}>
                        {tx(x.zatca?.status === 'sent' ? 'اتبعتت' : x.zatca?.status === 'failed' ? 'فشلت' : 'موقّعة')}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : null}
              <p className="text-[11.5px] text-slate-500">
                {tx('الإرسال الفعلي لبوابة ZATCA محتاج خدمة على السيرفر بمفاتيح الشهادة — الفواتير الموقعة محفوظة وجاهزة للإرسال، ومفيش حالة «اتبعتت» غير لما الإرسال يحصل فعلًا.')}
              </p>
            </Card>

              <Card className="mt-3">
                <SectionTitle
                  title={tx('ZATCA — سلسلة الفواتير (UUID · ICV · PIH)')}
                  hint={tx('كل فاتورة ليها UUID ثابت ورقم مستند ICV وهاش، والهاش بيدخل فيه هاش الفاتورة اللي قبلها — فالسلسلة مترابطة ومفيش فاتورة تتشال من النص.')}
                  action={
                    <Badge tone={chainDocs.length === 0 ? 'gold' : chainBroken.length ? 'coral' : 'mint'}>
                      {chainDocs.length === 0
                        ? tx('مفيش مستندات بالسلسلة — الفواتير الصادرة قبل التفعيل مش متسلسلة')
                        : chainBroken.length
                          ? tx('السلسلة مكسورة') + ' (' + chainBroken.length + ')'
                          : tx('السلسلة سليمة') + ' (' + chainDocs.length + ')'}
                    </Badge>
                  }
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-[12px]">
                  <div className="rounded-lg bg-ink-800/50 px-2 py-1.5">
                    <div className="text-[10.5px] text-slate-500">{tx('مستندات في السلسلة')}</div>
                    <div className="font-bold">{chainDocs.length}</div>
                  </div>
                  <div className="rounded-lg bg-ink-800/50 px-2 py-1.5">
                    <div className="text-[10.5px] text-slate-500">{tx('آخر ICV')}</div>
                    <div className="font-bold" dir="ltr">{lastChain?.icv ?? '-'}</div>
                  </div>
                  <div className="rounded-lg bg-ink-800/50 px-2 py-1.5">
                    <div className="text-[10.5px] text-slate-500">{tx('معلّق — محتاج شهادة العميل')}</div>
                    <div className="font-bold">{chainDocs.filter((x) => !x.sent).length}</div>
                  </div>
                  <div className="rounded-lg bg-ink-800/50 px-2 py-1.5">
                    <div className="text-[10.5px] text-slate-500">{tx('إشعارات دائن')}</div>
                    <div className="font-bold">{chainDocs.filter((x) => x.kind === 'credit').length}</div>
                  </div>
                </div>
                {chainDocs.length ? (
                  <div className="space-y-1 mt-2">
                    {chainDocs.slice(-8).reverse().map((x) => (
                      <div key={x.key} className="px-2 py-1.5 rounded-lg bg-ink-800/40 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">
                            {x.kind === 'credit' ? tx('إشعار دائن') : tx('فاتورة')} #{x.number}
                          </span>
                          <span className="text-slate-500" dir="ltr">ICV {x.icv || '-'}</span>
                          <Badge tone={x.state === 'credit' ? 'gold' : x.state === 'void' ? 'coral' : x.state === 'refunded' ? 'gold' : 'mint'}>
                            {tx(
                              x.state === 'credit' ? 'إشعار دائن' : x.state === 'void' ? 'ملغاة' : x.state === 'refunded' ? 'مرتجعة' : 'مدفوعة'
                            )}
                          </Badge>
                        </div>
                        <div className="text-slate-500 truncate" dir="ltr">UUID {x.uuid}</div>
                        <div className="text-slate-500 truncate" dir="ltr">HASH {(x.hash || '').slice(0, 24)}…</div>
                        <div className="text-slate-500 truncate" dir="ltr">PIH {(x.pih || '').slice(0, 24)}…</div>
                        <div className="text-slate-500" dir="ltr">{money(x.amount, business?.currency)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-slate-500 mt-2">
                    {tx('أول فاتورة مدفوعة بتاخد هاش البداية، وكل اللي بعدها بيبني على اللي قبلها.')}
                  </p>
                )}
                <p className="text-[11.5px] text-slate-500 mt-2">
                  {tx('الحالة «معلّق — محتاج شهادة العميل» معناها إن الفاتورة سليمة ومتسلسلة على الجهاز، لكن الإرسال لبوابة الهيئة مش متاح غير بشهادة العميل (CSID).')}
                </p>
              </Card>
          </>
        )
      })()}

      {tab === 'eta' && <EtaPanel />}

      {tab === 'data' && (
        <Card className="mb-3">
          <SectionTitle title={tx('تسجيل دخول المزامنة')} hint={tx('بإيميلك وباسورد حسابك على سوبابيز — نفس الحساب اللي فتحت بيه المشروع')} />
          <div className="grid sm:grid-cols-2 gap-2 mt-2">
            <Field label={tx('الإيميل')}>
              <input className="input" dir="ltr" type="email" value={cloudEmail} onChange={(e) => setCloudEmail(e.target.value)} placeholder="you@example.com" />
            </Field>
            <Field label={tx('الباسورد')}>
              <input className="input" dir="ltr" type="password" value={cloudPass} onChange={(e) => setCloudPass(e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <button
              className="btn-gold"
              disabled={cloudBusy}
              onClick={async () => {
                setCloudBusy(true)
                setSignMsg('')
                try {
                  const r = await Promise.race([
                    cloudSignIn(cloudEmail.trim(), cloudPass),
                    new Promise<{ ok: boolean; error?: string }>((resolve) =>
                      setTimeout(() => resolve({ ok: false, error: 'timeout-30s' }), 30_000)
                    )
                  ])
                  // 512: مهلة السيرفر مش «فشل» لو الجلسة اتكونت فعلًا
                  let hasSession = false
                  try {
                    const raw = localStorage.getItem('mkp-cloud-session')
                    hasSession = !!raw && !!JSON.parse(raw)?.access_token
                  } catch {
                    hasSession = false
                  }
                  const msg = r.ok
                    ? tx('تم تسجيل الدخول وبدأت المزامنة ✓')
                    : hasSession
                      ? tx('اتصلنا — الجلسة اتكونت، بس السيرفر بطيء. جرّب «زامن الآن» بعد شوية.')
                      : tx('الدخول فشل') + ': ' + (r.error || tx('من غير رسالة من السيرفر'))
                  setSignMsg(msg)
                  setSessionEmail(hasSession ? (cloudEmail.trim() || sessionEmail) : sessionEmail)
                  setCloudPass('')
                  if (hasSession && !r.ok) setTimeout(() => void cloudSync().catch(() => null), 1500)
                  toast.push(msg, r.ok || hasSession ? 'ok' : 'err')
                } catch (e) {
                  const msg = tx('الدخول فشل') + ': ' + String((e as Error)?.message || e).slice(0, 120)
                  setSignMsg(msg)
                  toast.push(msg, 'err')
                } finally {
                  setCloudBusy(false)
                }
              }}
            >
              <Icon name="logout" size={15} /> {tx('دخول ومزامنة')}
            </button>
            <button
              className="btn-dark"
              disabled={cloudBusy}
              onClick={async () => {
                setCloudBusy(true)
                setSignMsg('')
                try {
                  const r = await cloudSignUp(cloudEmail.trim(), cloudPass)
                  const msg = r.ok ? tx('اتعمل الحساب وبدأت المزامنة ✓') : tx('إنشاء الحساب فشل') + ': ' + (r.error || '')
                  setSignMsg(msg)
                  setCloudPass('')
                  toast.push(msg, r.ok ? 'ok' : 'err')
                } catch (e) {
                  const msg = tx('إنشاء الحساب فشل') + ': ' + String((e as Error)?.message || e).slice(0, 120)
                  setSignMsg(msg)
                  toast.push(msg, 'err')
                } finally {
                  setCloudBusy(false)
                }
              }}
            >
              {tx('حساب جديد')}
            </button>
            {sessionEmail ? <span className="text-[11.5px] text-mint font-bold self-center">{tx('متصل حاليًا')}: {sessionEmail}</span> : null}
          </div>
          <p className="text-[10.5px] text-slate-500 mt-1" dir="auto">
            {tx('تشخيص الجلسة')}: {sessionEmail ? tx('موجودة') : tx('مش موجودة')} · {tx('الإيميل')}: {sessionEmail || '—'} · {tx('التوكن')}: {sessionEmail ? tx('موجود') : '—'}
          </p>
          {signMsg ? (
            <p className={`text-[11.5px] font-bold mt-1 ${signMsg.includes('✓') ? 'text-mint' : 'text-coral'}`} dir="auto">
              {signMsg}
            </p>
          ) : null}
        </Card>
      )}
      {tab === 'data' && (
        <Card className="card-pad space-y-3">
          <SectionTitle
            title={tx('المزامنة السحابية')}
            hint={tx('نفس البيانات على أكتر من جهاز — شغالة أوفلاين وبتزامن لما النت يرجع')}
            action={
              <Badge tone={cloud.status === 'ok' ? 'mint' : cloud.status === 'error' ? 'coral' : 'gold'}>
                {tx(
                  cloud.status === 'off'
                    ? 'مش مفعّلة'
                    : cloud.status === 'signed-out'
                      ? 'محتاج تسجيل دخول'
                      : cloud.status === 'syncing'
                        ? 'بيزامن…'
                        : cloud.status === 'ok'
                          ? 'متزامنة'
                          : cloud.status === 'error'
                            ? 'فيه مشكلة'
                            : 'جاهزة'
                )}
              </Badge>
            }
          />

          {!cloud.configured ? (
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="text-[12.5px] font-bold">{tx('اربط مشروع سوبابيز (مجاني)')}</div>
              <p className="text-[11.5px] text-slate-400">
                {tx('من لوحة سوبابيز: Project Settings → API، انسخ Project URL و anon public key وحطهم هنا. شغّل ملف supabase/sync.sql مرة واحدة في SQL Editor.')}
              </p>
              <Field label={tx('Project URL')}>
                <input className="input" dir="ltr" placeholder="https://xxxx.supabase.co" value={cloudUrl} onChange={(e) => setCloudUrl(e.target.value)} />
              </Field>
              <Field label={tx('anon public key')}>
                <input className="input" dir="ltr" placeholder="eyJhbGciOi..." value={cloudKey} onChange={(e) => setCloudKey(e.target.value)} />
              </Field>
              <button
                className="btn-gold w-full justify-center"
                disabled={cloudBusy}
                onClick={async () => {
                  setCloudBusy(true)
                  const r = await setCloud({ url: cloudUrl.trim(), key: cloudKey.trim() })
                  setCloudBusy(false)
                  toast.push(r.ok ? tx('تم ربط المشروع ✓') : tx('مش قادر أوصل للمشروع') + ': ' + (r.error || ''), r.ok ? 'ok' : 'err')
                }}
              >
                <Icon name="check" size={16} /> {tx('ربط المشروع')}
              </button>
            </div>
          ) : !sessionEmail ? (
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="text-[12.5px] font-bold">{tx('تسجيل دخول المزامنة')}</div>
              <p className="text-[11.5px] text-slate-400">
                {tx('لو انت صاحب النشاط، الدخول بإيميلك بيفتح المزامنة على الجهاز الجديد تلقائيًا من غير كود — والجهاز القديم بيقف عن المزامنة. الكود مطلوب لموظف أو جهاز لحساب مختلف.')}
              </p>
              <p className="text-[11.5px] text-slate-400">{tx('إيميل وباسورد حسابك على سوبابيز — نفس الحساب على كل جهاز.')}</p>
              <Field label={tx('الإيميل')}>
                <input className="input" dir="ltr" value={cloudEmail} onChange={(e) => setCloudEmail(e.target.value)} />
              </Field>
              <Field label={tx('الباسورد')}>
                <input className="input" dir="ltr" type="password" value={cloudPass} onChange={(e) => setCloudPass(e.target.value)} />
              </Field>
              <div className="flex gap-2">
                <button
                  className="btn-gold flex-1 justify-center"
                  disabled={cloudBusy}
                  onClick={async () => {
                    setCloudBusy(true)
                    setSignMsg('')
                    try {
                      // 509: الفورم كان صامت — أي تعليق في طلب الدخول كان بيخلي
                      // الزرار يتعطّل من غير رسالة. مهلة + نتيجة مكتوبة دايمًا.
                      const r = await Promise.race([
                        cloudSignIn(cloudEmail.trim(), cloudPass),
                        new Promise<{ ok: boolean; error?: string }>((resolve) =>
                          setTimeout(() => resolve({ ok: false, error: 'السيرفر ماردش في 30 ثانية — جرّب تاني' }), 30_000)
                        )
                      ])
                      const msg = r.ok ? tx('تم تسجيل الدخول وبدأت المزامنة ✓') : tx('الدخول فشل') + ': ' + (r.error || tx('من غير رسالة من السيرفر'))
                      setSignMsg(msg)
                      setCloudPass('')
                        toast.push(msg, r.ok ? 'ok' : 'err')
                    } catch (e) {
                      const msg = tx('الدخول فشل') + ': ' + String((e as Error)?.message || e).slice(0, 120)
                      setSignMsg(msg)
                      toast.push(msg, 'err')
                    } finally {
                      setCloudBusy(false)
                    }
                  }}
                >
                  {tx('دخول ومزامنة')}
                </button>
                {signMsg ? (
                  <p className={`text-[11.5px] font-bold ${signMsg.includes('✓') ? 'text-mint' : 'text-coral'}`} dir="auto">
                    {signMsg}
                  </p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button
                  className="btn-dark"
                  disabled={cloudBusy}
                  onClick={async () => {
                    setCloudBusy(true)
                    const r = await cloudSignUp(cloudEmail.trim(), cloudPass)
                    setCloudBusy(false)
                    setCloudPass('')
                    toast.push(r.ok ? tx('اتعمل الحساب وبدأت المزامنة ✓') : tx('إنشاء الحساب فشل') + ': ' + (r.error || ''), r.ok ? 'ok' : 'err')
                  }}
                >
                  {tx('حساب جديد')}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <Icon name="check" size={15} className="text-mint" />
                <span className="font-bold">{sessionEmail || cloud.email}</span>
                <span className="text-slate-400">
                  {/* 508: من غير جلسة سحابة على الجهاز، أي رقم قديم مش حقيقة */}
                  {!linked
                    ? tx('مش متزامن — مفيش جلسة سحابة على الجهاز ده')
                    : cloud.lastSync
                      ? tx('آخر مزامنة:') + ' ' + new Date(cloud.lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
                      : cloud.status === 'error'
                        ? tx('آخر محاولة فشلت — جرّب «زامن الآن»')
                        : lastRes && !lastRes.ok
                          ? tx('آخر دورة فشلت') + ' · ' + (lastRes.error || tx('من غير سبب مسجل'))
                          : // 540: قبل أول دورة مفيش ادعاء اتصال — «جارٍ الفحص…» بس
                            tx('جارٍ الفحص…')}
                </span>
              </div>
              {/* 328: خانة الربط ظاهرة دايمًا — من غيرها الجهاز بيفضل «مش مربوط» */}
              <div className="rounded-lg border border-gold-400/40 bg-gold-400/10 p-2 space-y-2">
                  <div className="text-[11.5px] text-gold-200">
                    {cloud.error === 'need-join-code' || /مش مربوط|not.?linked|need-join/i.test(cloud.error || '')
                      ? tx('الجهاز ده لسه مش مربوط بالنشاط. اكتب رقم حسابك (MK-…) — هيلاقي نشاطك بالإيميل — أو كود الربط اللي ظاهر على الجهاز اللي عمل الحساب.')
                      : tx('لربط الجهاز ده بنشاط على السحابة: اكتب رقم الحساب (MK-…) أو كود الربط من الجهاز التاني.')}
                  </div>
                  <div className="flex gap-2">
                    <input
                      className="input flex-1"
                      dir="ltr"
                      placeholder="MK-XXXX / XXXX-XXXX"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                    />
                    <button
                      className="btn-gold"
                      disabled={cloudBusy}
                      onClick={async () => {
                        setCloudBusy(true)
                        const r = await cloudJoin(joinCode)
                        setCloudBusy(false)
                        toast.push(
                          r.ok
                            ? tx('الجهاز اتربط بالمزامنة ✓')
                            : r.error === 'account-not-mine'
                              ? tx('رقم الحساب ده مش بتاع الإيميل اللي داخل بيه — ادخل بحساب صاحب النشاط أو خد كود الربط من جهازه')
                              : r.error === 'code-wrong'
                                ? tx('كود الربط مش صح — خده من الجهاز التاني: الإعدادات ← البيانات والمزامنة')
                                : tx('الربط ماحصلش') + ': ' + (r.error || ''),
                          r.ok ? 'ok' : 'err'
                        )
                      }}
                    >
                      {tx('اربط الجهاز')}
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tx('الحالة:')}{' '}
                    {(() => {
                      // 530: سطر واحد صادق — الأخضر ممنوع يظهر فوق سطور حمرا.
                      // الحالة من آخر دورة فعلية (`lastRes`)، مش من `cloud.lastSync`
                      // اللي بيفضل قديم لما الرفع يفشل.
                      const failed = !!lastRes && !lastRes.ok
                      if (!linked) return <span className="text-gold-200 font-bold">{tx('مش متزامن — مفيش جلسة سحابة على الجهاز ده')}</span>
                      if (failed)
                        return (
                          <span className="text-coral font-bold">
                            {tx('متصل — بس آخر دورة فشلت')} · {lastRes?.error || tx('من غير سبب مسجل')}
                          </span>
                        )
                      if (lastRes?.ok)
                        return (
                          <span className="text-mint font-bold">
                            {tx('مربوط')} · {tx('آخر مزامنة')} {new Date(lastRes.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )
                      // 534: قبل أول دورة مفيش ادعاء اتصال — «جارٍ الفحص…» بس
                      return <span className="text-slate-400 font-bold">{tx('جارٍ الفحص…')}</span>
                    })()}
                  </div>
                  {cloud.error && <div className="text-[11.5px] text-coral">{cloud.error}</div>}
                  {/**
                   * 576: **مالك المطعم مش بيشوف رسالة Postgres خام.** اللي بيظهر
                   * سطر عربي قصير مفهوم، والنص التقني (HTTP/code/message) تحت
                   * «تفاصيل» بس — وفي التشخيص. والسطر بيختفي لما الدورة تنجح.
                   */}
                  {lastErr && !(lastRes && lastRes.ok) ? (
                    <div className="text-[11.5px] text-coral/90 mt-1">
                      {tx('آخر محاولة فيها مشكلة — بنعيد تلقائيًا. تعديلاتك محفوظة على الجهاز.')}{' '}
                      <button className="underline text-[11px] text-slate-400" onClick={() => setShowRaw((v) => !v)}>
                        {tx('تفاصيل')}
                      </button>
                      {showRaw ? (
                        <div className="text-[10.5px] text-slate-500 mt-1" dir="ltr">
                          HTTP {lastErr.status}
                          {lastErr.code ? ` · ${lastErr.code}` : ''} · {lastErr.endpoint} · {lastErr.message}
                          {lastErr.details ? ` · ${lastErr.details}` : ''}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              {cloud.joinCode && (
                <div className="rounded-lg border border-white/10 bg-ink-900/60 p-2 flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] text-slate-400">{tx('كود الربط (لأي جهاز تاني):')}</span>
                  <span className="font-black tracking-wider text-gold-200" dir="ltr">{cloud.joinCode}</span>
                  <button
                    className="btn-dark py-1 px-2 text-[11px] ms-auto"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(cloud.joinCode)
                        toast.push(tx('تم نسخ الكود ✓'))
                      } catch {
                        toast.push(tx('انسخ الكود من فوق'), 'err')
                      }
                    }}
                  >
                    {tx('نسخ')}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-gold"
                  disabled={cloudBusy}
                  onClick={async () => {
                    // 520: الزرار ده كان بيسيب المراجع من غير دليل — مفيش دورة،
                    // ومفيش تغيير في `mkp-last-sync-result`، والزرار يفضل معطّل.
                    // دلوقتي: كل ضغطة بتكتب نتيجة على القرص بوقتها، والزرار بيرجع
                    // شغال دايمًا، والدورة الجارية بتتقال بالكلام مش بتعطيل صامت.
                    if (!(await demoGuard())) return
                    if (cloudBusy) return
                    setCloudBusy(true)
                    setSyncNote(tx('الدورة جارية…'))
                    const stamp = () => new Date().toISOString()
                    const before = lastSyncResult()
                    try {
                      const r = await Promise.race([
                        cloudSync(),
                        new Promise<{ ok: boolean; error?: string }>((resolve) =>
                          setTimeout(() => resolve({ ok: false, error: 'الدورة عدّت 25 ثانية ولسه شغالة — النتيجة هتظهر لوحدها لما تخلص' }), 25_000)
                        )
                      ])
                      const after = lastSyncResult()
                      // لو الدورة ماكتبتش نتيجة بنفسها، بنكتب نحن سبب واضح بالوقت
                      if (!after || after.at === before?.at) {
                        saveLastSync({ at: stamp(), kind: 'push', ok: r.ok, pushed: r.ok ? after?.pushed ?? 0 : 0, error: r.ok ? undefined : r.error || 'الدورة مارجعتش نتيجة' })
                      }
                      setLastRes(lastSyncResult())
                      setSyncNote(r.ok ? tx('خلصت — النتيجة تحت') : tx('الدورة مكملتش') + ': ' + (r.error || ''))
                      toast.push(r.ok ? tx('تمت المزامنة ✓') : tx('المزامنة فشلت') + ': ' + (r.error || ''), r.ok ? 'ok' : 'err')
                    } catch (e) {
                      const msg = String((e as Error)?.message || e).slice(0, 120)
                      saveLastSync({ at: stamp(), kind: 'push', ok: false, error: msg || 'الدورة فشلت' })
                      setLastRes(lastSyncResult())
                      setSyncNote(tx('الدورة فشلت') + ': ' + msg)
                      toast.push(tx('المزامنة فشلت') + ': ' + msg, 'err')
                    } finally {
                      setCloudBusy(false)
                    }
                  }}
                >
                  <Icon name="refresh" size={15} /> {cloudBusy ? tx('بيزامن…') : tx('زامن الآن')}
                </button>
                <span className="text-[11.5px] text-slate-400 self-center" dir="auto">
                  {syncNote
                    ? syncNote
                    : lastRes
                      ? (() => {
                          // 527: الحالة بتتقال من آخر دورة فعلًا + عمرها بالدقايق
                          const mins = Math.max(0, Math.round((Date.now() - new Date(lastRes.at).getTime()) / 60000))
                          const age = mins < 1 ? tx('الآن') : `${mins} ${tx('دقيقة')}`
                          const head = `${tx('آخر دورة')}: ${new Date(lastRes.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} (${age}) · `
                          return head + (lastRes.ok ? tx('نجحت') + ' · ' + (lastRes.pushed ?? 0) + ' ' + tx('صف') : tx('فشلت') + (lastRes.error ? ': ' + lastRes.error : ''))
                        })()
                      : tx('لسه مفيش دورة مزامنة من الزرار')}
                </span>
                <button className="btn-dark" onClick={async () => { if (!(await demoGuard())) return; cloudSignOut(); toast.push(tx('تم تسجيل الخروج من المزامنة')) }}>
                  <Icon name="logout" size={15} /> {tx('خروج')}
                </button>
                <button
                  className="btn-dark"
                  onClick={async () => {
                    if (!await safeConfirm(tx('فصل مشروع المزامنة من الجهاز ده؟ البيانات المحلية مش هتتمسح.'))) return
                    await setCloud(null)
                    toast.push(tx('تم فصل المشروع'))
                  }}
                >
                  {tx('فصل المشروع')}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                {tx('كل تعديل بيترفع أول بأول، والتغييرات من الأجهزة التانية بتنزل تلقائي كل دقيقة. لو النت قطع، الشغل بيكمل ويزامن لما يرجع.')}
              </p>
            </div>
          )}
        </Card>
      )}

      {tab === 'data' && (
        <Card className="card-pad">
          <SectionTitle title={tx('ملخص النظام')} hint={tx('نسخة التطبيق وعدد البيانات المحفوظة على الجهاز')} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              { l: 'الحسابات', v: businesses.length },
              { l: 'الفروع', v: branches.filter((b) => b.businessId === business?.id).length },
              { l: 'الفواتير', v: data.sales.filter((r) => r.businessId === business?.id).length },
              { l: 'الأصناف', v: data.products.filter((r) => r.businessId === business?.id).length },
              { l: 'العملاء', v: data.customers.filter((r) => r.businessId === business?.id).length },
              { l: 'الموظفين', v: data.users.filter((u) => u.businessIds?.includes(business?.id || '')).length },
              { l: 'المواد', v: data.stockItems.filter((r) => r.businessId === business?.id).length },
              { l: 'المواعيد', v: data.appointments.filter((r) => r.businessId === business?.id).length }
            ].map((x) => (
              <div key={x.l} className="rounded-xl border border-white/10 bg-ink-850/60 p-2">
                <div className="text-[11px] text-slate-400">{tx(x.l)}</div>
                <div className="text-[15px] font-extrabold text-gold-200">{x.v}</div>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Mina King POS · v1.0 · {tx('كل البيانات محفوظة على جهازك')}</div>
        </Card>
      )}

      {tab === 'data' && (
        <Card className="card-pad space-y-3">
          <SectionTitle title={tx('النسخ الاحتياطي والتصدير')} hint={tx('نسخة كاملة، ملفات CSV لكل نوع بيانات، واسترجاع بتأكيد')} />
          <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
            <div className="text-[12.5px] font-bold">{tx('نسخة احتياطية تلقائية')}</div>
            <p className="text-[11.5px] text-slate-400">
              {snaps.length
                ? tx('آخر نسخة:') + ' ' + fmtDate(snaps[0].date) + ' · ' + new Date(snaps[0].at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' — ' + tx('بيتحفظ نسخة كل يوم تلقائيًا (آخر') + ' ' + snaps.length + ' ' + tx('أيام).')
                : tx('لسه مفيش نسخة — هتتحفظ أول ما تفتح النظام بكرة.')}
            </p>
            {/* 502: حالة بلوك أرقام الفواتير — شفافية للمالك وإثبات إنه محفوظ */}
            {(() => {
              const blk = currentBlock()
              return (
                <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3">
                  <div className="text-[12.5px] font-bold">{tx('بلوك أرقام الفواتير')}</div>
                  <p className="text-[11.5px] text-slate-400 mt-1">
                    {blk
                      ? tx('البلوك الحالي') + ': ' + blk.from + '..' + blk.to + ' · ' + tx('آخر رقم مستخدم') + ': ' + (blk.next - 1)
                      : tx('الترقيم: متسلسل من آخر رقم') +
                        ' — ' +
                        tx('آخر رقم مستخدم') +
                        ': ' +
                        String((data.sales || []).reduce((m, x) => Math.max(m, Number(x.number) || 0), 0))}
                  </p>
                </div>
              )
            })()}
            <Link href="/backup" className="btn-gold w-fit">
              <Icon name="download" size={16} /> {tx('افتح مركز النسخ والتصدير')}
            </Link>
            {/* 473: خطة النجاة — أي جهاز بيلاقي نفسه فاضي بيسحب كل حاجة من السحابة */}
            <button
              className="btn-soft w-fit"
              disabled={reloading}
              onClick={async () => {
                if (!(await demoGuard())) return
                setReloading(true)
                setReloadMsg('')
                const r = await reloadFromCloud()
                setReloading(false)
                setLastRes(lastSyncResult())
                setReloadMsg(
                  r.ok
                    ? tx('سيرفر') +
                      ' ' +
                      r.rows +
                      ' · ' +
                      tx('مضاف') +
                      ' ' +
                      r.applied +
                      ' · ' +
                      tx('موجود') +
                      ' ' +
                      (r.existing ?? 0) +
                      (r.rejected ? ' · ' + tx('محذوف') + ' ' + r.rejected : '')
                    : tx('السحب فشل:') + ' ' + (r.error || '')
                )
              }}
            >
              <Icon name="refresh" size={16} /> {reloading ? tx('بيسحب من السحابة…') : tx('إعادة تحميل البيانات من السحابة')}
            </button>
            {reloadMsg ? <p className="text-[11.5px] text-slate-300">{reloadMsg}</p> : null}
            {/* 519: آخر نتيجة مزامنة محفوظة — بتظهر دايمًا من غير أي تفاعل */}
            {lastRes ? (
              <p className="text-[11.5px] text-slate-400" dir="auto">
                {tx('آخر مزامنة')} {new Date(lastRes.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                {lastRes.kind === 'pull'
                  ? ` · ${tx('سيرفر')} ${lastRes.rows ?? 0} · ${tx('مضاف')} ${lastRes.added ?? 0} · ${tx('موجود')} ${lastRes.existing ?? 0}` +
                    (lastRes.tombstoned?.length ? ` · ${tx('محذوف-على-السيرفر')} ${lastRes.tombstoned.length}: ${lastRes.tombstoned.join(' ')}` : '')
                  : ` · ${tx('رفع')} ${lastRes.ok ? '✓' : '✗'} · ${lastRes.pushed ?? 0} ${tx('صف')}` +
                    (lastRes.error ? ` · ${lastRes.error}` : '')}
                {(lastRes.keptLocal?.length ?? 0) > 0 ? ` · ${tx('صفوف محفوظة')} ${lastRes.keptLocal!.length}` : ''}
                {(lastRes.foreign?.length ?? 0) > 0 ? ` · ${tx('صفوف نشاط تاني')} ${lastRes.foreign!.length}` : ''}
                {(lastRes.outOfScope ?? 0) > 0 ? ` · ${tx('صفوف مش من فرعك اتخطت')} ${lastRes.outOfScope}` : ''}
                {(lastRes.blocked ?? 0) > 0 ? ` · ${tx('صفوف مستنية مش بتترفع')} ${lastRes.blocked}` : ''}
                {/* 534: نص تشخيصي داخلي («قيمة البانر الآن: 0») كان بيظهر للمستخدم — اتشال */}
                {typeof pendingCount === 'number' && pendingCount > 0 ? ` · ${tx('طابور محلي')}: ${pendingCount}` : ''}
              </p>
            ) : null}
            <p className="text-[11px] text-slate-500">
              {tx('من هناك: تصدير CSV لكل نوع بيانات، نسخة كاملة بملف واحد، واسترجاع بمراجعة الملف وتأكيد صريح قبل أي مسح.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-soft"
              onClick={async () => {
                if (!await safeConfirm(tx('تسجيل الخروج من كل الأجهزة؟ هتحتاج تسجل دخول تاني على كل جهاز.'))) return
                try {
                  Object.keys(localStorage)
                    .filter((k) => k.includes('session') || k.includes('mkp-session'))
                    .forEach((k) => localStorage.removeItem(k))
                } catch {}
                window.location.href = '/login'
              }}
            >
              <Icon name="logout" size={15} /> {tx('تسجيل الخروج من كل الأجهزة')}
            </button>
            <button
              className="btn-danger"
              onClick={async () => {
                if (confirm('هل تريد إعادة بيانات الديمو؟ كل التعديلات الحالية ستُفقد.')) {
                  resetDemo()
                  toast.push(tx('تمت إعادة بيانات الديمو'))
                }
              }}
            >
              <Icon name="refresh" size={16} /> {tx('إعادة بيانات الديمو')}
            </button>
          </div>
          <div className="text-[11.5px] text-slate-500">
            {tx('عدد السجلات:')} {data.sales.length} {tx('فاتورة ·')} {data.products.length} {tx('صنف ·')} {data.customers.length} {tx('عميل ·')} {data.appointments.length} {tx('موعد')}
          </div>
        </Card>
      )}

      <Modal
        open={!!branchEdit}
        onClose={() => setBranchEdit(null)}
        title={tx('فرع')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setBranchEdit(null)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={saveBranch}>
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {branchEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('اسم الفرع')}>
                <input className="input" value={branchEdit.name} onChange={(e) => setBranchEdit({ ...branchEdit, name: e.target.value })} />
              </Field>
              <Field label={tx('عدد الكراسي (للمواعيد)')}>
                <input className="input" type="number" dir="ltr" value={branchEdit.chairs} onChange={(e) => setBranchEdit({ ...branchEdit, chairs: Number(e.target.value) })} />
              </Field>
              <Field label={tx('العنوان')}>
                <input className="input" value={branchEdit.address || ''} onChange={(e) => setBranchEdit({ ...branchEdit, address: e.target.value })} />
              </Field>
              <Field label={tx('التليفون')}>
                <input className="input" value={branchEdit.phone || ''} onChange={(e) => setBranchEdit({ ...branchEdit, phone: e.target.value })} dir="ltr" />
              </Field>
              <Field label={tx('بادئة رقم الفاتورة')} hint={tx('اختياري — مثلاً A أو BR2')}>
                <input
                  className="input"
                  dir="ltr"
                  maxLength={6}
                  value={branchEdit.invoicePrefix || ''}
                  onChange={(e) => setBranchEdit({ ...branchEdit, invoicePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })}
                  placeholder="A"
                />
              </Field>
              <Field label={tx('أول رقم فاتورة للفرع')} hint={tx('كل فرع بيترقّم لوحده من الرقم ده')}>
                <input
                  className="input"
                  type="number"
                  dir="ltr"
                  value={branchEdit.invoiceStart ?? 1001}
                  onChange={(e) => setBranchEdit({ ...branchEdit, invoiceStart: Math.max(1, Number(e.target.value) || 1001) })}
                />
              </Field>
            </div>
            <div>
              <span className="label">{tx('مواعيد العمل')}</span>
              <div className="space-y-1.5">
                {WEEK_DAYS.map((day, idx) => {
                  // 453: فرع قديم ممكن يكون من غير `hours` خالص — القراءة المباشرة
                  // كانت بتوقّع الشاشة (Cannot read properties of undefined reading '0')
                  const h = (branchEdit.hours || {})[String(idx)] || { open: '10:00', close: '23:00', closed: false }
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-16 text-[12px] text-slate-400">{tx(day)}</span>
                      <input
                        className="input input-sm w-24"
                        type="time"
                        value={h.open}
                        onChange={(e) => setBranchEdit({ ...branchEdit, hours: { ...(branchEdit.hours || {}), [String(idx)]: { ...h, open: e.target.value } } })}
                      />
                      <input
                        className="input input-sm w-24"
                        type="time"
                        value={h.close}
                        onChange={(e) => setBranchEdit({ ...branchEdit, hours: { ...(branchEdit.hours || {}), [String(idx)]: { ...h, close: e.target.value } } })}
                      />
                      <button
                        className={`chip ${h.closed ? 'chip-on' : ''}`}
                        onClick={() => setBranchEdit({ ...branchEdit, hours: { ...(branchEdit.hours || {}), [String(idx)]: { ...h, closed: !h.closed } } })}
                      >
                        {tx(h.closed ? 'مقفول' : 'مفتوح')}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>


      <Modal
        open={!!brandEdit}
        onClose={() => setBrandEdit(null)}
        title={myBrands.some((b) => b.id === brandEdit?.id) ? 'تعديل براند' : 'براند جديد'}
        footer={
          <>
            <button className="btn-dark" onClick={() => setBrandEdit(null)}>{tx('إلغاء')}</button>
            <button className="btn-gold" onClick={saveBrand}>{tx('حفظ البراند')}</button>
          </>
        }
      >
        {brandEdit && (
          <div className="space-y-3">
            <Field label={tx('اسم البراند')} required>
              <input className="input" value={brandEdit.name} onChange={(e) => setBrandEdit({ ...brandEdit, name: e.target.value })} />
            </Field>
            <div className="flex items-center gap-3">
              <div
                className="w-16 h-16 rounded-2xl grid place-items-center overflow-hidden text-[16px] font-black border border-white/10"
                style={{ background: brandEdit.logo ? 'transparent' : brandEdit.primaryColor || '#dcaa45', color: brandEdit.secondaryColor || '#0b1220' }}
              >
                {brandEdit.logo ? <img src={brandEdit.logo} alt="" className="w-full h-full object-cover" /> : (brandEdit.name || 'براند').slice(0, 2)}
              </div>
              <label className="btn-dark cursor-pointer">
                <Icon name="plus" size={15} /> {tx('شعار البراند')}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    if (f.size > 700 * 1024) return toast.push(tx('الصورة كبيرة — أقل من 700 كيلو'), 'err')
                    const r = new FileReader()
                    r.onload = () => setBrandEdit({ ...brandEdit, logo: String(r.result || '') })
                    r.readAsDataURL(f)
                  }}
                />
              </label>
              {brandEdit.logo && (
                <button className="btn-ghost" onClick={() => setBrandEdit({ ...brandEdit, logo: '' })}>{tx('مسح الشعار')}</button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx('اللون الأساسي')}>
                <input className="input h-11 p-1" type="color" value={brandEdit.primaryColor || '#dcaa45'} onChange={(e) => setBrandEdit({ ...brandEdit, primaryColor: e.target.value })} />
              </Field>
              <Field label={tx('لون النص/الثانوي')}>
                <input className="input h-11 p-1" type="color" value={brandEdit.secondaryColor || '#0b1220'} onChange={(e) => setBrandEdit({ ...brandEdit, secondaryColor: e.target.value })} />
              </Field>
            </div>
            <Field label={tx('تذييل الفاتورة للبراند')}>
              <input className="input" value={brandEdit.receiptFooter || ''} onChange={(e) => setBrandEdit({ ...brandEdit, receiptFooter: e.target.value })} />
            </Field>
            <Field label={tx('الحالة')}>
              <select className="input" value={brandEdit.active ? '1' : '0'} onChange={(e) => setBrandEdit({ ...brandEdit, active: e.target.value === '1' })}>
                <option value="1">{tx('نشط')}</option>
                <option value="0">{tx('موقوف')}</option>
              </select>
            </Field>
          </div>
        )}
      </Modal>
    </div>
  )
}
