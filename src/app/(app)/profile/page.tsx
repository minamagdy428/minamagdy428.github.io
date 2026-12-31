'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Badge, Card, Field, Modal, PasswordInput, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { BUSINESS_TYPES, PERMISSIONS } from '@/lib/types'
import { fmtDate, money, uid } from '@/lib/utils'
import { LOCALES, localeMeta } from '@/i18n'
import { useT } from '@/i18n/useT'
import { hashPassword, verifyPassword } from '@/lib/passwords'
import { trialDaysLeftOf, trialDaysLabel, trialEndOf, trialExpired } from '@/lib/trial'

const ROLE_LABEL: Record<string, string> = {
  owner: 'صاحب البيزنس',
  manager: 'مدير',
  cashier: 'كاشير',
  waiter: 'ويتر',
  accountant: 'محاسب',
  storekeeper: 'أمين مخزن',
  marketing: 'مسؤول تسويق',
  supervisor: 'مشرف',
  staff: 'موظف'
}

const EXTRA_MODULE_LABELS: Record<string, string> = { qr: 'منيو QR' }

export default function ProfilePage() {
  const { user, business, branch, branches, data, update, insert, logout, can, setLocale } = useApp()
  const { t, locale , tx } = useT()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', phone: user?.phone || '', avatar: user?.avatar || '' })
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwErr, setPwErr] = useState('')
  // subscription shown to the business owner: plan, expiry and live modules.
  // renewal is done by the platform owner, so the card says who to talk to.
  const plan = data.platform.plans.find((p) => p.id === business?.plan)
  const planName = plan?.name || ''
  const planPrice = plan?.price || 0
  // 370: حالة الاشتراك من نفس المصدر اللي بيقفل البيع (trialEndsAt)
  const trialLeft = trialDaysLeftOf(business)
  const trialEnd = trialEndOf(business)
  const trialOver = trialExpired(business)
  const myRequests = (data.alerts || []).filter((a) => a.businessId === business?.id && a.title === 'طلب ترقية')
  const [upgrade, setUpgrade] = useState<{ plan: string; phone: string; note: string } | null>(null)
  const daysLeft = business?.subscriptionEnd
    ? Math.ceil((new Date(business.subscriptionEnd).getTime() - Date.now()) / 86400000)
    : null
  const subState: 'active' | 'soon' | 'expired' | 'none' = !plan
    ? 'none'
    : daysLeft === null
      ? 'active'
      : daysLeft <= 0
        ? 'expired'
        : daysLeft <= 7
          ? 'soon'
          : 'active'
  const modulesOn = (
    business?.modules?.length ? business.modules : BUSINESS_TYPES.find((t) => t.key === business?.type)?.modules || []
  ).map((m) => PERMISSIONS.find((p) => p.key === m)?.label || EXTRA_MODULE_LABELS[m] || m)

  if (!user) return null

  const roleLabel = user.isPlatformOwner ? 'مالك المنصة' : ROLE_LABEL[user.role] || user.role
  const preset = (data.rolePresets || []).find((p) => p.id === user.presetId)
  const myBusinesses = (data.businesses || []).filter((b) => user.businessIds.includes(b.id) || user.isPlatformOwner)
  const initials = (form.name || user.name).trim().slice(0, 2)
  const allowed = business?.enabledLocales?.length
    ? business.enabledLocales
    : data.platform?.availableLocales?.length
      ? data.platform.availableLocales
      : LOCALES.map((l) => l.code)
  const languageChoices = LOCALES.filter((l) => l.complete && allowed.includes(l.code))

  const saveInfo = () => {
    if (!form.name.trim()) return toast.push(tx('الاسم مطلوب'))
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return toast.push(tx('البريد مش صحيح'))
    update('users', user.id, { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), avatar: form.avatar })
    toast.push(tx('تم حفظ بياناتك'))
  }

  const pickAvatar = (file?: File | null) => {
    if (!file) return
    if (file.size > 900 * 1024) return toast.push(tx('الصورة كبيرة — اختار صورة أقل من 900 كيلو'))
    const reader = new FileReader()
    reader.onload = () => setForm((f) => ({ ...f, avatar: String(reader.result || '') }))
    reader.readAsDataURL(file)
  }

  const changePw = async () => {
    setPwErr('')
    if (!(await verifyPassword(pw.current, user.passwordHash || user.password))) return setPwErr('الباسورد الحالي مش صح')
    if (pw.next.length < 8) return setPwErr(tx('الباسورد الجديد 8 حروف على الأقل'))
    if (!/[A-Za-z؀-ۿ]/.test(pw.next) || !/[0-9]/.test(pw.next)) return setPwErr(tx('الباسورد لازم يحتوي حروف وأرقام'))
    if (['12345678', 'password', '11111111', 'kingpos1'].includes(pw.next.toLowerCase())) return setPwErr(tx('الباسورد ده سهل جدًا — اختار واحد تاني'))
    if (pw.next !== pw.confirm) return setPwErr('التأكيد مش مطابق للباسورد الجديد')
    if (pw.next === pw.current) return setPwErr('اختار باسورد جديد مختلف عن الحالي')
    update('users', user.id, { passwordHash: await hashPassword(pw.next), password: undefined as never })
    setPw({ current: '', next: '', confirm: '' })
    toast.push(tx('تم تغيير الباسورد'))
  }

  return (
    <div className="space-y-3 max-w-[1000px]">
      <div>
        <h1 className="text-[20px] font-black">{t('profile.title')}</h1>
        <p className="text-[12.5px] text-slate-400">{t('profile.sub')}</p>
      </div>

      <Card className="card-pad">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative w-20 h-20 rounded-2xl overflow-hidden bg-gold-400/15 text-gold-200 grid place-items-center text-[22px] font-black border border-gold-400/30"
            aria-label={tx('تغيير الصورة')}
          >
            {form.avatar ? <img src={form.avatar} alt="" className="w-full h-full object-cover" /> : initials}
            <span className="absolute bottom-0 inset-x-0 bg-black/55 text-white text-[10px] py-0.5">{tx('تغيير')}</span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickAvatar(e.target.files?.[0])} />
          <div className="min-w-0">
            <div className="text-[16px] font-black">{user.name}</div>
            <div className="text-[12px] text-slate-400" dir="ltr">{user.email}</div>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              <Badge tone={user.isPlatformOwner ? 'gold' : 'mint'}>{tx(roleLabel)}</Badge>
              {business && <Badge tone="sky">{business.name} · {business.accountNumber}</Badge>}
              {preset && <Badge tone="gold">{preset.name}</Badge>}
            </div>
          </div>
          <div className="flex-1" />
          <button className="btn-dark" onClick={logout}>
            <Icon name="logout" size={16} /> {t('common.logout')}
          </button>
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        {upgrade && (
          <Modal
            open
            onClose={() => setUpgrade(null)}
            title={tx('طلب ترقية الباقة')}
            footer={
              <>
                <button className="btn-dark" onClick={() => setUpgrade(null)}>{tx('إلغاء')}</button>
                <button
                  className="btn-gold"
                  onClick={() => {
                    const chosen = data.platform.plans.find((p) => p.id === upgrade.plan)
                    const payload = {
                      businessKey: business?.accountNumber || '',
                      businessName: business?.name || '',
                      planRequested: chosen ? tx(chosen.name) : upgrade.plan,
                      contactPhone: upgrade.phone,
                      note: upgrade.note
                    }
                    // 371: الطلب بيروح لجدول المنصة على السيرفر — والنسخة المحلية
                    // بتبقى علامة «معلّق» لو الرفع فشل
                    setUpgrade(null)
                    void import('@/lib/upgrade')
                      .then((m) => m.submitUpgradeRequest(payload))
                      .then((r) => {
                        if (r.ok) {
                          toast.push(tx('طلبك وصل — هنكلمك'))
                          return
                        }
                        insert('alerts', {
                          id: uid('alr'),
                          businessId: business?.id || '',
                          kind: 'system',
                          title: 'طلب ترقية',
                          body: `${payload.planRequested} · ${payload.contactPhone || '—'} · ${payload.businessKey}`,
                          at: new Date().toISOString(),
                          read: false,
                          refId: upgrade.plan
                        } as never)
                        // 371: بنوري سبب الفشل الحقيقي بدل رسالة عامة
                        toast.push(tx('معلّق — محتاج رفع للسيرفر') + (r.error ? ' · ' + r.error.slice(0, 120) : ''), 'err')
                      })
                      .catch((e) => toast.push(tx('معلّق — محتاج رفع للسيرفر') + ' · ' + String(e?.message || e).slice(0, 120), 'err'))
                  }}
                >
                  {tx('ابعت الطلب')}
                </button>
              </>
            }
          >
            <div className="space-y-2">
              <Field label={tx('الباقة المطلوبة')}>
                <select className="input" value={upgrade.plan} onChange={(e) => setUpgrade({ ...upgrade, plan: e.target.value })}>
                  {data.platform.plans.map((p) => (
                    <option key={p.id} value={p.id}>{tx(p.name)} — {p.price ? money(p.price, data.platform.currency || business?.currency || 'EGP') + ' / ' + tx('شهر') : tx('مجانًا')}</option>
                  ))}
                </select>
              </Field>
              <Field label={tx('رقم للتواصل')}>
                <input className="input" dir="ltr" value={upgrade.phone} onChange={(e) => setUpgrade({ ...upgrade, phone: e.target.value })} placeholder="01xxxxxxxxx" />
              </Field>
              <Field label={tx('ملاحظة (اختياري)')}>
                <input className="input" value={upgrade.note} onChange={(e) => setUpgrade({ ...upgrade, note: e.target.value })} />
              </Field>
              <p className="text-[11.5px] text-slate-500">
                {tx('الطلب بيتسجل لمالك المنصة مع رقم حسابك')} ({business?.accountNumber}) {tx('وهيتواصل معاك على الرقم اللي كتبته.')}
              </p>
            </div>
          </Modal>
        )}

        <SectionTitle title={tx('بياناتي')} hint={tx('التعديل هنا بيخص حسابك انت بس')} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={tx('الاسم')}>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label={tx('البريد الإلكتروني')}>
            <input className="input" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label={tx('رقم التليفون')}>
            <input className="input" dir="ltr" placeholder="01xxxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={tx('صورة الحساب')} hint={tx('صورة صغيرة أقل من 900 كيلو')}>
            <div className="flex gap-2">
              <button className="btn-dark flex-1" onClick={() => fileRef.current?.click()}>
                <Icon name="plus" size={15} /> {tx('اختار صورة')}
              </button>
              {form.avatar && (
                <button className="btn-ghost" onClick={() => setForm({ ...form, avatar: '' })}>
                  {tx('مسح')}
                </button>
              )}
            </div>
          </Field>
        </div>
        <div className="flex justify-end">
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-gold" onClick={saveInfo}>{tx('حفظ البيانات')}</button>
            <span className="text-[11px] text-slate-500">{tx('ده بيحفظ بياناتك بس — الباسورد ليه قسم لوحده تحت.')}</span>
          </div>
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('اشتراكك')}
          hint={tx('باقتك الحالية وتاريخ الانتهاء والموديولات المفعّلة — والتجديد بيتم مع مالك المنصة')}
          action={
            <Badge tone={subState === 'active' ? 'mint' : subState === 'soon' ? 'gold' : 'coral'}>
              {tx(subState === 'active' ? 'نشط' : subState === 'soon' ? 'قارب ينتهي' : subState === 'none' ? 'بدون باقة' : 'منتهي')}
            </Badge>
          }
        />
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <div className="text-[11px] text-slate-400">{tx('الباقة')}</div>
            <div className="text-[14px] font-extrabold">{planName ? tx(planName) : tx('بدون باقة')}</div>
            <div className="text-[11px] text-slate-500">
              {!plan
                ? tx('اختار باقتك مع مالك المنصة')
                : planPrice
                  ? `${money(planPrice, data.platform.currency || business.currency)} / ${tx('شهر')}`
                  : tx('مجانًا')}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <div className="text-[11px] text-slate-400">{tx('حالة التجربة / الاشتراك')}</div>
            <div className={`text-[14px] font-extrabold ${trialOver ? 'text-coral' : ''}`}>
              {trialOver ? tx('التجربة انتهت') : trialEnd ? `${tx('فاضل')} ${trialDaysLabel(trialLeft)}` : daysLeft === null ? '—' : `${daysLeft} ${daysLeft === 1 ? tx('يوم') : tx('أيام')}`}
            </div>
            <div className="text-[11px] text-slate-500">
              {trialEnd
                ? `${tx('التجربة تنتهي')} ${fmtDate(new Date(trialEnd).toISOString())}`
                : business.subscriptionEnd
                  ? fmtDate(business.subscriptionEnd)
                  : tx('مفيش تاريخ انتهاء')}
              {business.subscriptionStart ? ' · ' + tx('مفعّل من') + ' ' + fmtDate(business.subscriptionStart) : ''}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <div className="text-[11px] text-slate-400">{tx('الموديولات المفعّلة')}</div>
            <div className="text-[12.5px] font-bold">{modulesOn.length} {modulesOn.length === 1 ? tx('موديول') : tx('موديولات')}</div>
            <div className="text-[11px] text-slate-500 truncate">{modulesOn.map((m) => tx(m)).join(' · ')}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn-gold"
            onClick={() => setUpgrade({ plan: business.plan || 'pl_growth', phone: business.phone || user?.phone || '', note: '' })}
          >
            <Icon name="refresh" size={15} /> {tx('جدّد الاشتراك')}
          </button>
          {data.platform.contactPhone ? (
            <span className="text-[12px] text-slate-400" dir="ltr">{data.platform.contactPhone}</span>
          ) : (
            <span className="text-[12px] text-slate-400">{tx('كلّم مالك المنصة على رقمه وجدّد معاه')}</span>
          )}
          <span className="text-[11.5px] text-slate-500">{tx('الأسعار والمدد بيحددها مالك المنصة.')}</span>
          {myRequests.length > 0 && (
            <span className="badge bg-mint/15 text-mint">
              {tx('طلبك وصل — هنكلمك')} ({myRequests.length})
            </span>
          )}
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle title={tx('الدور والصلاحيات')} hint={tx('الدور والصلاحيات بيحددها صاحب النشاط أو مالك المنصة')} />
        <div className="grid sm:grid-cols-2 gap-3 text-[13px]">
          <div className="rounded-xl border border-white/10 p-3">
            <div className="text-[11px] text-slate-500 mb-1">{tx('الدور')}</div>
            <div className="font-bold">{tx(roleLabel)}</div>
          </div>
          <div className="rounded-xl border border-white/10 p-3">
            <div className="text-[11px] text-slate-500 mb-1">{tx('الأنشطة')}</div>
            <div className="font-bold">{user.isPlatformOwner ? tx('كل الأنشطة (مالك المنصة)') : myBusinesses.map((b) => b.name).join('، ') || '—'}</div>
          </div>
          <div className="rounded-xl border border-white/10 p-3">
            <div className="text-[11px] text-slate-500 mb-1">{tx('الفرع الحالي')}</div>
            <div className="font-bold">{branch?.name || '—'}</div>
            {branches.length > 1 && <div className="text-[11px] text-slate-500 mt-1">{branches.length} {tx('فروع متاحة')}</div>}
          </div>
          <div className={`rounded-xl border p-3 ${user.isPlatformOwner ? 'border-gold-400/40 bg-gold-400/10' : 'border-white/10'}`}>
            <div className="text-[11px] text-slate-500 mb-1">{tx('الدور والصلاحيات')}</div>
            {user.isPlatformOwner ? (
              <>
                <div className="font-bold text-gold-200">{tx('أدمن — مالك المنصة')}</div>
                <div className="text-[11px] text-slate-400 mt-1">{tx('فوق كل الصلاحيات: كل الحسابات وكل فروعها تحت إيدك، ومفيش حاجة مقفولة عنك.')}</div>
                <Link href="/admin" className="inline-block mt-2 text-[11.5px] text-gold-300 hover:text-gold-200">{tx('لوحة المنصة')} →</Link>
              </>
            ) : (
              <>
                <div className="font-bold">{(user.permissions.length) + ' ' + tx('صلاحية')}</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {['pos', 'reports', 'staff', 'settings'].map((p) => `${can(p as never) ? '✓' : '✕'} ${p}`).join('  ')}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{tx('صاحب النشاط هو اللي بيوزّع الصلاحيات على الفريق')}</div>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/settings" className="btn-dark"><Icon name="gear" size={15} /> {tx('إعدادات النشاط والمظهر')}</Link>
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle title={t('profile.language')} hint={t('profile.languageHint')} />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {languageChoices.map((l) => {
            const active = (user.locale || 'ar') === l.code
            return (
              <button
                key={l.code}
                onClick={() => {
                  setLocale(l.code)
                  toast.push(`${l.label} ✓`)
                }}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-[13px] ${
                  active ? 'border-gold-400/60 bg-gold-400/15 text-gold-200 font-bold' : 'border-white/10 bg-ink-800/60 text-slate-300'
                }`}
              >
                <span>{locale === 'ar' ? l.arName : l.label}</span>
                <span className="text-[10px] text-slate-500">{l.dir === 'rtl' ? tx('يمين ← شمال') : tx('شمال ← يمين')}</span>
              </button>
            )
          })}
        </div>
        <p className="text-[11.5px] text-slate-500">
          {tx(localeMeta(user.locale || 'ar').dir === 'rtl' ? 'الاتجاه الحالي: من اليمين للشمال (RTL)' : 'الاتجاه الحالي: من الشمال لليمين (LTR)')}
        </p>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle title={tx('تغيير الباسورد')} hint={tx('محتاج الباسورد الحالي قبل التغيير')} />
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label={tx('الباسورد الحالي')}>
            <PasswordInput autoComplete="current-password" value={pw.current} onChange={(v) => setPw({ ...pw, current: v })} />
          </Field>
          <Field label={tx('الباسورد الجديد')}>
            <PasswordInput autoComplete="new-password" value={pw.next} onChange={(v) => setPw({ ...pw, next: v })} />
          </Field>
          <Field label={tx('تأكيد الباسورد')}>
            <PasswordInput autoComplete="new-password" value={pw.confirm} onChange={(v) => setPw({ ...pw, confirm: v })} />
          </Field>
        </div>
        {pwErr && <div className="text-[12.5px] text-coral font-bold">{pwErr}</div>}
        <div className="flex justify-end">
          <button className="btn-gold" onClick={changePw}>{tx('تغيير الباسورد')}</button>
        </div>
      </Card>

      <p className="text-[11.5px] text-slate-500">
        {tx('نوع النشاط:')} {tx(BUSINESS_TYPES.find((t) => t.key === business?.type)?.label || '—')} · رقم الحساب {business?.accountNumber}
      </p>
    </div>
  )
}
