'use client'
import { useCallback, useEffect, useState } from 'react'
import { translate } from './index'
import { loadPhrases, phrase, phrasesVersion, subscribePhrases } from './phrases'

/** 523: اللغة بتتقرا من التخزين مش من الستور — `useT` كان بيسحب الستور (208 كيلو)
 *  في كل مسار عن طريق PWARegister في الـlayout الجذري، فالـ/login و404
 *  وصفحات التسجيل كانوا بينزّلوه وهم مش محتاجينه. */
export const LOCALE_KEY = 'mkp-locale'
export const LOCALE_EVENT = 'mkp-locale-changed'

export function readLocale(): string {
  if (typeof window === 'undefined') return 'ar'
  try {
    return localStorage.getItem(LOCALE_KEY) || 'ar'
  } catch {
    return 'ar'
  }
}

export function writeLocale(locale: string) {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(LOCALE_KEY) === locale) return
    localStorage.setItem(LOCALE_KEY, locale)
    window.dispatchEvent(new Event(LOCALE_EVENT))
  } catch {
    /* ignore */
  }
}

/** Locale-aware translator bound to the language saved on this device. */
export function useT() {
  const [locale, setLocale] = useState(readLocale)
  useEffect(() => {
    const onChange = () => setLocale(readLocale())
    window.addEventListener(LOCALE_EVENT, onChange)
    return () => window.removeEventListener(LOCALE_EVENT, onChange)
  }, [])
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
