'use client'
import { useEffect, useState } from 'react'

export const DEFAULT_LOGO = '/icons/icon-192.png'

/** 521: اللوجو مايتعلّقش بالستور — بيقرا آخر لوجو محفوظ، فالـ404 وصفحات
 *  الدخول والتسجيل مايحتاجوش يحمّلوا 208 كيلو ستور عشان صورة. */
export const BRAND_LOGO_KEY = 'mkp-brand-logo'

/**
 * The business logo when one is uploaded in Settings, otherwise the app logo.
 * `square` renders the rounded app-icon look (sidebar, login); `plain` renders
 * the raw image (receipts, invoices).
 */
export function Logo({
  size = 40,
  square = true,
  className = '',
  alt = 'Mina King POS',
  src
}: {
  size?: number
  square?: boolean
  className?: string
  alt?: string
  /** يمرّره اللي عنده الستور؛ غيره بياخد آخر لوجو محفوظ */
  src?: string
}) {
  const [stored, setStored] = useState('')
  useEffect(() => {
    if (src) return
    try {
      setStored(localStorage.getItem(BRAND_LOGO_KEY) || '')
    } catch {
      setStored('')
    }
  }, [src])
  const resolved = src || stored || DEFAULT_LOGO
  return (
    <img
      src={resolved}
      alt={alt}
      width={size}
      height={size}
      className={`${square ? 'rounded-xl object-cover' : 'object-contain'} ${className}`}
      style={{ width: size, height: size }}
    />
  )
}
