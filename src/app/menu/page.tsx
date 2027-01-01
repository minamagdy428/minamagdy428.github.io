'use client'
import { useEffect, useState } from 'react'
import PublicMenuPage from './MenuClient'

/** /menu?b=<account number> — the QR link that works for every account. */
export default function MenuByAccount() {
  const [key, setKey] = useState('')
  useEffect(() => {
    setKey(new URLSearchParams(window.location.search).get('b') || '')
  }, [])
  if (!key) return null
  return <PublicMenuPage slug={key} />
}
