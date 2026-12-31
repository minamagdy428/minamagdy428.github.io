'use client'
import { useEffect, useState } from 'react'
import PublicMenuPage from './[slug]/MenuClient'

/** /menu?b=MK-1004 — the QR link that works for every account, not only seeded slugs. */
export default function MenuByAccount() {
  const [key, setKey] = useState('')
  useEffect(() => {
    setKey(new URLSearchParams(window.location.search).get('b') || '')
  }, [])
  if (!key) return null
  return <PublicMenuPage slug={key} />
}
