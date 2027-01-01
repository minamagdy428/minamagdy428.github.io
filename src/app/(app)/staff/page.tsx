'use client'
import { safeConfirm } from '@/lib/confirm'
import { clearUnsyncedLabel, markUnsynced } from '@/lib/unsynced'
import { useEffect, useState } from 'react'
import { useApp } from '@/state/store'
import { checkPassword, randomPassword } from '@/lib/password'
import { descendants, wouldCycle } from '@/lib/chain'
import { hashPassword } from '@/lib/passwords'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { PERMISSIONS } from '@/lib/types'
import type { BranchGrant, Permission, Role, Terminal, TerminalKind, User } from '@/lib/types'
import { csvDownload, dateKey, dateKeyIn, fmtDateTime, money, uid } from '@/lib/utils'
import { printReport } from '@/lib/print'
import { deviceId } from '@/lib/sync'

export default function StaffPage() {
  const { tx } = useT()
  const { data, business, branches, insert, update, remove, savePreset, deletePreset, setStaffPin, hasStaffPin, cloudSync, user, can } = useApp()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<User | null>(null)
  const [tab, setTab] = useState('users')
  // عضو مالوش أي طريقة دخول (لا باسورد ولا PIN) = حساب مقفول من غير ما حد يعرف
  // 407: «بدون طريقة دخول» = مفيش باسورد ولا PIN **ولا دخل قبل كده** (دخول ناجح
  // سابق يعني له طريقة دخول شغالة — زي حساب Supabase auth). المالك كان بيظهر
  // عليه الشارة غلط وهو بيدخل عادي.
  const everSignedIn = (id: string) => {
    const own = data.sales.find((s) => s.staffId === id)
    const raw = typeof window !== 'undefined' ? localStorage.getItem('mkp-last-login-' + id) : null
    return !!raw || !!own
  }
  const noLogin = (u: User) =>
    !u.passwordHash &&
    !u.password &&
    !(u as unknown as { pinHash?: string }).pinHash &&
    !(u as unknown as { pin?: string }).pin &&
    !everSignedIn(u.id)
  const [tempPass, setTempPass] = useState<{ name: string; email: string; pass: string } | null>(null)
  const [attMonth, setAttMonth] = useState(dateKey().slice(0, 7))
  const [roleFilter, setRoleFilter] = useState('all')
  const [tipRange, setTipRange] = useState<'today' | 'week' | 'month'>('today')
  const [presetEdit, setPresetEdit] = useState<{ id: string; name: string; base: Role; permissions: Permission[]; system?: boolean } | null>(null)

  const [q, setQ] = useState('')
  const [pinDraft, setPinDraft] = useState('')
  // أخطاء الحفظ بتظهر تحت كل خانة: رسالة مخفية معناها إن المستخدم مش فاهم ليه مش اتحفظ
  const [err, setErr] = useState<{ name?: string; email?: string; password?: string; permissions?: string; presetId?: string; branches?: string; reportsTo?: string }>({})
  const [syncWarn, setSyncWarn] = useState('')
  const allStaff = data.users.filter((u) => u.businessIds.includes(business?.id || '') && !u.isPlatformOwner)
  const staff = allStaff
    .filter((u) => !q || u.name.includes(q) || u.email.toLowerCase().includes(q.toLowerCase()) || (u.phone || '').includes(q))
    .filter((u) => roleFilter === 'all' || u.role === roleFilter)

  const blank = (): User => ({
    id: uid('u'),
    name: '',
    email: '',
    password: '',
    role: 'cashier',
    businessIds: [business!.id],
    branchIds: branches.map((b) => b.id),
    permissions: ['pos'],
    active: true,
    isPlatformOwner: false,
    createdAt: new Date().toISOString()
  })

  const lastLogin = (id: string) => {
    const now = Date.now()
    const own = data.sales
      .filter((s) => s.staffId === id && +new Date(s.at) <= now)
      .sort((a, b) => (a.at < b.at ? 1 : -1))[0]
    const raw = (typeof window !== 'undefined' ? localStorage.getItem('mkp-last-login-' + id) : null) || own?.at || ''
    if (!raw) return tx('لسه مادخلش')
    const d = new Date(raw)
    return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  }

  const passwordHint = (problems: string[]) => {
    const map: Record<string, string> = {
      min: tx('كلمة المرور أقل من 8 حروف'),
      upper: tx('لازم حرف كابيتال'),
      lower: tx('لازم حرف سمول'),
      digit: tx('لازم رقم'),
      symbol: tx('لازم رمز زي @ أو # أو !')
    }
    return problems.map((k) => map[k] || k).join(' · ')
  }

  // مين يقدر يدي إيه: صلاحيات المنشئ هي السقف، ورتبة الدور كمان
  const ROLE_RANK: Record<string, number> = { owner: 3, manager: 2, accountant: 2, cashier: 1, staff: 0 }
  const ROLE_LABEL_UI: Record<string, string> = { owner: 'مالك', manager: 'مدير', accountant: 'محاسب', cashier: 'كاشير', staff: 'موظف' }
  /** نفس الصلاحيات بغض النظر عن الترتيب — الترتيب اختلف قبل كده فالمجموعة رجعت فاضية */
  const samePerms = (a: string[] = [], b: string[] = []) =>
    a.length === b.length && [...a].sort().join() === [...b].sort().join()
  /** ملخّص نطاقات الموظف للصف: الفروع + عدد النطاقات المخصّصة (دور/مجموعة مختلفين) */
  const grantsSummary = (u: User) => {
    const gs = u.branchGrants && u.branchGrants.length ? u.branchGrants : null
    const ids = u.branchIds || []
    const all = !!gs?.some((g) => g.branchId === 'all') || (!gs && (!ids.length || ids.length >= branches.length))
    const list = gs ? gs.filter((g) => g.branchId !== 'all').map((g) => g.branchId as string) : ids
    const names = all
      ? tx('كل الفروع')
      : list.map((id) => branches.find((b) => b.id === id)?.name || id).join(' · ')
    const custom = gs
      ? gs.filter(
          (g) =>
            g.branchId !== 'all' &&
            (g.role !== u.role || !samePerms(g.permissions || [], u.permissions || []))
        ).length
      : 0
    return { names, custom }
  }
  /** نطاق مخصّص: فرع واحد بدور ومجموعة مختلفين عن النطاق الأساسي */
  type OverrideRow = { branchId: string; role: Role; presetId?: string; permissions: Permission[] }
  const [overrides, setOverrides] = useState<OverrideRow[]>([])
  /** نطاقات مستخدم موجود = الأساس + المخصّص (اللي دوره/مجموعته مختلفة) */
  const overridesOf = (u: User): OverrideRow[] => {
    const list = u.branchGrants || []
    if (list.length < 2) return []
    return list
      .filter((g) => g.branchId !== 'all' && (g.role !== u.role || (g.permissions || []).join() !== (u.permissions || []).join()))
      .map((g) => ({
        branchId: g.branchId as string,
        role: g.role,
        // لو الصلاحيات مش مطابقة لأي مجموعة محفوظة، بنحتفظ بيها زي ما هي (مجموعة مخصّصة)
        presetId: visiblePresets.find((rp) => rp.base === g.role && samePerms(rp.permissions, g.permissions || []))?.id,
        permissions: g.permissions || []
      }))
  }
  const iAmOwner = !!user && (user.isPlatformOwner || user.role === 'owner')
  const myRank = ROLE_RANK[user?.role || 'staff'] ?? 0
  const grantable = (key: string) => iAmOwner || !!user?.permissions.includes(key as never)
  const roleAllowed = (r: string) => iAmOwner || (ROLE_RANK[r] ?? 0) <= myRank
  const visiblePresets = data.rolePresets.filter((rp) => rp.permissions.every((p) => grantable(p)) && roleAllowed(rp.base))
  const tooHigh = (perms: string[], role: string) => !iAmOwner && (!roleAllowed(role) || perms.some((p) => !grantable(p)))

  // 493: الحقول الناقصة بتتحسب قبل الحفظ عشان الزرار يقول السبب بدل ما يسكت
  const missing = (() => {
    if (!edit) return []
    const out: string[] = []
    const isNew = !data.users.some((u) => u.id === edit.id)
    if (!edit.name.trim()) out.push(tx('الاسم'))
    if (!edit.email.trim()) out.push(tx('البريد الإلكتروني'))
    if ((isNew || edit.password.trim()) && !checkPassword(edit.password).ok) out.push(tx('كلمة مرور صحيحة'))
    if (!edit.presetId) out.push(tx('المجموعة'))
    if (!(edit.branchIds || []).length) out.push(tx('فرع واحد على الأقل'))
    // 510: «مجموعة» معناها قالب حقيقي موجود — مش أي presetId ولا اسم بديل.
    // صف بنطاق مخصّص من غير قالب حقيقي = ناقص، والزرار يتعطّل.
    if (
      overrides.some((r) => {
        if (!(edit.branchIds || []).includes(r.branchId)) return false
        const realPreset = (data.rolePresets || []).some((rp) => rp.id === r.presetId)
        // 510: القالب هو المرجع — صلاحيات قديمة على الصف مش بديل عن مجموعة
        return !realPreset
      })
    ) {
      out.push(tx('مجموعة النطاق المخصّص'))
    }
    return out
  })()

  const save = () => {
    if (!edit) return
    const next: { name?: string; email?: string; password?: string; permissions?: string; presetId?: string; branches?: string; reportsTo?: string } = {}
    if (!edit.name.trim()) next.name = tx('اكتب اسم الموظف')
    if (!edit.email.trim()) next.email = tx('اكتب البريد الإلكتروني')
    else if (!/^\S+@\S+\.\S+$/.test(edit.email.trim())) next.email = tx('الإيميل مش صحيح')
    else if (data.users.some((u) => u.id !== edit.id && u.email.toLowerCase() === edit.email.trim().toLowerCase())) next.email = tx('الإيميل ده مستخدم بالفعل')
    // 491: الباسورد **اختياري في التعديل** — فاضي = من غير تغيير. قبل كده أي
    // تعديل على موظف كان بيطلب باسورد جديد، والمالك يغيّر دوره فيقفل عليه الدخول.
    const isNewUser = !data.users.some((u) => u.id === edit.id)
    if (isNewUser || edit.password.trim()) {
      const pw = checkPassword(edit.password)
      if (!pw.ok) next.password = passwordHint(pw.problems)
    }
    // ممنوع تدي صلاحية مش عندك أو دور أعلى من دورك
    if (tooHigh(edit.permissions, edit.role)) next.permissions = tx('مش من حقك تدي صلاحية أو دور أعلى من صلاحياتك')
    // من غير مجموعة مختارة مفيش حفظ خالص: مستخدم بصلاحية واحدة بيقعد يدور ليه مش شايف حاجة
    if (!edit.presetId) next.presetId = tx('اختار مجموعة صلاحيات — مفيش حفظ من غير مجموعة')
    else if (!edit.permissions.length) next.permissions = tx('المجموعة دي فاضية — علّم صلاحية واحدة على الأقل')
    // التسلسل الإداري: ممنوع الشخص يرفع لنفسه أو يعمل دائرة (أ → ب → أ).
    // الفحص بيتم **بس لو المدير اتغيّر**: إسناد قديم سليم ممنوع يمنع تعديل أي
    // حاجة تانية (ده اللي كان بيقفل النطاقات المخصّصة برسالة دائرة وهمية).
    const stored = data.users.find((u) => u.id === edit.id)
    const reportsToChanged = (edit.reportsTo || '') !== (stored?.reportsTo || '')
    if (reportsToChanged && edit.reportsTo && wouldCycle(data.users, edit.id, edit.reportsTo)) {
      next.reportsTo = tx('الإسناد ده بيعمل دائرة — اختار مدير تاني')
    }
    // مفيش مستخدم من غير فرع: الفرع هو نطاق الصلاحية نفسه
    const chosen = branches.filter((b) => (edit.branchIds || []).includes(b.id))
    if (!chosen.length) next.branches = tx('اختار فرع واحد على الأقل — مفيش مستخدم من غير فرع')
    // النطاق المخصّص لازم يبقى ليه مجموعة — وإلا الفرع ياخد صلاحيات مش معروفة
    if (overrides.some((r) => chosen.some((b) => b.id === r.branchId) && !r.presetId && !(r.permissions || []).length)) {
      next.permissions = tx('كل نطاق مخصّص محتاج مجموعة صلاحيات')
    }
    setErr(next)
    if (Object.keys(next).length) return
    // نطاقات الوصول: النطاق الأساسي على الفروع المختارة + نطاق مخصّص لكل فرع ليه دور
    // ومجموعة مختلفين. الفرع المخصّص بيتشال من الأساس عشان مايتجمعش صلاحيتين عليه.
    const ovs = overrides.filter((r) => chosen.some((b) => b.id === r.branchId) && (!!r.presetId || (r.permissions || []).length > 0))
    const baseBranches = chosen.filter((b) => !ovs.some((r) => r.branchId === b.id))
    const grants: BranchGrant[] = [
      ...(baseBranches.length > 0 && baseBranches.length === branches.length
        ? [{ branchId: 'all' as const, role: edit.role, permissions: edit.permissions }]
        : baseBranches.map((b) => ({ branchId: b.id, role: edit.role, permissions: edit.permissions }))),
      ...ovs.map((r) => ({ branchId: r.branchId, role: r.role, permissions: r.permissions }))
    ]
    const record: User = { ...edit, branchIds: chosen.map((b) => b.id), branchGrants: grants }
    // رابط قديم بيشاور على الشخص نفسه = بيانات بايظة مش اختيار: بنشيله بدل ما نمنع الحفظ
    if (record.reportsTo === record.id) record.reportsTo = undefined
    // 491: باسورد فاضي في التعديل = ممنوع يمسح الموجود
    if (!isNewUser && !edit.password.trim()) {
      const old = data.users.find((u) => u.id === edit.id)
      record.passwordHash = old?.passwordHash
      record.password = old?.password
    }
    const exists = data.users.some((u) => u.id === edit.id)
    if (exists) update('users', edit.id, record)
    else insert('users', record)
    setOpen(false)
    setEdit(null)
    setErr({})
    // 364: «تم» مايظهرش قبل نجاح الرفع — وإلا المدير يفتكر الموظف جاهز
    // على كل الأجهزة وهو على الجهاز ده بس.
    setSyncWarn('')
    const label = edit.email
    const pushIt = async (tries: number): Promise<boolean> => {
      try {
        if (business?.accountNumber && edit.email) {
          const m = await import('@/lib/sync')
          const ok = await m.setMemberPerms(business.accountNumber, edit.email, edit.role, edit.permissions as string[])
          if (!ok) throw new Error('perms')
        }
        const r = await cloudSync()
        if (!r.ok) throw new Error(r.error || 'sync')
        return true
      } catch (e) {
        if (tries > 1) {
          await new Promise((res) => setTimeout(res, tries === 3 ? 2000 : 5000))
          return pushIt(tries - 1)
        }
        return false
      }
    }
    void pushIt(3).then((ok) => {
      if (ok) {
        clearUnsyncedLabel(label)
        toast.push(tx('تم الحفظ — واترفع للسيرفر ✓'))
      } else {
        markUnsynced(label)
        setSyncWarn(tx('المستخدم اتحفظ على الجهاز بس — محتاج رفع للسيرفر عشان يدخل من جهاز تاني'))
        toast.push(tx('معلّق — محتاج رفع للسيرفر'), 'err')
      }
    })
  }

  const togglePerm = (p: Permission) => {
    if (!edit) return
    const has = edit.permissions.includes(p)
    setEdit({ ...edit, permissions: has ? edit.permissions.filter((x) => x !== p) : [...edit.permissions, p] })
  }

  /* ---------- أجهزة الفرع: مين داخل عليه، آخر نشاط، وفصل فوري ---------- */
  /** هوية المتصفح الحالي — بتتقرأ بعد أول رسم عشان مفيش فرق بين السيرفر والمتصفح */
  const [myDevice, setMyDevice] = useState('')
  useEffect(() => setMyDevice(deviceId()), [])
  /** 496: عمود المستخدم بيقول «مين داخل» — الاختيار بيظهر بس لما تدوس على الاسم */
  const [pickUser, setPickUser] = useState('')
  /**
   * 496: آخر نشاط كان بيتكتب وقت الربط بس، فكل الأجهزة كانت بتورّي نفس اللحظة
   * القديمة للأبد. دلوقتي الجهاز نفسه بيسجّل حضوره (والمستخدم اللي داخل عليه)
   * كل ما الشاشة تفتح، بحد أدنى دقيقة بين كل تسجيل.
   */
  useEffect(() => {
    const me = myDevice
    if (!me) return
    const at = new Date().toISOString()
    branches.forEach((b) => {
      const list = (b.terminals || []) as Terminal[]
      const hit = list.find((t) => t.deviceId === me)
      if (!hit) return
      const fresh = hit.lastSeenAt && Date.now() - Date.parse(hit.lastSeenAt) < 60_000
      const sameUser = (hit.userId || '') === (user?.id || '')
      if (fresh && sameUser) return
      update('branches', b.id, {
        terminals: list.map((t) =>
          t.deviceId === me ? { ...t, lastSeenAt: at, userId: user?.id || t.userId, signedInAt: t.signedInAt || at } : t
        )
      } as never)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myDevice])
  const bindTerminal = (branchId: string, t: Terminal) => {
    const me = myDevice || deviceId()
    if (!me) return
    const now = new Date().toISOString()
    // جهاز واحد لكل متصفح: بنشيل الربط من أي جهاز تاني على نفس الفرع
    writeTerminals(
      branchId,
      terminalsOf(branchId).map((x) =>
        x.id === t.id ? { ...x, deviceId: me, lastSeenAt: now } : x.deviceId === me ? { ...x, deviceId: undefined } : x
      )
    )
    setMyDevice(me)
    toast.push(tx('الجهاز ده اتربط — الدخول من المتصفح ده هيتسجل على الجهاز'))
  }
  const [dev, setDev] = useState<{ branchId: string; name: string; kind: TerminalKind; userId?: string }>(() => ({
    branchId: branches[0]?.id || '',
    name: '',
    kind: 'main-cashier'
  }))
  const TERMINAL_KINDS: { key: TerminalKind; label: string }[] = [
    { key: 'main-cashier', label: 'كاشير رئيسي' },
    { key: 'sub-cashier', label: 'كاشير فرعي' },
    { key: 'waiter', label: 'ويتر' },
    { key: 'customer-display', label: 'شاشة عميل' },
    { key: 'kitchen-display', label: 'شاشة مطبخ' }
  ]
  const kindLabel = (k: TerminalKind) => TERMINAL_KINDS.find((x) => x.key === k)?.label || k
  const terminals = branches.flatMap((b) => (b.terminals || []).map((t) => ({ ...t, branchId: b.id, branchName: b.name })))
  const terminalsOf = (branchId: string) => branches.find((b) => b.id === branchId)?.terminals || []
  const writeTerminals = (branchId: string, list: Terminal[]) => update('branches', branchId, { terminals: list } as never)
  const addTerminal = () => {
    if (!dev.branchId) return toast.push(tx('اختار الفرع الأول'), 'err')
    if (!dev.name.trim()) return toast.push(tx('اكتب اسم الجهاز'), 'err')
    const t: Terminal = {
      id: uid('tm'),
      name: dev.name.trim(),
      kind: dev.kind,
      userId: dev.userId || undefined,
      signedInAt: dev.userId ? new Date().toISOString() : undefined,
      lastSeenAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    }
    writeTerminals(dev.branchId, [...terminalsOf(dev.branchId), t])
    setDev({ branchId: dev.branchId, name: '', kind: dev.kind })
    toast.push(tx('الجهاز اتضاف على الفرع ✓'))
  }
  const setTerminalUser = (branchId: string, t: Terminal, userId: string) => {
    writeTerminals(
      branchId,
      terminalsOf(branchId).map((x) =>
        x.id === t.id ? { ...x, userId: userId || undefined, signedInAt: userId ? new Date().toISOString() : undefined } : x
      )
    )
  }
  const revokeTerminal = async (branchId: string, t: Terminal) => {
    const ok = await safeConfirm(tx('فصل الجهاز؟ الجهاز ده مابيرفعش ولا بينزّل أي بيانات بعد الفصل — وتقدر ترجّعه في أي وقت.'), {
      ok: tx('افصل الجهاز'),
      danger: true
    })
    if (!ok) return
    writeTerminals(branchId, terminalsOf(branchId).map((x) => (x.id === t.id ? { ...x, revokedAt: new Date().toISOString() } : x)))
    toast.push(tx('الجهاز اتفصل — مفيش كتابة منه ✓'))
  }
  const restoreTerminal = (branchId: string, t: Terminal) => {
    writeTerminals(branchId, terminalsOf(branchId).map((x) => (x.id === t.id ? { ...x, revokedAt: undefined } : x)))
    toast.push(tx('الجهاز رجع شغال'))
  }

  return (
    <div className="space-y-3 max-w-[1100px]">
      {syncWarn && (
        <div className="rounded-xl border border-gold-400/40 bg-gold-400/10 p-3 text-[12px] text-gold-100 flex flex-wrap items-center justify-between gap-2">
          <span>
            {tx('اتحفظ على الجهاز — المزامنة لسه ماحصلتش')}
            {syncWarn ? ` · ${tx(syncWarn)}` : ''}
          </span>
          <button
            className="btn-dark py-1 px-2.5 text-[11.5px]"
            onClick={async () => {
              setSyncWarn('')
              void cloudSync().then((r) => {
                if (r.ok) toast.push(tx('اتزامن ✓'))
                else setSyncWarn(r.error || tx('المزامنة لسه ماحصلتش'))
              })
            }}
          >
            <Icon name="refresh" size={14} /> {tx('حاول تاني')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('الموظفين والصلاحيات')}</h1>
          <p className="text-[12.5px] text-slate-400">{staff.length} {tx('مستخدم في')} {business?.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Icon name="search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-500" />
            <input className="input ps-9 w-full sm:w-[220px]" placeholder={tx('بحث بالاسم أو الإيميل')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input w-auto" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="all">{tx('كل الأدوار')}</option>
            <option value="owner">{tx('مالك')}</option>
            <option value="manager">{tx('مدير')}</option>
            <option value="accountant">{tx('محاسب')}</option>
            <option value="cashier">{tx('كاشير')}</option>
            <option value="staff">{tx('موظف')}</option>
          </select>
          <button
            className="btn-gold"
            onClick={async () => {
              setEdit(blank())
              setOverrides([])
              setErr({})
              setOpen(true)
            }}
          >
            <Icon name="plus" size={16} /> {tx('موظف')}
          </button>
        </div>
      </div>

      <Card className="card-pad space-y-2">
        <SectionTitle
          title={tx('PIN المدير')}
          hint={tx('بيتطلب عند إلغاء فاتورة أو استرجاع — 4 لـ 8 أرقام')}
          action={<Badge tone={hasStaffPin() ? 'mint' : 'gold'}>{hasStaffPin() ? tx('متظبط') : tx('مش متظبط')}</Badge>}
        />
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[180px]">
            <span className="label">{tx('PIN جديد')}</span>
            <input
              className="input"
              type="password"
              dir="ltr"
              inputMode="numeric"
              maxLength={8}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
            />
          </div>
          <button
            className="btn-gold"
            onClick={async () => {
              const r = await setStaffPin(pinDraft)
              toast.push(r.ok ? tx('تم ضبط PIN المدير ✓') : tx(r.error || 'مش قادر أحفظ الـPIN'), r.ok ? 'ok' : 'err')
              if (r.ok) setPinDraft('')
            }}
          >
            {tx('حفظ PIN')}
          </button>
        </div>
        <p className="text-[11.5px] text-slate-500">
          {tx('لو مفيش PIN متظبط، الإلغاء بيطلب باسورد المدير بدلاً منه.')}
        </p>
      </Card>

      <Tabs
        tabs={[
          { key: 'users', label: tx('المستخدمين') + '(' + (staff.length) + ')' },
          { key: 'tips', label: tx('التيبس') },
          { key: 'presets', label: tx('مجموعات الصلاحيات') + '(' + (data.rolePresets.length) + ')' },
          { key: 'attendance', label: tx('الحضور') },
          { key: 'devices', label: tx('أجهزة الفرع') + '(' + terminals.length + ')' }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'devices' && (
        <div className="space-y-3">
          <Card>
            <SectionTitle title={tx('جهاز جديد على الفرع')} hint={tx('كاشير رئيسي · كاشير فرعي · ويتر · شاشة عميل · شاشة مطبخ')} />
            <div className="grid sm:grid-cols-4 gap-2 mt-2">
              <Field label={tx('الفرع')}>
                <select className="input" value={dev.branchId} onChange={(e) => setDev({ ...dev, branchId: e.target.value })}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={tx('النوع')}>
                <select className="input" value={dev.kind} onChange={(e) => setDev({ ...dev, kind: e.target.value as TerminalKind })}>
                  {TERMINAL_KINDS.map((k) => (
                    <option key={k.key} value={k.key}>{tx(k.label)}</option>
                  ))}
                </select>
              </Field>
              <Field label={tx('اسم الجهاز')}>
                <input className="input" value={dev.name} onChange={(e) => setDev({ ...dev, name: e.target.value })} />
              </Field>
              <Field label={tx('المستخدم المسجّل')}>
                <select className="input" value={dev.userId || ''} onChange={(e) => setDev({ ...dev, userId: e.target.value })}>
                  <option value="">{tx('من غير مستخدم')}</option>
                  {allStaff.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <button className="btn-gold mt-2" onClick={addTerminal}>{tx('ضيف الجهاز')}</button>
          </Card>
          <Card>
            <SectionTitle title={tx('أجهزة الفروع')} hint={tx('مين داخل على الجهاز، آخر نشاط، وفصل فوري لو الجهاز اتسرق أو اتباع')} />
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-slate-400">
              <span>
                {tx('الجهاز ده')}: <b dir="ltr" className="text-slate-200">{myDevice ? myDevice.slice(-8) : '…'}</b>
              </span>
              {(() => {
                const mine = terminals.find((t) => t.deviceId && t.deviceId === myDevice && !t.revokedAt)
                return mine ? (
                  <Badge tone="sky">{mine.name}</Badge>
                ) : (
                  <span className="text-gold-200">{tx('المتصفح ده مش مربوط بأي جهاز — اربطه بزر «اربط الجهاز ده» في الصف الصح.')}</span>
                )
              })()}
            </div>
            {!terminals.length ? (
              <Empty text={tx('مفيش أجهزة متسجلة لسه')} />
            ) : (
              <div className="overflow-x-auto mt-2">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-slate-400 text-right">
                      <th className="p-2">{tx('الجهاز')}</th>
                      <th className="p-2">{tx('النوع')}</th>
                      <th className="p-2">{tx('الفرع')}</th>
                      <th className="p-2">{tx('المستخدم')}</th>
                      <th className="p-2">{tx('آخر نشاط')}</th>
                      <th className="p-2">{tx('الحالة')}</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {terminals.map((t) => {
                      const who = data.users.find((u) => u.id === t.userId)
                      return (
                        <tr key={t.id} className="border-t border-white/5">
                          <td className="p-2 font-bold">{t.name}</td>
                          <td className="p-2">{tx(kindLabel(t.kind))}</td>
                          <td className="p-2">{t.branchName}</td>
                          <td className="p-2">
                            {pickUser === t.id ? (
                              <select
                                className="input py-1"
                                autoFocus
                                value={t.userId || ''}
                                onChange={(e) => {
                                  setTerminalUser(t.branchId, t, e.target.value)
                                  setPickUser('')
                                }}
                                onBlur={() => setPickUser('')}
                              >
                                <option value="">{tx('من غير مستخدم')}</option>
                                {allStaff.map((u) => (
                                  <option key={u.id} value={u.id}>{u.name}</option>
                                ))}
                              </select>
                            ) : (
                              <button type="button" className="text-right hover:text-gold-200" title={tx('تغيير المستخدم')} onClick={() => setPickUser(t.id)}>
                                {who ? who.name : <span className="text-slate-500">{tx('من غير مستخدم')}</span>}
                                {t.signedInAt ? <span className="text-[10.5px] text-slate-500"> · {tx('دخل')} {fmtDateTime(t.signedInAt)}</span> : null}
                              </button>
                            )}
                          </td>
                          <td className="p-2 text-slate-400" dir="ltr">
                            {t.lastSeenAt ? fmtDateTime(t.lastSeenAt) : tx('لسه مادخلش')}
                          </td>
                          <td className="p-2">
                            <Badge tone={t.revokedAt ? 'coral' : 'mint'}>{tx(t.revokedAt ? 'مفصول' : 'شغال')}</Badge>
                          </td>
                          <td className="p-2">
                            <div className="flex items-center gap-1">
                              {t.deviceId && myDevice && t.deviceId === myDevice ? (
                                <Badge tone="sky">{tx('الجهاز ده')}</Badge>
                              ) : (
                                <button className="chip" onClick={() => bindTerminal(t.branchId, t)}>{tx('اربط الجهاز ده')}</button>
                              )}
                              {t.revokedAt ? (
                                <button className="chip" onClick={() => restoreTerminal(t.branchId, t)}>{tx('رجّعه')}</button>
                              ) : (
                                <button className="chip" onClick={() => void revokeTerminal(t.branchId, t)}>{tx('افصل')}</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {terminals.some((t) => t.userId) && (
              <div className="text-[11px] text-slate-500 mt-2">
                {tx('آخر نشاط بيتحدث لما الجهاز يفتح الشاشة أو يزامن. الفصل بيمنع الكتابة من الجهاز فورًا.')}
              </div>
            )}
          </Card>
        </div>
      )}
      {tab === 'tips' && (() => {
        const cur = business?.currency || 'EGP'
        const tz = business?.timezone || 'Africa/Cairo'
        const days = tipRange === 'today' ? 1 : tipRange === 'week' ? 7 : 30
        const from = dateKeyIn(new Date(Date.now() - (days - 1) * 86400000), tz)
        const paid = data.sales.filter((s) => s.status === 'paid' && dateKeyIn(s.at, tz) >= from)
        const rows = allStaff
          .map((u) => {
            const mine = paid.filter((s) => s.staffId === u.id)
            return {
              u,
              tips: mine.reduce((a, s) => a + (s.tip || 0), 0),
              tipped: mine.filter((s) => (s.tip || 0) > 0).length,
              sales: mine.length,
              net: mine.reduce((a, s) => a + s.total - (s.tip || 0), 0)
            }
          })
          .filter((r) => r.sales > 0)
          .sort((a, b) => b.tips - a.tips)
        const totalTips = rows.reduce((a, r) => a + r.tips, 0)
        const closedShifts = data.shifts
          .filter((sh) => sh.status === 'closed' && dateKeyIn(sh.openedAt, tz) >= from)
          .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
          .slice(0, 20)
        return (
          <>
            <Card className="card-pad space-y-3">
              <SectionTitle
                title={tx('التيبس لكل موظف')}
                hint={tx('التيبس على الصافي قبل الضريبة وبرّه الإيراد')}
                action={<Badge tone="mint">{money(totalTips, cur)}</Badge>}
              />
              <div className="seg w-fit">
                {[
                  { k: 'today', l: 'اليوم' },
                  { k: 'week', l: 'آخر 7 أيام' },
                  { k: 'month', l: 'آخر 30 يوم' }
                ].map((r) => (
                  <button key={r.k} className={`seg-btn ${tipRange === r.k ? 'seg-btn-on' : ''}`} onClick={() => setTipRange(r.k as 'today' | 'week' | 'month')}>
                    {tx(r.l)}
                  </button>
                ))}
              </div>
              {rows.length === 0 ? (
                <Empty text={tx('مفيش مبيعات في الفترة دي')} icon="gift" />
              ) : (
                <div className="space-y-1">
                  <div className="flex text-[11px] text-slate-500 px-2">
                    <span className="flex-1">{tx('الموظف')}</span>
                    <span className="w-16 text-center">{tx('فواتير')}</span>
                    <span className="w-20 text-center">{tx('فيها تيبس')}</span>
                    <span className="w-24 text-center">{tx('مبيعات')}</span>
                    <span className="w-24 text-center">{tx('تيبس')}</span>
                  </div>
                  {rows.map((r) => (
                    <div key={r.u.id} className="flex items-center text-[12.5px] px-2 py-1.5 rounded-lg bg-ink-800/50">
                      <span className="flex-1 font-bold">{r.u.name}</span>
                      <span className="w-16 text-center text-slate-400">{r.sales}</span>
                      <span className="w-20 text-center text-slate-400">{r.tipped}</span>
                      <span className="w-24 text-center">{money(r.net, cur)}</span>
                      <span className="w-24 text-center font-bold text-mint">{money(r.tips, cur)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card className="card-pad space-y-2">
              <SectionTitle title={tx('تيبس الورديات')} hint={tx('آخر الورديات المقفولة في الفترة')} />
              {closedShifts.length === 0 ? (
                <p className="text-[12px] text-slate-500">{tx('مفيش ورديات مقفولة في الفترة دي')}</p>
              ) : (
                closedShifts.map((sh) => {
                  const mine = paid.filter((s) => s.shiftId === sh.id)
                  const tips = mine.reduce((a, s) => a + (s.tip || 0), 0)
                  return (
                    <div key={sh.id} className="flex items-center justify-between text-[12.5px] px-2 py-1.5 rounded-lg bg-ink-800/50">
                      <span>
                        {sh.staffName} · <span className="text-slate-500">{fmtDateTime(sh.openedAt)}</span> ·{' '}
                        <span className="text-slate-500">{mine.length} {tx('فاتورة')}</span>
                      </span>
                      <span className="font-bold text-mint">{money(tips, cur)}</span>
                    </div>
                  )
                })
              )}
            </Card>
          </>
        )
      })()}

      {tab === 'attendance' && (() => {
        const monthRows = data.attendance.filter((a) => a.businessId === business?.id && a.date.startsWith(attMonth))
        const people = staff.map((u) => {
          const mine = monthRows.filter((a) => a.userId === u.id)
          const late = mine.reduce((x, a) => x + (a.lateMinutes || 0), 0)
          const overtime = mine.reduce((x, a) => x + (a.overtimeMinutes || 0), 0)
          return { u, days: mine.filter((a) => !!a.checkIn).length, late, overtime }
        }).sort((a, b) => b.days - a.days)
        return (
          <Card>
            <div className="p-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <SectionTitle title={tx('حضور الشهر')} hint={(monthRows.length) + ' ' + tx('سجل حضور')} />
              <div className="flex flex-wrap items-center gap-1.5">
                <input type="month" dir="ltr" className="input w-auto" value={attMonth} onChange={(e) => setAttMonth(e.target.value)} />
                <button className="btn-dark" onClick={printReport} title={tx('طباعة')}>
                  <Icon name="printer" size={14} /> {tx('طباعة')}
                </button>
                <button
                  className="btn-dark"
                  onClick={async () => {
                    if (!people.length) return
                    csvDownload(`attendance-${attMonth}.csv`, [
                      [tx('الموظف'), tx('أيام الحضور'), tx('دقايق التأخير'), tx('دقايق إضافي')],
                      ...people.map((p) => [p.u.name, p.days, p.late, p.overtime])
                    ])
                  }}
                >
                  <Icon name="download" size={14} /> CSV
                </button>
              </div>
            </div>
            {people.length === 0 ? (
              <Empty text={tx('مفيش موظفين')} icon="users" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="th">{tx('الموظف')}</th>
                      <th className="th">{tx('الدور')}</th>
                      <th className="th">{tx('الفروع')}</th>
                      <th className="th">{tx('أيام الحضور')}</th>
                      <th className="th">{tx('تأخير (دقيقة)')}</th>
                      <th className="th">{tx('إضافي (دقيقة)')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p) => (
                      <tr key={p.u.id} className="border-b border-white/5 row-hover">
                        <td className="td font-bold">{p.u.name}</td>
                        <td className="td text-slate-400">{tx(ROLE_LABEL_UI[p.u.role] || p.u.role)}</td>
                        <td className="td text-slate-300 text-[11.5px]">
                          {(() => {
                            const ids = p.u.branchIds || []
                            if (!ids.length || ids.length >= branches.length) return tx('كل الفروع')
                            return ids.map((id) => branches.find((b) => b.id === id)?.name || id).join(' · ')
                          })()}
                        </td>
                        <td className="td tabular-nums">{p.days}</td>
                        <td className={`td tabular-nums ${p.late > 30 ? 'text-coral' : 'text-slate-300'}`}>{p.late}</td>
                        <td className="td tabular-nums text-mint">{p.overtime}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )
      })()}

      {tab === 'presets' && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              className="btn-gold"
              onClick={() => setPresetEdit({ id: `rp_${Date.now()}`, name: '', base: 'cashier', permissions: ['pos'] })}
            >
              <Icon name="plus" size={16} /> {tx('مجموعة جديدة')}
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {data.rolePresets.map((rp) => (
              <Card key={rp.id} className="card-pad">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[13.5px]">{tx(rp.name)}</div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-500">{rp.permissions.length} {tx('صلاحية')}</span>
                    <button className="p-1.5 rounded-lg hover:bg-white/10" onClick={() => setPresetEdit({ ...rp })}>
                      <Icon name="edit" size={14} />
                    </button>
                    {!rp.system && (
                      <button className="p-1.5 rounded-lg hover:bg-white/10 text-coral" onClick={() => deletePreset(rp.id)}>
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {rp.permissions.slice(0, 6).map((p) => (
                    <span key={p} className="text-[10.5px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300">
                      {tx(PERMISSIONS.find((x) => x.key === p)?.label || '')}
                    </span>
                  ))}
                  {rp.permissions.length > 6 && <span className="text-[10.5px] text-slate-500">+{rp.permissions.length - 6}</span>}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'users' && (
      <Card>
        {staff.some(noLogin) ? (
          <div className="px-3 pt-3 text-[12px] font-bold text-coral">
            {tx('إجمالي أعضاء بدون طريقة دخول:')} {staff.filter(noLogin).length}
          </div>
        ) : null}
        {tempPass ? (
          <div className="m-3 rounded-xl border border-gold-400/30 bg-gold-400/10 p-3">
            <div className="text-[12px] font-bold text-gold-200">{tx('باسورد مؤقت — يتعرض مرة واحدة')}</div>
            <div className="text-[11.5px] text-slate-300 mt-0.5">{tempPass.name} · <span dir="ltr">{tempPass.email}</span></div>
            <div className="mt-2 flex items-center gap-2">
              <code dir="ltr" className="px-2 py-1 rounded-lg bg-black/40 text-[13px] font-bold tracking-wide">{tempPass.pass}</code>
              <button
                className="px-2 py-1 rounded-lg bg-white/10 text-[11.5px]"
                onClick={async () => {
                  navigator.clipboard?.writeText(tempPass.pass)
                  toast.push(tx('اتنسخ'))
                }}
              >
                {tx('نسخ')}
              </button>
              <button className="px-2 py-1 rounded-lg bg-white/5 text-[11.5px]" onClick={() => setTempPass(null)}>
                {tx('تم')}
              </button>
            </div>
            <div className="text-[10.5px] text-slate-400 mt-1.5">{tx('بلّغه للموظف واطلب منه يغيّره بعد أول دخول.')}</div>
          </div>
        ) : null}
        {staff.length === 0 ? (
          <Empty text={tx('مفيش موظفين')} icon="users" />
        ) : (
          <div className="divide-y divide-white/5">
            {staff.map((u) => (
              <div key={u.id} className="p-3 flex items-center gap-3 flex-wrap">
                <div className="w-9 h-9 rounded-full bg-gold-400/20 text-gold-200 grid place-items-center text-[12px] font-extrabold">
                  {u.name.slice(0, 2)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[13px]">
                    {u.name} {u.isPlatformOwner && <Badge tone="gold">{tx('مالك المنصة')}</Badge>}
                  </div>
                  <div className="text-[11.5px] text-slate-400" dir="ltr">
                    {u.email}
                  </div>
                </div>
                <Badge tone={u.role === 'owner' ? 'gold' : u.role === 'manager' ? 'sky' : 'slate'}>
                  {tx(ROLE_LABEL_UI[u.role] || u.role)}
                </Badge>
                <div className="text-[11.5px] text-slate-500">{u.permissions.length} {tx('صلاحية')}</div>
                {(() => {
                  const g = grantsSummary(u)
                  return (
                    <>
                      <Badge tone="slate">{g.names}</Badge>
                      {g.custom > 0 && (
                        <Badge tone="gold">
                          {tx('نطاق مخصص')} · {g.custom}
                        </Badge>
                      )}
                    </>
                  )
                })()}
                <div className="text-[10.5px] text-slate-500 hidden sm:block">
                  {tx('آخر دخول:')} {lastLogin(u.id)}
                </div>
                {noLogin(u) ? (
                  <>
                    <Badge tone="coral">{tx('بدون طريقة دخول')}</Badge>
                    <button
                      className="ms-2 px-2 py-1 rounded-lg bg-gold-400/15 text-gold-200 text-[11.5px] font-bold"
                      onClick={async () => {
                        const pass = randomPassword()
                        const h = await hashPassword(pass)
                        update('users', u.id, { passwordHash: h, password: undefined } as never)
                        markUnsynced(tx('باسورد عضو'))
                        setTempPass({ name: u.name, email: u.email, pass })
                        toast.push(tx('تم توليد باسورد مؤقت — اعرضه للموظف مرة واحدة'))
                      }}
                    >
                      {tx('إعادة تعيين كلمة السر')}
                    </button>
                  </>
                ) : null}
                <button
                  className="px-2 py-1 rounded-lg bg-white/5 text-[11.5px]"
                  onClick={async () => {
                    update('users', u.id, { active: !u.active })
                    toast.push(u.active ? tx('تم إيقاف المستخدم') : tx('تم تفعيل المستخدم'))
                  }}
                >
                  {tx(u.active ? 'إيقاف' : 'تفعيل')}
                </button>
                {/* 492: كل زرار بنصه — الأيقونات الفاضية خلّت المراجع يدوس غلط */}
                <button
                  className="px-2 py-1 rounded-lg bg-white/5 text-[11.5px] inline-flex items-center gap-1"
                  title={tx('تعديل بيانات الموظف')}
                  aria-label={tx('تعديل بيانات الموظف')}
                  onClick={async () => {
                    setEdit({ ...u, password: '' })
                    setOverrides(overridesOf(u))
                    setErr({})
                    setOpen(true)
                  }}
                >
                  <Icon name="edit" size={13} /> {tx('تعديل')}
                </button>
                {!u.isPlatformOwner && (
                  <button
                    className="px-2 py-1 rounded-lg bg-coral/10 text-coral text-[11.5px] inline-flex items-center gap-1"
                    title={tx('حذف الموظف')}
                    aria-label={tx('حذف الموظف')}
                    onClick={async () => {
                      if (!(await safeConfirm(tx('حذف المستخدم') + ' «' + u.name + '» ' + tx('؟')))) return
                      remove('users', u.id)
                    }}
                  >
                    <Icon name="trash" size={13} /> {tx('حذف')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
      )}

      <Modal
        open={!!presetEdit}
        onClose={() => setPresetEdit(null)}
        title={tx('مجموعة صلاحيات')}
        wide
        footer={
          <>
            <button className="btn-dark" onClick={() => setPresetEdit(null)}>{tx('إلغاء')}</button>
            <button
              className="btn-gold"
              onClick={async () => {
                if (!presetEdit || !presetEdit.name.trim()) return toast.push(tx('اكتب اسم المجموعة'), 'err')
                savePreset(presetEdit)
                setPresetEdit(null)
                toast.push(tx('تم حفظ المجموعة'))
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {presetEdit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('اسم المجموعة')}>
                <input className="input" value={presetEdit.name} onChange={(e) => setPresetEdit({ ...presetEdit, name: e.target.value })} />
              </Field>
              <Field label={tx('الدور الأساسي')}>
                <select className="input" value={presetEdit.base} onChange={(e) => setPresetEdit({ ...presetEdit, base: e.target.value as Role })}>
                  <option value="owner">{tx('مالك')}</option>
                  <option value="manager">{tx('مدير')}</option>
                  <option value="cashier">{tx('كاشير')}</option>
                </select>
              </Field>
            </div>
            <div>
              <div className="label">{tx('الصلاحيات')}</div>
              <div className="grid sm:grid-cols-3 gap-1.5">
                {PERMISSIONS.map((p) => {
                  const on = presetEdit.permissions.includes(p.key)
                  return (
                    <button
                      key={p.key}
                      className={`text-start px-2.5 py-2 rounded-lg border text-[12px] ${on ? 'bg-gold-400/15 border-gold-400/30 text-gold-100' : 'bg-ink-800/60 border-white/5 text-slate-300'}`}
                      onClick={() =>
                        setPresetEdit({
                          ...presetEdit,
                          permissions: on ? presetEdit.permissions.filter((x) => x !== p.key) : [...presetEdit.permissions, p.key]
                        })
                      }
                    >
                      {tx(p.label)}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tx(edit && data.users.some((u) => u.id === edit.id) ? 'تعديل موظف' : 'موظف جديد')}
        wide
        footer={
          <>
            {/* 493: «حفظ» كان بيعمل لا شيء من غير رسالة — دلوقتي بيقول الناقص */}
            {missing.length ? (
              <span className="text-[11.5px] text-coral me-auto">{tx('ناقص:')} {missing.join(' · ')}</span>
            ) : null}
            <button className="btn-dark" onClick={() => setOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button
              className="btn-gold disabled:opacity-50"
              disabled={missing.length > 0}
              onClick={() => {
                if (missing.length) {
                  toast.push(tx('ناقص:') + ' ' + missing.join(' · '), 'err')
                  return
                }
                save()
              }}
            >
              {tx('حفظ')}
            </button>
          </>
        }
      >
        {edit && (
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('الاسم')} hint={err.name}>
                <input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </Field>
              <Field label={tx('البريد الإلكتروني')} hint={err.email}>
                <input className="input" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} dir="ltr" />
              </Field>
              <Field label={tx('كلمة المرور')} hint={err.password}>
                <div className="flex gap-1.5">
                  <input
                    className="input flex-1"
                    value={edit.password}
                    onChange={(e) => setEdit({ ...edit, password: e.target.value })}
                    dir="ltr"
                    autoComplete="new-password"
                    placeholder="••••••••••••"
                  />
                  <button type="button" className="chip whitespace-nowrap" onClick={() => setEdit({ ...edit, password: randomPassword() })}>
                    {tx('توليد')}
                  </button>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  {tx('8 حروف على الأقل، فيهم حرف ورقم.')} {tx('التحقق النهائي بيحصل على السيرفر عند تسجيل الدخول.')}
                </div>
              </Field>
              <Field label={tx('الفروع')} hint={err.branches || tx('المستخدم بيتحدد له فرع واحد على الأقل — والصلاحيات بتتحدد على الفروع دي')}>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className={`chip ${branches.length > 0 && branches.every((b) => (edit.branchIds || []).includes(b.id)) ? 'chip-on' : ''}`}
                    onClick={() =>
                      setEdit({
                        ...edit,
                        branchIds:
                          branches.length > 0 && branches.every((b) => (edit.branchIds || []).includes(b.id)) ? [] : branches.map((b) => b.id)
                      })
                    }
                  >
                    {tx('كل الفروع')}
                  </button>
                  {branches.map((b) => {
                    const on = (edit.branchIds || []).includes(b.id)
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`chip ${on ? 'chip-on' : ''}`}
                        onClick={() =>
                          setEdit({
                            ...edit,
                            branchIds: on ? (edit.branchIds || []).filter((x) => x !== b.id) : [...(edit.branchIds || []), b.id]
                          })
                        }
                      >
                        {b.name}
                      </button>
                    )
                  })}
                </div>
              </Field>
              <Field label={tx('الدور')}>
                <select
                  className="input"
                  value={edit.role}
                  onChange={(e) => {
                    const role = e.target.value as Role
                    // اختيار الدور بيملأ مجموعته تلقائيًا (مش يسيب المستخدم بصلاحية واحدة)
                    const preset = visiblePresets.find((rp) => rp.base === role)
                    setEdit({ ...edit, role, ...(preset ? { presetId: preset.id, permissions: preset.permissions } : { presetId: undefined }) })
                    setErr(
                      preset
                        ? {}
                        : { presetId: tx('مفيش مجموعة محفوظة للدور ده — اختار مجموعة من تحت') }
                    )
                  }}
                >
                  {(['owner', 'manager', 'accountant', 'cashier', 'staff'] as Role[]).filter((r) => roleAllowed(r) && (r !== 'owner' || edit.isPlatformOwner)).map((r) => (
                    <option key={r} value={r}>
                      {tx(ROLE_LABEL_UI[r] || r)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tx('بيرفع تقريره لمين')} hint={err.reportsTo || tx('التسلسل: مدير الفرع → مدير أعلى → محاسب → المالك')}>
                <select
                  className="input"
                  value={edit.reportsTo || ''}
                  onChange={(e) => setEdit({ ...edit, reportsTo: e.target.value || undefined })}
                >
                  <option value="">{tx('من غير — أعلى واحد')}</option>
                  {allStaff
                    .filter((u) => u.id !== edit.id && !descendants(data.users, edit.id).some((d) => d.id === u.id))
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} — {tx(ROLE_LABEL_UI[u.role] || u.role)}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            <div>
              <span className="label">{tx('المجموعة')}</span>
              <div className="flex flex-wrap gap-1.5">
                {visiblePresets.map((rp) => (
                  <button
                    key={rp.id}
                    className={`chip ${edit.presetId === rp.id ? 'chip-on' : ''}`}
                    onClick={() => setEdit({ ...edit, presetId: rp.id, role: rp.base, permissions: rp.permissions })}
                  >
                    {tx(rp.name)}
                  </button>
                ))}
              </div>
              {err.presetId || err.permissions ? (
                <p className="text-[11.5px] text-coral mt-1 font-bold">{err.presetId || err.permissions}</p>
              ) : (
                <p className="text-[11px] text-slate-500 mt-1">{tx('اختار مجموعة وبعدها تقدر تظبط استثناءات فردية تحت.')}</p>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="label">{tx('نطاق مخصّص لفرع')}</span>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    const firstFree = branches.find((b) => (edit.branchIds || []).includes(b.id) && !overrides.some((r) => r.branchId === b.id))
                    if (!firstFree) return toast.push(tx('اختار فروع الأول، وكل فرع ليه صف واحد'), 'err')
                    setOverrides([...overrides, { branchId: firstFree.id, role: edit.role, permissions: edit.permissions }])
                  }}
                >
                  {tx('ضيف فرع')}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {tx('الفرع هنا بياخد دوره ومجموعته هو — باقي الفروع بتاخد الدور والمجموعة اللي فوق.')}
              </p>
              {overrides.map((row, i) => (
                <div key={row.branchId + i} className="grid sm:grid-cols-[1fr_1fr_1fr_auto] gap-1.5 mt-1.5">
                  <select
                    className="input"
                    value={row.branchId}
                    onChange={(e) => setOverrides(overrides.map((x, j) => (j === i ? { ...x, branchId: e.target.value } : x)))}
                  >
                    {branches
                      .filter((b) => (edit.branchIds || []).includes(b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                  </select>
                  <select
                    className="input"
                    value={row.role}
                    onChange={(e) => {
                      const role = e.target.value as Role
                      const preset = visiblePresets.find((rp) => rp.base === role)
                      setOverrides(
                        overrides.map((x, j) =>
                          j === i ? { ...x, role, presetId: preset?.id, permissions: preset ? preset.permissions : x.permissions } : x
                        )
                      )
                    }}
                  >
                    {(['owner', 'manager', 'accountant', 'cashier', 'staff'] as Role[])
                      .filter((r) => roleAllowed(r) && (r !== 'owner' || edit.isPlatformOwner))
                      .map((r) => (
                        <option key={r} value={r}>{tx(ROLE_LABEL_UI[r] || r)}</option>
                      ))}
                  </select>
                  <select
                    className="input"
                    value={row.presetId || ((row.permissions || []).length ? '__custom' : '')}
                    onChange={(e) => {
                      if (e.target.value === '__custom') return
                      const preset = visiblePresets.find((rp) => rp.id === e.target.value)
                      setOverrides(
                        overrides.map((x, j) =>
                          j === i ? { ...x, presetId: preset?.id, permissions: preset ? preset.permissions : x.permissions } : x
                        )
                      )
                    }}
                  >
                    <option value="">{tx('اختار مجموعة')}</option>
                    {(row.permissions || []).length > 0 && !row.presetId && (
                      <option value="__custom">{tx('مجموعة مخصّصة (محفوظة)')}</option>
                    )}
                    {visiblePresets.map((rp) => (
                      <option key={rp.id} value={rp.id}>{tx(rp.name)}</option>
                    ))}
                  </select>
                  <button type="button" className="chip" onClick={() => setOverrides(overrides.filter((_, j) => j !== i))}>
                    {tx('امسح')}
                  </button>
                </div>
              ))}
              {overrides.some((r) => !r.presetId && !(r.permissions || []).length) && (
                <p className="text-[11.5px] text-coral mt-1 font-bold">{tx('كل نطاق مخصّص محتاج مجموعة صلاحيات')}</p>
              )}
            </div>
            <div>
              <span className="label">{tx('الصلاحيات')}</span>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {PERMISSIONS.filter((p) => grantable(p.key)).map((p) => {
                  const on = edit.permissions.includes(p.key)
                  return (
                    <button
                      key={p.key}
                      className={`text-start px-3 py-2 rounded-xl border text-[12.5px] ${on ? 'bg-gold-400/15 border-gold-400/40' : 'bg-ink-800/60 border-white/10'}`}
                      onClick={() => togglePerm(p.key)}
                    >
                      <div className="font-bold">{tx(p.label)}</div>
                      <div className="text-[10.5px] text-slate-500">{tx(p.hint)}</div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
