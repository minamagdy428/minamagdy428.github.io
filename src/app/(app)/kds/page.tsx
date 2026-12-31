'use client'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, Empty, Field, Modal, SectionTitle, Tabs, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { money, num } from '@/lib/utils'
import type { Sale } from '@/lib/types'

type Kitchen = 'new' | 'preparing' | 'ready' | 'served'

const STEPS: { key: Kitchen; label: string; next?: Kitchen; tone: string }[] = [
  { key: 'new', label: 'جديد', next: 'preparing', tone: 'gold' },
  { key: 'preparing', label: 'بيتحضّر', next: 'ready', tone: 'sky' },
  { key: 'ready', label: 'جاهز', next: 'served', tone: 'mint' },
  { key: 'served', label: 'اتقدم', tone: 'slate' }
]

export default function KdsPage() {
  const { tx } = useT()
  /** same helper the accounting page uses: translate, then fill {placeholders} */
  const txv = (text: string, vars: Record<string, string>) => tx(text).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`)
  const { data, business, branch, branches, update, user, can } = useApp()
  const toast = useToast()
  const canEdit = can('kitchen')
  const [editing, setEditing] = useState<Sale | null>(null)
  const [draft, setDraft] = useState<Sale['lines']>([])
  const [draftNote, setDraftNote] = useState('')
  const cur = business?.currency || 'EGP'
  const [tab, setTab] = useState<'live' | 'done'>('live')
  const [tick, setTick] = useState(0)
  const [win, setWin] = useState<'today' | '24h' | 'all'>('today')

  // the kitchen screen has to keep up on its own — nobody is going to refresh it
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 15000)
    return () => clearInterval(t)
  }, [])

  const orders = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const from = win === 'today' ? today.getTime() : win === '24h' ? Date.now() - 24 * 3600 * 1000 : 0
    return (data.sales || [])
      .filter((s) => s.businessId === business?.id)
      // 357: الفاتورة المرتجعة بالكامل أو الملغية مالهاش وجود في المطبخ —
      // العميل خد فلوسه، ومفيش حاجة تتحضّر. (الجزئي بيفضل شغال بشارة)
      .filter((s) => s.status !== 'void' && s.status !== 'held' && s.status !== 'refunded')
      .filter((s) => new Date(s.at).getTime() >= from)
      .filter((s) => (branch ? !s.branchId || s.branchId === branch.id : true))
      .filter((s) => (s.lines || []).length > 0)
      .sort((a, b) => +new Date(a.at) - +new Date(b.at))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.sales, business?.id, branch?.id, tick, win])

  const stateOf = (s: Sale): Kitchen => s.kitchen || 'new'
  const live = orders.filter((s) => stateOf(s) !== 'served')
  // orders waiting on another branch: say so instead of an empty screen
  const elsewhere = useMemo(() => {
    if (branches.length < 2 || !branch) return []
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const from = win === 'today' ? today.getTime() : win === '24h' ? Date.now() - 24 * 3600 * 1000 : 0
    return (data.sales || []).filter(
      (s) =>
        s.businessId === business?.id &&
        s.branchId &&
        s.branchId !== branch.id &&
        (s.kitchen || 'new') !== 'served' &&
        s.status !== 'void' &&
        s.status !== 'held' &&
        s.status !== 'refunded' &&
        new Date(s.at).getTime() >= from
    )
  }, [data.sales, business?.id, branch, branches.length, win, tick])
  const done = orders.filter((s) => stateOf(s) === 'served').slice(-30).reverse()

  const advance = (s: Sale, to: Kitchen) =>
    update('sales', s.id, {
      kitchen: to,
      ...(to === 'preparing' && !s.kitchenAt ? { kitchenAt: new Date().toISOString() } : {}),
      ...(to === 'ready' || to === 'served' ? { readyAt: new Date().toISOString() } : {})
    } as never)

  const minutesAgo = (at: string) => Math.max(0, Math.round((Date.now() - +new Date(at)) / 60000))

  const card = (s: Sale, withActions: boolean) => {
    const st = STEPS.find((x) => x.key === stateOf(s))!
    const late = minutesAgo(s.at) >= 20 && stateOf(s) !== 'ready'
    return (
      <Card key={s.id} className={`p-3 space-y-2 ${late ? 'border-coral/50' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-extrabold text-[14px]">
              #{s.number}
              {s.tableName ? <span className="text-slate-400 text-[12px] font-normal"> · {s.tableName}</span> : null}
            </div>
            <div className="text-[11px] text-slate-500">
              {s.orderType === 'dine-in' ? tx('صالة') : s.orderType === 'takeaway' ? tx('تيك أواي') : tx('توصيل')}
              {s.customerName ? ` · ${s.customerName}` : ''}
            </div>
          </div>
          <div className="text-end">
            <Badge tone={st.tone}>{tx(st.label)}</Badge>
            {/* 357: مرتجع جزئيًا — الأكل اتعمل والفلوس رجعت جزئيًا، الشيف لازم يعرف */}
            {(s.refundedAmount || 0) > 0 ? (
              <div className="mt-1">
                <Badge tone="coral">{tx('مرتجع جزئيًا')}</Badge>
              </div>
            ) : null}
            <div className={`text-[11px] mt-1 ${late ? 'text-coral-300 font-bold' : 'text-slate-500'}`}>
              {num(minutesAgo(s.at))} {tx('دقيقة')}
            </div>
          </div>
        </div>
        <div className="space-y-1">
          {(s.lines || []).map((l) => (
            <div key={l.id} className="flex items-start justify-between gap-2 text-[13px]">
              <span className="font-bold">
                {num(l.qty)}× {l.name}
                {l.mods?.length ? (
                  <span className="block text-[11px] text-slate-400">{l.mods.map((m) => m.name).join(' · ')}</span>
                ) : null}
                {l.note ? <span className="block text-[11px] text-gold-200">{l.note}</span> : null}
              </span>
              <span className="text-slate-500 text-[11.5px] whitespace-nowrap">{money(l.price * l.qty, cur)}</span>
            </div>
          ))}
        </div>
        {s.note ? (
          <div className="text-[11.5px] text-gold-200 bg-gold-400/10 border border-gold-400/25 rounded-lg px-2 py-1">
            {tx('ملاحظة للمطبخ')}: {s.note}
          </div>
        ) : null}
        {withActions && (st.next || canEdit) && (
          <div className="flex gap-1.5 pt-1">
            {st.next && (
              <button className="btn-gold py-1 px-2.5 text-[11.5px] flex-1" onClick={() => advance(s, st.next!)}>
                <Icon name="check" size={14} /> {tx(`حوّله لـ ${STEPS.find((x) => x.key === st.next)!.label}`)}
              </button>
            )}
            {canEdit && (
              <button
                className="btn-dark py-1 px-2.5 text-[11.5px]"
                onClick={() => {
                  setEditing(s)
                  setDraft((s.lines || []).map((l) => ({ ...l })))
                  setDraftNote(s.note || '')
                }}
              >
                <Icon name="edit" size={13} /> {tx('تعديل')}
              </button>
            )}
          </div>
        )}
      </Card>
    )
  }

  /** A kitchen edit is a correction, not a new sale: quantities change, the money follows. */
  const saveTicket = () => {
    if (!editing || !business) return
    const lines = draft.filter((l) => l.qty > 0)
    if (!lines.length) return toast.push(tx('الطلب لازم يبقى فيه صنف واحد على الأقل'), 'err')
    const subtotal = lines.reduce((a, l) => a + (l.price + (l.mods || []).reduce((m, x) => m + (x.price || 0), 0)) * l.qty, 0)
    const rate = business.taxRate || 0
    const discount =
      editing.discountType === 'percent'
        ? Math.round(subtotal * ((editing.discountValue || 0) / 100) * 100) / 100
        : editing.discountType === 'fixed'
          ? Math.min(subtotal, editing.discountValue || 0)
          : 0
    const net = Math.max(0, subtotal - discount)
    const inclusive = business.taxInclusive || business.taxMode === 'inclusive'
    const tax = inclusive ? Math.round((net - net / (1 + rate / 100)) * 100) / 100 : Math.round(net * (rate / 100) * 100) / 100
    const total = Math.round((inclusive ? net : net + tax) * 100) / 100 + (editing.tip || 0)
    const paidSoFar = Math.round((editing.payments || []).reduce((a, p) => a + (p.amount || 0), 0) * 100) / 100
    // the total moved, so the state has to move with it: a ticket that is no
    // longer fully covered can never stay "paid"
    const status: Sale['status'] =
      paidSoFar >= total - 0.01 ? 'paid' : paidSoFar > 0 ? 'partial' : 'held'
    update('sales', editing.id, {
      lines,
      status,
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discount * 100) / 100,
      tax,
      total,
      note: draftNote,
      kitchen: 'new',
      kitchenAt: undefined,
      readyAt: undefined
    } as never)
    setEditing(null)
    toast.push(tx('اتحفظ التعديل ورجع الطلب للمطبخ ✓'))
  }

  if (!business) return <Empty text={tx('محتاج حساب شغال')} icon="chart" />

  return (
    <div className="space-y-4">
      <SectionTitle
        title={tx('شاشة المطبخ')}
        hint={tx('الطلبات بترتيب الوقت — اضغط على الطلب لما يتحضّر. الشاشة بتحدّث نفسها كل 15 ثانية.')}
        action={
          <div className="flex items-center gap-2 text-[11.5px] text-slate-400">
            <button className={`chip ${win === 'today' ? 'chip-on' : ''}`} onClick={() => setWin('today')}>{tx('النهاردة')}</button>
            <button className={`chip ${win === '24h' ? 'chip-on' : ''}`} onClick={() => setWin('24h')}>{tx('آخر 24 ساعة')}</button>
            <button className={`chip ${win === 'all' ? 'chip-on' : ''}`} onClick={() => setWin('all')}>{tx('الكل')}</button>
            <Icon name="refresh" size={14} /> {tx('تحديث تلقائي')}
            {branches.length > 1 && branch ? <Badge tone="slate">{branch.name}</Badge> : null}
          </div>
        }
      />

      <Tabs
        tabs={[
          { key: 'live', label: 'الطلبات الشغالة', badge: live.length },
          { key: 'done', label: 'اتقدمت', badge: done.length }
        ]}
        value={tab}
        onChange={(k) => setTab(k as 'live' | 'done')}
      />

      {tab === 'live' ? (
        live.length === 0 ? (
          <Card className="p-6 space-y-2 text-center">
            <Empty text={tx('مفيش طلبات شغالة على الفرع ده')} icon="check" />
            {elsewhere.length > 0 && (
              <div className="rounded-xl border border-gold-400/30 bg-gold-400/10 text-[12.5px] text-gold-200 p-2.5">
                {(() => {
                  const canSwitch =
                    !user || user.isPlatformOwner || user.role === 'owner' || user.role === 'manager' || (user.branchIds || []).length !== 1
                  if (elsewhere.length === 1)
                    return tx(canSwitch ? 'طلب شغال على فرع تاني — غيّر الفرع من فوق عشان تشوفه' : 'طلب شغال على فرع تاني — كلّم المدير')
                  return txv(
                    canSwitch ? 'فيه {n} طلبات شغالة على فرع تاني — غيّر الفرع من فوق عشان تشوفهم' : 'فيه {n} طلبات شغالة على فرع تاني — كلّم المدير',
                    { n: String(elsewhere.length) }
                  )
                })()}
              </div>
            )}
          </Card>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5">{live.map((s) => card(s, true))}</div>
        )
      ) : done.length === 0 ? (
        <Card className="p-6">
          <Empty text={tx('مفيش طلبات اتقدمت النهاردة')} icon="file" />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5">{done.map((s) => card(s, false))}</div>
      )}

      <div className="text-[11px] text-slate-500 text-center">
        {user?.name ? `${tx('الشاشة باسم')}: ${user.name}` : ''}
      </div>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `${tx('تعديل الطلب')} #${editing.number}` : tx('تعديل الطلب')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setEditing(null)}>
              {tx('إلغاء')}
            </button>
            <button className="btn-gold" onClick={saveTicket}>
              {tx('حفظ وإرسال للمطبخ')}
            </button>
          </>
        }
      >
        <div className="space-y-1">
          {draft.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 py-1 border-b border-white/5 last:border-0">
              <span className="flex-1 text-[13px]">
                {l.name}
                {l.mods?.length ? <span className="block text-[11px] text-slate-400">{l.mods.map((m) => m.name).join(' · ')}</span> : null}
              </span>
              <div className="flex items-center gap-1">
                <button
                  className="chip"
                  onClick={() => setDraft((d) => d.map((x) => (x.id === l.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x)))}
                >
                  <Icon name="minus" size={11} />
                </button>
                <b className="w-6 text-center text-[13px]">{l.qty}</b>
                <button className="chip" onClick={() => setDraft((d) => d.map((x) => (x.id === l.id ? { ...x, qty: x.qty + 1 } : x)))}>
                  <Icon name="plus" size={11} />
                </button>
                <button className="chip" onClick={() => setDraft((d) => d.filter((x) => x.id !== l.id))}>
                  <Icon name="trash" size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Field label={tx('ملاحظة للمطبخ')} hint={tx('بتظهر على الكارت وعلى الإيصال')}>
            <input className="input" value={draftNote} onChange={(e) => setDraftNote(e.target.value)} placeholder={tx('مثال: بدون بصل')} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
