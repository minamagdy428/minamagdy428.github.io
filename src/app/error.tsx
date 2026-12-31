'use client'
import { useEffect } from 'react'
import { useT } from '@/i18n/useT'

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { tx } = useT()
  useEffect(() => {
    console.error('Mina King POS crashed:', error)
  }, [error])

  return (
    <div className="min-h-screen grid place-items-center p-6" dir="rtl">
      <div className="card card-pad max-w-md text-center space-y-3">
        <div className="text-[17px] font-black text-coral">{tx('حصل خطأ غير متوقع في الشاشة دي')}</div>
        <p className="text-[12.5px] text-slate-400">
          {tx('جرّب تحديث الصفحة الأول. لو المشكلة مستمرة، اضغط «إصلاح البيانات» — بيحدّث بيانات النسخة المحفوظة على جهازك من غير ما يمسح حساباتك.')}
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          <button className="btn-gold" onClick={() => reset()}>
            {tx('تحديث الشاشة')}
          </button>
          <button
            className="btn-dark"
            onClick={() => {
              try {
                indexedDB.deleteDatabase('kingpos')
                localStorage.removeItem('kingpos:mkp.data.v1')
              } catch {}
              window.location.href = '/login'
            }}
          >
            {tx('إصلاح البيانات')}
          </button>
        </div>
        <div className="text-[11px] text-slate-600 break-all" dir="ltr">{error.message}</div>
      </div>
    </div>
  )
}
