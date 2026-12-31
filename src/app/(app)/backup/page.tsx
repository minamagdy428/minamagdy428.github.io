'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { Badge, Card, Field, Modal, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { fmtDate } from '@/lib/utils'
import { useT } from '@/i18n/useT'
import {
  backupCounts,
  clearUndoSnapshot,
  csvEntities,
  downloadBackup,
  downloadCsv,
  getUndoSnapshot,
  parseBackup,
  planRestore,
  saveUndoSnapshot,
  scopeToBusiness,
  totalRecords,
  type BackupMeta,
  type CsvEntity,
  type RestoreMode,
  type RestoreTarget,
  type UndoSnapshot
} from '@/lib/export'
import { getBackups, downloadLatestBackup, type Snapshot } from '@/lib/backup'

const TABLE_LABELS: Record<string, string> = {
  users: 'الموظفين',
  businesses: 'الأنشطة',
  branches: 'الفروع',
  categories: 'تصنيفات الأصناف',
  products: 'الأصناف',
  modifierGroups: 'الإضافات',
  combos: 'العروض المجمعة',
  customers: 'العملاء',
  suppliers: 'الموردين',
  expenses: 'المصروفات',
  sales: 'الفواتير',
  shifts: 'الورديات',
  stockMoves: 'حركات المخزون',
  purchaseOrders: 'أوامر الشراء',
  tables: 'الطاولات',
  tableSections: 'أقسام الطاولات',
  brands: 'البراندات',
  reservations: 'الحجوزات',
  waitlist: 'قائمة الانتظار',
  appointments: 'المواعيد',
  plans: 'باقات الاشتراك',
  members: 'أعضاء الاشتراك',
  checkIns: 'دخول الأعضاء',
  devices: 'الأجهزة',
  sessions: 'الجلسات بالوقت',
  coupons: 'الكوبونات',
  alerts: 'تنبيهات',
  rolePresets: 'صلاحيات جاهزة',
  priceLists: 'قوائم الأسعار',
  wholesaleOrders: 'طلبات الجملة',
  workShifts: 'جداول الورديات',
  attendance: 'الحضور',
  advances: 'السلف',
  payroll: 'المرتبات',
  stockItems: 'المواد',
  stockCategories: 'تصنيفات المواد',
  recipes: 'المكونات'
}

const REPLACE_WORD = 'استبدال'

