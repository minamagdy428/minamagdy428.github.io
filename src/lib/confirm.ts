/**
 * 472: `window.confirm` مش مضمون — المتصفحات المؤتمتة ومتصفحات الموبايل الداخلية
 * بترجّعه false أو بتتجاهله، فالعملية كانت تخرج من غير أي رسالة (نجاح صامت).
 * البديل: نافذة DOM بسيطة، Promise<boolean>، ومضمون إنها تظهر.
 */
export function safeConfirm(message: string, opts?: { ok?: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false)
  return new Promise((resolve) => {
    const wrap = document.createElement('div')
    wrap.setAttribute('role', 'dialog')
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(3,7,18,.72);padding:16px'
    const box = document.createElement('div')
    box.style.cssText =
      'max-width:420px;width:100%;background:#111827;color:#f8fafc;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:18px;font-family:inherit;direction:rtl'
    const p = document.createElement('div')
    p.textContent = message
    p.style.cssText = 'font-size:14px;line-height:1.7;white-space:pre-wrap'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;gap:8px;justify-content:flex-start;margin-top:14px'
    const mk = (label: string, primary: boolean) => {
      const b = document.createElement('button')
      b.textContent = label
      b.style.cssText =
        'padding:8px 14px;border-radius:10px;font-weight:700;font-size:13px;border:1px solid rgba(255,255,255,.14);' +
        (primary ? 'background:#fbbf24;color:#111827;border-color:#fbbf24' : 'background:rgba(255,255,255,.06);color:#e5e7eb')
      return b
    }
    const ok = mk(opts?.ok || 'تأكيد', true)
    const cancel = mk(opts?.cancel || 'إلغاء', false)
    const done = (v: boolean) => {
      try {
        document.removeEventListener('keydown', onKey)
      } catch {
        /* ignore */
      }
      wrap.remove()
      resolve(v)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') done(false)
      if (e.key === 'Enter') done(true)
    }
    ok.onclick = () => done(true)
    cancel.onclick = () => done(false)
    wrap.onclick = (e) => {
      if (e.target === wrap) done(false)
    }
    document.addEventListener('keydown', onKey)
    row.append(ok, cancel)
    box.append(p, row)
    wrap.append(box)
    document.body.append(wrap)
    ok.focus()
  })
}

/** 472: بديل `window.prompt` — نفس السبب: بيرجع null في متصفحات كتير بلا رسالة */
export function safePrompt(message: string, opts?: { ok?: string; cancel?: string; value?: string }): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const wrap = document.createElement('div')
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(3,7,18,.72);padding:16px'
    const box = document.createElement('div')
    box.style.cssText =
      'max-width:420px;width:100%;background:#111827;color:#f8fafc;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:18px;font-family:inherit;direction:rtl'
    const p = document.createElement('div')
    p.textContent = message
    p.style.cssText = 'font-size:14px;line-height:1.7'
    const input = document.createElement('input')
    input.value = opts?.value || ''
    input.style.cssText =
      'width:100%;margin-top:10px;padding:9px 12px;border-radius:10px;background:#0b1220;color:#f8fafc;border:1px solid rgba(255,255,255,.14);font-size:14px'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;gap:8px;margin-top:14px'
    const mk = (label: string, primary: boolean) => {
      const b = document.createElement('button')
      b.textContent = label
      b.style.cssText =
        'padding:8px 14px;border-radius:10px;font-weight:700;font-size:13px;border:1px solid rgba(255,255,255,.14);' +
        (primary ? 'background:#fbbf24;color:#111827;border-color:#fbbf24' : 'background:rgba(255,255,255,.06);color:#e5e7eb')
      return b
    }
    const ok = mk(opts?.ok || 'تأكيد', true)
    const cancel = mk(opts?.cancel || 'إلغاء', false)
    const done = (v: string | null) => {
      wrap.remove()
      resolve(v)
    }
    ok.onclick = () => done(input.value)
    cancel.onclick = () => done(null)
    input.onkeydown = (e) => {
      if (e.key === 'Enter') done(input.value)
      if (e.key === 'Escape') done(null)
    }
    wrap.onclick = (e) => {
      if (e.target === wrap) done(null)
    }
    row.append(ok, cancel)
    box.append(p, input, row)
    wrap.append(box)
    document.body.append(wrap)
    input.focus()
  })
}
