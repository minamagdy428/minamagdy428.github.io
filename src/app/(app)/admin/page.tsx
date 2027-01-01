'use client'
import { safeConfirm } from '@/lib/confirm'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Badge, Card, Empty, Field, Modal, PasswordInput, SectionTitle, Stat, useToast } from '@/components/ui'
import { Logo } from '@/components/Logo'
import { CURRENCIES } from '@/lib/currencies'
import { LOCALES } from '@/i18n'
import { Icon } from '@/components/icons'
import { BUSINESS_TYPES, BUSINESS_TYPE_GROUPS, PERMISSIONS } from '@/lib/types'
import type { BusinessType, Permission, Role, User } from '@/lib/types'
import { csvDownload, dateKey, fmtDateTime, money, sum, uid } from '@/lib/utils'
import { useT } from '@/i18n/useT'
import { listUpgradeRequests, markUpgradeDone, setSubscriptionRemote, type UpgradeRequest } from '@/lib/upgrade'
import { currencyCountry, currencyName } from '@/lib/currencies'
import { platformActivateAndPublish, platformDeleteAccount, platformListAccounts, platformSetActive, type CloudAccount } from '@/lib/public-site'
import { hashPassword } from '@/lib/passwords'
import { isDemo } from '@/lib/demo-mode'

type Tab = 'overview' | 'accounts' | 'users' | 'features' | 'platform' | 'log'

