/**
 * Currency catalogue for every language the app supports.
 * The platform owner picks the account's currency and language when the account
 * is created; the business owner can only change the tax settings.
 */
export type CurrencyInfo = {
  code: string
  symbol: string
  ar: string
  en: string
  /** Country / region the currency belongs to, and the app language that fits it. */
  country: string
  countryAr: string
  locale: string
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'EGP', symbol: 'ج.م', ar: 'جنيه مصري', en: 'Egyptian Pound', country: 'Egypt', countryAr: 'مصر', locale: 'ar' },
  { code: 'SAR', symbol: 'ر.س', ar: 'ريال سعودي', en: 'Saudi Riyal', country: 'Saudi Arabia', countryAr: 'السعودية', locale: 'ar' },
  { code: 'AED', symbol: 'د.إ', ar: 'درهم إماراتي', en: 'UAE Dirham', country: 'United Arab Emirates', countryAr: 'الإمارات', locale: 'ar' },
  { code: 'KWD', symbol: 'د.ك', ar: 'دينار كويتي', en: 'Kuwaiti Dinar', country: 'Kuwait', countryAr: 'الكويت', locale: 'ar' },
  { code: 'QAR', symbol: 'ر.ق', ar: 'ريال قطري', en: 'Qatari Riyal', country: 'Qatar', countryAr: 'قطر', locale: 'ar' },
  { code: 'BHD', symbol: 'د.ب', ar: 'دينار بحريني', en: 'Bahraini Dinar', country: 'Bahrain', countryAr: 'البحرين', locale: 'ar' },
  { code: 'OMR', symbol: 'ر.ع', ar: 'ريال عماني', en: 'Omani Rial', country: 'Oman', countryAr: 'عمان', locale: 'ar' },
  { code: 'JOD', symbol: 'د.أ', ar: 'دينار أردني', en: 'Jordanian Dinar', country: 'Jordan', countryAr: 'الأردن', locale: 'ar' },
  { code: 'LBP', symbol: 'ل.ل', ar: 'ليرة لبنانية', en: 'Lebanese Pound', country: 'Lebanon', countryAr: 'لبنان', locale: 'ar' },
  { code: 'IQD', symbol: 'د.ع', ar: 'دينار عراقي', en: 'Iraqi Dinar', country: 'Iraq', countryAr: 'العراق', locale: 'ar' },
  { code: 'MAD', symbol: 'د.م', ar: 'درهم مغربي', en: 'Moroccan Dirham', country: 'Morocco', countryAr: 'المغرب', locale: 'ar' },
  { code: 'DZD', symbol: 'د.ج', ar: 'دينار جزائري', en: 'Algerian Dinar', country: 'Algeria', countryAr: 'الجزائر', locale: 'ar' },
  { code: 'TND', symbol: 'د.ت', ar: 'دينار تونسي', en: 'Tunisian Dinar', country: 'Tunisia', countryAr: 'تونس', locale: 'ar' },
  { code: 'LYD', symbol: 'د.ل', ar: 'دينار ليبي', en: 'Libyan Dinar', country: 'Libya', countryAr: 'ليبيا', locale: 'ar' },
  { code: 'SDG', symbol: 'ج.س', ar: 'جنيه سوداني', en: 'Sudanese Pound', country: 'Sudan', countryAr: 'السودان', locale: 'ar' },
  { code: 'YER', symbol: 'ر.ي', ar: 'ريال يمني', en: 'Yemeni Rial', country: 'Yemen', countryAr: 'اليمن', locale: 'ar' },
  { code: 'ILS', symbol: '₪', ar: 'شيكل', en: 'Shekel', country: 'Palestine', countryAr: 'فلسطين', locale: 'ar' },
  { code: 'USD', symbol: '$', ar: 'دولار أمريكي', en: 'US Dollar', country: 'United States', countryAr: 'أمريكا', locale: 'en' },
  { code: 'GBP', symbol: '£', ar: 'جنيه إسترليني', en: 'Pound Sterling', country: 'United Kingdom', countryAr: 'بريطانيا', locale: 'en' },
  { code: 'EUR', symbol: '€', ar: 'يورو', en: 'Euro', country: 'Eurozone', countryAr: 'منطقة اليورو', locale: 'de' },
  { code: 'CHF', symbol: 'Fr', ar: 'فرنك سويسري', en: 'Swiss Franc', country: 'Switzerland', countryAr: 'سويسرا', locale: 'de' },
  { code: 'CAD', symbol: 'C$', ar: 'دولار كندي', en: 'Canadian Dollar', country: 'Canada', countryAr: 'كندا', locale: 'en' },
  { code: 'AUD', symbol: 'A$', ar: 'دولار أسترالي', en: 'Australian Dollar', country: 'Australia', countryAr: 'أستراليا', locale: 'en' },
  { code: 'TRY', symbol: '₺', ar: 'ليرة تركية', en: 'Turkish Lira', country: 'Türkiye', countryAr: 'تركيا', locale: 'tr' },
  { code: 'INR', symbol: '₹', ar: 'روبية هندية', en: 'Indian Rupee', country: 'India', countryAr: 'الهند', locale: 'hi' },
  { code: 'PKR', symbol: '₨', ar: 'روبية باكستانية', en: 'Pakistani Rupee', country: 'Pakistan', countryAr: 'باكستان', locale: 'ur' },
  { code: 'NGN', symbol: '₦', ar: 'نايرا نيجيري', en: 'Nigerian Naira', country: 'Nigeria', countryAr: 'نيجيريا', locale: 'en' },
  { code: 'KES', symbol: 'KSh', ar: 'شلن كيني', en: 'Kenyan Shilling', country: 'Kenya', countryAr: 'كينيا', locale: 'en' },
  { code: 'ZAR', symbol: 'R', ar: 'راند جنوب أفريقي', en: 'South African Rand', country: 'South Africa', countryAr: 'جنوب أفريقيا', locale: 'en' },
  { code: 'BRL', symbol: 'R$', ar: 'ريال برازيلي', en: 'Brazilian Real', country: 'Brazil', countryAr: 'البرازيل', locale: 'pt' },
  { code: 'MXN', symbol: 'MX$', ar: 'بيزو مكسيكي', en: 'Mexican Peso', country: 'Mexico', countryAr: 'المكسيك', locale: 'es' },
  { code: 'RUB', symbol: '₽', ar: 'روبل روسي', en: 'Russian Ruble', country: 'Russia', countryAr: 'روسيا', locale: 'ru' },
  { code: 'CNY', symbol: '¥', ar: 'يوان صيني', en: 'Chinese Yuan', country: 'China', countryAr: 'الصين', locale: 'zh' },
  { code: 'JPY', symbol: '¥', ar: 'ين ياباني', en: 'Japanese Yen', country: 'Japan', countryAr: 'اليابان', locale: 'ja' },
  { code: 'KRW', symbol: '₩', ar: 'وون كوري', en: 'Korean Won', country: 'South Korea', countryAr: 'كوريا الجنوبية', locale: 'ko' },
  { code: 'IDR', symbol: 'Rp', ar: 'روبية إندونيسية', en: 'Indonesian Rupiah', country: 'Indonesia', countryAr: 'إندونيسيا', locale: 'id' },
  { code: 'MYR', symbol: 'RM', ar: 'رينجيت ماليزي', en: 'Malaysian Ringgit', country: 'Malaysia', countryAr: 'ماليزيا', locale: 'en' },
  { code: 'PHP', symbol: '₱', ar: 'بيزو فلبيني', en: 'Philippine Peso', country: 'Philippines', countryAr: 'الفلبين', locale: 'en' },
  { code: 'THB', symbol: '฿', ar: 'بات تايلاندي', en: 'Thai Baht', country: 'Thailand', countryAr: 'تايلاند', locale: 'en' },
  { code: 'SGD', symbol: 'S$', ar: 'دولار سنغافوري', en: 'Singapore Dollar', country: 'Singapore', countryAr: 'سنغافورة', locale: 'en' }
]

