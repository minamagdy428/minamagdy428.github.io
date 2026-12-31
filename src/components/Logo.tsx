'use client'
import { useApp } from '@/state/store'

export const DEFAULT_LOGO = '/logo-512.png'

/**
 * The business logo when one is uploaded in Settings, otherwise the app logo.
 * `square` renders the rounded app-icon look (sidebar, login); `plain` renders
 * the raw image (receipts, invoices).
 */
export function Logo({
  size = 40,
  square = true,
  className = '',
  alt = 'Mina King POS'
}: {
  size?: number
  square?: boolean
  className?: string
  alt?: string
}) {
  const { business, data } = useApp()
  const src = business?.logo || data?.platform?.brandLogo || DEFAULT_LOGO
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={`${square ? 'rounded-xl object-cover' : 'object-contain'} ${className}`}
      style={{ width: size, height: size }}
    />
  )
}
