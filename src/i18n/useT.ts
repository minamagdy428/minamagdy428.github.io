'use client'
import { useCallback } from 'react'
import { useApp } from '@/state/store'
import { translate } from './index'
import { phrase } from './phrases'

/** Locale-aware translator bound to the signed-in user's language. */
export function useT() {
  const { user, business } = useApp()
  const locale = user?.locale || business?.defaultLocale || 'ar'
  const t = useCallback((key: string) => translate(locale, key), [locale])
  /** translate a literal Arabic UI string when the user's language is not Arabic */
  const tx = useCallback((text: string) => phrase(locale, text), [locale])
  return { t, tx, locale }
}
