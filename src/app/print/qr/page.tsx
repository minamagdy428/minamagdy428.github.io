'use client'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { AppProvider, useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Icon } from '@/components/icons'

// 523: الصفحة دي بتحمّل الستور بنفسها (مش في الـlayout الجذري)
export default function PrintQrPage() {
  return (
    <AppProvider>
      <PrintQrPageInner />
    </AppProvider>
  )
}

function PrintQrPageInner() {
  const { tx } = useT()
  const { business, data, branch: currentBranch, ready } = useApp()
  const [rows, setRows] = useState<{ name: string; img: string }[]>([])
  const [origin, setOrigin] = useState('')
  const [today, setToday] = useState('')
  const [mounted, setMounted] = useState(false)
  const [branchId, setBranchId] = useState('')

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin)
      setToday(new Date().toLocaleDateString('en-GB'))
      const sp = new URLSearchParams(window.location.search)
      const b = sp.get('branch') || ''
      if (b) setBranchId(b)
      setMounted(true)
    }
  }, [])

  const branch = data.branches.find((b) => b.id === branchId) || currentBranch

  useEffect(() => {
    if (!business || !origin) return
    const tables = data.tables.filter((t) => t.businessId === business.id && (!branch || t.branchId === branch.id))
    Promise.all(
      tables.map(async (t) => {
        const url = `${origin}/menu?b=${business.accountNumber}&table=${t.id}${branch ? `&branch=${branch.id}` : ''}`
        const img = await QRCode.toDataURL(url, { width: 420, margin: 1 })
        return { name: t.name, img }
      })
    ).then(setRows)
  }, [business, data.tables, origin, branch])

  if (!mounted || !ready) {
    return <div className="min-h-screen bg-white text-black grid place-items-center text-[13px]">{tx('جاري التحضير…')}</div>
  }

  return (
    <div className="min-h-screen bg-white text-black p-6">
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm } .no-print{display:none} }`}</style>
      <div className="no-print flex items-center justify-between mb-4">
        <div className="text-[15px] font-extrabold">{tx('أكواد الطاولات')}</div>
        <div className="flex gap-2">
          <button className="btn-dark" onClick={() => window.print()}>
            <Icon name="printer" size={15} /> {tx('طباعة')}
          </button>
          <button className="btn-ghost" onClick={() => window.close()}>{tx('إغلاق')}</button>
        </div>
      </div>
      <div className="text-center mb-4">
        <div className="text-[22px] font-extrabold">{business?.name || ''}</div>
        <div className="text-[12px]">{tx('امسح الكود تشوف المنيو وتطلب')}</div>
        {branch ? <div className="text-[12px]">{branch.name}</div> : null}
        {today ? <div className="text-[11px]">{today}</div> : null}
      </div>
      <div className="grid grid-cols-3 gap-4">
        {rows.map((r) => (
          <div key={r.name} className="text-center" style={{ breakInside: 'avoid' }}>
            <img src={r.img} alt={r.name} className="w-full" />
            <div className="font-extrabold text-[13px] mt-1">{r.name}</div>
          </div>
        ))}
      </div>
      {rows.length === 0 && <div className="text-center text-slate-500 py-10">{tx('جاري التحضير…')}</div>}
    </div>
  )
}
