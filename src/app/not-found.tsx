import Link from 'next/link'
import { Logo } from '@/components/Logo'

/** 487: صفحة 404 بالعربي — كانت إنجليزي افتراضي Next في تطبيق عربي بالكامل */
export const metadata = { title: 'ملك الكاشير — الصفحة مش موجودة' }

export default function NotFound() {
  return (
    <main className="min-h-screen grid place-items-center bg-ink-950 p-6" dir="rtl">
      <div className="text-center max-w-[420px]">
        <Logo size={64} className="mx-auto" />
        <h1 className="mt-4 text-[22px] font-black text-slate-100">الصفحة مش موجودة</h1>
        <p className="mt-2 text-[13px] text-slate-400">
          اللينك اللي فتحته مش صح أو الصفحة اتنقلت. ارجع للرئيسية أو ادخل على الكاشير.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link href="/dashboard" className="btn-gold">الرئيسية</Link>
          <Link href="/pos" className="btn-soft">الكاشير</Link>
          <Link href="/login" className="btn-soft">تسجيل الدخول</Link>
        </div>
      </div>
    </main>
  )
}
