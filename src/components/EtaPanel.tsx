'use client'
import { useEffect, useState } from 'react'
import { useApp } from '@/state/store'
import { Badge, Card, Field, SectionTitle, useToast } from '@/components/ui'
import { useT } from '@/i18n/useT'
import { etaConfigured, etaDrain, etaQueue, etaSimLog, type EtaConfig } from '@/lib/eta'

type Mode = 'off' | 'sim' | 'preprod' | 'prod'

/**
 * 385 — الفاتورة الإلكترونية المصرية (ETA).
 * المحاكي بيشغّل المنطق كامل (إيصال، QR، سلسلة previousUUID، طابور) في بيئة وهمية
 * على الجهاز — **مفيش أي إرسال حقيقي للضرائب**، والبيع عمره ما بيقف.
 */
export default function EtaPanel() {
  const { tx } = useT()
  const { business, update } = useApp()
  const toast = useToast()
  const cfg = (business?.eta || null) as (EtaConfig & { simulator?: boolean }) | null
  const mode: Mode = !cfg ? 'off' : cfg.simulator ? 'sim' : cfg.env === 'prod' ? 'prod' : 'preprod'
  const [queued, setQueued] = useState(0)
  const [delayed, setDelayed] = useState(0)
  const [log, setLog] = useState<ReturnType<typeof etaSimLog>>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = () => {
    const q = etaQueue()
    setQueued(q.length)
    setDelayed(q.filter((x) => x.needsDelay).length)
    setLog(etaSimLog())
    try {
      setErr(localStorage.getItem('mkp-eta-last-error') || '')
    } catch {
      setErr('')
    }
  }
  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, business?.eta?.simulator])

  const setMode = (m: Mode) => {
    if (!business) return
    if (m === 'off') {
      update('businesses', business.id, { eta: undefined } as never)
      toast.push(tx('الفاتورة الإلكترونية اتشالت من الحساب'))
      refresh()
      return
    }
    const next: EtaConfig = {
      env: m === 'prod' ? 'prod' : 'preprod',
      clientId: cfg?.clientId || '',
      clientSecret: cfg?.clientSecret || '',
      posSerial: cfg?.posSerial || '',
      presharedKey: cfg?.presharedKey || '',
      activityCode: cfg?.activityCode || '',
      simulator: m === 'sim'
    }
    update('businesses', business.id, { eta: next } as never)
    toast.push(m === 'sim' ? tx('المحاكي شغال — مفيش إرسال حقيقي للضرائب') : tx('الوضع اتغيّر'))
    refresh()
  }

  const setField = (patch: Partial<EtaConfig>) => {
    if (!business || !cfg) return
    update('businesses', business.id, { eta: { ...cfg, ...patch } } as never)
  }

  const drain = async () => {
    setBusy(true)
    try {
      const r = await etaDrain(business?.eta)
      if (r.skipped) toast.push(tx('الربط مش متظبط — الإيصالات محفوظة على الجهاز'), 'err')
      else if (r.failed) toast.push(`${tx('فشل')} ${r.failed} · ${tx('نجح')} ${r.sent}`, 'err')
      else toast.push(`${tx('اتقبل')} ${r.sent} ${tx('إيصال')}`)
      if (r.sent && !r.failed) {
        try {
          localStorage.removeItem('mkp-eta-last-error')
        } catch {
          /* ignore */
        }
      }
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const connected = etaConfigured(cfg)
  const missingKeys = !cfg?.clientId || !cfg?.clientSecret || !cfg?.posSerial || !cfg?.presharedKey
  const last = log.slice(-1)[0]

  return (
    <div className="space-y-3">
      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('الفاتورة الإلكترونية ETA (مصر)')}
          hint={tx('الإيصال بيتحفظ على الجهاز الأول — الإرسال للضرائب بعد كده، والبيع عمره ما بيقف بسببه')}
          action={
            <Badge tone={mode === 'sim' ? 'gold' : connected ? 'mint' : 'coral'}>
              {mode === 'sim' ? tx('محاكاة') : connected ? tx('متربط') : tx('مش متربط')}
            </Badge>
          }
        />
        <div className="grid sm:grid-cols-2 gap-2">
          {([
            ['off', 'مش مفعّلة', 'مفيش إيصال إلكتروني خالص'],
            ['sim', 'محاكاة (بيئة وهمية)', 'كل المنطق شغال — مفيش أي إرسال حقيقي للضرائب'],
            ['preprod', 'اختبار حقيقي (preprod)', 'بيتبعت لبيئة اختبار المصلحة بمفاتيحك'],
            ['prod', 'الإنتاج (prod)', 'بيتبعت للمصلحة فعليًا']
          ] as [Mode, string, string][]).map(([m, label, hint]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`text-start rounded-xl border p-2.5 transition ${
                mode === m ? 'border-mint/60 bg-mint/10' : 'border-white/10 bg-ink-800/40 hover:border-white/20'
              }`}
            >
              <div className="text-[12.5px] font-bold flex items-center gap-2">
                {tx(label)}
                {mode === m && <Badge tone="mint">{tx('مختار')}</Badge>}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">{tx(hint)}</div>
            </button>
          ))}
        </div>
        {mode === 'sim' && (
          <div className="rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-[12px] font-bold">
            {tx('محاكاة — مش بيتبعت للضرائب')}
            <div className="text-[11px] font-normal text-slate-400 mt-0.5">
              {tx('الفاتورة بتتبني بنفس شكل البوابة وبتتسجل في سجل المحاكي على الجهاز، عشان تشوف الإيصال والـQR والسلسلة قبل ما تطلع مفاتيح حقيقية.')}
            </div>
          </div>
        )}
      </Card>

      {(mode === 'preprod' || mode === 'prod') && (
        <Card className="card-pad space-y-3">
          <SectionTitle
            title={tx('مفاتيح البوابة')}
            hint={tx('من حسابك على بوابة المصلحة — بتتحفظ على الجهاز ومش بتظهر في أي مكان تاني')}
            action={<Badge tone={missingKeys ? 'coral' : 'mint'}>{missingKeys ? tx('ناقصة') : tx('كاملة')}</Badge>}
          />
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label={tx('Client ID')}>
              <input className="input" dir="ltr" value={cfg?.clientId || ''} onChange={(e) => setField({ clientId: e.target.value.trim() })} />
            </Field>
            <Field label={tx('Client Secret')}>
              <input className="input" dir="ltr" type="password" value={cfg?.clientSecret || ''} onChange={(e) => setField({ clientSecret: e.target.value.trim() })} />
            </Field>
            <Field label={tx('السيريال (POS Serial)')}>
              <input className="input" dir="ltr" value={cfg?.posSerial || ''} onChange={(e) => setField({ posSerial: e.target.value.trim() })} />
            </Field>
            <Field label={tx('المفتاح المشترك (Preshared)')}>
              <input className="input" dir="ltr" type="password" value={cfg?.presharedKey || ''} onChange={(e) => setField({ presharedKey: e.target.value.trim() })} />
            </Field>
            <Field label={tx('كود النشاط')} hint={tx('اختياري — بيظهر على الإيصال لو المصلحة طلبته')}>
              <input className="input" dir="ltr" value={cfg?.activityCode || ''} onChange={(e) => setField({ activityCode: e.target.value.trim() })} />
            </Field>
          </div>
        </Card>
      )}

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('حالة الإرسال والطابور')}
          hint={tx('الطابور على الجهاز — بيفضل محفوظ لو النت قطع أو البوابة وقعت')}
          action={
            <Badge tone={!queued ? 'mint' : 'gold'}>
              {!queued ? tx('الطابور فاضي') : `${queued} ${tx('مستني')}`}
            </Badge>
          }
        />
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-ink-800/50 py-2">
            <div className="text-[17px] font-black tabular-nums">{queued}</div>
            <div className="text-[10.5px] text-slate-500">{tx('في الطابور')}</div>
          </div>
          <div className="rounded-xl bg-ink-800/50 py-2">
            <div className="text-[17px] font-black tabular-nums">{log.length}</div>
            <div className="text-[10.5px] text-slate-500">{tx('سجل المحاكي')}</div>
          </div>
          <div className="rounded-xl bg-ink-800/50 py-2">
            <div className="text-[17px] font-black tabular-nums">{delayed}</div>
            <div className="text-[10.5px] text-slate-500">{tx('محتاج طلب تأخير')}</div>
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" disabled={busy || !connected || !queued} onClick={drain}>
            {busy ? tx('بيتبعت…') : tx('ابعت الطابور دلوقتي')}
          </button>
          <button type="button" className="btn" onClick={refresh}>
            {tx('حدّث')}
          </button>
        </div>
        {err && <div className="text-[11.5px] text-coral">{err}</div>}
        {last && (
          <div className="rounded-xl bg-ink-800/50 px-2.5 py-2 text-[11px] space-y-1">
            <div className="font-bold">{tx('آخر إيصال في سجل المحاكي')}</div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">#{last.receiptNumber}</span>
              <span className="tabular-nums">{last.total.toFixed(2)}</span>
              <Badge tone={last.accepted ? 'mint' : 'coral'}>{last.accepted ? tx('مقبول') : tx('مرفوض')}</Badge>
            </div>
            <div className="text-slate-500" dir="ltr">
              uuid: {last.uuid.slice(0, 12)}… · prev: {last.previousUUID ? last.previousUUID.slice(0, 12) + '…' : '(أول إيصال)'}
            </div>
          </div>
        )}
        {log.length > 1 && (
          <div className="space-y-1">
            <div className="text-[11px] text-slate-500">{tx('آخر 5 إيصالات في السلسلة')}</div>
            {log.slice(-5).reverse().map((x, i) => (
              <div key={x.uuid + i} className="flex items-center gap-2 text-[11.5px] px-2 py-1 rounded-lg bg-ink-800/40">
                <span className="font-bold">#{x.receiptNumber}</span>
                <span className="tabular-nums">{x.total.toFixed(2)}</span>
                <span className="flex-1 truncate text-slate-500" dir="ltr">
                  {x.uuid.slice(0, 10)}… ← {x.previousUUID ? x.previousUUID.slice(0, 10) + '…' : '—'}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11.5px] text-slate-500">
          {tx('مفيش إيصال بيتمسح: اللي عدّى 24 ساعة بيتعلّم «محتاج طلب تأخير» (البوابة بتقبل لحد 30 يوم)، وأي فشل بيتسجل ويتعاد لوحده — والبيعة بتتحفظ عادي في كل الحالات.')}
        </p>
      </Card>
    </div>
  )
}
