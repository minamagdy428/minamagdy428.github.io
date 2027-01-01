'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import { useApp } from '@/state/store'
import { COUNTED_STATUSES, scopedSales } from '@/lib/sales-scope'
import { useT } from '@/i18n/useT'
import { salesMetrics } from '@/lib/metrics'
import { Card, SectionTitle, Stat, Badge, Empty } from '@/components/ui'
import { Icon } from '@/components/icons'
import { dateKey, fmtTime, money, num, sum } from '@/lib/utils'
import { BUSINESS_TYPES } from '@/lib/types'

export default function Dashboard() {
  const { tx } = useT()
  const { business, branch, data, user, alerts, can, cloud } = useApp()
  const cur = business?.currency || 'EGP'

  const stats = useMemo(() => {
    if (!business) return null
    const today = dateKey()
    // نفس مصدر الأرقام ونفس قاعدة الفرع زي /orders و/reports
    // 353: كل الحالات (ما عدا المعلّقة) — عشان الإجمالي والصافي يطابقوا باقي الشاشات
    const sales = scopedSales(data.sales, {
      businessId: business.id,
      branchId: branch?.id || null,
      statuses: ['paid', 'partial', 'refunded']
    })
    const todaySales = sales.filter((s) => dateKey(s.at) === today)
    const todayM = salesMetrics(todaySales)
    const revenue = todayM.net
    const profit = sum(todaySales.map((s) => s.lines.reduce((a, l) => a + (l.price - l.cost) * l.qty, 0)))
    const week = sales.filter((s) => new Date(s.at) >= new Date(Date.now() - 6 * 86400000))
    const weekRevenue = salesMetrics(week).net
    const staleHeld = data.sales.filter(
      (x) => x.businessId === business.id && x.status === 'held' && (!branch || !x.branchId || x.branchId === branch.id) && Date.now() - +new Date(x.at) > 2 * 3600000
    )
    const yKey = dateKey(new Date(Date.now() - 86400000))
    const ySales = sales.filter((s) => dateKey(s.at) === yKey)
    const yRevenue = salesMetrics(ySales).net
    const delta = yRevenue > 0 ? ((revenue - yRevenue) / yRevenue) * 100 : revenue > 0 ? 100 : 0
    return {
      revenue,
      grossToday: todayM.gross,
      refundsToday: todayM.refunds,
      orders: todaySales.length,
      avg: todaySales.length ? revenue / todaySales.length : 0,
      profit,
      weekRevenue,
      todaySales,
      yRevenue,
      yOrders: ySales.length,
      delta,
      staleHeld,
      heldToday: todaySales.filter((x) => x.status === 'held').length
    }
  }, [data, business, branch])

  const trend = useMemo(() => {
    if (!business) return [] as { label: string; total: number }[]
    const paid = scopedSales(data.sales, { businessId: business.id, branchId: branch?.id || null, statuses: COUNTED_STATUSES })
    const out: { label: string; total: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000)
      const k = dateKey(d)
      const total = sum(paid.filter((x) => dateKey(x.at) === k).map((x) => x.total))
      out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, total })
    }
    return out
  }, [data.sales, business, branch])

  const monthCmp = useMemo(() => {
    if (!business) return null
    const now = new Date()
    const startCur = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    const startPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime()
    const paid = scopedSales(data.sales, { businessId: business.id, branchId: branch?.id || null, statuses: COUNTED_STATUSES })
    const curM = sum(paid.filter((x) => +new Date(x.at) >= startCur).map((x) => x.total))
    const prevM = sum(paid.filter((x) => +new Date(x.at) >= startPrev && +new Date(x.at) < startCur).map((x) => x.total))
    const d = prevM > 0 ? ((curM - prevM) / prevM) * 100 : curM > 0 ? 100 : 0
    return { curM, prevM, delta: d }
  }, [data.sales, business, branch])

  const busiest = useMemo(() => {
    if (!business) return [] as { hour: number; count: number; total: number }[]
    const since = Date.now() - 7 * 86400000
    const map = new Map<number, { count: number; total: number }>()
    // ساعات الزحمة بتتبع الفرع المختار زي أي رقم تاني على الشاشة
    scopedSales(data.sales, { businessId: business.id, branchId: branch?.id || null, statuses: COUNTED_STATUSES })
      .filter((x) => +new Date(x.at) >= since)
      .forEach((x) => {
        const h = new Date(x.at).getHours()
        const cur = map.get(h) || { count: 0, total: 0 }
        map.set(h, { count: cur.count + 1, total: cur.total + x.total })
      })
    return Array.from(map.entries())
      .map(([hour, v]) => ({ hour, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
  }, [data.sales, business, branch])

  const topItems = useMemo(() => {
    if (!business) return [] as { name: string; qty: number; total: number }[]
    const since = Date.now() - 7 * 86400000
    const map = new Map<string, { qty: number; total: number }>()
    // «أفضل الأصناف» كان بيجمع فروع تانية: بقى من نفس نطاق الفرع
    scopedSales(data.sales, { businessId: business.id, branchId: branch?.id || null, statuses: COUNTED_STATUSES })
      .filter((x) => +new Date(x.at) >= since)
      .forEach((x) => x.lines.forEach((l) => {
        const cur = map.get(l.name) || { qty: 0, total: 0 }
        map.set(l.name, { qty: cur.qty + l.qty, total: cur.total + l.price * l.qty })
      }))
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
  }, [data.sales, business, branch])

  const todayAppts = useMemo(
    () => data.appointments.filter((a) => a.businessId === business?.id && a.date === dateKey() && a.status === 'booked'),
    [data.appointments, business]
  )
  const todayRes = useMemo(
    () => data.reservations.filter((r) => r.businessId === business?.id && r.date === dateKey() && r.status === 'booked'),
    [data.reservations, business]
  )
  const bestHour = useMemo(() => {
    if (!business) return null
    const today = dateKey()
    const byHour: Record<number, number> = {}
    scopedSales(data.sales, { businessId: business.id, branchId: branch?.id || null, statuses: COUNTED_STATUSES })
      .filter((x) => dateKey(x.at) === today)
      .forEach((x) => {
        const h = new Date(x.at).getHours()
        byHour[h] = (byHour[h] || 0) + x.total
      })
    const entries = Object.entries(byHour)
    if (!entries.length) return null
    const top = entries.sort((a, b) => b[1] - a[1])[0]
    return { hour: Number(top[0]), total: top[1] }
  }, [data.sales, business, branch])

  const subDays = useMemo(() => {
    if (!business?.subscriptionEnd) return null
    return Math.ceil((+new Date(business.subscriptionEnd) - +new Date(dateKey())) / 86400000)
  }, [business?.subscriptionEnd])

  const lowStock = useMemo(
    () => data.products.filter((p) => p.businessId === business?.id && p.trackStock && p.stock <= p.lowStock),
    [data.products, business]
  )

  if (!business || !stats) return null
  const typeLabel = BUSINESS_TYPES.find((t) => t.key === business.type)?.label || ''

  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] sm:text-[23px] font-black">
            {tx('أهلاً')} {user?.name.split(' ')[0]}
          </h1>
          <p className="text-[12.5px] text-slate-400 mt-0.5">
            {business.name} · {tx(typeLabel)} · {branch?.name} · {business.accountNumber}
          </p>
        </div>
        <div className="flex gap-2">
          {can('pos') && (
            <Link href="/pos" className="btn-gold">
              <Icon name="cart" size={17} /> {tx('فتح الكاشير')}
            </Link>
          )}
          {can('reports') && (
            <Link href="/reports" className="btn-dark">
              <Icon name="chart" size={17} /> {tx('التقارير')}
            </Link>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-2.5">
        {[
          { href: '/pos', label: 'كينج', desc: 'كاشير · طاولات · مخزون · إنتاج · موظفين', icon: 'cart' },
          { href: '/accounting', label: 'المحاسبي', desc: 'قيود · أستاذ · ميزانية · ضرائب · موارد بشرية', icon: 'chart' },
          { href: '/online', label: 'الأونلاين', desc: 'موقع · منيو QR · طلبات · فروع وتوصيل', icon: 'store' }
        ].map((sec) => (
          <Link
            key={sec.href}
            href={sec.href}
            className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-transparent p-3 hover:border-gold-400/40 transition"
          >
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/30 grid place-items-center text-gold-200">
                <Icon name={sec.icon} size={17} />
              </span>
              <span className="font-black text-[14px]">{tx(sec.label)}</span>
              <Icon name="chevron" size={14} className="ms-auto text-slate-500" />
            </div>
            <div className="text-[11.5px] text-slate-400 mt-1.5">{tx(sec.desc)}</div>
          </Link>
        ))}
      </div>

      {(() => {
        const myProducts = data.products.filter((p) => p.businessId === business.id)
        const mySales = data.sales.filter((x) => x.businessId === business.id)
        if (myProducts.length > 0 && mySales.length > 0) return null
        const steps = [
          { done: myProducts.length > 0, label: 'ضيف أصنافك وأسعارها', href: '/products', icon: 'tag' },
          { done: !!business.taxNumber || !!business.taxExempt, label: 'كمّل بيانات النشاط والضريبة', href: '/settings', icon: 'file' },
          { done: !!business.logo, label: 'ارفع لوجو النشاط وشكل الفاتورة', href: '/settings', icon: 'store' },
          { done: (data.users.filter((u) => u.businessIds.includes(business.id)).length > 1), label: 'ضيف الكاشير وفريقك', href: '/staff', icon: 'users' },
          { done: false, label: 'افتح وردية وابدأ تبيع', href: '/pos', icon: 'cash' }
        ]
        return (
          <Card className="card-pad border-gold-400/40">
            <SectionTitle title={tx('ابدأ من هنا')} hint={tx('خطوات سريعة لحد أول بيعة')} action={<Badge tone="gold">{steps.filter((s2) => s2.done).length + '/' + steps.length}</Badge>} />
            <div className="mt-2 grid sm:grid-cols-2 gap-1.5">
              {steps.map((st) => (
                <Link key={st.label} href={st.href} className="flex items-center gap-2 rounded-xl bg-ink-800/60 px-3 py-2 text-[12.5px]">
                  <span className={st.done ? 'text-mint' : 'text-slate-500'}>{st.done ? '✓' : '○'}</span>
                  <span className={st.done ? 'text-slate-400 line-through' : ''}>{tx(st.label)}</span>
                  <Icon name={st.icon} size={14} className="ms-auto text-slate-500" />
                </Link>
              ))}
            </div>
          </Card>
        )
      })()}

      {/* 360: الحساب بيبيع من أول دقيقة — النص القديم كان بيقول العكس */}
      {business?.approval === 'pending' && (
        <Card className="card-pad border-gold-400/60">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Icon name="clock" size={15} className="text-gold-500" />
            <span className="font-bold">
              {tx('إنت في تجربة 15 يوم والبيع شغال — التفعيل اليدوي بيتم من مالك المنصة للتمديد أو الترقية بس.')}
            </span>
            <Link href="/settings" className="btn-dark ms-auto px-2 py-1 text-[11.5px]">
              {tx('افتح الإعدادات')}
            </Link>
          </div>
        </Card>
      )}

      {/* 402: البانر للفشل الحقيقي بس. «معلّق/بيتحاول» مش مشكلة، وممنوع يتقال
          «الطلبات مش هتظهر» وفيه آخر رفع ناجح — الحالة واحدة من cloud.status. */}
      {cloud.configured && (cloud.status === 'error' || cloud.status === 'signed-out') && (
        <Card className="card-pad border-coral/40">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="font-bold text-coral">
              {cloud.status === 'signed-out'
                ? tx('المزامنة لسه متظبطتش — ادخل بحسابك عشان التعديلات توصل لباقي الأجهزة')
                : tx('الرفع فشل — تعديلاتك محفوظة على الجهاز وبيرفع تاني لوحده')}
            </span>
            {cloud.error ? <bdi dir="ltr" className="text-slate-400 text-[11.5px]">{cloud.error}</bdi> : null}
            <Link href="/settings?tab=data" className="btn-gold ms-auto px-2 py-1 text-[11.5px]">
              {tx('اضبط المزامنة')}
            </Link>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={tx('صافي مبيعات اليوم')} value={money(stats.revenue, cur)} sub={(stats.orders) + ' ' + tx('فاتورة') + (stats.heldToday ? ' · ' + stats.heldToday + ' ' + tx('معلّقة') : '') + ' · ' + (stats.delta >= 0 ? '+' : '') + stats.delta.toFixed(0) + '% ' + tx('عن أمس')} icon="cash" tone="gold" />
        <Stat label={tx('متوسط الفاتورة')} value={money(stats.avg, cur)} sub={tx('اليوم')} icon="tag" tone="sky" />
        {can('reports') && <Stat label={tx('ربح اليوم (تقديري)')} value={money(stats.profit, cur)} sub={tx('قبل المصروفات')} icon="chart" tone="mint" />}
        <Stat label={tx('آخر 7 أيام')} value={money(stats.weekRevenue, cur)} sub={tx('إجمالي المبيعات')} icon="calendar" tone="gold" />
        {monthCmp && (
          <Stat
            label={tx('الشهر ده')}
            value={money(monthCmp.curM, cur)}
            sub={(monthCmp.delta >= 0 ? '+' : '') + monthCmp.delta.toFixed(0) + '% ' + tx('عن الشهر اللي فات') + ' · ' + money(monthCmp.prevM, cur)}
            icon="chart"
            tone="sky"
          />
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-3">
        <Card className="card-pad lg:col-span-2">
          <SectionTitle title={tx('مبيعات آخر 7 أيام')} hint={tx('الإجمالي') + (money(sum(trend.map((t) => t.total)), cur))} />
          <div className="flex items-end gap-2 h-[132px] mt-1">
            {trend.map((t, i) => {
              const max = Math.max(...trend.map((x) => x.total), 1)
              const h = Math.max(4, Math.round((t.total / max) * 112))
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                  <div className="text-[10px] text-slate-400 tabular-nums">{Math.round(t.total)}</div>
                  <div
                    className={`w-full rounded-t-md ${i === trend.length - 1 ? 'bg-gradient-to-t from-gold-500 to-gold-300' : 'bg-gradient-to-t from-gold-600/50 to-gold-400/60'}`}
                    style={{ height: h }}
                  />
                  <div className="text-[10px] text-slate-500">{t.label}</div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card className="card-pad">
          <SectionTitle title={tx('أفضل الأصناف')} hint={tx('آخر 7 أيام')} action={<Link href="/reports" className="text-[12px] link">{tx('التفاصيل')}</Link>} />
          {topItems.length === 0 ? (
            <Empty text={tx('مفيش مبيعات بعد')} icon="box" />
          ) : (
            <div className="space-y-2">
              {topItems.map((it, i) => {
                const max = topItems[0].total || 1
                return (
                  <div key={it.name} className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-bold truncate">{i + 1}. {it.name}</span>
                      <span className="text-gold-200 tabular-nums">{money(it.total, cur)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300" style={{ width: `${Math.round((it.total / max) * 100)}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </div>

      {(bestHour || busiest.length > 0) && (
        <Card className="card-pad">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Icon name="clock" size={16} className="text-gold-200" />
            {bestHour && (
              <>
                <span className="font-bold text-gold-100">{tx('أفضل ساعة النهاردة:')} {bestHour.hour}:00</span>
                <span className="text-slate-300">{money(bestHour.total, cur)}</span>
              </>
            )}
            {busiest.length > 0 && (
              <span className="text-slate-400">
                {tx('ذروة الأسبوع:')}{' '}
                {busiest.map((h) => `${h.hour}:00 (${h.count})`).join(' · ')}
              </span>
            )}
            <Link href="/reports" className="text-[11.5px] link ms-auto">{tx('كل ساعات الذروة')}</Link>
          </div>
        </Card>
      )}

      {subDays !== null && subDays <= 7 && can('settings') && (
        <Card className={`card-pad ${subDays < 0 ? 'border-coral/40 bg-coral/10' : 'border-gold-400/40 bg-gold-400/10'}`}>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Icon name="bell" size={16} className={subDays < 0 ? 'text-coral' : 'text-gold-200'} />
            <span className={`font-bold ${subDays < 0 ? 'text-coral' : 'text-gold-100'}`}>
              {subDays < 0
                ? tx('الاشتراك متأخر') + ' ' + Math.abs(subDays) + ' ' + tx('يوم')
                : subDays === 0
                  ? tx('الاشتراك بينتهي النهاردة')
                  : tx('الاشتراك بينتهي بعد') + ' ' + subDays + ' ' + tx('يوم')}
            </span>
            <span className="text-slate-300">{tx('راجع الباقة والتجديد من لوحة المنصة أو الإعدادات.')}</span>
            <Link href="/admin" className="btn-dark py-1 px-2 text-[11.5px] ms-auto">{tx('لوحة المنصة')}</Link>
          </div>
        </Card>
      )}

      {stats.staleHeld.length > 0 && (
        <Card className="card-pad border-gold-400/40 bg-gold-400/10">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <Icon name="clock" size={16} className="text-gold-200" />
            <span className="font-bold text-gold-100">{stats.staleHeld.length} {tx('فاتورة معلّقة من أكتر من ساعتين')}</span>
            <span className="text-slate-300">{tx('راجعها من شاشة الطلبات — إما تتحصّل أو تتلغي.')}</span>
            <Link href="/orders" className="btn-dark py-1 px-2 text-[11.5px] ms-auto">{tx('فتح الطلبات')}</Link>
          </div>
        </Card>
      )}

      <div className="grid lg:grid-cols-3 gap-3">
        <Card className="card-pad lg:col-span-2" id="alerts">
          <SectionTitle title={tx('تنبيهات تحتاج انتباهك')} hint={tx('أعياد ميلاد، اشتراكات قرب تنتهي، ونواقص مخزون')} />
          {alerts.length === 0 ? (
            <Empty text={tx('كل حاجة تمام — مفيش تنبيهات دلوقتي')} icon="check" />
          ) : (
            <div className="space-y-2">
              {alerts.map((a) => (
                <div key={a.id} className="flex items-start gap-3 p-3 rounded-xl bg-ink-800/70 border border-white/5">
                  <div
                    className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${
                      a.kind === 'birthday' ? 'bg-pink-500/15 text-pink-300' : a.kind === 'expiry' ? 'bg-gold-400/15 text-gold-300' : 'bg-coral/15 text-coral'
                    }`}
                  >
                    <Icon name={a.kind === 'birthday' ? 'gift' : a.kind === 'expiry' ? 'clock' : 'box'} size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold">{a.title}</div>
                    <div className="text-[11.5px] text-slate-400 truncate">{a.body}</div>
                  </div>
                  <Link
                    href={
                      a.kind === 'birthday' ? '/marketing'
                        : a.kind === 'expiry' ? '/memberships'
                          : a.kind === 'lowstock' ? '/inventory'
                            : a.kind === 'reservation' ? '/tables'
                              : a.kind === 'appointment' ? '/appointments'
                                : '/reports'
                    }
                    className="ms-auto text-[11.5px] text-gold-300 hover:text-gold-200 shrink-0"
                  >
                    {tx('عرض')}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="card-pad">
          <SectionTitle title={tx('إجراءات سريعة')} />
          <div className="grid grid-cols-2 gap-2">
            {[
              { href: '/pos', label: 'بيع جديد', icon: 'cart', perm: 'pos' },
              { href: '/products', label: 'إضافة صنف', icon: 'plus', perm: 'products' },
              { href: '/customers', label: 'عميل جديد', icon: 'users', perm: 'customers' },
              { href: '/appointments', label: 'حجز موعد', icon: 'calendar', perm: 'appointments' },
              { href: '/tables', label: 'الطاولات', icon: 'table', perm: 'tables' },
              { href: '/inventory', label: 'المخزون', icon: 'layers', perm: 'inventory' }
            ]
              .filter((x) => can(x.perm as never))
              .map((x) => (
                <Link key={x.href} href={x.href} className="p-3 rounded-xl bg-ink-800/70 border border-white/5 hover:border-gold-400/30 transition">
                  <Icon name={x.icon} size={17} className="text-gold-300 mb-1.5" />
                  <div className="text-[12px] font-bold">{tx(x.label)}</div>
                </Link>
              ))}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        {data.appointments.some((a) => a.businessId === business.id) && (
          <Card className="card-pad">
            <SectionTitle title={tx('مواعيد النهاردة')} hint={(todayAppts.length) + ' ' + tx('موعد')} action={<Link href="/appointments" className="text-[12px] link">{tx('الكل')}</Link>} />
            {todayAppts.length === 0 ? (
              <Empty text={tx('مفيش مواعيد محجوزة النهاردة')} icon="calendar" />
            ) : (
              <div className="space-y-1.5">
                {todayAppts.slice(0, 5).map((a) => (
                  <div key={a.id} className="flex items-center gap-2 text-[12.5px] p-2 rounded-lg bg-ink-800/60">
                    <Badge tone="gold">{a.start}</Badge>
                    <span className="font-bold truncate">{a.customerName}</span>
                    <span className="text-slate-400 truncate">{a.serviceNames}</span>
                    <span className="ms-auto text-slate-500 shrink-0">{tx('كرسي')} {a.chairNo}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {data.reservations.some((r) => r.businessId === business.id) && (
          <Card className="card-pad">
            <SectionTitle title={tx('حجوزات الطاولات')} hint={(todayRes.length) + ' ' + tx('حجز النهاردة')} action={<Link href="/tables" className="text-[12px] link">{tx('الكل')}</Link>} />
            {todayRes.length === 0 ? (
              <Empty text={tx('مفيش حجوزات النهاردة')} icon="table" />
            ) : (
              <div className="space-y-1.5">
                {todayRes.slice(0, 5).map((r) => (
                  <div key={r.id} className="flex items-center gap-2 text-[12.5px] p-2 rounded-lg bg-ink-800/60">
                    <Badge tone="sky">{r.time}</Badge>
                    <span className="font-bold truncate">{r.customerName}</span>
                    <span className="text-slate-400">{r.partySize} {tx('أفراد')}</span>
                    <span className="ms-auto text-slate-500">{data.tables.find((t) => t.id === r.tableId)?.name || 'بدون طاولة'}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      <Card className="card-pad">
        <SectionTitle title={tx('آخر الفواتير')} hint={tx('أحدث 6 عمليات بيع')} action={<Link href="/orders" className="text-[12px] link">{tx('كل الطلبات')}</Link>} />
        {stats.todaySales.length === 0 && data.sales.filter((s) => s.businessId === business.id).length === 0 ? (
          <Empty text={tx('لسه مفيش فواتير — ابدأ من الكاشير')} icon="cart" />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[520px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="th">#</th>
                  <th className="th">{tx('الوقت')}</th>
                  <th className="th">{tx('الكاشير')}</th>
                  <th className="th">{tx('النوع')}</th>
                  <th className="th">{tx('الأصناف')}</th>
                  <th className="th">{tx('الإجمالي')}</th>
                </tr>
              </thead>
              <tbody>
                {data.sales
                  .filter((s) => s.businessId === business.id && s.status === 'paid')
                  .slice(0, 6)
                  .map((s) => (
                    <tr key={s.id} className="border-b border-white/5 row-hover">
                      <td className="td font-bold text-gold-300">{s.number}</td>
                      <td className="td text-slate-400">{fmtTime(s.at)}</td>
                      <td className="td">{s.staffName}</td>
                      <td className="td text-slate-400">{tx(s.orderType === 'dine-in' ? 'صالة' : s.orderType === 'takeaway' ? 'تيك أواي' : 'توصيل')}</td>
                      <td className="td text-slate-400">{num(s.lines.reduce((a, l) => a + l.qty, 0))}</td>
                      <td className="td font-extrabold">{money(s.total, cur)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {(() => {
        const recent = data.sales
          .filter((x) => x.businessId === business?.id)
          .slice()
          .sort((a, b) => +new Date(b.at) - +new Date(a.at))
          .slice(0, 5)
        if (!recent.length) return null
        return (
          <Card className="card-pad">
            <SectionTitle title={tx('آخر 5 عمليات')} action={<Link href="/audit" className="text-[12px] link">{tx('السجل الكامل')}</Link>} />
            <div className="space-y-1.5">
              {recent.map((x) => (
                <div key={x.id} className="flex items-center gap-2 text-[12px]">
                  <Badge tone={x.status === 'paid' ? 'mint' : x.status === 'held' ? 'gold' : 'coral'}>
                    {tx(x.status === 'paid' ? 'مدفوعة' : x.status === 'held' ? 'معلّقة' : 'مرتجعة')}
                  </Badge>
                  <span className="font-bold">#{x.number}</span>
                  <span className="text-slate-400 truncate">{x.customerName || tx('نقدي')}</span>
                  <span className="text-slate-500 ms-auto whitespace-nowrap">{fmtTime(x.at)}</span>
                  <span className="font-bold text-gold-200 whitespace-nowrap">{money(x.total, cur)}</span>
                </div>
              ))}
            </div>
          </Card>
        )
      })()}

      {lowStock.length > 0 && (
        <Card className="card-pad">
          <SectionTitle title={tx('نواقص المخزون')} hint={(lowStock.length) + ' ' + tx('صنف تحت الحد الأدنى')} action={<Link href="/inventory?low=1" className="text-[12px] link">{tx('إدارة')}</Link>} />
          <div className="flex flex-wrap gap-2">
            {lowStock.slice(0, 8).map((p) => (
              <span key={p.id} className="chip">
                {p.name} <b className="text-coral">{p.stock}</b>
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