export default function AdminPage() {
  const { tx, locale } = useT()
  const { data, user, switchBusiness, importCloudAccount, createBusiness, createBusinessOwner, setBusinessActive, approveAndPublish, approveAllPending, setBusinessModules, setBusinessPlan, updatePlatform, update, setSubscription, setPlatformLocales, setBusinessLocales, setBusinessLimits, setBusinessFlags, deleteBusinessAccount } = useApp()
  const toast = useToast()
  // وضع الديمو: أي إنشاء حساب بيتبقى معطّل ومكتوب ليه السبب
  const demoMode = isDemo()
  const [tab, setTab] = useState<Tab>('overview')
  // deleting an account is the one irreversible thing on this screen: the dialog
  // names exactly what goes, and the button stays off until the number is typed
  const [delTarget, setDelTarget] = useState<CloudAccount | null>(null)
  const [delTyped, setDelTyped] = useState('')
  const [delForce, setDelForce] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  // The cloud copy can be empty or behind (an account that never finished its
  // first upload still has real invoices and an open shift on the device). The
  // dialog and the guard count BOTH sides and take the higher number, so the
  // platform can never delete a working account by looking at an empty cloud row.
  const delStats = useMemo(() => {
    if (!delTarget) return null
    const key = delTarget.cloud_key.toUpperCase()
    const biz = data.businesses.find((b) => (b.accountNumber || '').toUpperCase() === key)
    const local = biz
      ? {
          products: data.products.filter((p) => p.businessId === biz.id).length,
          items: (data.stockItems || []).filter((i) => i.businessId === biz.id).length,
          invoices: data.sales.filter((x) => x.businessId === biz.id).length,
          paid: data.sales.filter((x) => x.businessId === biz.id && x.status === 'paid').length,
          users: data.users.filter((u) => !u.isPlatformOwner && (u.businessIds || []).includes(biz.id)).length,
          openShift: (data.shifts || []).some((sh) => sh.businessId === biz.id && !sh.closedAt)
        }
      : { products: 0, items: 0, invoices: 0, paid: 0, users: 0, openShift: false }
    return {
      biz,
      products: Math.max(Number(delTarget.products) || 0, local.products),
      items: local.items,
      invoices: Math.max(Number(delTarget.invoices) || 0, local.invoices),
      paid: Math.max(Number(delTarget.paid_invoices) || 0, local.paid),
      users: Math.max(Number(delTarget.users) || 0, local.users),
      openShift: !!delTarget.open_shift || local.openShift
    }
  }, [delTarget, data])
  const [open, setOpen] = useState(false)
  const [owner, setOwner] = useState({ name: '', email: '', password: '' })
  const [userEdit, setUserEdit] = useState<User | null>(null)
  const [subFilter, setSubFilter] = useState('all')
  const [bq, setBq] = useState('')
  const [resetUser, setResetUser] = useState<User | null>(null)
  const [resetPw, setResetPw] = useState('')
  const [typeQ, setTypeQ] = useState('')
  const [typeGroup, setTypeGroup] = useState('all')
  const [planEdit, setPlanEdit] = useState<{ id: string; name: string; price: number; yearly: number; maxBranches: number; maxUsers: number; maxBrands: number; modules: string[]; note?: string } | null>(null)
  const [subEdit, setSubEdit] = useState<{ id: string; name: string; start: string; months: number; customYears: string; plan: string; end?: string; force?: boolean } | null>(null)
  const [newPw, setNewPw] = useState('')
  const [form, setForm] = useState({
    name: '',
    type: 'restaurant' as BusinessType,
    accountNumber: '',
    phone: '',
    address: '',
    branchName: '',
    defaultLocale: locale,
    currency: 'EGP',
    taxRate: 0,
    maxBranches: 1,
    maxUsers: 5,
    maxBrands: 1,
    plan: ''
  })

  const isOwner = !!user?.isPlatformOwner
  // the platform owner manages every account on the platform, not only the ones
  // that happen to be saved on this device
  const [cloudAccounts, setCloudAccounts] = useState<CloudAccount[]>([])
  const [cloudBusy, setCloudBusy] = useState('')
  // 371: طلبات الترقية بتيجي من السيرفر (جدول المنصة) مش من بيانات الجهاز
  const [upgradeReqs, setUpgradeReqs] = useState<UpgradeRequest[]>([])
  const [upgradeErr, setUpgradeErr] = useState('')
  const [reqIdInFlight, setReqIdInFlight] = useState<string>('')
  const [reqBusy, setReqBusy] = useState<string>('')
  const loadUpgradeReqs = async () => {
    if (!user?.isPlatformOwner) return
    try {
      setUpgradeErr('')
      setUpgradeReqs(await listUpgradeRequests())
    } catch (e) {
      setUpgradeErr(String((e as Error)?.message || e).slice(0, 120))
    }
  }
  const [cloudLoading, setCloudLoading] = useState(false)
  const [cloudErr, setCloudErr] = useState('')

  const cloudFetching = useRef(false)
  const loadCloudAccounts = async () => {
    if (!user?.isPlatformOwner) return
    if (cloudFetching.current) return
    cloudFetching.current = true
    setCloudLoading(true)
    setCloudErr('')
    try {
      const list = await platformListAccounts()
      setCloudAccounts(list)
      if (!list.length) setCloudErr(tx('السحابة رجّعت صفر حساب — اتأكد إن الدالة platform_list_accounts متسطبة'))
    } catch (e) {
      setCloudErr(tx('مش قادر أجيب حسابات السحابة') + ': ' + String((e as Error)?.message || e).slice(0, 90))
    } finally {
      cloudFetching.current = false
      setCloudLoading(false)
    }
  }

  useEffect(() => {
    void loadCloudAccounts()
    void loadUpgradeReqs()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.isPlatformOwner])

  // the same account shows twice on this screen (the pending card and the cloud
  // list): approve it in one place and both rows must move, or the second one
  // keeps saying "waiting for activation" until a refresh
  const markApproved = async (key: string, published: boolean) => {
    setCloudAccounts((list) =>
      list.map((a) => (a.cloud_key === key ? { ...a, active: true, approval: 'approved', published: published || a.published } : a))
    )
    await loadCloudAccounts()
  }

  const cloudAct = async (key: string, what: 'on' | 'off' | 'publish') => {
    setCloudBusy(key)
    try {
      const nameOf = (k: string) =>
        data.businesses.find((b) => (b.accountNumber || '').toUpperCase() === k.toUpperCase())?.name ||
        cloudAccounts.find((a) => a.cloud_key === k)?.name ||
        ''
      const r = what === 'publish' ? await platformActivateAndPublish(key, nameOf(key)) : await platformSetActive(key, what === 'on', nameOf(key))
      toast.push(
        what === 'publish'
          ? tx('اتفعّل') + ' ' + key + (r === 'activated-published' ? ' — ' + tx('والموقع اتنشر') : '')
          : what === 'on'
            ? tx('اتفعّل') + ' ' + key
            : tx('اتوقف') + ' ' + key,
        r === 'denied' ? 'err' : 'ok'
      )
      if (r === 'not-found') toast.push(tx('الحساب ملوش صف في السحابة'), 'err')
      // the row changes on screen the moment the action lands: waiting for a
      // refresh reads as "the button failed" and invites a second click
      setCloudAccounts((list) =>
        list.map((a) =>
          a.cloud_key === key
            ? {
                ...a,
                active: what !== 'off',
                approval: what === 'off' ? 'rejected' : 'approved',
                published: what === 'publish' ? true : a.published
              }
            : a
        )
      )
      await loadCloudAccounts()
    } catch (e) {
      toast.push(tx('فشل') + ': ' + String((e as Error)?.message || e).slice(0, 80), 'err')
    } finally {
      setCloudBusy('')
    }
  }


  const runDelete = async () => {
    if (!delTarget) return
    const key = delTarget.cloud_key
    // a refused delete always says why, in red, right where the button was
    if (delStats?.openShift) {
      toast.push(tx('مرفوض: فيه وردية مفتوحة على الحساب — اقفلها الأول وبعدين احذف'), 'err')
      return
    }
    if (delStats && delStats.paid > 0 && !delForce) {
      toast.push(tx('مرفوض: الحساب عليه فواتير مدفوعة — علّم «احذف كل البيانات» الأول'), 'err')
      return
    }
    setDelBusy(true)
    try {
      const r = await platformDeleteAccount(key, delForce)
      if (r === 'open-shift') {
        toast.push(tx('مرفوض: فيه وردية مفتوحة على الحساب — اقفلها الأول وبعدين احذف'), 'err')
        return
      }
      if (r === 'has-paid-invoices') {
        toast.push(tx('مرفوض: الحساب عليه فواتير مدفوعة — علّم «احذف كل البيانات» الأول'), 'err')
        return
      }
      if (r !== 'deleted') {
        toast.push(tx('الحذف اترفض من السحابة') + ': ' + r, 'err')
        return
      }
      // remember who this account belonged to: signing in with it later has to
      // say it was deleted instead of doing nothing at all
      try {
        const emails = new Set<string>((delTarget?.members || []).map((m) => String(m).toLowerCase()))
        const bizForUsers = data.businesses.find((b) => (b.accountNumber || '').toUpperCase() === key.toUpperCase())
        data.users
          .filter((u) => bizForUsers && (u.businessIds || []).includes(bizForUsers.id))
          .forEach((u) => emails.add(String(u.email || '').toLowerCase()))
        const rawGone = localStorage.getItem('mkp-deleted-accounts')
        const gone = rawGone ? (JSON.parse(rawGone) as { key: string; emails: string[]; at: string }[]) : []
        localStorage.setItem(
          'mkp-deleted-accounts',
          JSON.stringify([{ key, emails: [...emails].filter(Boolean), at: new Date().toISOString() }, ...gone].slice(0, 50))
        )
        // the sync join code for a deleted account must not linger on the device
        const rawCodes = localStorage.getItem('mkp-claim-code')
        if (rawCodes) {
          const codes = JSON.parse(rawCodes) as Record<string, string>
          delete codes[key]
          localStorage.setItem('mkp-claim-code', JSON.stringify(codes))
        }
      } catch {
        /* best effort */
      }
      const local = data.businesses.find((b) => (b.accountNumber || '').toUpperCase() === key.toUpperCase())
      // the account leaves this device too, in one write: the business, its rows
      // and its people (a per-row delete could be overwritten by the next sync)
      if (local) deleteBusinessAccount(local.id)
      setCloudAccounts((list) => list.filter((a) => a.cloud_key !== key))
      await loadCloudAccounts()
      // the platform log keeps the trace: who deleted which account, and what it held
      try {
        const raw = localStorage.getItem('mkp-audit')
        const log = raw ? (JSON.parse(raw) as { at: string; who: string; action: string; target: string; extra?: string }[]) : []
        log.unshift({
          at: new Date().toISOString(),
          who: user ? `${user.name} (${user.email})` : '—',
          action: 'حذف حساب',
          target: key,
          extra: `${delTarget?.products || 0} صنف · ${delTarget?.invoices || 0} فاتورة · ${delTarget?.users || 0} مستخدم${delForce ? ' · احذف كل البيانات' : ''}`
        })
        localStorage.setItem('mkp-audit', JSON.stringify(log.slice(0, 300)))
      } catch {
        /* the log is best effort */
      }
      toast.push(tx('اتمسح الحساب') + ' ' + key)
      setDelTarget(null)
      setDelTyped('')
      setDelForce(false)
    } catch (e) {
      toast.push(tx('فشل الحذف') + ': ' + String((e as Error)?.message || e).slice(0, 90), 'err')
    } finally {
      setDelBusy(false)
    }
  }

  const openCloudAccount = async (key: string) => {
    setCloudBusy(key)
    try {
      const r = await importCloudAccount(key)
      if (!r.ok) {
        toast.push(tx('مش قادر أفتح الحساب') + ': ' + (r.error || ''), 'err')
        return
      }
      toast.push(tx('بقيت جوه') + ' ' + key + ' — ' + tx('أي تعديل دلوقتي بيتسجل على الحساب ده'))
      await loadCloudAccounts()
    } finally {
      setCloudBusy('')
    }
  }
  const [uq, setUq] = useState('')
  const [aq, setAq] = useState('')

  const rows = useMemo(
    () =>
      data.businesses.filter((b) => !bq || b.name.includes(bq) || b.accountNumber.toLowerCase().includes(bq.toLowerCase()) || (b.phone || '').includes(bq)).map((b) => {
        const sales = data.sales.filter((s) => s.businessId === b.id && s.status === 'paid')
        // 366: فواتير اتعملت بعد انتهاء التجربة — علامة لصاحب المنصة، مش رفض للرفع
        const trialEnd = b.trialEndsAt ? new Date(b.trialEndsAt).getTime() : 0
        const afterTrialSales = trialEnd
          ? sales.filter((s) => new Date(s.at).getTime() > trialEnd).length
          : 0
        return {
          ...b,
          branchCount: data.branches.filter((x) => x.businessId === b.id).length,
          userCount: data.users.filter((u) => !u.isPlatformOwner && u.businessIds.includes(b.id)).length,
          invoices: sales.length,
          afterTrialSales,
          revenue: sum(sales.map((s) => s.total))
        }
      }),
    [data, bq]
  )

  const totals = useMemo(() => {
    const paid = data.sales.filter((s) => s.status === 'paid')
    // never add different currencies together: keep one bucket per currency
    const byCurrency: Record<string, { total: number; invoices: number }> = {}
    paid.forEach((s) => {
      const biz = data.businesses.find((b) => b.id === s.businessId)
      const cur = biz?.currency || 'EGP'
      byCurrency[cur] = byCurrency[cur] || { total: 0, invoices: 0 }
      byCurrency[cur].total += s.total
      byCurrency[cur].invoices += 1
    })
    return {
      businesses: rows.length,
      active: rows.filter((r) => r.active !== false).length,
      users: data.users.length,
      revenue: sum(paid.map((s) => s.total)),
      invoices: paid.length,
      byCurrency: Object.entries(byCurrency).sort((a, b) => b[1].total - a[1].total)
    }
  }, [rows, data])

  const activity = useMemo(() => {
    const bizName = (id: string) => data.businesses.find((b) => b.id === id)?.name || '—'
    const events: { at: string; text: string; who: string; tone: string }[] = []
    data.sales.slice(-250).forEach((s) => {
      if (s.status === 'refunded') events.push({ at: s.at, text: tx('استرجاع فاتورة') + '#' + (s.number) + ' — ' + (bizName(s.businessId)), who: s.staffName, tone: 'coral' })
      else if (s.status === 'void') events.push({ at: s.at, text: tx('إلغاء فاتورة') + '#' + (s.number) + ' — ' + (bizName(s.businessId)), who: s.staffName, tone: 'coral' })
      else events.push({ at: s.at, text: tx('بيع') + '#' + (s.number) + ' ' + tx('بمبلغ') + (s.total) + ' — ' + (bizName(s.businessId)), who: s.staffName, tone: 'mint' })
    })
    data.shifts.filter((s) => s.status === 'closed' && s.closedAt).forEach((s) => {
      events.push({ at: s.closedAt as string, text: tx('تقفيل وردية') + '— ' + tx('متوقع') + (s.expectedCash), who: s.staffName, tone: 'gold' })
    })
    data.users.forEach((u) => events.push({ at: u.createdAt, text: tx('إنشاء مستخدم') + (u.name) + ' (' + (u.role) + ')', who: 'النظام', tone: 'sky' }))
    data.businesses.forEach((b) => events.push({ at: b.createdAt, text: tx('إنشاء حساب') + (b.accountNumber) + ' — ' + (b.name), who: 'مالك المنصة', tone: 'sky' }))
    return events.sort((a, b) => +new Date(b.at) - +new Date(a.at))
  }, [data])

  const daysLeft = (end?: string) => (end ? Math.ceil((+new Date(end) - +new Date(dateKey())) / 86400000) : null)
  /** a renewal extends the plan already paid for: it starts where the current one ends */
  const renewalStart = (b: { subscriptionEnd?: string }) => {
    const today = dateKey()
    const end = b.subscriptionEnd || ''
    return end && end > today ? end : today
  }

  const subState = (b: { active?: boolean; subscriptionEnd?: string }) => {
    if (b.active === false) return 'suspended'
    const d = daysLeft(b.subscriptionEnd)
    if (d === null) return 'active'
    if (d < 0) return 'expired'
    if (d <= 7) return 'soon'
    return 'active'
  }
  /** the owner of the account being deleted, without the platform owner */
  const delOwner = (() => {
    const local = delTarget ? data.businesses.find((b) => b.accountNumber.toUpperCase() === delTarget.cloud_key.toUpperCase()) : undefined
    const owner = local ? data.users.find((u) => u.id === local.ownerId) : undefined
    if (owner?.email) return owner.email
    const mine = (user?.email || '').toLowerCase()
    const rest = ((delTarget?.members || []) as string[]).filter((m) => String(m).toLowerCase() !== mine)
    return (rest.length ? rest : delTarget?.members || []).join(' · ')
  })()

  /** the owner of the account, not the platform owner who also syncs it */
  const ownerLabel = (a: CloudAccount) => {
    const local = data.businesses.find((b) => b.accountNumber.toUpperCase() === a.cloud_key.toUpperCase())
    const owner = local ? data.users.find((u) => u.id === local.ownerId) : undefined
    if (owner?.email) return owner.email
    const mine = (user?.email || '').toLowerCase()
    const rest = (a.members || []).filter((m) => String(m).toLowerCase() !== mine)
    return (rest.length ? rest : a.members || []).join(' · ')
  }

  const SUB_LABEL: Record<string, string> = { active: 'نشط', soon: 'قارب الانتهاء', expired: 'منتهي', suspended: 'موقوف' }
  const addMonths = (start: string, months: number) => {
    const d = new Date(start)
    d.setMonth(d.getMonth() + months)
    return dateKey(d)
  }

  const duplicate = form.accountNumber.trim()
    ? data.businesses.some((b) => b.accountNumber.toUpperCase() === form.accountNumber.trim().toUpperCase())
    : false
  const formatOk = /^MK-[0-9]{3,6}$/.test(form.accountNumber.trim().toUpperCase())

  const nextAccountNumber = () => {
    const used = data.businesses
      .map((b) => Number((b.accountNumber || '').replace(/[^0-9]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0)
    return 'MK-' + ((used.length ? Math.max(...used) : 1000) + 1)
  }

  const [createErr, setCreateErr] = useState('')
  const submit = () => {
    setCreateErr('')
    if (demoMode) {
      const msg = tx('وضع الديمو: الحساب مش هيتحفظ. اخرج من الديمو الأول وبعدين اعمل الحساب.')
      setCreateErr(msg)
      return toast.push(msg, 'err')
    }
    // an account without its own owner user would belong to whoever created it
    if (!owner.name.trim()) {
      setCreateErr(tx('اكتب اسم مالك البيزنس'))
      return toast.push(tx('اكتب اسم مالك البيزنس'), 'err')
    }
    if (!owner.email.trim()) {
      setCreateErr(tx('اكتب بريد مالك البيزنس'))
      return toast.push(tx('اكتب بريد مالك البيزنس'), 'err')
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(owner.email.trim())) {
      setCreateErr(tx('بريد مالك البيزنس مش صحيح'))
      return toast.push(tx('بريد مالك البيزنس مش صحيح'), 'err')
    }
    const res = createBusiness(form)
    if (!res.ok) return toast.push(res.error || 'تعذر الإنشاء', 'err')
    if (res.id && owner.name.trim()) {
      const o = createBusinessOwner(res.id, owner)
      if (!o.ok) toast.push(tx('اتعمل الحساب لكن مالك البيزنس') + ': ' + (o.error), 'err')
    }
    toast.push(tx('تم إنشاء الحساب') + (form.accountNumber.toUpperCase()))
    setOpen(false)
    setOwner({ name: '', email: '', password: '' })
    setForm({ name: '', type: 'restaurant', accountNumber: '', phone: '', address: '', branchName: '', defaultLocale: locale, currency: 'EGP', taxRate: 0, maxBranches: 1, maxUsers: 5, maxBrands: 1, plan: '' })
  }

  if (!isOwner) {
    return (
      <div className="max-w-md mx-auto mt-16 card card-pad text-center">
        <div className="text-[16px] font-black text-coral">{tx('مش مسموح بالدخول')}</div>
        <p className="text-[12.5px] text-slate-400 mt-2">{tx('لوحة المنصة متاحة لمالك المنصة فقط.')}</p>
      </div>
    )
  }

  const TABS: { k: Tab; label: string }[] = [
    { k: 'overview', label: tx('نظرة عامة') },
    { k: 'accounts', label: tx('الحسابات') + '(' + Math.max(rows.length, cloudAccounts.length) + ')' },
    { k: 'users', label: tx('المستخدمين') + '(' + (data.users.length) + ')' },
    { k: 'features', label: tx('الفيتشرز والباقات') },
    { k: 'platform', label: tx('إعدادات المنصة') },
    { k: 'log', label: tx('سجل النشاط') }
  ]

  return (
    <div className="space-y-3 max-w-[1250px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('لوحة المنصة')}</h1>
          <p className="text-[12.5px] text-slate-400">{tx('تحكم كامل: الحسابات، المستخدمين، الفيتشرز، الباقات، والسجل — لمالك المنصة')}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            className="btn-dark"
            onClick={async () => {
              const list = data.businesses
              if (!list.length) return toast.push(tx('مفيش حسابات'), 'err')
              csvDownload('accounts.csv', [
                [tx('رقم الحساب'), tx('الاسم'), tx('النوع'), tx('الباقة'), tx('الحالة'), tx('الفرع'), tx('التليفون'), tx('العنوان'), tx('نهاية الاشتراك'), tx('عدد المستخدمين'), tx('إجمالي المبيعات')],
                ...list.map((b) => [
                  b.accountNumber,
                  b.name,
                  b.type,
                  data.platform?.plans.find((p) => p.id === b.plan)?.name || '',
                  b.active === false ? tx('موقوف') : tx('نشط'),
                  data.branches.find((x) => x.businessId === b.id)?.name || '',
                  b.phone || '',
                  b.address || '',
                  b.subscriptionEnd || '',
                  data.users.filter((u) => u.businessIds.includes(b.id)).length,
                  data.sales.filter((x) => x.businessId === b.id && x.status === 'paid').reduce((a, x) => a + x.total, 0)
                ])
              ])
            }}
          >
            <Icon name="download" size={15} /> CSV
          </button>
          <Link href="/admin/identity" className="btn-dark">
            <Icon name="store" size={15} /> {tx('هوية المنصة')}
          </Link>
          <button
            className="btn-gold"
            onClick={async () => {
              // الرقم بيتقترح فورًا: خانة فاضية في نص الفورم بتتلخبط
              if (!form.accountNumber) setForm((f) => ({ ...f, accountNumber: nextAccountNumber() }))
              setOpen(true)
            }}
          >
            <Icon name="plus" size={16} /> {tx('إنشاء حساب بيزنس')}
          </button>
        </div>
      </div>

      {(() => {
        const waiting = data.businesses.filter((b) => b.approval === 'pending')
        if (!waiting.length) return null
        return (
          <Card className="card-pad border-gold-400/40">
            <SectionTitle
              title={tx('حسابات مستنية التفعيل')}
              hint={tx('سجّلوا بنفسهم — «فعّل وانشر» بيفتح الحساب وبينشر موقعه في خطوة واحدة')}
              action={
                <div className="flex items-center gap-1.5">
                  <Badge tone="gold">{String(waiting.length)}</Badge>
                  <button
                    className="btn-gold px-2 py-1 text-[11.5px]"
                    onClick={async () => {
                      const r = await approveAllPending()
                      await loadCloudAccounts()
                      toast.push(tx('اتفعّل') + ' ' + r.count + ' — ' + tx('اتنشر') + ' ' + r.published)
                    }}
                  >
                    {tx('تفعيل الكل')}
                  </button>
                </div>
              }
            />
            <div className="mt-2 space-y-1.5">
              {waiting.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-[12.5px]">
                  <b>{b.name}</b>
                  <span className="text-slate-400">{b.accountNumber}</span>
                  <span className="text-slate-500">{b.phone || '—'}</span>
                  <div className="ms-auto flex gap-1.5">
                    <button
                      className="btn-gold px-2 py-1 text-[11.5px]"
                      onClick={async () => {
                        const r = await approveAndPublish(b.id)
                        await markApproved(b.accountNumber, r.published)
                        toast.push(tx('اتفعّل') + ' ' + b.name + (r.published ? ' — ' + tx('والموقع اتنشر') : ' — ' + tx('ضيف منيو والموقع هينشر لوحده')))
                      }}
                    >
                      {tx('فعّل وانشر')}
                    </button>
                    <button
                      className="btn-dark px-2 py-1 text-[11.5px]"
                      onClick={async () => {
                        update('businesses', b.id, { approval: 'rejected', active: false } as never)
                        toast.push(tx('تم الرفض') + ' ' + b.name, 'err')
                      }}
                    >
                      {tx('رفض')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )
      })()}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <Stat label={tx('الحسابات')} value={String(Math.max(totals.businesses, cloudAccounts.length))} sub={(cloudAccounts.length ? cloudAccounts.filter((a) => a.active).length : totals.active) + ' ' + tx('نشط')} icon="store" tone="gold" />
        <Stat label={tx('المستخدمين')} value={String(totals.users)} sub={tx('كل الحسابات')} icon="users" tone="sky" />
        <Stat label={tx('الفواتير')} value={String(totals.invoices)} sub={tx('مدفوعة')} icon="file" tone="mint" />
        <Stat
          label={tx('إجمالي المبيعات')}
          value={totals.byCurrency.length ? money(totals.byCurrency[0][1].total, totals.byCurrency[0][0]) : money(0, 'EGP')}
          sub={
            totals.byCurrency.length > 1
              ? totals.byCurrency.map(([cur, v]) => `${cur} ${money(v.total, cur)}`).join(' · ')
              : tx('كل الحسابات')
          }
          icon="cash"
          tone="gold"
        />
        <Stat label={tx('الباقات')} value={String(data.platform?.plans.length || 0)} sub={tx('خطط متاحة')} icon="layers" tone="sky" />
        <Stat label={tx('نشط / موقوف')} value={`${totals.active} / ${totals.businesses - totals.active}`} sub={tx('حالة الحسابات')} icon="store" tone="mint" />
      </div>

      <div className="seg overflow-x-auto no-scrollbar">
        {TABS.map((t) => (
          <button key={t.k} className={`seg-btn ${tab === t.k ? 'seg-btn-on' : ''}`} onClick={() => setTab(t.k)}>
            {tx(t.label)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid lg:grid-cols-3 gap-3">
          <Card className="card-pad lg:col-span-2">
            <SectionTitle title={tx('أنشط الحسابات')} hint={tx('مرتبة بإجمالي المبيعات')} />
            <div className="space-y-2">
              {rows.slice().sort((a, b) => b.revenue - a.revenue).map((b, i) => {
                const max = Math.max(...rows.map((r) => r.revenue), 1)
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-bold truncate">{i + 1}. {b.name} <span className="text-slate-500 font-normal">· {b.accountNumber}</span></span>
                      <span className="text-gold-200 tabular-nums">{money(b.revenue, 'EGP')}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-gold-500 to-gold-300" style={{ width: `${Math.round((b.revenue / max) * 100)}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
          <Card className="card-pad">
            <SectionTitle title={tx('آخر النشاط')} hint={tx('أحدث 8 عمليات')} />
            <div className="space-y-1.5">
              {activity.slice(0, 8).map((e, i) => (
                <div key={i} className="flex items-start gap-2 text-[11.5px]">
                  <span className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${e.tone === 'coral' ? 'bg-coral' : e.tone === 'mint' ? 'bg-mint' : e.tone === 'sky' ? 'bg-sky-400' : 'bg-gold-400'}`} />
                  <span className="flex-1 truncate text-slate-300">{e.text}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {isOwner && (upgradeReqs.length > 0 || upgradeErr) && (
        <Card className="card-pad border-gold-400/40">
          <SectionTitle
            title={tx('طلبات الترقية') + ' (' + upgradeReqs.filter((r) => r.status !== 'done').length + ')'}
            hint={tx('عميل عايز يدفع — كلّمه على الرقم اللي كتبه')}
          />
          {upgradeErr && (
            <div className="rounded-xl border border-coral/40 bg-coral/10 px-3 py-2 text-[12px] text-coral mb-2">
              {tx('مش قادر أجيب طلبات الترقية من السيرفر')}: {upgradeErr}
              <button className="btn-dark ms-2 px-2 py-1 text-[11.5px]" onClick={() => void loadUpgradeReqs()}>
                {tx('حاول تاني')}
              </button>
            </div>
          )}
          <div className="space-y-2">
            {upgradeReqs.map((r) => {
              const biz = data.businesses.find((b) => b.accountNumber === r.business_key)
              const done = r.status === 'done'
              return (
                <div key={r.id} className={`rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-[12.5px] ${done ? 'bg-white/5 opacity-60' : 'bg-gold-400/10 border border-gold-400/30'}`}>
                  <b>{r.business_name || biz?.name || '—'}</b>
                  <span className="text-slate-400" dir="ltr">{r.business_key}</span>
                  <span className="badge bg-gold-400/15 text-gold-200">{r.plan_requested || '—'}</span>
                  {r.contact_phone && <span className="text-slate-300" dir="ltr">{r.contact_phone}</span>}
                  {r.note && <span className="text-slate-400">· {r.note}</span>}
                  <span className="text-slate-500 ms-auto" dir="ltr">{fmtDateTime(r.created_at)}</span>
                  {done ? (
                    <span className="badge bg-mint/15 text-mint">{tx('اتنفذ')}</span>
                  ) : (
                    <button
                      className="btn-dark px-2 py-1 text-[11.5px]"
                      disabled={!!reqBusy}
                      onClick={async () => {
                        // 371: التفعيل على السيرفر — بيشتغل لأي حساب مش لازم يكون على الجهاز ده
                        const planId = data.platform.plans.find((p) => tx(p.name) === r.plan_requested)?.id || r.plan_requested || 'pl_growth'
                        const end = new Date(Date.now() + 365 * 86400000).toISOString()
                        setReqBusy(r.id)
                        const res = await setSubscriptionRemote(r.business_key, planId, end)
                        setReqBusy('')
                        if (res.ok) {
                          toast.push(tx('تم تفعيل الحساب') + ' — ' + r.business_key)
                          await loadUpgradeReqs()
                          await loadCloudAccounts()
                        } else {
                          toast.push(tx('مش قادر أفعّل') + ': ' + (res.error || ''), 'err')
                        }
                      }}
                    >
                      {reqBusy === r.id ? tx('بيتفعّل…') : tx('فعّل / جدّد')}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {tab === 'accounts' && isOwner && (
        <Card className="card-pad space-y-2">
          <SectionTitle
            title={tx('حسابات السحابة')}
            hint={tx('كل حساب على المنصة — بيتقري من السحابة مش من الجهاز، عشان مالك المنصة يدير أي حساب من أي جهاز')}
            action={
              <div className="flex items-center gap-1.5">
                <Badge tone="sky">{String(cloudAccounts.length)}</Badge>
                <button className="btn-dark px-2 py-1 text-[11.5px]" onClick={() => void loadCloudAccounts()} disabled={cloudLoading}>
                  <Icon name="refresh" size={13} /> {tx(cloudLoading ? 'بيحدّث…' : 'تحديث')}
                </button>
              </div>
            }
          />
          {cloudErr ? <p className="text-[12px] text-coral">{cloudErr}</p> : null}
          {!cloudErr && cloudLoading && !cloudAccounts.length ? (
            <p className="text-[12px] text-slate-400">{tx('بجيب الحسابات من السحابة…')}</p>
          ) : null}
          {cloudAccounts.map((a) => {
            const local = data.businesses.find((b) => b.accountNumber.toUpperCase() === a.cloud_key.toUpperCase())
            return (
              <div key={a.cloud_key} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[12px]">
                <b className="text-gold-300 tabular-nums">{a.cloud_key}</b>
                <span className="font-bold">{a.name}</span>
                {a.approval === 'pending' ? (
                  <Badge tone="gold">{tx('مستني التفعيل')}</Badge>
                ) : (
                  <Badge tone={a.active ? 'mint' : 'coral'}>{tx(a.active ? 'نشط' : 'موقوف')}</Badge>
                )}
                <Badge tone={a.published ? 'mint' : 'slate'}>{tx(a.published ? 'منشور' : 'مش منشور')}</Badge>
                <span className="text-slate-500">{String(a.products)} {a.products === 1 ? tx('صنف') : tx('أصناف')}</span>
                <span className="text-slate-500 truncate max-w-[220px]" dir="ltr">{ownerLabel(a)}</span>
                <div className="ms-auto flex gap-1.5">
                  {local ? (
                    <button className="btn-dark px-2 py-1 text-[11.5px]" onClick={() => switchBusiness(local.id)}>
                      {tx('ادخل عليه')}
                    </button>
                  ) : (
                    <button className="btn-gold px-2 py-1 text-[11.5px]" disabled={cloudBusy === a.cloud_key} onClick={() => void openCloudAccount(a.cloud_key)}>
                      {tx(cloudBusy === a.cloud_key ? 'بيفتح…' : 'افتح الحساب')}
                    </button>
                  )}
                  <button className="btn-dark px-2 py-1 text-[11.5px]" disabled={cloudBusy === a.cloud_key} onClick={() => void cloudAct(a.cloud_key, a.active ? 'off' : 'on')}>
                    {tx(a.active ? 'إيقاف' : 'تفعيل')}
                  </button>
                  <button className="btn-dark px-2 py-1 text-[11.5px]" disabled={cloudBusy === a.cloud_key} onClick={() => void cloudAct(a.cloud_key, 'publish')}>
                    {tx('فعّل وانشر')}
                  </button>
                  <button
                    className="px-2 py-1 text-[11.5px] rounded-lg border border-coral/40 text-coral hover:bg-coral/15"
                    disabled={cloudBusy === a.cloud_key}
                    onClick={async () => {
                      setDelTarget(a)
                      setDelTyped('')
                      setDelForce(false)
                    }}
                  >
                    {tx('حذف الحساب')}
                  </button>
                </div>
              </div>
            )
          })}
        </Card>
      )}

      {tab === 'accounts' && (
        <Card>
          <div className="p-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <SectionTitle
            title={tx('الحسابات')}
            hint={tx('مفعّل = الحساب بيقدر يدخل ويبيع. منشور = موقعه ومنيوه بيظهروا للعملاء على اللينك العام (بيتنشر لما يكون فيه منتجات). رقم الحساب يُدخل يدويًا وممنوع التكرار')}
          />
            <div className="relative">
              <Icon name="search" size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
              <input className="input input-sm ps-8 w-[180px]" placeholder={tx('بحث في الحسابات')} value={bq} onChange={(e) => setBq(e.target.value)} />
            </div>
            <div className="seg">
              {[
                { k: 'all', label: 'الكل' },
                { k: 'active', label: 'نشط' },
                { k: 'soon', label: 'قارب الانتهاء' },
                { k: 'expired', label: 'منتهي' },
                { k: 'suspended', label: 'موقوف' }
              ].map((f) => (
                <button key={f.k} className={`seg-btn ${subFilter === f.k ? 'seg-btn-on' : ''}`} onClick={() => setSubFilter(f.k)}>
                  {tx(f.label)}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">{tx('رقم الحساب')}</th>
                  <th className="th">{tx('النشاط')}</th>
                  <th className="th">{tx('الباقة')}</th>
                  <th className="th">{tx('الفروع (مستخدم/مسموح)')}</th>
                  <th className="th">{tx('المستخدمين (مستخدم/مسموح)')}</th>
                  <th className="th">{tx('البراندات (مستخدم/مسموح)')}</th>
                  <th className="th">{tx('الفواتير')}</th>
                  <th className="th">{tx('المبيعات')}</th>
                  <th className="th">{tx('الاشتراك')}</th>
                  <th className="th">{tx('الحالة')}</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {rows.filter((b) => subFilter === 'all' || subState(b) === subFilter).map((b) => (
                  <tr key={b.id} className="border-b border-white/5 row-hover">
                    <td className="td font-extrabold text-gold-300 tabular-nums">{b.accountNumber}</td>
                    <td className="td">
                      <div className="font-bold">{b.name}</div>
                      <div className="text-[11px] text-slate-500">{tx(BUSINESS_TYPES.find((t) => t.key === b.type)?.label || '')}</div>
                    </td>
                    <td className="td">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-ink-850 px-2 py-1 text-[12px] hover:border-gold-400/40"
                        aria-label={tx('الباقة') + ': ' + (data.platform?.plans.find((p) => p.id === b.plan)?.name || tx('بدون باقة'))}
                        onClick={() => setSubEdit({ id: b.id, name: b.name, start: renewalStart(b), months: 12, customYears: '', plan: b.plan || '', end: b.subscriptionEnd || '', force: false })}
                      >
                        {tx(data.platform?.plans.find((p) => p.id === b.plan)?.name || 'بدون باقة')}
                        <Icon name="chevron" size={12} className="text-slate-500" />
                      </button>
                    </td>
                    <td className="td">
                      <div className="flex items-center gap-1">
                        <span className={`tabular-nums font-bold ${b.branchCount >= (b.maxBranches || 1) ? 'text-coral' : 'text-slate-200'}`}>
                          {b.branchCount}/{b.maxBranches || 1}
                        </span>
                        <input
                          type="number" dir="ltr"
                          min={1}
                          defaultValue={b.maxBranches || 1}
                          className="input input-sm w-14 px-1 text-center tabular-nums"
                          aria-label={tx('عدد الفروع المسموح')}
                          onBlur={(e) => {
                            const v = Number(e.target.value)
                            if (!v || v < 1) return
                            setBusinessLimits(b.id, { maxBranches: v })
                            toast.push(tx('حد فروع') + (b.name) + ': ' + (v))
                          }}
                        />
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex items-center gap-1">
                        <span className="tabular-nums text-slate-300">{b.userCount}/{b.maxUsers || '—'}</span>
                        {b.afterTrialSales > 0 && (
                          <span className="badge bg-coral/15 text-coral" title={tx('فواتير اتعملت بعد انتهاء التجربة')}>
                            {b.afterTrialSales} {tx('بعد التجربة')}
                          </span>
                        )}
                        <input
                          type="number" dir="ltr"
                          min={1}
                          defaultValue={b.maxUsers || 5}
                          className="input input-sm w-14 px-1 text-center tabular-nums"
                          aria-label={tx('عدد المستخدمين المسموح')}
                          onBlur={(e) => {
                            const v = Number(e.target.value)
                            if (!v || v < 1) return
                            setBusinessLimits(b.id, { maxUsers: v })
                          }}
                        />
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex items-center gap-1">
                        <span className="tabular-nums text-slate-300">
                          {(data.brands || []).filter((x) => x.businessId === b.id).length}/{b.maxBrands || 1}
                        </span>
                        <input
                          type="number" dir="ltr"
                          min={1}
                          defaultValue={b.maxBrands || 1}
                          className="input input-sm w-14 px-1 text-center tabular-nums"
                          aria-label={tx('عدد البراندات المسموح')}
                          onBlur={(e) => {
                            const v = Number(e.target.value)
                            if (!v || v < 1) return
                            setBusinessLimits(b.id, { maxBrands: v })
                          }}
                        />
                      </div>
                    </td>
                    <td className="td text-slate-300 tabular-nums">{b.invoices}</td>
                    <td className="td font-bold text-gold-200 tabular-nums">{money(b.revenue, 'EGP')}</td>
                    <td className="td">
                      <div className="text-[11.5px] text-slate-300 whitespace-nowrap" dir="ltr">
                        {b.subscriptionStart || '—'} → {b.subscriptionEnd || '—'}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {daysLeft(b.subscriptionEnd) === null ? tx('بدون تاريخ') : (() => { const n = Math.abs(daysLeft(b.subscriptionEnd)!); const unit = n === 1 ? tx('يوم') : tx('أيام'); return (daysLeft(b.subscriptionEnd)! < 0 ? tx('متأخر') : tx('باقي')) + ' ' + n + ' ' + unit })()}
                      </div>
                    </td>
                    <td className="td">
                      <Badge tone={subState(b) === 'active' ? 'mint' : subState(b) === 'soon' ? 'gold' : 'coral'}>{tx(SUB_LABEL[subState(b)])}</Badge>
                    </td>
                    <td className="td">
                      <div className="flex gap-1 justify-end">
                        <button
                          className="px-2 py-1 rounded-lg text-[11.5px] bg-gold-400/15 text-gold-200"
                          onClick={() => setSubEdit({ id: b.id, name: b.name, start: renewalStart(b), months: 12, customYears: '', plan: b.plan || '', end: b.subscriptionEnd || '', force: false })}
                        >
                          {tx('اشتراك')}
                        </button>
                        <button
                          className="btn-dark px-2 py-1 text-[11.5px]"
                          title={tx('افتح شاشات الحساب ده كمالك المنصة')}
                          onClick={async () => {
                            switchBusiness(b.id)
                            toast.push(tx('فتحت حساب') + ' ' + b.name)
                            window.location.href = '/dashboard'
                          }}
                        >
                          {tx('افتح الحساب')}
                        </button>
                        <button
                          className={`px-2 py-1 rounded-lg text-[11.5px] ${b.menuEnabled ? 'bg-mint/15 text-mint' : 'bg-coral/15 text-coral'}`}
                          onClick={async () => { setBusinessFlags(b.id, { menuEnabled: !b.menuEnabled }); toast.push(tx('المنيو') + (!b.menuEnabled ? 'مفتوح' : 'مقفول') + ' — ' + (b.name)) }}
                        >
                          {tx('منيو:')} {tx(b.menuEnabled ? 'مفتوح' : 'مقفول')}
                        </button>
                        <button
                          className={`px-2 py-1 rounded-lg text-[11.5px] ${b.onlineOrdering ? 'bg-mint/15 text-mint' : 'bg-coral/15 text-coral'}`}
                          onClick={async () => { setBusinessFlags(b.id, { onlineOrdering: !b.onlineOrdering }); toast.push(tx('الطلب أونلاين') + (!b.onlineOrdering ? 'مفتوح' : 'مقفول') + ' — ' + (b.name)) }}
                        >
                          {tx('أونلاين:')} {tx(b.onlineOrdering ? 'مفتوح' : 'مقفول')}
                        </button>
                        <button
                          className={`px-2 py-1 rounded-lg text-[11.5px] ${b.active === false ? 'bg-mint/15 text-mint' : 'bg-coral/15 text-coral'}`}
                          onClick={async () => { setBusinessActive(b.id, b.active === false); toast.push(b.active === false ? 'تم الفتح' : 'تم الإيقاف') }}
                        >
                          {tx(b.active === false ? 'إعادة تفعيل' : 'إيقاف')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}


      <Modal
        open={!!delTarget}
        onClose={() => {
          setDelTarget(null)
          setDelTyped('')
          setDelForce(false)
        }}
        title={tx('حذف الحساب') + ' — ' + (delTarget?.cloud_key || '')}
        footer={
          <>
            <button
              className="btn-dark"
              onClick={async () => {
                setDelTarget(null)
                setDelTyped('')
                setDelForce(false)
              }}
            >
              {tx('إلغاء')}
            </button>
            <button
              className="btn bg-coral/20 text-coral border border-coral/40 px-3 py-1.5 rounded-xl font-bold disabled:opacity-40"
              disabled={delBusy || !delTarget || delTyped.trim().toUpperCase() !== delTarget.cloud_key.toUpperCase()}
              onClick={() => void runDelete()}
            >
              {tx(delBusy ? 'بيحذف…' : 'احذف نهائيًا')}
            </button>
          </>
        }
      >
        {delTarget && (
          <div className="space-y-3 text-[12.5px]">
            <div className="rounded-xl bg-coral/10 border border-coral/30 px-3 py-2 text-coral font-bold">
              {tx('ده حذف نهائي — مش ممكن الرجوع فيه. اللي هيتمسح:')}
            </div>
            <ul className="space-y-1 text-slate-300">
              <li>• {tx('النشاط:')} <b>{delTarget.name}</b></li>
              <li>• {tx('عدد الأصناف:')} <b>{delStats?.products || 0}</b>{delStats?.items ? ' + ' + delStats.items + ' ' + tx('مادة مخزون') : ''}</li>
              <li>• {tx('عدد الفواتير:')} <b>{delStats?.invoices || 0}</b> ({tx('منها مدفوعة:')} <b>{delStats?.paid || 0}</b>)</li>
              <li>• {tx('عدد المستخدمين:')} <b>{delStats?.users || 0}</b>{(delTarget.members || []).length ? ' — ' + delOwner : ''}</li>
              <li>• {tx('الموقع المنشور:')} <b>{tx(delTarget.published ? 'هيتشال' : 'مش منشور')}</b></li>
            </ul>
            {delStats?.openShift && (
              <div className="rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-gold-200">
                {tx('الحساب عليه وردية مفتوحة — الحذف هيترفض لحد ما تقفل الوردية.')}
              </div>
            )}
            {!!delStats?.paid && (
              <label className="flex items-start gap-2 rounded-xl bg-gold-400/10 border border-gold-400/30 px-3 py-2 text-gold-200">
                <input type="checkbox" checked={delForce} onChange={(e) => setDelForce(e.target.checked)} className="mt-0.5" />
                <span>
                  {tx('الحساب عليه')} <b>{delStats?.paid}</b>{' '}
                  {tx('فاتورة مدفوعة — الفواتير دي هتتمسح من التقارير. علّم هنا لو متأكد إنك عايز تحذف كل البيانات.')}
                </span>
              </label>
            )}
            <Field label={tx('اكتب رقم الحساب للتأكيد')} hint={delTarget.cloud_key}>
              <input className="input" dir="ltr" value={delTyped} onChange={(e) => setDelTyped(e.target.value)} placeholder={delTarget.cloud_key} />
            </Field>
            <div className="text-[11.5px] text-slate-500">
              {tx('هيتشال من السحابة ومن الجهاز، وهيتسجل في سجل النشاط.')}
            </div>
          </div>
        )}
      </Modal>

      {tab === 'users' && (
        <Card>
          <div className="p-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <SectionTitle title={tx('كل المستخدمين')} hint={tx('مالك المنصة منفصل تمامًا عن مستخدمي الأنشطة')} />
            <div className="relative">
              <Icon name="search" size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
              <input className="input ps-9 w-full sm:w-[220px]" placeholder={tx('بحث بالاسم أو الإيميل')} value={uq} onChange={(e) => setUq(e.target.value)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">{tx('الاسم')}</th>
                  <th className="th">{tx('البريد')}</th>
                  <th className="th">{tx('الحساب')}</th>
                  <th className="th">{tx('الدور')}</th>
                  <th className="th">{tx('الصلاحيات')}</th>
                  <th className="th">{tx('الحالة')}</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {data.users
                  .filter((u) => !uq || u.name.includes(uq) || u.email.toLowerCase().includes(uq.toLowerCase()) || (u.phone || '').includes(uq))
                  .map((u) => (
                  <tr key={u.id} className="border-b border-white/5 row-hover">
                    <td className="td font-bold">{u.name}</td>
                    <td className="td text-slate-400" dir="ltr">{u.email}</td>
                    <td className="td text-slate-300 text-[12px]">
                      {u.isPlatformOwner ? tx('كل الحسابات') : u.businessIds.map((id) => data.businesses.find((b) => b.id === id)?.name).filter(Boolean).join('، ')}
                    </td>
                    <td className="td">
                      <Badge tone={u.isPlatformOwner ? 'gold' : u.role === 'owner' ? 'mint' : u.role === 'manager' ? 'sky' : 'gold'}>
                        {tx(u.isPlatformOwner ? 'مالك المنصة' : u.role === 'owner' ? 'صاحب البيزنس' : u.role === 'manager' ? 'مدير' : u.role === 'accountant' ? 'محاسب' : u.role === 'cashier' ? 'كاشير' : 'موظف')}
                      </Badge>
                    </td>
                    <td className="td text-slate-300 tabular-nums">{u.isPlatformOwner ? tx('الكل') : u.permissions.length}</td>
                    <td className="td"><Badge tone={u.active ? 'mint' : 'coral'}>{tx(u.active ? 'نشط' : 'موقوف')}</Badge></td>
                    <td className="td">
                      <div className="flex gap-1 justify-end flex-wrap">
                        <button className="btn-soft px-2 py-1 text-[11.5px]" onClick={async () => { setUserEdit({ ...u }); setNewPw('') }}>
                          {tx('تعديل البيانات')}
                        </button>
                        <button
                          className="px-2 py-1 rounded-lg text-[11.5px] font-bold bg-sky2/15 text-sky2 border border-sky2/30"
                          onClick={async () => { setResetUser(u); setResetPw('') }}
                        >
                          {tx('إعادة تعيين الباسورد')}
                        </button>
                        {!u.isPlatformOwner && (
                          <button
                            className={`px-2 py-1 rounded-lg text-[11.5px] ${u.active ? 'bg-coral/15 text-coral' : 'bg-mint/15 text-mint'}`}
                            onClick={async () => { update('users', u.id, { active: !u.active }); toast.push(tx(u.active ? 'تم الإيقاف' : 'تم التفعيل')) }}
                          >
                            {tx(u.active ? 'إيقاف' : 'تفعيل')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'features' && (
        <div className="space-y-3">
          {rows.map((b) => {
            const modules = b.modules?.length ? b.modules : BUSINESS_TYPES.find((t) => t.key === b.type)?.modules || []
            return (
              <Card key={b.id} className="card-pad">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[13.5px]">{b.name} <span className="text-slate-500 font-normal">· {b.accountNumber}</span></div>
                    <div className="text-[11.5px] text-slate-500">{modules.length} {tx('موديول مفعّل')}</div>
                  </div>
                  <select
                    className="input input-sm w-auto"
                    value={b.plan || ''}
                    onChange={(e) => { setBusinessPlan(b.id, e.target.value); toast.push(tx('تم تطبيق الباقة')) }}
                  >
                    <option value="">{tx('بدون باقة')}</option>
                    {data.platform?.plans.map((p) => <option key={p.id} value={p.id}>{tx(p.name)} — {p.price}</option>)}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {PERMISSIONS.map((p) => {
                    const on = modules.includes(p.key)
                    return (
                      <button
                        key={p.key}
                        className={`chip ${on ? 'chip-on' : ''}`}
                        onClick={async () => {
                          const next = on ? modules.filter((m) => m !== p.key) : [...modules, p.key]
                          setBusinessModules(b.id, next)
                        }}
                      >
                        {tx(p.label)}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-3 pt-3 border-t border-white/5">
                  <div className="text-[11.5px] text-slate-500 mb-1.5">{tx('لغات البيزنس (')}{b.enabledLocales?.length || 0}/4) — الأدمن يفعّلها من إعدادات المنصة</div>
                  <div className="flex flex-wrap gap-1.5">
                    {LOCALES.filter((l) => (data.platform?.availableLocales || ['ar', 'en']).includes(l.code)).map((l) => {
                      const on = (b.enabledLocales || []).includes(l.code)
                      return (
                        <button
                          key={l.code}
                          className={`chip ${on ? 'chip-on' : ''}`}
                          onClick={async () => {
                            const cur = b.enabledLocales || []
                            if (!on && cur.length >= 4) return toast.push(tx('الحد الأقصى 4 لغات لكل بيزنس'), 'err')
                            setBusinessLocales(b.id, on ? cur.filter((c) => c !== l.code) : [...cur, l.code])
                          }}
                        >
                          {on ? '✓ ' : ''}{tx(l.label)}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {tab === 'platform' && (
        <Card className="card-pad space-y-2">
          <SectionTitle
            title={tx('رقم التجديد')}
            hint={tx('الرقم ده هو اللي بيظهر لصاحب أي حساب في كارت «اشتراكك»، وزرار «جدّد الاشتراك» بيفتح واتساب عليه')}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('رقم واتساب التجديد')} hint={tx('لو فاضي، صاحب الحساب بيشوف «كلّم مالك المنصة» من غير رقم')}>
              <input
                className="input"
                dir="ltr"
                placeholder="+20 100 000 0000"
                value={data.platform?.contactPhone || ''}
                onChange={(e) => updatePlatform({ contactPhone: e.target.value })}
              />
            </Field>
            <div className="text-[12px] text-slate-400 self-end pb-2">
              {tx('بيظهر في:')} <b className="text-gold-200">/profile</b> → {tx('كارت «اشتراكك»')}
            </div>
          </div>
        </Card>
      )}

      {tab === 'platform' && (
        <div className="grid lg:grid-cols-2 gap-3">
          <Card className="card-pad space-y-3">
            <SectionTitle title={tx('الإعدادات العامة')} hint={tx('العملة واللغة لكل حساب — بتتحدد وقت إنشاء الحساب')} />
            <div className="rounded-xl bg-ink-800/60 border border-white/10 px-3 py-2 text-[11.5px] text-slate-400">
              {tx('العملة واللغة مش إعدادات منصة: مالك المنصة بيحددهم لكل حساب وقت الإنشاء، وصاحب الحساب ما يقدرش يغيّرهم. الضريبة بقت مع صاحب الحساب نفسه.')}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('الضريبة الافتراضية للحسابات الجديدة %')}>
                <input
                  className="input"
                  type="number" dir="ltr"
                  value={data.platform?.taxRate ?? 0}
                  onChange={(e) => updatePlatform({ taxRate: Number(e.target.value) })}
                />
              </Field>
              <Field label={tx('نسبة الضريبة %')}>
                <input
                  className="input"
                  type="number" dir="ltr"
                  value={data.platform?.taxRate ?? 0}
                  onChange={(e) => updatePlatform({ taxRate: Number(e.target.value) })}
                />
              </Field>
            </div>
            <div>
              <div className="label">{tx('القوالب')}</div>
              <div className="space-y-1.5">
                {data.platform?.templates.map((t) => (
                  <div key={t.id} className="flex items-center gap-2 p-2 rounded-lg bg-ink-800/60 text-[12px]">
                    <Icon name="box" size={15} className="text-gold-300" />
                    <span className="font-bold">{tx(t.name)}</span>
                    <span className="text-slate-500">{tx(t.note)}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="card-pad">
            <SectionTitle title={tx('اللغات المتاحة على المنصة')} hint={tx('الأدمن هو اللي يفعّل اللغات — وكل بيزنس يختار لحد 4 لغات منها')} />
            <div className="flex flex-wrap gap-1.5">
              {LOCALES.map((l) => {
                const on = (data.platform?.availableLocales || []).includes(l.code)
                return (
                  <button
                    key={l.code}
                    className={`chip ${on ? 'chip-on' : ''}`}
                    onClick={async () => {
                      const cur = data.platform?.availableLocales || []
                      if (on && cur.length <= 1) return toast.push(tx('لازم لغة واحدة على الأقل'), 'err')
                      setPlatformLocales(on ? cur.filter((c) => c !== l.code) : [...cur, l.code])
                    }}
                  >
                    {on ? '✓ ' : ''}{tx(l.label)}
                    <span className="text-[9.5px] text-slate-500 uppercase ms-1">{l.dir}</span>
                  </button>
                )
              })}
            </div>
          </Card>

          <Card className="card-pad">
            <div className="flex items-center justify-between gap-2 mb-2">
              <SectionTitle
                title={tx('الباقات')}
                hint={tx('الحدود والموديولات لكل باقة — كلها قابلة للتعديل والحذف')}
                action={
                  <button
                    className="btn-dark px-2.5 py-1 text-[11.5px]"
                    onClick={async () => {
                      const plans = data.platform?.plans || []
                      if (!plans.length) return toast.push(tx('مفيش باقات'), 'err')
                      csvDownload('plans.csv', [
                        [tx('الاسم'), tx('السعر'), tx('سنوي'), tx('فروع'), tx('مستخدمين'), tx('براندات'), tx('الموديولات')],
                        ...plans.map((pl) => [pl.name, pl.price, pl.yearly, pl.maxBranches, pl.maxUsers, pl.maxBrands, (pl.modules || []).join(' ')])
                      ])
                    }}
                  >
                    <Icon name="download" size={13} /> CSV
                  </button>
                }
              />
              <button
                className="btn-gold px-2 py-1 text-[12px] shrink-0"
                onClick={() => setPlanEdit({ id: uid('pl'), name: '', price: 0, yearly: 0, maxBranches: 1, maxUsers: 3, maxBrands: 1, modules: ['pos', 'products', 'reports'], note: '' })}
              >
                <Icon name="plus" size={14} /> {tx('باقة')}
              </button>
            </div>
            <div className="space-y-2">
              {data.platform?.plans.map((p) => (
                <div key={p.id} className="p-2.5 rounded-xl bg-ink-800/60 border border-white/5">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="font-bold">{tx(p.name)}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-gold-200">{p.price === 0 ? tx('مجانًا') : money(p.price, 'EGP')}</span>
                      <button
                        className="p-1 rounded hover:bg-white/10"
                        onClick={() =>
                          setPlanEdit({
                            id: p.id,
                            name: p.name,
                            price: p.price,
                            yearly: (p as never as { yearly?: number }).yearly || 0,
                            maxBranches: p.maxBranches,
                            maxUsers: p.maxUsers,
                            maxBrands: (p as never as { maxBrands?: number }).maxBrands || 1,
                            modules: p.modules,
                            note: ''
                          })
                        }
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        className="p-1 rounded hover:bg-white/10 text-coral"
                        onClick={async () => {
                          const used = data.businesses.filter((b) => b.plan === p.id).length
                          if (used > 0 && !await safeConfirm(tx('الباقة مستخدمة في') + (used) + ' ' + tx('حساب') + '— ' + tx('هيتشال منها الحد ويتبقى الحساب') + '«' + tx('بدون باقة') + '». ' + tx('تكمل؟'))) return
                          const next = (data.platform?.plans || []).filter((x) => x.id !== p.id)
                          updatePlatform({ plans: next })
                          data.businesses.filter((b) => b.plan === p.id).forEach((b) => update('businesses', b.id, { plan: '' }))
                          toast.push(tx('تم حذف الباقة'))
                        }}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11.5px] text-slate-400 mt-1">
                    {p.maxBranches} {p.maxBranches === 1 ? tx('فرع') : tx('فروع')} · {p.maxUsers} {p.maxUsers === 1 ? tx('مستخدم') : tx('مستخدمين')} · {p.modules.length} {p.modules.length === 1 ? tx('موديول') : tx('موديولات')}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'log' && (
        <Card>
          <div className="p-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <SectionTitle title={tx('سجل النشاط')} hint={(activity.length) + ' ' + tx('عملية مسجلة') + '— ' + tx('الأحدث أولًا')} />
            <input className="input w-auto" placeholder={tx('بحث في السجل')} value={aq} onChange={(e) => setAq(e.target.value)} />
            <button
              className="btn-dark px-2.5 py-1 text-[11.5px]"
              onClick={async () => {
                if (!activity.length) return toast.push(tx('مفيش عمليات'), 'err')
                csvDownload('platform-activity.csv', [
                  [tx('الوقت'), tx('العملية'), tx('المستخدم')],
                  ...activity.map((e: any) => [e.at, e.text, e.who || ''])
                ])
              }}
            >
              <Icon name="download" size={13} /> CSV
            </button>
          </div>
          <div className="divide-y divide-white/5 max-h-[560px] overflow-y-auto">
            {activity
              .filter((e) => !aq || e.text.includes(aq) || (e.who || '').includes(aq))
              .slice(0, 80)
              .map((e, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
                <span className={`w-1.5 h-1.5 rounded-full ${e.tone === 'coral' ? 'bg-coral' : e.tone === 'mint' ? 'bg-mint' : e.tone === 'sky' ? 'bg-sky-400' : 'bg-gold-400'}`} />
                <span className="flex-1 truncate">{e.text}</span>
                <span className="text-slate-500 text-[11px]">{e.who}</span>
                <span className="text-slate-600 text-[11px] tabular-nums">
                  {new Date(e.at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={!!planEdit}
        onClose={() => setPlanEdit(null)}
        title={planEdit && (data.platform?.plans || []).some((p) => p.id === planEdit.id) ? 'تعديل باقة' : 'باقة جديدة'}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setPlanEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!planEdit) return
                if (!planEdit.name.trim()) return toast.push(tx('اسم الباقة مطلوب'), 'err')
                const exists = (data.platform?.plans || []).some((p) => p.id === planEdit.id)
                const plan = {
                  id: planEdit.id,
                  name: planEdit.name.trim(),
                  price: Number(planEdit.price) || 0,
                  maxBranches: Number(planEdit.maxBranches) || 1,
                  maxUsers: Number(planEdit.maxUsers) || 1,
                  maxBrands: Number(planEdit.maxBrands) || 1,
                  modules: planEdit.modules,
                  yearly: Number(planEdit.yearly) || 0
                }
                const next = exists
                  ? (data.platform?.plans || []).map((p) => (p.id === plan.id ? plan : p))
                  : [...(data.platform?.plans || []), plan]
                updatePlatform({ plans: next as never })
                setPlanEdit(null)
                toast.push(tx('تم حفظ الباقة ✓'))
              }}
            >
              {tx('حفظ الباقة')}
            </button>
          </>
        }
      >
        {planEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('اسم الباقة')} required>
                <input className="input" value={planEdit.name} onChange={(e) => setPlanEdit({ ...planEdit, name: e.target.value })} />
              </Field>
              <Field label={tx('ملاحظة داخلية')} hint={tx('تظهر للأدمن بس')}>
                <input className="input" value={planEdit.note || ''} onChange={(e) => setPlanEdit({ ...planEdit, note: e.target.value })} />
              </Field>
              <Field label={tx('السعر الشهري')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={planEdit.price} onChange={(e) => setPlanEdit({ ...planEdit, price: Number(e.target.value) })} />
              </Field>
              <Field label={tx('السعر السنوي')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={planEdit.yearly} onChange={(e) => setPlanEdit({ ...planEdit, yearly: Number(e.target.value) })} />
              </Field>
              <Field label={tx('عدد الفروع')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={planEdit.maxBranches} onChange={(e) => setPlanEdit({ ...planEdit, maxBranches: Number(e.target.value) })} />
              </Field>
              <Field label={tx('عدد المستخدمين')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={planEdit.maxUsers} onChange={(e) => setPlanEdit({ ...planEdit, maxUsers: Number(e.target.value) })} />
              </Field>
              <Field label={tx('عدد البراندات')}>
                <input className="input tabular-nums" type="number" dir="ltr" value={planEdit.maxBrands} onChange={(e) => setPlanEdit({ ...planEdit, maxBrands: Number(e.target.value) })} />
              </Field>
            </div>
            <div>
              <div className="label">{tx('الموديولات المتاحة في الباقة')}</div>
              <div className="flex flex-wrap gap-1.5">
                {PERMISSIONS.map((perm) => {
                  const on = planEdit.modules.includes(perm.key)
                  return (
                    <button
                      key={perm.key}
                      className={`chip ${on ? 'chip-on' : ''}`}
                      onClick={() =>
                        setPlanEdit({
                          ...planEdit,
                          modules: on ? planEdit.modules.filter((m) => m !== perm.key) : [...planEdit.modules, perm.key]
                        })
                      }
                    >
                      {tx(perm.label)}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!subEdit}
        onClose={() => setSubEdit(null)}
        title={tx('اشتراك') + ' — ' + (subEdit?.name || '')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setSubEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              disabled={
                !!subEdit &&
                !!subEdit.end &&
                addMonths(subEdit.start, subEdit.customYears ? Number(subEdit.customYears) * 12 : subEdit.months) < subEdit.end &&
                !subEdit.force
              }
              onClick={async () => {
                if (!subEdit) return
                const months = subEdit.customYears ? Number(subEdit.customYears) * 12 : subEdit.months
                if (!months || months <= 0) return toast.push(tx('اختار مدة صحيحة'), 'err')
                const end = addMonths(subEdit.start, months)
                // a renewal must never shorten what the account already paid for
                if (subEdit.end && end < subEdit.end && !subEdit.force) {
                  return toast.push(tx('التاريخ الجديد قبل الانتهاء الحالي — فعّل التأكيد الأول'), 'err')
                }
                setSubscription(subEdit.id, subEdit.start, end, subEdit.plan)
                setSubEdit(null)
                const pl = data.platform?.plans.find((p) => p.id === subEdit.plan)
                toast.push(tx('تم تجديد الاشتراك حتى') + (end) + (pl ? ' — ' + pl.name : ''))
                // 371: الطلب بيتعلّم done (مش بيتمسح) بعد التفعيل
                if (reqIdInFlight) {
                  const rid = reqIdInFlight
                  setReqIdInFlight('')
                  void markUpgradeDone(rid, user?.email || 'platform').then(() => void loadUpgradeReqs())
                }
              }}
            >
              {tx('حفظ وتجديد')}
            </button>
          </>
        }
      >
        {subEdit && (
          <div className="space-y-3">
            <div>
              <div className="label">{tx('الباقة')}</div>
              <div className="grid sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  className={`text-start rounded-xl border px-3 py-2 ${!subEdit.plan ? 'border-gold-400/50 bg-gold-400/10' : 'border-white/10 bg-ink-850'}`}
                  onClick={() => setSubEdit({ ...subEdit, plan: '' })}
                >
                  <div className="text-[13px] font-bold">{tx('بدون باقة')}</div>
                  <div className="text-[11px] text-slate-500">{tx('من غير اشتراك ولا تاريخ انتهاء')}</div>
                </button>
                {(data.platform?.plans || []).map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    className={`text-start rounded-xl border px-3 py-2 ${subEdit.plan === pl.id ? 'border-gold-400/50 bg-gold-400/10' : 'border-white/10 bg-ink-850'}`}
                    onClick={() => setSubEdit({ ...subEdit, plan: pl.id })}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold">{tx(pl.name)}</span>
                      <span className="text-[12px] text-gold-200">{pl.price ? money(pl.price, data.platform.currency || 'EGP') : tx('مجانًا')}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {pl.maxBranches} {pl.maxBranches === 1 ? tx('فرع') : tx('فروع')} · {pl.maxUsers} {pl.maxUsers === 1 ? tx('مستخدم') : tx('مستخدمين')} · {pl.modules.length} {pl.modules.length === 1 ? tx('موديول') : tx('موديولات')}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <Field label={tx('تاريخ بداية الاشتراك')}>
              <input className="input" type="date" dir="ltr" value={subEdit.start} onChange={(e) => setSubEdit({ ...subEdit, start: e.target.value })} />
            </Field>
            <div>
              <div className="label">{tx('المدة')}</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { m: 0.25, label: 'أسبوع' },
                  { m: 1, label: 'شهر' },
                  { m: 3, label: 'ربع سنة' },
                  { m: 6, label: 'نص سنة' },
                  { m: 12, label: 'سنة' }
                ].map((d) => (
                  <button
                    key={d.label}
                    className={`chip ${!subEdit.customYears && subEdit.months === d.m ? 'chip-on' : ''}`}
                    onClick={() => setSubEdit({ ...subEdit, months: d.m, customYears: '' })}
                  >
                    {tx(d.label)}
                  </button>
                ))}
              </div>
            </div>
            <Field label={tx('أو عدد سنين مخصص')}>
              <input
                className="input"
                type="number" dir="ltr"
                min={1}
                value={subEdit.customYears}
                onChange={(e) => setSubEdit({ ...subEdit, customYears: e.target.value })}
                placeholder={tx('مثال: 2')}
              />
            </Field>
            <div className="p-3 rounded-xl bg-ink-800/60 border border-white/5 text-[12.5px] space-y-1">
              {subEdit.end && (
                <div className="text-slate-400">
                  {tx('الانتهاء الحالي:')} <b className="text-slate-200" dir="ltr">{subEdit.end}</b>
                </div>
              )}
              <div>
                {tx('تاريخ الانتهاء:')} <b className="text-gold-200">
                  {addMonths(subEdit.start, subEdit.customYears ? Number(subEdit.customYears) * 12 : subEdit.months)}
                </b>
              </div>
              {subEdit.end &&
                addMonths(subEdit.start, subEdit.customYears ? Number(subEdit.customYears) * 12 : subEdit.months) < subEdit.end && (
                  <div className="rounded-lg border border-coral/40 bg-coral/10 p-2 space-y-1.5">
                    <div className="text-coral font-bold">{tx('التاريخ الجديد قبل الانتهاء الحالي — ده بيقصّر الاشتراك')}</div>
                    <label className="flex items-center gap-2 text-coral/90 cursor-pointer">
                      <input type="checkbox" checked={!!subEdit.force} onChange={(e) => setSubEdit({ ...subEdit, force: e.target.checked })} />
                      {tx('أيوه، عايز أقصّر المدة')}
                    </label>
                  </div>
                )}
              <div>
                {tx('الباقة:')}{' '}
                <b className="text-gold-200">
                  {data.platform?.plans.find((p) => p.id === subEdit.plan)?.name || tx('بدون باقة')}
                </b>
                {(() => {
                  const pl = data.platform?.plans.find((p) => p.id === subEdit.plan)
                  const months = subEdit.customYears ? Number(subEdit.customYears) * 12 : subEdit.months
                  if (!pl || !pl.price || !months) return null
                  return <span className="text-slate-400"> · {tx('قيمة المدة:')} {money(pl.price * months, data.platform.currency || 'EGP')}</span>
                })()}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!resetUser}
        onClose={() => setResetUser(null)}
        title={tx('إعادة تعيين الباسورد')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setResetUser(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!resetUser) return
                if (resetPw.trim().length < 6) return toast.push(tx('الباسورد 6 حروف على الأقل'))
                update('users', resetUser.id, { password: resetPw.trim() })
                toast.push(tx('تم تعيين باسورد جديد لـ') + (resetUser.name))
                setResetUser(null)
                setResetPw('')
              }}
            >
              {tx('تعيين الباسورد')}
            </button>
          </>
        }
      >
        {resetUser && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 p-3 text-[12.5px] text-slate-300">
              {tx('المستخدم:')} <span className="font-bold text-slate-100">{resetUser.name}</span> · <span dir="ltr">{resetUser.email}</span>
            </div>
            <Field label={tx('الباسورد الجديد')} hint={tx('6 حروف على الأقل — بلّغه للمستخدم بعد الحفظ')}>
              <div className="flex gap-2">
                <PasswordInput value={resetPw} onChange={setResetPw} autoComplete="new-password" />
                <button
                  className="btn-dark"
                  onClick={() => setResetPw('King@' + Math.floor(1000 + Math.random() * 9000))}
                >
                  {tx('توليد')}
                </button>
              </div>
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={!!userEdit}
        onClose={() => setUserEdit(null)}
        title={tx('تعديل مستخدم')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setUserEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!userEdit) return
                // مستخدم من غير فرع = حساب مابيدخلش. المنصة ماتسمحش بيه من الأصل.
                if (!(userEdit.branchIds || []).length) {
                  toast.push('اختار فرع واحد على الأقل — مفيش مستخدم من غير فرع', 'err')
                  return
                }
                const patch: Partial<User> = {
                  name: userEdit.name,
                  email: userEdit.email,
                  role: userEdit.role,
                  active: userEdit.active,
                  permissions: userEdit.permissions,
                  businessIds: userEdit.businessIds,
                  branchIds: userEdit.branchIds,
                  // الدور والصلاحيات من المنصة بيسريا على الفروع المختارة كلها:
                  // بنمسح النطاقات القديمة والنظام بيشتقها من الجديد (وإلا التعديل
                  // ده كان هيبان كأنه ماعملش حاجة لأن النطاقات هي المصدر)
                  branchGrants: undefined
                }
                // إعادة التعيين بتحفظ هاش فورًا: النص الصريح مابيتخزنش ولا بيتزامن،
                // والهاش هو اللي بيمشي على الأجهزة التانية
                if (newPw.trim()) {
                  patch.passwordHash = await hashPassword(newPw.trim())
                  patch.password = undefined
                }
                update('users', userEdit.id, patch)
                setUserEdit(null)
                toast.push(newPw.trim() ? 'تم الحفظ وتغيير الباسورد' : 'تم حفظ المستخدم')
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {userEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label={tx('الاسم')}>
                <input className="input" value={userEdit.name} onChange={(e) => setUserEdit({ ...userEdit, name: e.target.value })} />
              </Field>
              <Field label={tx('البريد')}>
                <input className="input" dir="ltr" value={userEdit.email} onChange={(e) => setUserEdit({ ...userEdit, email: e.target.value })} />
              </Field>
              <Field label={tx('الدور')}>
                <select
                  className="input"
                  value={userEdit.role}
                  disabled={userEdit.isPlatformOwner}
                  onChange={(e) => setUserEdit({ ...userEdit, role: e.target.value as Role })}
                >
                  <option value="owner">{tx('صاحب البيزنس')}</option>
                  <option value="manager">{tx('مدير')}</option>
                  <option value="accountant">{tx('محاسب')}</option>
                  <option value="cashier">{tx('كاشير')}</option>
                  <option value="staff">{tx('موظف')}</option>
                </select>
              </Field>
            </div>

            <Field label={tx('باسورد جديد')} hint={tx('سيبه فاضي لو مش عايز تغيّره')}>
              <PasswordInput value={newPw} onChange={setNewPw} autoComplete="new-password" placeholder="••••••" />
            </Field>

            {!userEdit.isPlatformOwner && (
              <>
                <div>
                  <div className="label">{tx('الحسابات المسموح بها')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.businesses.map((b) => {
                      const on = userEdit.businessIds.includes(b.id)
                      return (
                        <button
                          key={b.id}
                          className={`chip ${on ? 'chip-on' : ''}`}
                          onClick={() =>
                            setUserEdit({
                              ...userEdit,
                              businessIds: on ? userEdit.businessIds.filter((x) => x !== b.id) : [...userEdit.businessIds, b.id],
                              branchIds: on
                                ? userEdit.branchIds.filter((id) => !data.branches.some((br) => br.id === id && br.businessId === b.id))
                                : [...userEdit.branchIds, ...data.branches.filter((br) => br.businessId === b.id).map((br) => br.id)]
                            })
                          }
                        >
                          {b.name} <span className="text-[10px] text-slate-400">{b.accountNumber}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <div className="label">{tx('الفروع')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.branches
                      .filter((br) => userEdit.businessIds.includes(br.businessId))
                      .map((br) => {
                        const on = userEdit.branchIds.includes(br.id)
                        return (
                          <button
                            key={br.id}
                            className={`chip ${on ? 'chip-on' : ''}`}
                            onClick={() =>
                              setUserEdit({
                                ...userEdit,
                                branchIds: on ? userEdit.branchIds.filter((x) => x !== br.id) : [...userEdit.branchIds, br.id]
                              })
                            }
                          >
                            {br.name}
                          </button>
                        )
                      })}
                  </div>
                </div>

                <div>
                  <div className="label">{tx('الصلاحيات (')}{userEdit.permissions.length})</div>
                  <div className="grid sm:grid-cols-3 gap-1.5">
                    {PERMISSIONS.map((perm) => {
                      const on = userEdit.permissions.includes(perm.key)
                      return (
                        <button
                          key={perm.key}
                          className={`text-start px-2.5 py-2 rounded-lg border text-[12px] ${on ? 'bg-gold-400/15 border-gold-400/30 text-gold-100' : 'bg-ink-800/60 border-white/5 text-slate-300'}`}
                          onClick={() =>
                            setUserEdit({
                              ...userEdit,
                              permissions: on
                                ? userEdit.permissions.filter((x) => x !== perm.key)
                                : ([...userEdit.permissions, perm.key] as Permission[])
                            })
                          }
                        >
                          {tx(perm.label)}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tx('إنشاء حساب بيزنس')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setOpen(false)}>{tx('إلغاء')}</button>
            <button
              className="btn-dark"
              type="button"
              onClick={() => setForm({ ...form, accountNumber: nextAccountNumber() })}
            >
              {tx('اقترح الرقم التالي')}
            </button>
            <button
              className="btn-gold"
              onClick={submit}
              disabled={!formatOk || duplicate || demoMode}
              title={demoMode ? tx('الحساب التجريبي للعرض بس — الحسابات مش بتتحفظ') : undefined}
            >
              {tx('إنشاء الحساب')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {demoMode && (
            <div className="rounded-xl border border-gold-400/40 bg-gold-400/10 p-2.5 text-[12px] text-gold-200 leading-relaxed">
              {tx('انت في وضع الديمو: الحسابات اللي بتتعمل هنا مش بتتحفظ ومش بتوصل لأي حساب حقيقي. اخرج من الديمو (Exit demo) الأول عشان تعمل حساب بجد.')}
            </div>
          )}
          {createErr && (
            <div className="rounded-xl border border-coral/40 bg-coral/10 p-2.5 text-[12px] text-coral">{createErr}</div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('اسم النشاط')}>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tx('كافيه النخيل')} />
            </Field>
            <Field label={tx('النوع المختار')} hint={tx('من القايمة اللي تحت')}>
              <div className="input flex items-center text-slate-300">
                {form.type ? tx(BUSINESS_TYPES.find((t) => t.key === form.type)?.label || '') : tx('لسه ما اخترتش')}
              </div>
            </Field>
          </div>
          <div>
            <div className="label">{tx('نوع النشاط (الأدمن بس هو اللي بيحدده)')}</div>
            <div className="flex flex-wrap gap-2 mb-2">
              <div className="relative flex-1 min-w-[180px]">
                <label htmlFor="biz-type-q" className="block text-[11.5px] font-bold text-slate-400 mb-1">
                  {tx('فلتر الأنواع')}
                </label>
                <Icon name="search" size={15} className="absolute top-[30px] -translate-y-1/2 start-3 text-slate-500" />
                <input
                  id="biz-type-q"
                  className="input ps-9"
                  placeholder={tx('ابحث في الأنواع…')}
                  value={typeQ}
                  onChange={(e) => setTypeQ(e.target.value)}
                />
              </div>
              <select className="input w-auto" value={typeGroup} onChange={(e) => setTypeGroup(e.target.value)}>
                <option value="all">{tx('كل المجموعات')}</option>
                {BUSINESS_TYPE_GROUPS.map((g) => <option key={g.group} value={g.group}>{tx(g.group)}</option>)}
              </select>
            </div>
            <div className="max-h-52 overflow-y-auto space-y-2 rounded-xl border border-white/10 p-2 bg-ink-900/40">
              {BUSINESS_TYPE_GROUPS.filter((g) => typeGroup === 'all' || g.group === typeGroup).map((g) => {
                const list = g.types.filter((t) => !typeQ || t.label.includes(typeQ))
                if (!list.length) return null
                return (
                  <div key={g.group}>
                    <div className="text-[11px] font-bold text-slate-500 mb-1">{tx(g.group)}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((t) => (
                        <button
                          key={t.key}
                          className={`chip ${form.type === t.key ? 'chip-on' : ''}`}
                          onClick={() => setForm({ ...form, type: t.key })}
                        >
                          {tx(t.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <Field label={tx('رقم الحساب')} hint={tx('صيغة MK-1234 — بنقترح الرقم اللي بعده، وتقدر تغيّره')}>
            <input className="input tabular-nums" dir="ltr" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value.toUpperCase() })} placeholder={nextAccountNumber()} />
          </Field>
          {form.accountNumber && (
            <p className={`text-[11.5px] ${duplicate ? 'text-coral' : formatOk ? 'text-mint' : 'text-gold-300'}`}>
              {duplicate ? 'رقم الحساب ده مستخدم بالفعل' : formatOk ? 'الرقم متاح ✓' : 'الصيغة لازم تكون MK- ثم أرقام'}
            </p>
          )}
          <div className="rounded-xl border border-white/10 p-3 space-y-3 bg-ink-900/40">
            <div className="text-[12.5px] font-bold text-gold-200">{tx('مالك البيزنس (المستخدم اللي هيدير الحساب)')}</div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label={tx('اسم المالك')}>
                <input className="input" value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} />
              </Field>
              <Field label={tx('بريده')}>
                <input className="input" dir="ltr" value={owner.email} onChange={(e) => setOwner({ ...owner, email: e.target.value })} />
              </Field>
              <Field label={tx('باسورد مبدئي')}>
                <PasswordInput value={owner.password} onChange={(v) => setOwner({ ...owner, password: v })} autoComplete="new-password" />
              </Field>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={tx('تليفون النشاط')}>
              <input className="input" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label={tx('العنوان')}>
              <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label={tx('اسم الفرع الأول')} hint={tx('اختياري — بيظهر في التقارير')}>
              <input
                className="input"
                value={form.branchName}
                onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                placeholder={form.defaultLocale === 'de' ? 'Hauptfiliale' : form.defaultLocale === 'fr' ? 'Succursale principale' : form.defaultLocale === 'ar' ? 'الفرع الرئيسي' : 'Main branch'}
              />
            </Field>
            <Field label={tx('الباقة')} hint={tx('اختيارية — بتطبق حدود الفروع والمستخدمين والموديولات')}>
              <select
                className="input"
                value={form.plan}
                onChange={(e) => {
                  const pl = data.platform?.plans.find((p) => p.id === e.target.value)
                  setForm({
                    ...form,
                    plan: e.target.value,
                    maxBranches: pl ? pl.maxBranches : form.maxBranches,
                    maxUsers: pl ? pl.maxUsers : form.maxUsers
                  })
                }}
              >
                <option value="">{tx('بدون باقة')}</option>
                {data.platform?.plans.map((pl) => (
                  <option key={pl.id} value={pl.id}>{tx(pl.name)} — {pl.maxBranches} {pl.maxBranches === 1 ? tx('فرع') : tx('فروع')} / {pl.maxUsers} {pl.maxUsers === 1 ? tx('مستخدم') : tx('مستخدمين')}</option>
                ))}
              </select>
            </Field>
            <Field label={tx('عدد الفروع المسموح')} hint={tx('ترخيص الفروع — التطبيق بيمنع إضافة فرع زيادة عنه')}>
              <input
                className="input tabular-nums"
                type="number" dir="ltr"
                min={1}
                value={form.maxBranches}
                onChange={(e) => setForm({ ...form, maxBranches: Number(e.target.value) })}
              />
            </Field>
            <Field label={tx('عدد المستخدمين المسموح')} hint={tx('اختياري — حد أقصى للمستخدمين على الحساب')}>
              <input
                className="input tabular-nums"
                type="number" dir="ltr"
                min={1}
                value={form.maxUsers}
                onChange={(e) => setForm({ ...form, maxUsers: Number(e.target.value) })}
              />
            </Field>
            <Field label={tx('عدد البراندات المسموح')} hint={tx('البراندات كيانات منفصلة داخل الحساب')}>
              <input
                className="input tabular-nums"
                type="number" dir="ltr"
                min={1}
                value={form.maxBrands}
                onChange={(e) => setForm({ ...form, maxBrands: Number(e.target.value) })}
              />
            </Field>
            <Field label={tx('عملة الحساب')} hint={tx('بتتحدد من هنا بس — صاحب الحساب ما يقدرش يغيّرها')}>
              <select className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {currencyName(c, locale)} ({c.symbol}) · {currencyCountry(c, locale)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('لغة الحساب')} hint={tx('نفس المنطق: مالك المنصة بس')}>
              <select
                className="input"
                value={(form as { defaultLocale?: string }).defaultLocale || 'ar'}
                onChange={(e) => {
                  const defaultLocale = e.target.value
                  const cur = CURRENCIES.find((c) => c.locale === defaultLocale)
                  // the language never overrides the currency the admin picked:
                  // an Egyptian restaurant must not come out priced in dollars
                  setForm({ ...form, defaultLocale, currency: form.currency || (cur ? cur.code : 'EGP') } as typeof form)
                }}
              >
                {LOCALES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.english}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  )
}
