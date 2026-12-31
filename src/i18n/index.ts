import ar from './locales/ar.json'
import en from './locales/en.json'
import de from './locales/de.json'
import fr from './locales/fr.json'
import zh from './locales/zh.json'
import ja from './locales/ja.json'
import ko from './locales/ko.json'
import es from './locales/es.json'
import it from './locales/it.json'
import pt from './locales/pt.json'
import nl from './locales/nl.json'
import tr from './locales/tr.json'
import ur from './locales/ur.json'
import hi from './locales/hi.json'
import ru from './locales/ru.json'
import id from './locales/id.json'

export type LocaleCode = string
export type Dict = Record<string, string>

export type LocaleMeta = { code: LocaleCode; label: string; arName: string; english: string; dir: 'rtl' | 'ltr'; complete: boolean }

/** Languages the platform can switch on. Add a JSON file here and it shows up everywhere. */
export const LOCALES: LocaleMeta[] = [
  { code: 'ar', label: 'العربية', arName: 'العربية', english: 'Arabic', dir: 'rtl', complete: true },
  { code: 'en', label: 'English', arName: 'الإنجليزية', english: 'English', dir: 'ltr', complete: true },
  { code: 'de', label: 'Deutsch', arName: 'الألمانية', english: 'German', dir: 'ltr', complete: true },
  { code: 'fr', label: 'Français', arName: 'الفرنسية', english: 'French', dir: 'ltr', complete: true },
  { code: 'es', label: 'Español', arName: 'الإسبانية', english: 'Spanish', dir: 'ltr', complete: false },
  { code: 'it', label: 'Italiano', arName: 'الإيطالية', english: 'Italian', dir: 'ltr', complete: false },
  { code: 'pt', label: 'Português', arName: 'البرتغالية', english: 'Portuguese', dir: 'ltr', complete: false },
  { code: 'nl', label: 'Nederlands', arName: 'الهولندية', english: 'Dutch', dir: 'ltr', complete: false },
  { code: 'tr', label: 'Türkçe', arName: 'التركية', english: 'Turkish', dir: 'ltr', complete: false },
  { code: 'ur', label: 'اردو', arName: 'الأردو', english: 'Urdu', dir: 'rtl', complete: false },
  { code: 'hi', label: 'हिन्दी', arName: 'الهندية', english: 'Hindi', dir: 'ltr', complete: false },
  { code: 'ru', label: 'Русский', arName: 'الروسية', english: 'Russian', dir: 'ltr', complete: false },
  { code: 'zh', label: '中文', arName: 'الصينية', english: 'Chinese', dir: 'ltr', complete: false },
  { code: 'ja', label: '日本語', arName: 'اليابانية', english: 'Japanese', dir: 'ltr', complete: false },
  { code: 'ko', label: '한국어', arName: 'الكورية', english: 'Korean', dir: 'ltr', complete: false },
  { code: 'id', label: 'Bahasa Indonesia', arName: 'الإندونيسية', english: 'Indonesian', dir: 'ltr', complete: false }
]

export const DICTS: Record<LocaleCode, Dict> = { ar, en, de, fr, es, it, pt, nl, tr, ur, hi, ru, zh, ja, ko, id }

export const DEFAULT_LOCALE = 'ar'
export const FALLBACK_LOCALE = 'en'

export function localeMeta(code?: string): LocaleMeta {
  return LOCALES.find((l) => l.code === code) || LOCALES[0]
}

export function isRtl(code?: string) {
  return localeMeta(code).dir === 'rtl'
}

/** Translate a key for a locale, falling back to English then Arabic then the key itself. */
export function translate(code: string | undefined, key: string): string {
  const c = code || DEFAULT_LOCALE
  return DICTS[c]?.[key] ?? DICTS[FALLBACK_LOCALE]?.[key] ?? DICTS[DEFAULT_LOCALE]?.[key] ?? key
}