export default function BackupPage() {
  const { tx } = useT()
  const { business, data, user, persistMany } = useApp()
  const toast = useToast()

  const entities: CsvEntity[] = useMemo(() => (business ? csvEntities(data, business.id) : []), [data, business])
  const [snaps, setSnaps] = useState<Snapshot[]>([])
  const [undo, setUndo] = useState<UndoSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [undoNote, setUndoNote] = useState<{ ok: boolean; text: string } | null>(null)

  const [fileName, setFileName] = useState('')
  const [file, setFile] = useState<{ meta: BackupMeta; data: any; legacy: boolean } | null>(null)
  const [fileError, setFileError] = useState('')
  const [mode, setMode] = useState<RestoreMode>('merge')
  const [target, setTarget] = useState<RestoreTarget>('current')
  const [word, setWord] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    getBackups().then(setSnaps)
    getUndoSnapshot().then(setUndo)
  }, [])

  if (!business) return null

  const plan = file
    ? planRestore(data, file.data, mode, {
        keepUserId: user?.id,
        target,
        currentBusinessId: business.id,
        fileBusinessId: file.meta.businessId
      })
    : null
  const fileCounts = file ? backupCounts(scopeToBusiness(file.data, file.meta.businessId)) : {}
  const fileRecords = totalRecords(fileCounts)
  const otherAccount = !!(file && file.meta.businessId && file.meta.businessId !== business.id)
  const canRestore = !!file && (mode === 'merge' || word.trim() === REPLACE_WORD)

  const pickFile = async (f: File | undefined) => {
    setFile(null)
    setFileError('')
    setWord('')
    if (!f) return
    setFileName(f.name)
    const text = await f.text()
    const parsed = parseBackup(text)
    if (parsed.ok === false) {
      setFileError(parsed.error)
      return
    }
    setFile({ meta: parsed.meta, data: parsed.data, legacy: parsed.legacy })
  }

  const runRestore = async () => {
    if (!file || !plan) return
    setBusy(true)
    try {
      await saveUndoSnapshot(data, mode, business.id)
      persistMany(plan.next)
      setUndo(await getUndoSnapshot())
      const where = plan.adopted ? tx('على حسابك') : tx('على حساب الملف')
      toast.push((mode === 'merge' ? tx('تم دمج النسخة ✓') : tx('تم استرجاع النسخة ✓')) + ' ' + where)
      setConfirmOpen(false)
      setFile(null)
      setFileName('')
      setWord('')
    } catch {
      toast.push(tx('الاسترجاع فشل — البيانات زي ما هي'), 'err')
    } finally {
      setBusy(false)
    }
  }

  const undoRestore = async () => {
    if (!undo) return
    setBusy(true)
    setUndoNote(null)
    try {
      const parsed = JSON.parse(undo.json)
      if (!parsed || !Array.isArray(parsed.businesses)) throw new Error('bad snapshot')
      persistMany(parsed)
      await clearUndoSnapshot()
      setUndo(null)
      setUndoNote({ ok: true, text: tx('رجعت البيانات اللي كانت قبل الاسترجاع ✓') })
      toast.push(tx('رجعت البيانات اللي كانت قبل الاسترجاع ✓'))
    } catch {
      setUndoNote({ ok: false, text: tx('مش قادر أرجع النسخة السابقة — البيانات زي ما هي') })
      toast.push(tx('مش قادر أرجع النسخة السابقة'), 'err')
    } finally {
      setBusy(false)
    }
  }

  const downloadAll = async () => {
    for (const e of entities) {
      downloadCsv(e, business, tx)
      await new Promise((r) => setTimeout(r, 350))
    }
    toast.push(tx('تم تحميل ملفات CSV ✓'))
  }

  return (
    <div className="space-y-3 max-w-[1100px]">
      <div>
        <h1 className="text-[20px] font-black">{tx('النسخ الاحتياطي والتصدير')}</h1>
        <p className="text-[12.5px] text-slate-400">
          {business.name} · {tx('رقم الحساب')} {business.accountNumber} · {tx('البيانات محفوظة على الجهاز، والنسخة دي بتطلعلك ملف تقدر تحتفظ بيه')}
        </p>
      </div>

      {undo && (!undo.businessId || undo.businessId === business.id) && (
        <Card className="card-pad">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="refresh" size={16} className="text-gold-300" />
            <div className="text-[12.5px]">
              <span className="font-bold">{tx('آخر استرجاع كان في')} </span>
              <span className="text-slate-300" dir="ltr">
                {new Date(undo.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
              </span>
              <span className="text-slate-400"> — {tx('تحب ترجع البيانات اللي كانت قبله؟')}</span>
            </div>
            <button className="btn-dark ms-auto" disabled={busy} onClick={undoRestore}>
              <Icon name="refresh" size={15} /> {busy ? tx('بيرجع…') : tx('تراجع عن الاسترجاع')}
            </button>
          </div>
        </Card>
      )}

      {undoNote && (
        <div className={`rounded-xl border p-2.5 text-[12px] ${undoNote.ok ? 'border-mint/40 bg-mint/10 text-mint' : 'border-coral/40 bg-coral/10 text-coral'}`}>
          {undoNote.text}
        </div>
      )}

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('تصدير CSV')}
          hint={tx('ملف لكل نوع بيانات — بيفتح على إكسل وجوجل شيت، وبالعربي')}
          action={
            <button className="btn-dark" onClick={downloadAll}>
              <Icon name="download" size={15} /> {tx('تحميل الكل')}
            </button>
          }
        />
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {entities.map((e) => (
            <div key={e.key} className="rounded-xl border border-white/10 bg-ink-850/60 p-2.5 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-bold truncate">{tx(e.label)}</div>
                <div className="text-[11px] text-slate-400">
                  {e.rows.length ? e.rows.length + ' ' + tx('سجل') : tx('مفيش بيانات')}
                </div>
              </div>
              <button
                className="btn-soft py-1 px-2 text-[11px] shrink-0"
                disabled={!e.rows.length}
                onClick={() => {
                  downloadCsv(e, business, tx)
                  toast.push(tx('تم تحميل') + ' ' + tx(e.label) + ' ✓')
                }}
              >
                <Icon name="download" size={14} /> CSV
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle title={tx('نسخة كاملة')} hint={tx('ملف واحد فيه كل حاجة — الأصناف والفواتير والعملاء والإعدادات')} />
        <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-gold"
              onClick={() => {
                const meta = downloadBackup(data, business)
                toast.push(tx('تم تحميل النسخة الكاملة') + ' (' + totalRecords(meta.counts) + ' ' + tx('سجل') + ') ✓')
              }}
            >
              <Icon name="download" size={16} /> {tx('تحميل نسخة كاملة (JSON)')}
            </button>
            <span className="text-[11.5px] text-slate-400">
              {totalRecords(backupCounts(data))} {tx('سجل في الجهاز دلوقتي')}
            </span>
          </div>
          <p className="text-[11.5px] text-slate-400">
            {tx('الملف بيشيل رقم الحساب وتاريخ التصدير وعدد السجلات، فلما ترجّعه النظام بيعرضلك محتواه قبل أي حاجة.')}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-2">
          <div className="text-[12.5px] font-bold">{tx('النسخ التلقائية')}</div>
          <p className="text-[11.5px] text-slate-400">
            {snaps.length
              ? tx('آخر نسخة:') +
                ' ' +
                fmtDate(snaps[0].date) +
                ' · ' +
                new Date(snaps[0].at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) +
                ' — ' +
                tx('بيتحفظ نسخة كل يوم تلقائيًا (آخر') +
                ' ' +
                snaps.length +
                ' ' +
                tx('أيام).')
              : tx('لسه مفيش نسخة تلقائية — بتتحفظ أول ما تفتح النظام في يوم جديد.')}
          </p>
          <button
            className="btn-dark"
            onClick={async () => {
              const ok = await downloadLatestBackup()
              toast.push(ok ? tx('تم تحميل آخر نسخة') : tx('مفيش نسخة لسه'), ok ? 'ok' : 'err')
            }}
          >
            <Icon name="download" size={15} /> {tx('تحميل آخر نسخة تلقائية')}
          </button>
        </div>
      </Card>

      <Card className="card-pad space-y-3">
        <SectionTitle
          title={tx('استرجاع من ملف')}
          hint={tx('مش بنمسح أي حاجة قبل ما تشوف محتوى الملف وتأكد بنفسك')}
          action={<Badge tone="gold">{tx('آمن')}</Badge>}
        />
        <label className="btn-soft cursor-pointer w-fit">
          <Icon name="file" size={15} /> {tx('اختار ملف النسخة (JSON)')}
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
        </label>
        {fileName && <div className="text-[11.5px] text-slate-400" dir="ltr">{fileName}</div>}

        {fileError && (
          <div className="rounded-xl border border-coral/40 bg-coral/10 p-3 text-[12px] text-coral">{tx(fileError)}</div>
        )}

        {file && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-ink-850/60 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <Icon name="check" size={15} className="text-mint" />
                <span className="font-bold">{file.meta.businessName || tx('نشاط من غير اسم')}</span>
                {file.meta.accountNumber && (
                  <span className="text-slate-400" dir="ltr">
                    {file.meta.accountNumber}
                  </span>
                )}
                {file.legacy && <Badge tone="gold">{tx('نسخة قديمة')}</Badge>}
              </div>
              <div className="text-[11.5px] text-slate-400">
                {tx('اتصدّرت في:')} {file.meta.exportedAt ? new Date(file.meta.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : tx('تاريخ غير معروف')}
                {' · '}
                {fileRecords} {tx('سجل')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                {Object.entries(fileCounts)
                  .filter(([, n]) => n > 0)
                  .map(([k, n]) => (
                    <div key={k} className="rounded-lg border border-white/10 bg-ink-900/60 px-2 py-1">
                      <div className="text-[10.5px] text-slate-400">{tx(TABLE_LABELS[k] || k)}</div>
                      <div className="text-[12.5px] font-extrabold text-gold-200">{n}</div>
                    </div>
                  ))}
              </div>
            </div>

            {otherAccount && (
              <div className="rounded-xl border border-gold-400/40 bg-gold-400/10 p-3 space-y-2">
                <div className="text-[12.5px] font-bold text-gold-200">{tx('الملف ده من حساب تاني')}</div>
                <p className="text-[11.5px] text-gold-200/90">
                  {tx('الملف متصدّر من حساب')} <b dir="ltr">{file.meta.accountNumber || file.meta.businessId}</b>
                  {' — '}
                  {tx('وانت داخل بحساب')} <b dir="ltr">{business.accountNumber}</b>.
                </p>
                <label className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer ${target === 'current' ? 'border-gold-400/60 bg-ink-900/40' : 'border-white/10'}`}>
                  <input type="radio" name="restore-target" className="mt-1" checked={target === 'current'} onChange={() => setTarget('current')} />
                  <div>
                    <div className="text-[12.5px] font-bold">{tx('رحّل البيانات لحسابي الحالي')}</div>
                    <div className="text-[11.5px] text-slate-400">
                      {tx('البيانات والأصناف والفواتير هتبقى على حساب')} <b dir="ltr">{business.accountNumber}</b> — {tx('ده اللي بيحصل لما ترجّع نسختك على جهاز أو حساب جديد.')}
                    </div>
                  </div>
                </label>
                <label className={`flex items-start gap-2 rounded-lg border p-2 cursor-pointer ${target === 'file' ? 'border-gold-400/60 bg-ink-900/40' : 'border-white/10'}`}>
                  <input type="radio" name="restore-target" className="mt-1" checked={target === 'file'} onChange={() => setTarget('file')} />
                  <div>
                    <div className="text-[12.5px] font-bold">{tx('سيبها على حساب الملف')}</div>
                    <div className="text-[11.5px] text-slate-400">
                      {tx('البيانات هتفضل مرتبطة بحساب')} <b dir="ltr">{file.meta.accountNumber || file.meta.businessId}</b> — {tx('وحسابك الحالي مش هيتغير.')}
                    </div>
                  </div>
                </label>
              </div>
            )}

            <div className="space-y-2">
              {(['merge', 'replace'] as RestoreMode[]).map((m) => (
                <label
                  key={m}
                  className={`flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer ${
                    mode === m ? 'border-gold-400/50 bg-gold-400/10' : 'border-white/10 bg-ink-850/60'
                  }`}
                >
                  <input type="radio" name="restore-mode" className="mt-1" checked={mode === m} onChange={() => setMode(m)} />
                  <div>
                    <div className="text-[12.5px] font-bold">
                      {m === 'merge' ? tx('دمج مع البيانات الحالية') : tx('استبدال البيانات الحالية')}
                    </div>
                    <div className="text-[11.5px] text-slate-400">
                      {m === 'merge'
                        ? tx('كل اللي على الجهاز بيفضل مكانه، وسجلات الملف بتتضاف، وأي سجل موجود في الاتنين بيتحدث من الملف.')
                        : tx('البيانات الحالية بتتشال ويحل محلها محتوى الملف — حسابك اللي داخل بيه بيفضل موجود عشان متتقفلش بره النظام.')}
                    </div>
                  </div>
                </label>
              ))}
            </div>

            {plan && (
              <div className="rounded-xl border border-white/10 bg-ink-900/60 p-2.5 text-[11.5px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                {mode === 'merge' ? (
                  <>
                    <span>
                      {tx('هيتضاف:')} <b className="text-mint">{plan.added}</b>
                    </span>
                    <span>
                      {tx('هيتحدث:')} <b className="text-gold-200">{plan.updated}</b>
                    </span>
                    <span>
                      {tx('هيفضل زي ما هو:')} <b>{plan.kept}</b>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {tx('هيتضاف:')} <b className="text-mint">{plan.added}</b>
                    </span>
                    <span>
                      {tx('هيتشال:')} <b className="text-coral">{plan.removed}</b>
                    </span>
                  </>
                )}
              </div>
            )}

            {mode === 'replace' && (
              <div className="rounded-xl border border-coral/40 bg-coral/10 p-3 space-y-2">
                <div className="text-[12px] text-coral font-bold">{tx('الاستبدال بيمسح البيانات الحالية')}</div>
                <p className="text-[11.5px] text-coral/90">
                  {tx('لو مش متأكد، اختار «دمج» أو نزّل نسخة كاملة من البيانات الحالية الأول.')}{' '}
                  {tx('عشان نكمل، اكتب كلمة')} <b>{REPLACE_WORD}</b> {tx('تحت.')}
                </p>
                <Field label={tx('اكتب كلمة التأكيد')}>
                  <input className="input" dir="rtl" value={word} onChange={(e) => setWord(e.target.value)} placeholder={REPLACE_WORD} />
                </Field>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button className={mode === 'replace' ? 'btn-danger' : 'btn-gold'} disabled={!canRestore || busy} onClick={() => setConfirmOpen(true)}>
                <Icon name="download" size={16} /> {mode === 'replace' ? tx('ابدأ الاستبدال') : tx('ابدأ الدمج')}
              </button>
              <button
                className="btn-dark"
                onClick={() => {
                  setFile(null)
                  setFileName('')
                  setWord('')
                  setFileError('')
                }}
              >
                {tx('إلغاء')}
              </button>
            </div>
          </div>
        )}

        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1">
          <span>{tx('بتحب ترجع لآخر نسخة تلقائية؟')}</span>
          <Link href="/settings?tab=data" className="text-gold-300 underline">
            {tx('البيانات في الإعدادات')}
          </Link>
        </div>
      </Card>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={mode === 'replace' ? tx('تأكيد استبدال البيانات') : tx('تأكيد دمج النسخة')}
        footer={
          <>
            <button className="btn-dark" onClick={() => setConfirmOpen(false)}>
              {tx('إلغاء')}
            </button>
            <button className={mode === 'replace' ? 'btn-danger' : 'btn-gold'} disabled={busy} onClick={runRestore}>
              {busy ? tx('بيشتغل…') : mode === 'replace' ? tx('أيوه، استبدل') : tx('أيوه، ادمج')}
            </button>
          </>
        }
      >
        {file && plan && (
          <div className="space-y-2 text-[12.5px]">
            <p className="text-slate-300">
              {mode === 'replace'
                ? tx('هيتم استبدال البيانات الحالية بالكامل بمحتوى الملف.')
                : tx('هيتم دمج محتوى الملف مع البيانات الحالية من غير ما يتشال أي حاجة.')}
            </p>
            <ul className="space-y-1 text-slate-300">
              <li>
                {tx('الملف:')} <b>{file.meta.businessName || fileName}</b>
                {file.meta.accountNumber ? <span className="text-slate-400" dir="ltr"> · {file.meta.accountNumber}</span> : null}
              </li>
              <li>
                {tx('هيترجع على حساب:')}{' '}
                <b dir="ltr">{plan.adopted || !otherAccount ? business.accountNumber : file.meta.accountNumber || file.meta.businessId}</b>
                {plan.adopted ? <span className="text-mint"> {tx('(بيانات الملف هتتنقل لحسابك)')}</span> : null}
              </li>
              <li>
                {tx('السجلات في الملف:')} <b>{fileRecords}</b>
              </li>
              <li>
                {mode === 'merge' ? tx('هيتضاف:') : tx('هيتضاف:')} <b>{plan.added}</b>
                {mode === 'merge' && (
                  <>
                    {' · '}
                    {tx('هيتحدث:')} <b>{plan.updated}</b>
                  </>
                )}
                {mode === 'replace' && (
                  <>
                    {' · '}
                    {tx('هيتشال:')} <b>{plan.removed}</b>
                  </>
                )}
              </li>
              <li>
                {tx('الإجمالي بعد الاسترجاع:')} <b>{mode === 'merge' ? plan.kept + plan.added : fileRecords}</b>
              </li>
            </ul>
            <p className="text-[11.5px] text-slate-500">{tx('بنحفظ نسخة من البيانات الحالية قبل التنفيذ، فتقدر ترجع عنها من نفس الصفحة.')}</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
