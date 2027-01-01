'use client'
import dynamic from 'next/dynamic'
import { Logo } from '@/components/Logo'
import { phrase } from '@/i18n/phrases'
import ScreenBoundary from '@/components/ScreenBoundary'

// 518: القشرة بترسم فورًا (لوجو + اسم)، والستور بيتحمّل بعدها
const LoginWithStore = dynamic(() => import('./LoginWithStore'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen grid place-items-center bg-ink-950">
      <div className="text-center">
        <Logo />
        <p className="mt-3 text-[13px] text-slate-400">{phrase('ar', 'جاري التحميل…') || '...'}</p>
      </div>
    </div>
  )
})

export default function LoginPage() {
  // 365: /login بوابة الدخول — ممنوع تطلع شاشة بيضة. أي خطأ هنا يبان برسالة ومخرج.
  return (
    <ScreenBoundary label="مش قادرين نفتح شاشة الدخول">
      <LoginWithStore />
    </ScreenBoundary>
  )
}
