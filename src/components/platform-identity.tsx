'use client'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Card, Field, SectionTitle } from '@/components/ui'
import { Icon } from '@/components/icons'
import { Logo } from '@/components/Logo'

/** Platform identity (King POS itself) — the platform owner's own branding. */
export function PlatformIdentity() {
  const { tx } = useT()
  const { data, updatePlatform } = useApp()

  return (
<div className="grid lg:grid-cols-2 gap-3">
          <Card className="card-pad space-y-3">
            <SectionTitle title={tx('هوية المنصة (King POS)')} hint={tx('بتظهر في كل حساب جديد لحد ما صاحب البيزنس يحط هويته')} />
            <Field label={tx('اسم المنصة')}>
              <input
                className="input"
                value={data.platform?.brandName || ''}
                placeholder="Mina King POS"
                onChange={(e) => updatePlatform({ brandName: e.target.value })}
              />
            </Field>
            <Field label={tx('لوجو المنصة')}>
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl overflow-hidden border border-white/10 bg-ink-800 grid place-items-center">
                  {data.platform?.brandLogo ? (
                    <img src={data.platform.brandLogo} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Icon name="store" size={20} className="text-slate-500" />
                  )}
                </div>
                <label className="btn-dark cursor-pointer">
                  <Icon name="file" size={15} /> {tx('ارفع لوجو')}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      const r = new FileReader()
                      r.onload = () => updatePlatform({ brandLogo: String(r.result) })
                      r.readAsDataURL(f)
                    }}
                  />
                </label>
                {data.platform?.brandLogo && (
                  <button className="text-[11.5px] text-coral" onClick={() => updatePlatform({ brandLogo: undefined })}>
                    {tx('مسح')}
                  </button>
                )}
              </div>
            </Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={tx('لون الهوية')}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    className="w-10 h-10 rounded-lg bg-transparent"
                    value={data.platform?.brandAccent || 'blue'}
                    onChange={(e) => updatePlatform({ brandAccent: e.target.value })}
                  />
                  <input
                    className="input flex-1"
                    dir="ltr"
                    value={data.platform?.brandAccent || ''}
                    placeholder="blue أو #2563eb"
                    onChange={(e) => updatePlatform({ brandAccent: e.target.value })}
                  />
                </div>
              </Field>
              <Field label={tx('المظهر الافتراضي')}>
                <select
                  className="input"
                  value={data.platform?.brandMode || 'light'}
                  onChange={(e) => updatePlatform({ brandMode: e.target.value as 'dark' | 'light' })}
                >
                  <option value="dark">{tx('غامق')}</option>
                  <option value="light">{tx('فاتح')}</option>
                </select>
              </Field>
            </div>
            <p className="text-[11.5px] text-slate-500">
              {tx('أي بيزنس جديد بياخد اللوجو ده تلقائي. أول ما صاحب البيزنس يرفع لوجو خاص بيه، هويته تغلب هوية المنصة.')}
            </p>
          </Card>
          <Card className="card-pad space-y-2">
            <SectionTitle title={tx('شكل الهوية')} hint={tx('معاينة سريعة')} />
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-4 flex items-center gap-3">
              <Logo size={44} />
              <div>
                <div className="font-extrabold text-[15px]">{data.platform?.brandName || 'Mina King POS'}</div>
                <div className="text-[11.5px] text-slate-500">{tx('هوية المنصة')}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <span className="px-3 py-1.5 rounded-lg text-[12px] font-bold text-black" style={{ background: data.platform?.brandAccent || '#f59e0b' }}>
                {tx('زرار بلون الهوية')}
              </span>
            </div>
          </Card>
        </div>
  )
}
