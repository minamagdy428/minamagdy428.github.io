'use client'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card } from '@/components/ui'
import { Icon } from '@/components/icons'
import { PlatformIdentity } from '@/components/platform-identity'

/**
 * Platform identity page. Only the platform owner account may open it: any
 * business account gets a refusal, not just a hidden link.
 */
export default function PlatformIdentityPage() {
  const { tx } = useT()
  const { user } = useApp()

  if (!user?.isPlatformOwner) {
    return (
      <div className="max-w-md mx-auto mt-16 card card-pad text-center">
        <div className="text-[16px] font-black text-coral">{tx('مش مسموح بالدخول')}</div>
        <p className="text-[12.5px] text-slate-400 mt-2">{tx('هوية المنصة متاحة لمالك المنصة فقط.')}</p>
        <Link href="/dashboard" className="btn-dark mt-4 inline-flex">
          <Icon name="chevron" size={14} /> {tx('رجوع للوحة التحكم')}
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-3 max-w-[1100px]">
      <div className="flex items-center gap-2">
        <Link href="/admin" className="chip">
          <Icon name="chevron" size={14} /> {tx('لوحة المنصة')}
        </Link>
        <div className="font-black text-[16px]">{tx('هوية المنصة')}</div>
      </div>
      <PlatformIdentity />
    </div>
  )
}
