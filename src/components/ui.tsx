'use client'
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Icon } from './icons'
import { useT } from '@/i18n/useT'

export function Card({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  const { tx } = useT()
  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div>
        <h2 className="text-[17px] font-extrabold text-slate-100">{tx(title)}</h2>
        {hint && <p className="text-[12.5px] text-slate-400 mt-0.5">{tx(hint)}</p>}
      </div>
      {action}
    </div>
  )
}

export function Field({
  label,
  children,
  hint,
  required
}: {
  label: string
  children: React.ReactNode
  hint?: string
  required?: boolean
}) {
  const { tx } = useT()
  return (
    <label className="block">
      <span className="label">
        {tx(label)}
        {required && <span className="text-coral ms-1" title={tx('مطلوب')}>*</span>}
      </span>
      {children}
      {hint && <span className="block text-[11.5px] text-slate-500 mt-1">{tx(hint)}</span>}
    </label>
  )
}

export function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
  className = ''
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoComplete?: string
  className?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        className={`input pe-11 ${className}`}
        dir="ltr"
        type={show ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-slate-200"
        aria-label={show ? 'إخفاء الباسورد' : 'إظهار الباسورد'}
        title={show ? 'إخفاء الباسورد' : 'إظهار الباسورد'}
      >
        <Icon name={show ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
}) {
  const { t } = useT()
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    if (open) document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} bg-ink-850 border border-white/10 rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col animate-in`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <h3 className="font-extrabold text-[15px]">{title}</h3>
          <button className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
        {footer && <div className="p-3 border-t border-white/10 flex gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  )
}

type Toast = { id: number; text: string; kind: 'ok' | 'err' }
const ToastCtx = createContext<{ push: (text: string, kind?: 'ok' | 'err') => void }>({ push: () => {} })

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setItems((s) => [...s, { id, text, kind }])
    // long enough to read on a phone: an error the cashier misses is an error that did not happen
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), kind === 'err' ? 6000 : 4500)
  }, [])
  return (
    <ToastCtx.Provider value={{ push }}>
      <GlobalErrorWatch />
      {children}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 items-center">
        {items.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-xl text-[13px] font-bold shadow-lg border ${
              t.kind === 'ok' ? 'bg-ink-800 border-mint/40 text-mint' : 'bg-ink-800 border-coral/40 text-coral'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

type ConfirmOpts = { title?: string; body: string; ok?: string; cancel?: string; danger?: boolean }
const ConfirmCtx = createContext<(opts: ConfirmOpts) => Promise<boolean>>(async () => false)

/**
 * In-app confirmation. `window.confirm` is silently suppressed inside the
 * installed app on Android, so the delete button looked dead: this always shows.
 */
/** أي خطأ غير متوقع بيظهر للمستخدم — مفيش فشل صامت في أي فورم */
function GlobalErrorWatch() {
  const { tx } = useT()
  const toast = useToast()
  useEffect(() => {
    const onErr = (e: ErrorEvent) => toast.push(`${tx('حصل خطأ غير متوقع — العملية ماحصلتش')}: ${e.message || ''}`.trim(), 'err')
    const onRej = (e: PromiseRejectionEvent) => {
      const msg = String((e.reason && (e.reason.message || e.reason)) || '')
      toast.push(`${tx('حصل خطأ غير متوقع — العملية ماحصلتش')}${msg ? ': ' + msg : ''}`, 'err')
    }
    window.addEventListener('error', onErr)
    window.addEventListener('unhandledrejection', onRej)
    return () => {
      window.removeEventListener('error', onErr)
      window.removeEventListener('unhandledrejection', onRej)
    }
  }, [toast, tx])
  return null
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const ask = useCallback(
    (opts: ConfirmOpts) =>
      new Promise<boolean>((resolve) => {
        setReq({ ...opts, resolve })
      }),
    []
  )
  const close = (v: boolean) => {
    req?.resolve(v)
    setReq(null)
  }
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal
        open={!!req}
        onClose={() => close(false)}
        title={req?.title || 'تأكيد'}
        footer={
          <>
            <button className="btn-dark" onClick={() => close(false)}>
              {req?.cancel || 'إلغاء'}
            </button>
            <button className={req?.danger ? 'btn-gold !bg-coral !text-white' : 'btn-gold'} onClick={() => close(true)}>
              {req?.ok || 'تأكيد'}
            </button>
          </>
        }
      >
        <p className="text-[13px] text-slate-200 leading-relaxed">{req?.body}</p>
      </Modal>
    </ConfirmCtx.Provider>
  )
}

export const useConfirm = () => useContext(ConfirmCtx)

export function Stat({ label, value, sub, icon, tone = 'gold' }: { label: string; value: string; sub?: string; icon?: string; tone?: 'gold' | 'mint' | 'sky' | 'coral' }) {
  const { tx } = useT()
  const tones: Record<string, string> = {
    gold: 'text-gold-300 bg-gold-400/10 border-gold-400/25',
    mint: 'text-mint bg-mint/10 border-mint/25',
    sky: 'text-sky-300 bg-sky-400/10 border-sky-400/25',
    coral: 'text-coral bg-coral/10 border-coral/25'
  }
  return (
    <div className="card card-pad flex items-center justify-between gap-3">
      <div>
        <div className="text-[12px] text-slate-400 font-semibold">{tx(label)}</div>
        <div className="stat-num text-slate-100 mt-1">{value}</div>
        {sub && <div className="text-[11.5px] text-slate-500 mt-0.5">{tx(sub)}</div>}
      </div>
      {icon && (
        <div className={`w-11 h-11 rounded-xl grid place-items-center border ${tones[tone]}`}>
          <Icon name={icon} size={20} />
        </div>
      )}
    </div>
  )
}

export function Empty({ text, icon = 'box', action }: { text: string; icon?: string; action?: React.ReactNode }) {
  const { tx } = useT()
  return (
    <div className="text-center py-10 text-slate-500">
      <div className="mx-auto w-12 h-12 rounded-xl bg-white/5 grid place-items-center mb-2">
        <Icon name={icon} size={22} />
      </div>
      <p className="text-[13px]">{tx(text)}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'slate' }: { children: React.ReactNode; tone?: string }) {
  const tones: Record<string, string> = {
    slate: 'bg-white/5 text-slate-300 border border-white/10',
    gold: 'bg-gold-400/15 text-gold-200 border border-gold-400/30',
    mint: 'bg-mint/15 text-mint border border-mint/30',
    coral: 'bg-coral/15 text-coral border border-coral/30',
    sky: 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
  }
  return <span className={`badge ${tones[tone] || tones.slate}`}>{children}</span>
}

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: string; badge?: number }[]; value: string; onChange: (k: string) => void }) {
  const { tx } = useT()
  return (
    <div className="seg flex-wrap gap-y-1">
      {tabs.map((t) => (
        <button key={t.key} className={`seg-btn whitespace-nowrap ${value === t.key ? 'seg-btn-on' : ''}`} onClick={() => onChange(t.key)}>
          {tx(t.label)}
          {t.badge ? <span className="ms-1 text-[11px] text-gold-300">({t.badge})</span> : null}
        </button>
      ))}
    </div>
  )
}
