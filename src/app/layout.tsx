import type { Metadata, Viewport } from 'next'
import './globals.css'
import { AppProvider } from '@/state/store'
import { PWARegister } from '@/components/PWARegister'
import ChunkGuard from '@/components/ChunkGuard'

export const metadata: Metadata = {
  title: 'Mina King POS — كينج',
  description: 'نظام نقاط بيع وإدارة أعمال عربي متعدد الأنشطة — يعمل أوفلاين',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Mina King POS' },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon.svg', type: 'image/svg+xml' }
    ],
    apple: [{ url: '/icons/icon-180.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.ico']
  }
}

export const viewport: Viewport = {
  themeColor: '#0b1220',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preload" href="/fonts/cairo-arabic.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>
        <AppProvider>
          <ChunkGuard />
          {children}
          <PWARegister />
        </AppProvider>
      </body>
    </html>
  )
}
