'use client'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, Empty, SectionTitle, Stat, Tabs } from '@/components/ui'
import { Icon } from '@/components/icons'
import { printReport } from '@/lib/print'
import { scopedSales } from '@/lib/sales-scope'
import { profitOf, salesMetrics } from '@/lib/metrics'
import { productQtyAt, qtyAt } from '@/lib/stock-scope'
import { stockItemCost } from '@/lib/costing'
import { csvDownload, dateKey, dateKeyIn, fmtDateShort, money, num, pct, sum } from '@/lib/utils'
import { NoAccess } from '@/components/NoAccess'

export default function ReportsPage() {
  const { tx } = useT()
  const { data, business, branches, branch, can } = useApp()
  const cur = business?.currency || 'EGP'
  const [range, setRange] = useState('7')
  const [from, setFrom] = useState('')
  // فلتر الفرع بيتبع الفرع المختار فوق: أرقام «النهاردة» كانت بتفضل كل الفروع
  const [bFilter, setBFilter] = useState(branch?.id || 'all')
  useEffect(() => {
    setBFilter(branch?.id || 'all')
  }, [branch?.id])
  const [to, setTo] = useState('')
  const custom = range === 'custom'

  const { sales, days, prev, refunds, byBranch, stockValue, stockMove } = useMemo(() => {
    if (!business) return {
      sales: [],
      days: 7,
      refunds: [] as typeof data.sales,
      byBranch: [] as { id: string; name: string; count: number; revenue: number; profit: number }[],
      stockValue: 0,
      stockMove: { receive: 0, sale: 0, waste: 0, transfer: 0 }
    }
    let start: Date
    let end: Date | null = null
    let n = 7
    if (range === 'custom') {
      if (!from) return { sales: [], days: 0, refunds: [] as typeof data.sales, byBranch: [] as { id: string; name: string; count: number; revenue: number; profit: number }[] }
      start = new Date(from + 'T00:00:00')
      end = to ? new Date(to + 'T23:59:59') : null
      n = Math.max(1, Math.round(((end || new Date()).getTime() - start.getTime()) / 86400000) + 1)
    } else {
      n = Number(range)
      start = new Date()
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - (n - 1))
    }
    // نفس دالة النطاق اللي /orders بيستخدمها: مدفوعة + مدفوعة جزئيًا، ونفس قاعدة الفرع
    const list = scopedSales(data.sales, {
      businessId: business.id,
      branchId: bFilter === 'all' ? null : bFilter,
      from: start,
      to: end,
      statuses: ['paid', 'partial', 'refunded']
    })
    const span = end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1) : n
    const prevEnd = new Date(start.getTime() - 1)
    const prevStart = new Date(start.getTime() - span * 86400000)
    const prevList = scopedSales(data.sales, {
      businessId: business.id,
      branchId: bFilter === 'all' ? null : bFilter,
      from: prevStart,
      to: prevEnd,
      statuses: ['paid', 'partial', 'refunded']
    })
    const refunds = data.sales.filter(
      (s) =>
        s.businessId === business.id &&
        (s.status === 'refunded' || (s.refundedAmount || 0) > 0) &&
        (bFilter === 'all' || s.branchId === bFilter) &&
        new Date(s.at) >= start &&
        (!end || new Date(s.at) <= end)
    )
    const byBranch = branches
      .map((b) => {
        const rows = scopedSales(data.sales, {
          businessId: business.id,
          branchId: b.id,
          from: start,
          to: end,
          statuses: ['paid', 'partial', 'refunded']
        })
        const rev = salesMetrics(rows).net
        const c = sum(rows.map((s) => s.lines.reduce((a, l) => a + l.cost * l.qty, 0)))
        const tax = sum(rows.map((s) => s.tax))
        return { id: b.id, name: b.name, count: rows.length, revenue: rev, profit: rev - c - tax }
      })
      .sort((a, b) => b.revenue - a.revenue)
    // تقرير مخزون بسيط: قيمة آخر الفترة + حركة الفترة (استلام/بيع/هالك/تحويل)
    const prods = (data.products || []).filter((p) => p.businessId === business.id && p.trackStock)
    // 339: تمرير الفرع الرئيسي إجباري — من غيره الصنف القديم بيتحسب على كل فرع
    const mainBr = branches.find((b) => b.businessId === business.id)?.id
    const stockProducts = prods.reduce((a, p) => a + productQtyAt(p, bFilter === 'all' ? null : bFilter, mainBr) * (Number(p.cost) || 0), 0)
    const recipes = (data.recipes || []) as never
    const stockItems = (data.stockItems || []).filter((i) => i.businessId === business.id && i.active)
    // 343: نفس دالة التكلفة اللي شاشة المخزون بتستخدمها (المواد المصنعة داخليًا
    // بتتحسب بوصفتها) — رقم المخزون واحد في كل شاشة
    const stockMaterials = stockItems.reduce(
      (a, i) => a + qtyAt(i, bFilter === 'all' ? null : bFilter, mainBr) * stockItemCost(i, recipes, stockItems),
      0
    )
    const fromISO = start.getTime()
    const moves = (data.stockMoves || []).filter(
      (m) =>
        m.businessId === business.id &&
        +new Date(m.at) >= fromISO &&
        (!end || +new Date(m.at) <= end.getTime()) &&
        (bFilter === 'all' || (m.branchId ? m.branchId === bFilter : bFilter === branches[0]?.id))
    )
    const stockMove = {
      receive: moves.filter((m) => m.type === 'receive').reduce((a, m) => a + m.qty, 0),
      sale: moves.filter((m) => m.type === 'sale').reduce((a, m) => a + Math.abs(m.qty), 0),
      waste: moves.filter((m) => m.type === 'waste').reduce((a, m) => a + Math.abs(m.qty), 0),
      transfer: moves.filter((m) => m.type === 'transfer').reduce((a, m) => a + Math.abs(m.qty), 0)
    }
    return {
      sales: list,
      days: n,
      prev: prevList,
      refunds,
      byBranch,
      stockValue: Math.round((stockProducts + stockMaterials) * 100) / 100,
      stockMove
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.sales, business, branches, range, from, to, bFilter])

  // 353/354/355: كل أرقام المبيعات من `lib/metrics` — تعريف واحد لكل الشاشات
  const m = salesMetrics(sales)
  const tipsTotal = m.tips
  const revenue = m.net
  const grossTotal = m.gross
  const refundsValue = m.refunds
  const prevM = salesMetrics(prev as never)
  // 358: التكلفة والربح من نفس تعريف النظام — COGS من تكلفة سطر الفاتورة وقت البيع
  const pf = profitOf(sales)
  const cost = pf.cogs
  const profit = pf.profit
  const orders = m.count
  const avg = orders ? revenue / orders : 0
  const prepped = sales.filter((s) => s.kitchenAt && s.readyAt)
  const prepCount = prepped.length
  const avgPrep = prepCount
    ? Math.round(prepped.reduce((a, s) => a + (+new Date(s.readyAt!) - +new Date(s.kitchenAt!)) / 60000, 0) / prepCount)
    : 0
  const prevRevenue = prevM.net
  const prevOrders = prev.length
  const prevAvg = prevOrders ? prevRevenue / prevOrders : 0
  const delta = (now: number, before: number) => {
    if (!before) return now > 0 ? `+100% ${tx('مقارنة بالفترة اللي فاتت')}` : ''
    const d = ((now - before) / before) * 100
    const sign = d >= 0 ? '+' : ''
    return `${sign}${d.toFixed(0)}% ${tx('مقارنة بالفترة اللي فاتت')}`
  }

  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>()
    sales.forEach((s) => {
      const key = s.customerId || s.customerName || ''
      if (!key) return
      const cur = map.get(key) || { name: s.customerName || tx('نقدي'), count: 0, total: 0 }
      map.set(key, { name: cur.name, count: cur.count + 1, total: cur.total + (s.total - (s.tip || 0)) })
    })
    return Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 5)
  }, [sales])

  const byDay = useMemo(() => {
    const map: Record<string, number> = {}
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      map[dateKeyIn(d, business?.timezone)] = 0
    }
    sales.forEach((s) => {
      const k = dateKeyIn(s.at, business?.timezone)
      if (k in map) map[k] += s.total - (s.tip || 0)
    })
    return Object.entries(map)
  }, [sales, days, business?.timezone])
  const maxDay = Math.max(1, ...byDay.map(([, v]) => v))

  const topItems = useMemo(() => {
    const map: Record<string, { name: string; qty: number; total: number }> = {}
    sales.forEach((s) =>
      s.lines.forEach((l) => {
        map[l.productId] = map[l.productId] || { name: l.name, qty: 0, total: 0 }
        map[l.productId].qty += l.qty
        map[l.productId].total += (l.price + sum(l.mods.map((m) => m.price))) * l.qty
      })
    )
    return Object.values(map).sort((a, b) => b.total - a.total)
  }, [sales])

  const shownItems = useMemo(() => topItems.slice(0, 8), [topItems])
  const worstItem = topItems.length > 1 ? topItems[topItems.length - 1] : null

  const byCustomer = useMemo(() => {
    const map: Record<string, { name: string; orders: number; total: number }> = {}
    sales.forEach((s) => {
      const key = s.customerName || '—'
      map[key] = map[key] || { name: key, orders: 0, total: 0 }
      map[key].orders += 1
      map[key].total += s.total - (s.tip || 0)
    })
    return Object.values(map).filter((c) => c.name !== '—').sort((a, b) => b.total - a.total).slice(0, 5)
  }, [sales])

  const byStaff = useMemo(() => {
    const map: Record<string, { total: number; count: number }> = {}
    sales.forEach((s) => {
      const k = s.staffName || '—'
      map[k] = map[k] || { total: 0, count: 0 }
      map[k].total += s.total - (s.tip || 0)
      map[k].count += 1
    })
    return Object.entries(map)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total)
  }, [sales])

  const byHour = useMemo(() => {
    const map: Record<number, number> = {}
    sales.forEach((s) => {
      const h = new Date(s.at).getHours()
      map[h] = (map[h] || 0) + (s.total - (s.tip || 0))
    })
    return Object.entries(map)
      .map(([h, v]) => ({ hour: Number(h), total: v }))
      .sort((a, b) => a.hour - b.hour)
  }, [sales])

  const peakHour = useMemo(() => {
    if (!byHour.length) return null
    return byHour.slice().sort((a, b) => b.total - a.total)[0]
  }, [byHour])

  const byType = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {}
    sales.forEach((s) => {
      const k = s.orderType || 'dine-in'
      map[k] = map[k] || { count: 0, total: 0 }
      map[k].count += 1
      map[k].total += s.total - (s.tip || 0)
    })
    const label: Record<string, string> = { 'dine-in': 'في المكان', takeaway: 'تيك أواي', delivery: 'دليفري' }
    return Object.entries(map)
      .map(([k, v]) => ({ key: k, label: label[k] || k, ...v }))
      .sort((a, b) => b.total - a.total)
  }, [sales])

  const byPayment = useMemo(() => {
    const map: Record<string, number> = {}
    sales.forEach((s) => s.payments.forEach((p) => (map[p.method] = (map[p.method] || 0) + p.amount)))
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [sales])

  const exportCsv = () => {
    const rows: (string | number)[][] = [['رقم الفاتورة', 'التاريخ', 'الفرع', 'الكاشير', 'العميل', 'النوع', 'المجموع', 'الخصم', 'الضريبة', 'الإجمالي']]
    const bName = (id?: string) => branches.find((b) => b.id === id)?.name || ''
    sales.forEach((s) =>
      rows.push([s.number, s.at, bName(s.branchId), s.staffName, s.customerName || tx('نقدي'), s.orderType, s.subtotal, s.discount, s.tax, s.total])
    )
    const label = custom ? `${from || 'start'}_${to || dateKey()}` : `${range}d`
    csvDownload(`sales-${label}.csv`, rows)
  }

  if (!business) return null

  // الشاشة دي مش من صلاحيات المستخدم: الناف بار بيخفيها، والحارس ده بيمنع الوصول بالرابط
  // الصلاحية على الفرع المختار: صلاحية في فرع واحد ماتفتحش تقارير فرع تاني
  if (!can('reports', branch?.id)) {
    return <NoAccess what={'التقارير محتاجة صلاحية التقارير.'} />
  }
  return (
    <div className="space-y-3 max-w-[1400px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-black">{tx('التقارير')}</h1>
          <p className="text-[12.5px] text-slate-400">{tx('مبيعات وأرباح')} {business.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="min-w-0 max-w-full overflow-x-auto no-scrollbar">
          <Tabs
            tabs={[
              { key: '1', label: 'اليوم' },
              { key: '7', label: '7 أيام' },
              { key: '30', label: '30 يوم' },
              { key: 'custom', label: 'فترة مخصصة' }
            ]}
            value={range}
            onChange={setRange}
          />
          </div>
          <select className="input w-auto shrink-0" value={bFilter} onChange={(e) => setBFilter(e.target.value)} aria-label={tx('الفرع')}>
            <option value="all">{tx('كل الفروع')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <div className="flex gap-1.5 shrink-0">
            <button className="btn-dark" onClick={exportCsv}>
              <Icon name="download" size={16} /> CSV
            </button>
            <button className="btn-dark" onClick={printReport} title={tx('طباعة / PDF')}>
              <Icon name="printer" size={16} /> {tx('طباعة / PDF')}
            </button>
          </div>
        </div>
      </div>

      {custom && (
        <Card className="card-pad flex flex-wrap items-end gap-2">
          <div>
            <div className="label">{tx('من تاريخ')}</div>
            <input type="date" dir="ltr" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <div className="label">{tx('إلى تاريخ')}</div>
            <input type="date" dir="ltr" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              className="chip"
              onClick={() => {
                const t = dateKey()
                setFrom(t)
                setTo(t)
              }}
            >
              {tx('النهارده')}
            </button>
            <button
              className="chip"
              onClick={() => {
                const d = new Date()
                d.setDate(d.getDate() - 6)
                setFrom(dateKey(d))
                setTo(dateKey())
              }}
            >
              {tx('آخر 7 أيام')}
            </button>
            <button
              className="chip"
              onClick={() => {
                const d = new Date()
                setFrom(dateKey(new Date(d.getFullYear(), d.getMonth(), 1)))
                setTo(dateKey())
              }}
            >
              {tx('الشهر الحالي')}
            </button>
          </div>
          <span className="text-[11.5px] text-slate-500">
            {from ? tx('بيانات من') + ' ' + from + (to ? ' ' + tx('لـ') + ' ' + to : '') : tx('اختار تاريخ البداية')}
          </span>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <Stat
          label={tx('إجمالي المبيعات')}
          value={money(grossTotal, cur)}
          sub={(orders) + ' ' + tx('فاتورة') + ' · ' + tx('بدون التيبس') + (delta(grossTotal, prevM.gross) ? ' · ' + delta(grossTotal, prevM.gross) : '')}
          icon="cash"
          tone="gold"
        />
        <Stat
          label={tx('صافي المبيعات')}
          value={money(revenue, cur)}
          sub={tx('بعد المرتجعات') + ' · ' + tx('المرتجعات') + ' ' + money(refundsValue, cur)}
          icon="chart"
          tone="mint"
        />
        <Stat
          label={tx('تكلفة المبيعات')}
          value={money(cost, cur)}
          sub={pf.unknown > 0 ? pf.unknown + ' ' + tx('سطر من غير تكلفة') : tx('من تكلفة الأصناف')}
          icon="tag"
          tone="sky"
        />
        <Stat
          label={tx('الربح الإجمالي')}
          value={money(profit, cur)}
          sub={pf.unknown > 0 ? tx('تقديري — فيه أصناف من غير تكلفة') : tx('صافي المبيعات − التكلفة') + ' · ' + pf.margin + '%'}
          icon="chart"
          tone="mint"
        />
        <Stat label={tx('متوسط الفاتورة')} value={money(avg, cur)} sub={tx('لكل عملية') + (delta(avg, prevAvg) ? ' · ' + delta(avg, prevAvg) : '')} icon="tag" tone="sky" />
        <Stat label={tx('ضريبة محصّلة')} value={money(sum(sales.map((s) => s.tax)), cur)} sub={`${business.taxRate}%`} icon="file" tone="coral" />
        <Stat label={tx('تيبس')} value={money(tipsTotal, cur)} sub={tx('برّه الإيراد الخاضع للضريبة')} icon="gift" tone="mint" />
        <Stat
          label={tx('متوسط زمن التحضير')}
          value={`${num(avgPrep)} ${tx('دقيقة')}`}
          sub={`${num(prepCount)} ${tx('طلب')}`}
          icon="clock"
          tone="sky"
        />
        <Stat
          label={tx('فواتير مرتجعة')}
          value={String(refunds.length)}
          sub={money(refundsValue, cur) + ' · ' + tx('قيمة المرتجع')}
          icon="refresh"
          tone="coral"
        />

      {/* 344: الكارت بياخد عرض الشبكة كله — قبل كده كان جوّه عمود واحد من 5
          فالبطاقات الداخلية كانت بتتزنق وتتراكب على 1280px */}
      <Card className="card-pad space-y-2 col-span-2 lg:col-span-5">
        <SectionTitle title={tx('المخزون')} hint={tx('قيمة آخر الفترة + حركة الفترة')} />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Stat label={tx('قيمة المخزون')} value={money(stockValue, cur)} sub={tx('بالفرع المختار')} icon="layers" tone="sky" />
          <Stat label={tx('استلام')} value={num(stockMove.receive)} sub={tx('كمية')} icon="download" tone="mint" />
          <Stat label={tx('مبيعات')} value={num(stockMove.sale)} sub={tx('كمية')} icon="cart" tone="gold" />
          <Stat label={tx('هالك')} value={num(stockMove.waste)} sub={tx('كمية')} icon="trash" tone="coral" />
          <Stat label={tx('تحويل بين الفروع')} value={num(stockMove.transfer)} sub={tx('كمية')} icon="refresh" tone="sky" />
        </div>
      </Card>
      </div>

      {topCustomers.length > 0 && (
        <Card className="card-pad">
          <SectionTitle title={tx('أعلى العملاء في الفترة')} hint={tx('بالإيراد')} />
          <div className="mt-2 space-y-1.5">
            {topCustomers.map((c, i) => (
              <div key={c.name + i} className="flex items-center gap-2 text-[12.5px]">
                <span className="w-4 text-slate-500">{i + 1}</span>
                <span className="flex-1 truncate font-bold text-slate-200">{c.name}</span>
                <span className="text-slate-500">{c.count} {tx('فاتورة')}</span>
                <span className="text-gold-200 tabular-nums" dir="ltr">{money(c.total, cur)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {byBranch.length > 1 && (
        <Card className="card-pad">
          <SectionTitle
            title={tx('مقارنة الفروع')}
            hint={tx('نفس الفترة — الأعلى إيراد الأول (بدون التيبس)')}
            action={
              <button
                className="btn-dark py-1 px-2 text-[11.5px]"
                onClick={() =>
                  csvDownload(`branches-${custom ? `${from || 'start'}_${to || dateKey()}` : `${range}d`}.csv`, [
                    [tx('الفرع'), tx('الفواتير'), tx('الإيراد'), tx('الربح التقديري')],
                    ...byBranch.map((b) => [b.name, b.count, b.revenue, b.profit])
                  ])
                }
              >
                <Icon name="download" size={14} /> CSV
              </button>
            }
          />
          <div className="mt-2 space-y-2">
            {byBranch.map((b) => {
              const share = revenue > 0 ? (b.revenue / revenue) * 100 : 0
              return (
                <div key={b.id} className="flex items-center gap-2 text-[12px]">
                  <span className="w-[110px] shrink-0 font-bold text-slate-200 truncate">{b.name}</span>
                  <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-gold-400" style={{ width: `${share.toFixed(0)}%` }} />
                  </div>
                  <span className="w-[92px] text-end shrink-0 text-slate-300" dir="ltr">{money(b.revenue, cur)}</span>
                  <span className="w-[92px] text-end shrink-0 text-mint" dir="ltr" title={tx('ربح تقديري')}>{money(b.profit, cur)}</span>
                  <span className="w-[70px] text-end shrink-0 text-slate-500">{b.count} {tx('فاتورة')}</span>
                  <span className="w-[46px] text-end shrink-0 text-gold-200" dir="ltr">{share.toFixed(0)}%</span>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Card className="card-pad">
        <SectionTitle title={tx('المبيعات يوم بيوم')} hint={tx('آخر') + (days) + ' ' + tx('يوم')} />
        {revenue === 0 ? (
          <Empty text={tx('مفيش مبيعات في الفترة دي')} icon="chart" />
        ) : (
          <div className="flex items-end gap-1.5 h-40">
            {byDay.map(([d, v]) => (
              <div key={d} className="flex-1 flex flex-col items-center gap-1 group">
                <div className="text-[9.5px] text-slate-500 opacity-0 group-hover:opacity-100">{num(Math.round(v))}</div>
                <div
                  className="w-full rounded-t-md bg-gradient-to-t from-gold-600/60 to-gold-300 transition-all"
                  style={{ height: `${Math.max(2, (v / maxDay) * 100)}%` }}
                  title={`${d}: ${money(v, cur)}`}
                />
                <div className="text-[9.5px] text-slate-500">{fmtDateShort(d)}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="card-pad">
        <SectionTitle
          title={tx('أفضل 5 أيام في الفترة')}
          action={
            <button
              className="btn-dark px-2.5 py-1 text-[11.5px]"
              onClick={() => {
                const byDay: Record<string, { total: number; count: number }> = {}
                sales.forEach((x) => {
                  const d = dateKeyIn(x.at, business?.timezone)
                  byDay[d] = byDay[d] || { total: 0, count: 0 }
                  byDay[d].total += x.total - (x.tip || 0)
                  byDay[d].count += 1
                })
                const rows = Object.entries(byDay).sort((a, b) => b[1].total - a[1].total)
                if (!rows.length) return
                csvDownload('top-days.csv', [
                  [tx('التاريخ'), tx('الفواتير'), tx('الإجمالي')],
                  ...rows.map(([d, v]) => [d, v.count, Math.round(v.total * 100) / 100])
                ])
              }}
            >
              <Icon name="download" size={13} /> CSV
            </button>
          }
        />
        {(() => {
          const byDay: Record<string, { total: number; count: number }> = {}
          sales.forEach((x) => {
            const d = dateKeyIn(x.at, business?.timezone)
            byDay[d] = byDay[d] || { total: 0, count: 0 }
            byDay[d].total += x.total - (x.tip || 0)
            byDay[d].count += 1
          })
          const top = Object.entries(byDay)
            .sort((a, b) => b[1].total - a[1].total)
            .slice(0, 5)
          if (!top.length) return <Empty text={tx('مفيش بيانات')} icon="chart" />
          return (
            <div className="space-y-1.5">
              {top.map(([d, v], i) => (
                <div key={d} className="flex items-center gap-2 text-[12.5px]">
                  <span className="w-5 text-[11px] text-slate-500">{i + 1}</span>
                  <span className="flex-1">{fmtDateShort(d)}</span>
                  <span className="text-[11.5px] text-slate-400">{v.count} {tx('فاتورة')}</span>
                  <span className="font-bold text-gold-200">{money(v.total, cur)}</span>
                </div>
              ))}
            </div>
          )
        })()}
      </Card>

      <Card className="card-pad">
        <SectionTitle title={tx('مقارنة الأسبوع بالأسبوع')} hint={tx('آخر 7 أيام مقابل الـ7 اللي قبلها')} />
        {(() => {
          const now = new Date()
          const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
          const prevStart = new Date(start.getTime() - 7 * 86400000)
          const all = data.sales.filter((x) => x.businessId === business?.id && x.status === 'paid')
          const thisWeek = all.filter((x) => new Date(x.at) >= start)
          const lastWeek = all.filter((x) => new Date(x.at) >= prevStart && new Date(x.at) < start)
          const a = sum(thisWeek.map((x) => x.total - (x.tip || 0)))
          const b = sum(lastWeek.map((x) => x.total - (x.tip || 0)))
          const diff = b ? Math.round(((a - b) / b) * 100) : a > 0 ? 100 : 0
          return (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-ink-850/60 p-2">
                <div className="text-[11px] text-slate-400">{tx('الأسبوع ده')}</div>
                <div className="text-[15px] font-extrabold text-gold-200">{money(a, cur)}</div>
                <div className="text-[10.5px] text-slate-500">{thisWeek.length} {tx('فاتورة')}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-ink-850/60 p-2">
                <div className="text-[11px] text-slate-400">{tx('الأسبوع اللي فات')}</div>
                <div className="text-[15px] font-extrabold text-slate-200">{money(b, cur)}</div>
                <div className="text-[10.5px] text-slate-500">{lastWeek.length} {tx('فاتورة')}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-ink-850/60 p-2">
                <div className="text-[11px] text-slate-400">{tx('التغيير')}</div>
                <div className={`text-[15px] font-extrabold ${diff >= 0 ? 'text-mint' : 'text-coral'}`}>{diff >= 0 ? '+' : ''}{diff}%</div>
              </div>
            </div>
          )
        })()}
      </Card>

      <div className="grid lg:grid-cols-2 gap-3">
        <Card className="card-pad">
          <SectionTitle title={tx('الأصناف الأكثر مبيعًا')} action={
            <button
              className="btn-dark px-2.5 py-1 text-[11.5px]"
              onClick={() => {
                if (!topItems.length) return
                csvDownload('items-report.csv', [
                  [tx('الصنف'), tx('الكمية'), tx('الإيراد')],
                  ...topItems.map((t) => [t.name, t.qty, Math.round(t.total * 100) / 100])
                ])
              }}
            >
              <Icon name="download" size={13} /> CSV
            </button>
          } />
          {topItems.length > 1 && (
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="rounded-xl border border-mint/30 bg-mint/10 p-2">
                <div className="text-[11px] text-slate-300">{tx('الأكثر مبيعًا')}</div>
                <div className="text-[13px] font-extrabold text-mint truncate">{topItems[0].name}</div>
                <div className="text-[11.5px] text-slate-400">{topItems[0].qty} {tx('وحدة')} · {money(topItems[0].total, cur)}</div>
              </div>
              <div className="rounded-xl border border-coral/30 bg-coral/10 p-2">
                <div className="text-[11px] text-slate-300">{tx('الأقل مبيعًا')}</div>
                <div className="text-[13px] font-extrabold text-coral truncate">{worstItem?.name || '—'}</div>
                <div className="text-[11.5px] text-slate-400">{worstItem?.qty || 0} {tx('وحدة')} · {money(worstItem?.total || 0, cur)}</div>
              </div>
            </div>
          )}
          {topItems.length === 0 ? (
            <Empty text={tx('مفيش بيانات')} icon="box" />
          ) : (
            <div className="space-y-1.5">
              {shownItems.map((t, i) => (
                <div key={t.name} className="flex items-center gap-2">
                  <span className="w-5 text-[11px] text-slate-500">{i + 1}</span>
                  <span className="flex-1 text-[12.5px] font-bold truncate">{t.name}</span>
                  <span className="text-[11.5px] text-slate-400">{t.qty}</span>
                  <div className="w-24 h-1.5 rounded-full bg-white/5 overflow-hidden">
                    <div className="h-full bg-gold-400" style={{ width: `${pct(t.total, topItems[0].total)}%` }} />
                  </div>
                  <span className="text-[12px] font-bold text-gold-200 w-20 text-end">{money(t.total, cur)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-3">
          <Card className="card-pad">
            <SectionTitle title={tx('ساعات الذروة')} hint={peakHour ? tx('أقوى ساعة:') + ' ' + peakHour.hour + ':00 — ' + money(peakHour.total, cur) : ''} />
            {byHour.length === 0 ? (
              <Empty text={tx('مفيش بيانات')} icon="clock" />
            ) : (
              <div className="flex items-end gap-1 h-24">
                {Array.from({ length: 24 }).map((_, h) => {
                  const v = byHour.find((x) => x.hour === h)?.total || 0
                  const max = Math.max(...byHour.map((x) => x.total), 1)
                  return (
                    <div key={h} className="flex-1 flex flex-col items-center gap-0.5" title={`${h}:00 — ${money(v, cur)}`}>
                      <div className="w-full rounded-t bg-gold-400/70" style={{ height: `${Math.round((v / max) * 72)}px` }} />
                      {h % 6 === 0 && <span className="text-[8.5px] text-slate-500">{h}</span>}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
          <Card className="card-pad">
            <SectionTitle title={tx('أعلى 5 عملاء')} />
            {byCustomer.length === 0 ? (
              <Empty text={tx('مفيش بيانات')} icon="users" />
            ) : (
              <div className="space-y-1.5">
                {byCustomer.map((c, i) => (
                  <div key={c.name} className="flex items-center gap-2">
                    <span className="w-5 text-[11px] text-slate-500">{i + 1}</span>
                    <span className="flex-1 text-[12.5px] font-bold truncate">{c.name}</span>
                    <span className="text-[11.5px] text-slate-400">{c.orders} {tx('فاتورة')}</span>
                    <span className="text-[12px] font-bold text-gold-200 w-20 text-end">{money(c.total, cur)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="card-pad">
            <SectionTitle title={tx('المبيعات حسب الكاشير')} />
            {byStaff.length > 0 && (
              <div className="flex justify-end mb-1.5">
                <button
                  className="btn-dark px-2.5 py-1 text-[11.5px]"
                  onClick={() =>
                    csvDownload('staff-report.csv', [
                      [tx('الموظف'), tx('عدد الفواتير'), tx('إجمالي المبيعات')],
                      ...byStaff.map((r) => [r.name, r.count, Math.round(r.total * 100) / 100])
                    ])
                  }
                >
                  <Icon name="download" size={13} /> CSV
                </button>
              </div>
            )}
            {byStaff.length === 0 ? (
              <Empty text={tx('مفيش بيانات')} icon="users" />
            ) : (
              <div className="space-y-1.5">
                {byStaff.map((r) => {
                  const share = revenue > 0 ? (r.total / revenue) * 100 : 0
                  return (
                    <div key={r.name} className="space-y-1">
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="font-bold truncate">{r.name}</span>
                        <span className="text-gold-200 font-bold">{money(r.total, cur)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-gold-500 to-gold-300" style={{ width: `${share.toFixed(0)}%` }} />
                        </div>
                        <span className="text-[10.5px] text-slate-500 shrink-0">{r.count} {tx('فاتورة')} · {share.toFixed(0)}%</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
          <Card className="card-pad">
            <SectionTitle title={tx('حسب نوع الطلب')} />
            {byType.length === 0 ? (
              <Empty text={tx('مفيش بيانات')} icon="tag" />
            ) : (
              <div className="space-y-2">
                {byType.map((r) => {
                  const share = revenue > 0 ? (r.total / revenue) * 100 : 0
                  return (
                    <div key={r.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="font-bold">{tx(r.label)}</span>
                        <span className="text-gold-200 font-bold">{money(r.total, cur)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
                          <div className="h-full bg-mint/70" style={{ width: `${share.toFixed(0)}%` }} />
                        </div>
                        <span className="text-[10.5px] text-slate-500 shrink-0">{r.count} {tx('فاتورة')} · {share.toFixed(0)}%</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
          <Card className="card-pad">
            <SectionTitle title={tx('طرق الدفع')} />
            {byPayment.length === 0 ? (
              <Empty text={tx('مفيش بيانات')} icon="card" />
            ) : (
              <div className="space-y-1.5">
                {byPayment.map(([m, v]) => {
                  const tot = byPayment.reduce((a, x) => a + x[1], 0) || 1
                  const share = (v / tot) * 100
                  return (
                    <div key={m} className="space-y-1">
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span>{tx(m === 'cash' ? 'نقدي' : m === 'card' ? 'بطاقة' : m === 'wallet' ? 'محفظة' : m === 'account' ? 'على الحساب' : m)}</span>
                        <span className="font-bold">{money(v, cur)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                        <div className="h-full bg-sky-400/70" style={{ width: `${share.toFixed(0)}%` }} />
                      </div>
                      <div className="text-[10.5px] text-slate-500 text-end">{share.toFixed(0)}% {tx('من التحصيل')}</div>
                    </div>
                  )
                })}
                {(() => {
                  const collected = byPayment.reduce((a, x) => a + x[1], 0)
                  return (
                    <div className="flex items-center justify-between text-[12.5px] pt-1.5 mt-1 border-t border-white/10">
                      <span className="text-slate-300 font-bold">{tx('إجمالي التحصيل')}</span>
                      <span className="font-black text-gold-200">{money(collected, cur)}</span>
                    </div>
                  )
                })()}
                <div className="text-[10.5px] text-slate-500">
                  {tx('التحصيل = المبيعات + التيبس')} · {tx('المبيعات')} {money(revenue, cur)} + {tx('تيبس')} {money(tipsTotal, cur)}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
