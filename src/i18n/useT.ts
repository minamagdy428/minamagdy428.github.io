'use client'
import { useCallback, useEffect, useState } from 'react'
import { useApp } from '@/state/store'
import { translate } from './index'
import { loadPhrases, phrase, phrasesVersion, subscribePhrases } from './phrases'

/** Locale-aware translator bound to the signed-in user's language. */
export function useT() {
  const { user, business } = useApp()
  const locale = user?.locale || business?.defaultLocale || 'ar'
  // 505: قاموس اللغة بيتحمّل عند الطلب، والشاشة بترسم تاني لما يوصل
  const [v, setV] = useState(phrasesVersion())
  useEffect(() => subscribePhrases(() => setV(phrasesVersion())), [])
  useEffect(() => {
    void loadPhrases(locale)
  }, [locale])
  const t = useCallback((key: string) => translate(locale, key), [locale])
  /** translate a literal Arabic UI string when the user's language is not Arabic */
  const tx = useCallback((text: string) => phrase(locale, text), [locale, v])
  return { t, tx, locale }
}
