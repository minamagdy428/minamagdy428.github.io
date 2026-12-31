'use client'
import { useEffect, useState } from 'react'
import { enterDemo, isDemo } from '@/lib/demo-mode'
import { buildSeed } from '@/lib/seed'
import { kvSet } from '@/lib/db'
import { DEMO_DATA_KEY } from '@/lib/demo-mode'
import { Logo } from '@/components/Logo'

export default function DemoEntry() {
  const [msg, setMsg] = useState('بنجهز نسخة العرض…')

  useEffect(() => {
    ;(async () => {
      try {
        // enterDemo مرة واحدة بس: كل نداء بيحفظ «الجلسة الحالية» كأنها جلسة
        // حقيقية، فنداء تاني بعد ما حطينا جلسة العرض كان بيحفظ جلسة العرض نفسها
        // ويمسحها — فالنتيجة كانت رجوع لـ/login من غير أي جلسة.
        enterDemo()
        if (!isDemo()) throw new Error('demo-flag')
        const seed = buildSeed()
        await kvSet(DEMO_DATA_KEY, seed)
        const owner = seed.users.find((u) => u.isPlatformOwner) || seed.users[0]
        localStorage.setItem('mkp.session', owner.id)
        localStorage.setItem('mkp.business', seed.businesses[0].id)
        localStorage.setItem('mkp.branch', seed.branches[0].id)
        if (!localStorage.getItem('mkp.session')) throw new Error('demo-session')
        setMsg('جاري فتح النسخة التجريبية…')
        window.location.replace('/dashboard')
      } catch {
        setMsg('حصلت مشكلة في تجهيز النسخة — جرّب تحديث الصفحة.')
      }
    })()
  }, [])

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="text-center space-y-3">
        <Logo size={64} className="mx-auto" />
        <div className="text-[18px] font-black">Mina King POS — نسخة عرض</div>
        <div className="text-[12.5px] text-slate-400">{msg}</div>
        <div className="text-[11px] text-slate-500">بيانات تجريبية فقط · التعديلات مش بتتحفظ على حساب حقيقي</div>
      </div>
    </main>
  )
}
