/**
 * Source-text translations: key = the Arabic text exactly as written in the UI.
 * 505: كل لغة في ملف لوحدها وبتتحمّل **عند الطلب** — قبل كده قاموس 4 لغات (~570 كيلو)
 * كان بينزل مع أول زيارة لصفحة الدخول على الموبايل.
 */
export type PhraseLangs = 'en' | 'de' | 'fr'

type Dict = Record<string, string>
const dicts: Partial<Record<PhraseLangs, Dict>> = {}
const loading: Partial<Record<PhraseLangs, Promise<void>>> = {}
let version = 0
const subs = new Set<() => void>()

const isLang = (l: string): l is PhraseLangs => l === 'en' || l === 'de' || l === 'fr'

/** يشترك في تغيّر القاموس عشان الشاشة ترسم تاني لما اللغة تتحمّل */
export function subscribePhrases(cb: () => void): () => void {
  subs.add(cb)
  return () => subs.delete(cb)
}
export function phrasesVersion() {
  return version
}

export function loadPhrases(locale: string): Promise<void> {
  if (!isLang(locale) || dicts[locale]) return Promise.resolve()
  if (loading[locale]) return loading[locale] as Promise<void>
  const p = (locale === 'en'
    ? import('./lang/en')
    : locale === 'de'
      ? import('./lang/de')
      : import('./lang/fr')
  )
    .then((m) => {
      dicts[locale] = (m.default || {}) as Dict
      version += 1
      subs.forEach((f) => f())
    })
    .catch(() => undefined)
  loading[locale] = p
  return p
}

export function phrase(locale: string, text: string): string {
  if (!isLang(locale)) return text
  const d = dicts[locale]
  if (!d) {
    void loadPhrases(locale)
    return text
  }
  return d[text] || text
}