export const CURRENCY_CODES = CURRENCIES.map((c) => c.code)

export function currencyInfo(code?: string): CurrencyInfo {
  return CURRENCIES.find((c) => c.code === (code || '').toUpperCase()) || CURRENCIES[0]
}

export function currencySymbol(code?: string): string {
  return currencyInfo(code).symbol
}

/** Default currency for a language, used when the owner picks a language first. */
export function defaultCurrencyForLocale(locale?: string): string {
  const hit = CURRENCIES.find((c) => c.locale === locale)
  return hit ? hit.code : 'EGP'
}

/** The currency name in the page's language: Arabic keeps its own names, every
 *  other language gets the English name rather than Arabic script. */
const NAMES_FR: Record<string, string> = {'EGP':'Livre égyptienne','SAR':'Riyal saoudien','AED':'Dirham des Émirats','KWD':'Dinar koweïtien','QAR':'Riyal qatari','BHD':'Dinar bahreïni','OMR':'Rial omanais','JOD':'Dinar jordanien','LBP':'Livre libanaise','IQD':'Dinar irakien','MAD':'Dirham marocain','DZD':'Dinar algérien','TND':'Dinar tunisien','LYD':'Dinar libyen','SDG':'Livre soudanaise','YER':'Riyal yéménite','ILS':'Shekel israélien','USD':'Dollar américain','GBP':'Livre sterling','EUR':'Euro','CHF':'Franc suisse','CAD':'Dollar canadien','AUD':'Dollar australien','TRY':'Livre turque','INR':'Roupie indienne','PKR':'Roupie pakistanaise','NGN':'Naira nigérian','KES':'Shilling kényan','ZAR':'Rand sud-africain','BRL':'Réal brésilien','MXN':'Peso mexicain','RUB':'Rouble russe','CNY':'Yuan chinois','JPY':'Yen japonais','KRW':'Won sud-coréen','IDR':'Roupie indonésienne','MYR':'Ringgit malaisien','PHP':'Peso philippin','THB':'Baht thaïlandais','SGD':'Dollar de Singapour'}
const NAMES_DE: Record<string, string> = {'EGP':'Ägyptisches Pfund','SAR':'Saudi-Riyal','AED':'VAE-Dirham','KWD':'Kuwaitischer Dinar','QAR':'Katar-Riyal','BHD':'Bahrain-Dinar','OMR':'Omanischer Rial','JOD':'Jordanischer Dinar','LBP':'Libanesisches Pfund','IQD':'Irakischer Dinar','MAD':'Marokkanischer Dirham','DZD':'Algerischer Dinar','TND':'Tunesischer Dinar','LYD':'Libyscher Dinar','SDG':'Sudanesisches Pfund','YER':'Jemenitischer Rial','ILS':'Israelischer Schekel','USD':'US-Dollar','GBP':'Britisches Pfund','EUR':'Euro','CHF':'Schweizer Franken','CAD':'Kanadischer Dollar','AUD':'Australischer Dollar','TRY':'Türkische Lira','INR':'Indische Rupie','PKR':'Pakistanische Rupie','NGN':'Naira','KES':'Kenia-Schilling','ZAR':'Südafrikanischer Rand','BRL':'Brasilianischer Real','MXN':'Mexikanischer Peso','RUB':'Russischer Rubel','CNY':'Chinesischer Yuan','JPY':'Japanischer Yen','KRW':'Südkoreanischer Won','IDR':'Indonesische Rupie','MYR':'Malaysischer Ringgit','PHP':'Philippinischer Peso','THB':'Thailändischer Baht','SGD':'Singapur-Dollar'}

export function currencyName(c: CurrencyInfo, locale?: string): string {
  const code = (locale || 'ar').slice(0, 2)
  if (code === 'ar') return c.ar
  if (code === 'fr') return NAMES_FR[c.code] || c.en || c.ar
  if (code === 'de') return NAMES_DE[c.code] || c.en || c.ar
  return c.en || c.ar
}

export function currencyCountry(c: CurrencyInfo, locale?: string): string {
  const code = (locale || 'ar').slice(0, 2)
  if (code === 'ar') return c.countryAr
  return c.country || c.countryAr
}
