'use client'
import Link from 'next/link'
import { Icon } from '@/components/icons'
import { useT } from '@/i18n/useT'

/** 530: شاشة صلاحية واضحة بدل صفحة فاضية — الكاشير كان بيفتح الشاشة ويلاقي فراغ */
export function NoAccess({ what }: { what?: string }) {
  const { tx } = useT()
  return (
    <div className="max-w-[560px] mx-auto mt-6 card card-pad text-center" dir="rtl">
      <div className="mx-auto w-12 h-12 rounded-full grid place-items-center bg-coral/15 text-coral">
        <Icon name="lock" size={22} />
      </div>
      <h1 className="mt-3 text-[18px] font-black">{tx('مش عندك صلاحية توصل للشاشة دي')}</h1>
      <p className="mt-2 text-[12.5px] text-slate-400">
        {what ? `${tx(what)} ` : ''}
        {tx('الصلاحية دي بتتظبط من الإعدادات ← الموظفين. كلّم المدير لو محتاجها.')}
      </p>
      <div className="mt-4 flex items-center justify-center gap-2">
        <Link href="/pos" className="btn-gold">
          {tx('رجوع للكاشير')}
        </Link>
        <Link href="/dashboard" className="btn-soft">
          {tx('الرئيسية')}
        </Link>
      </div>
    </div>
  )
}
