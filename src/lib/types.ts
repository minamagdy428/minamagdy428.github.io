export type ID = string

export type Role = 'owner' | 'manager' | 'accountant' | 'cashier' | 'staff'

/**
 * نطاق وصول: فرع واحد (أو كل الفروع) + الدور + الصلاحيات.
 * المستخدم ممكن يبقى ليه أكتر من نطاق — كاشير في فرع ومدير في فرع تاني.
 * `branchId: 'all'` = كل فروع البيزنس، الحالية واللي تتضاف بعدين.
 */
export interface BranchGrant {
  branchId: ID | 'all'
  role: Role
  permissions: Permission[]
}

/** نوع جهاز الفرع — كل جهاز بيعمل حاجة واحدة واضحة */
export type TerminalKind = 'main-cashier' | 'sub-cashier' | 'waiter' | 'customer-display' | 'kitchen-display'

/**
 * جهاز مربوط بفرع: مين سجل عليه، آخر نشاط، وإمكانية فصله فورًا من الإعدادات
 * (جهاز اتسرق أو اتباع). الجهاز المفصول مابيرفعش ولا بينزّل حاجة.
 */
export interface Terminal {
  id: ID
  name: string
  kind: TerminalKind
  /** هوية المتصفح اللي اتربط بالجهاز ده — بتتحدد من زرار «اربط الجهاز ده» */
  deviceId?: string
  /** المستخدم المسجّل على الجهاز دلوقتي */
  userId?: ID
  signedInAt?: string
  lastSeenAt?: string
  /** اتقفل من الإعدادات — مفيش كتابة منه بعد كده */
  revokedAt?: string
  createdAt: string
}

import type { ZatcaConfig, ZatcaSigned } from './zatca'

export type Permission =
  | 'pos'
  | 'products'
  | 'inventory'
  | 'tables'
  | 'appointments'
  | 'memberships'
  | 'sessions'
  | 'customers'
  | 'suppliers'
  | 'reports'
  | 'accounting'
  | 'online'
  | 'staff'
  | 'settings'
  | 'discounts'
  | 'refunds'
  | 'expenses'
  | 'marketing'
  | 'kitchen'

export const PERMISSIONS: { key: Permission; label: string; hint: string }[] = [
  { key: 'pos', label: 'شاشة الكاشير', hint: 'أخذ الطلبات والبيع' },
  { key: 'discounts', label: 'الخصومات', hint: 'تطبيق خصم أو كوبون' },
  { key: 'refunds', label: 'الاسترجاع والإلغاء', hint: 'رد مبلغ أو إلغاء فاتورة' },
  { key: 'products', label: 'المنتجات والخدمات', hint: 'إضافة وتعديل الأصناف' },
  { key: 'inventory', label: 'المخزون', hint: 'حركة المخزون وأوامر الشراء' },
  { key: 'tables', label: 'الطاولات والحجوزات', hint: 'الصالة والانتظار' },
  { key: 'appointments', label: 'المواعيد', hint: 'حجوزات الخدمات والأجندة' },
  { key: 'memberships', label: 'الاشتراكات', hint: 'الأعضاء والباقات' },
  { key: 'sessions', label: 'الجلسات بالوقت', hint: 'تشغيل وإيقاف الجلسات' },
  { key: 'customers', label: 'العملاء', hint: 'بيانات العملاء والنقاط' },
  { key: 'marketing', label: 'التسويق والولاء', hint: 'أكواد الدعوة وحملات الولاء' },
  { key: 'suppliers', label: 'الموردين والمصروفات', hint: 'الموردين ومصروفات التشغيل' },
  { key: 'reports', label: 'التقارير', hint: 'الأرباح والمبيعات' },
  { key: 'accounting', label: 'المحاسبي', hint: 'القيود والأستاذ والميزانية والمدفوعات' },
  { key: 'online', label: 'الأونلاين', hint: 'الطلبات الأونلاين والمنيو والموقع' },
  { key: 'staff', label: 'الموظفين', hint: 'إدارة الفريق والصلاحيات' },
  { key: 'settings', label: 'الإعدادات', hint: 'بيانات النشاط والضريبة' },
  { key: 'kitchen', label: 'تعديل المطبخ', hint: 'تعديل أو إرسال الطلب من شاشة المطبخ' }
]

export type BusinessType = string

type TypeDef = { key: BusinessType; label: string; modules: string[] }
export type TypeGroup = { group: string; icon: string; types: TypeDef[] }

const M = {
  food: ['pos', 'tables', 'products', 'inventory', 'reports', 'customers', 'qr', 'marketing'],
  quick: ['pos', 'products', 'inventory', 'reports', 'customers', 'qr'],
  retail: ['pos', 'products', 'inventory', 'reports', 'customers', 'marketing'],
  beauty: ['pos', 'appointments', 'products', 'reports', 'customers', 'marketing'],
  health: ['pos', 'appointments', 'products', 'reports', 'customers'],
  gym: ['pos', 'memberships', 'products', 'reports', 'customers', 'marketing'],
  play: ['pos', 'sessions', 'products', 'inventory', 'reports', 'customers'],
  service: ['pos', 'products', 'reports', 'customers', 'marketing'],
  edu: ['pos', 'memberships', 'products', 'reports', 'customers'],
  event: ['pos', 'tables', 'products', 'reports', 'customers']
}

export const BUSINESS_TYPE_GROUPS: TypeGroup[] = [
  {
    group: 'أكل وشرب',
    icon: 'cart',
    types: [
      { key: 'restaurant', label: 'مطعم داين-إن', modules: M.food },
      { key: 'casual', label: 'مطعم كاجوال / سريع', modules: M.quick },
      { key: 'cafe', label: 'كافيه', modules: M.food },
      { key: 'juice', label: 'عصائر', modules: M.quick },
      { key: 'bakery', label: 'حلويات ومخبوزات', modules: M.quick },
      { key: 'foodtruck', label: 'فود تراك', modules: M.quick },
      { key: 'cloudkitchen', label: 'كلاود كيتشن', modules: M.quick },
      { key: 'icecream', label: 'آيس كريم', modules: M.quick },
      { key: 'grill', label: 'مشويات', modules: M.food },
      { key: 'seafood', label: 'بحري', modules: M.food }
    ]
  },
  {
    group: 'تجزئة',
    icon: 'store',
    types: [
      { key: 'supermarket', label: 'سوبرماركت', modules: M.retail },
      { key: 'grocery', label: 'بقالة', modules: M.retail },
      { key: 'electronics', label: 'إلكترونيات', modules: M.retail },
      { key: 'clothing', label: 'ملابس', modules: M.retail },
      { key: 'shoes', label: 'أحذية', modules: M.retail },
      { key: 'perfume', label: 'عطور', modules: M.retail },
      { key: 'cosmetics', label: 'مكياج ومستحضرات', modules: M.retail },
      { key: 'mobiles', label: 'موبايلات', modules: M.retail },
      { key: 'stationery', label: 'ورقيات ومكتبة', modules: M.retail },
      { key: 'plants', label: 'نباتات وورود', modules: M.retail },
      { key: 'pets', label: 'حيوانات أليفة', modules: M.retail },
      { key: 'home', label: 'أدوات منزلية', modules: M.retail },
      { key: 'spareparts', label: 'قطع غيار', modules: M.retail },
      { key: 'retail', label: 'متجر / تجزئة عام', modules: M.retail }
    ]
  },
  {
    group: 'صحة',
    icon: 'users',
    types: [
      { key: 'clinic', label: 'عيادة', modules: M.health },
      { key: 'dental', label: 'مركز أسنان', modules: M.health },
      { key: 'lab', label: 'معمل تحاليل', modules: M.health },
      { key: 'pharmacy', label: 'صيدلية', modules: M.retail },
      { key: 'radiology', label: 'مركز أشعة', modules: M.health },
      { key: 'vet', label: 'عيادة بيطرية', modules: M.health },
      { key: 'physio', label: 'مركز علاج طبيعي', modules: M.health }
    ]
  },
  {
    group: 'جمال وعناية',
    icon: 'spark',
    types: [
      { key: 'barber', label: 'صالون حلاقة رجالي', modules: M.beauty },
      { key: 'salon', label: 'صالون نسائي', modules: M.beauty },
      { key: 'spa', label: 'سبا ومساج', modules: M.beauty },
      { key: 'nails', label: 'مركز أظافر', modules: M.beauty },
      { key: 'barbershop', label: 'باربر شوب', modules: M.beauty }
    ]
  },
  {
    group: 'رياضة وترفيه',
    icon: 'clock',
    types: [
      { key: 'gym', label: 'جيم', modules: M.gym },
      { key: 'sportsclub', label: 'نادي رياضي', modules: M.gym },
      { key: 'academy', label: 'أكاديمية رياضية', modules: M.edu },
      { key: 'internet', label: 'بلايستيشن / كافيه إنترنت', modules: M.play },
      { key: 'park', label: 'مدينة ملاهي', modules: M.play },
      { key: 'bowling', label: 'بولينج', modules: M.play },
      { key: 'entertainment', label: 'مركز ترفيهي', modules: M.play }
    ]
  },
  {
    group: 'خدمات',
    icon: 'layers',
    types: [
      { key: 'laundry', label: 'مغسلة ملابس', modules: M.service },
      { key: 'carwash', label: 'مغسلة سيارات', modules: M.service },
      { key: 'carmaintenance', label: 'صيانة سيارات', modules: M.service },
      { key: 'workshop', label: 'ورشة', modules: M.service },
      { key: 'devicerepair', label: 'مركز صيانة أجهزة', modules: M.service },
      { key: 'realestate', label: 'مكتب عقارات', modules: M.service },
      { key: 'travel', label: 'وكالة سفر', modules: M.service },
      { key: 'visa', label: 'مكتب تأشيرات', modules: M.service },
      { key: 'training', label: 'مركز تعليمي / دورات', modules: M.edu },
      { key: 'nursery', label: 'حضانة', modules: M.edu },
      { key: 'weddinghall', label: 'قاعة أفراح', modules: M.event },
      { key: 'photography', label: 'تصوير', modules: M.service },
      { key: 'printing', label: 'مطبعة / مركز طباعة', modules: M.service },
      { key: 'cleaning', label: 'شركة نظافة', modules: M.service },
      { key: 'callcenter', label: 'مركز خدمة عملاء', modules: M.service }
    ]
  },
  {
    group: 'أخرى',
    icon: 'box',
    types: [{ key: 'other', label: 'أي نشاط تاني', modules: ['pos', 'products', 'reports', 'customers'] }]
  }
]

export const BUSINESS_TYPES: TypeDef[] = BUSINESS_TYPE_GROUPS.flatMap((g) => g.types)

export function typeLabel(key: string) {
  return BUSINESS_TYPES.find((t) => t.key === key)?.label || key
}

export interface DayHours {
  open: string
  close: string
  closed: boolean
}

export type WeekHours = Record<string, DayHours>

export interface Branch {
  brandId?: ID
  id: ID
  businessId: ID
  name: string
  /** Invoices are numbered per branch: a short prefix and the first number. */
  invoicePrefix?: string
  invoiceStart?: number
  address?: string
  phone?: string
  chairs: number
  hours: WeekHours
  active: boolean
  /** أجهزة الفرع: كاشير رئيسي/فرعي · ويتر · شاشة عميل · شاشة مطبخ */
  terminals?: Terminal[]
}

/** إعدادات الولاء: كسب النقاط وصرفها — من غيرها مفيش قيمة معروفة للنقطة */
export interface LoyaltyConfig {
  /** نقطة لكل وحدة عملة (0 = الولاء مقفول: مفيش كسب) */
  earnRate: number
  /** قيمة النقطة بالعملة — كام جنيه للنقطة الواحدة */
  pointValue: number
  /** أقصى نسبة من الفاتورة تتغطى بالنقاط (0-100) */
  maxRedeemPercent: number
  /** أقل عدد نقاط يتصرف في مرة واحدة */
  minRedeemPoints: number
}

/** قيد يدوي: سطور مدين/دائن على حسابات الدليل — لازم يتوازن */
export interface ManualEntryLine {
  code: string
  debit: number
  credit: number
  note?: string
}

export interface AuditRow {
  id: ID
  businessId: ID
  at: string
  who: string
  action: string
  target: string
  extra?: string
}

export interface ManualEntry {
  id: ID
  businessId: ID
  at: string
  desc: string
  ref?: string
  branchId?: ID
  lines: ManualEntryLine[]
  createdBy?: string
  createdAt?: string
  /** 360: نهاية تجربة 15 يوم — البيع شغال لحد التاريخ ده حتى قبل التفعيل */
  trialEndsAt?: string
}

/**
 * فاتورة شراء: بضاعة/خدمة بضريبة مدخلات. بتتسجل في المخزون أو المصروفات،
 * وضريبتها بتروح على حساب ضريبة المدخلات عشان تخصم من المستحق.
 */
export interface PurchaseInvoice {
  id: ID
  businessId: ID
  branchId?: ID
  at: string
  supplierId?: ID
  supplierName: string
  number?: string
  /** الصافي قبل الضريبة */
  net: number
  /** نسبة الضريبة (14 مثلًا) */
  taxRate: number
  /** قيمة الضريبة */
  tax: number
  total: number
  /** الحساب المدين: مخزون أو مصروف */
  debitCode: string
  /** طريقة السداد: كاش/كارت/محفظة، أو «على الحساب» = ذمم موردين */
  paidBy: 'cash' | 'card' | 'wallet' | 'account'
  note?: string
  createdBy?: string
  createdAt?: string
}

/** حركة نقاط: كسب / صرف / عكس (استرجاع) — عشان الرصيد يبقى له سجل يتراجع */
export interface PointsTxn {
  id: ID
  businessId: ID
  customerId: ID
  at: string
  kind: 'earn' | 'redeem' | 'reverse' | 'adjust'
  /** موجب للكسب، سالب للصرف */
  points: number
  balanceAfter: number
  saleId?: ID
  saleNumber?: number
  note?: string
  staffName?: string
}

export interface Business {
  id: ID
  accountNumber: string
  /** 455: وقت ترحيل ترقيم الفواتير — بيتزامن، فمايتكررش على جهاز تاني */
  renumberedAt?: string
  name: string
  type: BusinessType
  slug: string
  logo?: string
  phone?: string
  address?: string
  currency: string
  /** توقيت النشاط — كل تجميع يومي/وردية بيتحسب بيه (الجهاز ممكن يكون UTC) */
  timezone?: string
  taxRate: number
  taxInclusive: boolean
  /**
   * How the business treats tax. `none` = no tax at all, `inclusive` = the price
   * already contains the tax, `exclusive` = tax is added on top of the price.
   * Older records only have taxRate/taxInclusive; use taxModeOf() to read it.
   */
  taxMode?: 'none' | 'inclusive' | 'exclusive'
  taxNumber?: string
  commercialRegister?: string
  /** A tax-exempt entity: tax number and commercial register stop being required. */
  taxExempt?: boolean
  /** Uploaded exemption / non-taxable certificate (data URL) — required when both tax fields are empty. */
  taxExemptCert?: string
  /** 379: «هسجل بعدين» — البيانات الضريبية مطلوبة قبل الفاتورة الإلكترونية بس */
  taxLater?: boolean
  /** العلامة المحفوظة إن صاحب النشاط قال «هسجل بعدين» (باقية عشان نذكّره قبل أول فاتورة إلكترونية) */
  taxDeferred?: boolean
  taxDeferredAt?: string
  taxExemptCertName?: string
  email?: string
  receiptFooter: string
  whatsapp?: string
  /** Public Linktree with King POS explainer videos (owner-only button). */
  linktreeUrl?: string
  /** مفتاح Gemini المجاني بتاع صاحب الحساب — بيتحفظ مع إعدادات الحساب، وبيشغّل مساعد ملك بيو */
  aiKey?: string
  /** إعدادات الولاء (كسب/صرف النقاط) — الافتراضي 1 نقطة لكل 10، وقيمة النقطة = 1 */
  loyalty?: LoyaltyConfig
  /** إعداد ZATCA المرحلة التانية: بيانات المنشأة + الشهادة والمفتاح */
  zatca?: ZatcaConfig
  /** 359: إعدادات الفاتورة الإلكترونية المصرية (ETA) — المفاتيح في الإعدادات مش الكود */
  eta?: import('./eta').EtaConfig
  menuEnabled: boolean
  onlineOrdering: boolean
  /**
   * الدفع الأونلاين (Paymob): صاحب الحساب بيحط لينك الدفع اللي عمله في لوحة
   * Paymob. مفيش مفتاح سري على الجهاز — الطلب بيتسجل «مش محصّل» لحد ما
   * التحصيل يتأكد من لوحة Paymob، والتحويل لفاتورة بيمشي بحالة الدفع.
   */
  paymob?: {
    enabled: boolean
    /** لينك دفع البطاقة من لوحة Paymob */
    cardLink?: string
    /** لينك دفع المحفظة (فودافون كاش وغيرها) */
    walletLink?: string
    /** تعليمات بتظهر للعميل على صفحة الدفع */
    note?: string
    /** كود التكامل من Paymob — للتوثيق وربط الـwebhook لما يبقى فيه سيرفر */
    integrationId?: string
  }
  /**
   * A self-registered account starts `pending`: the owner can sign in and set
   * everything up, but selling/ordering stays locked until the platform owner
   * approves it. Older accounts have no value and count as approved.
   */
  approval?: 'pending' | 'approved' | 'rejected'
  /** The public online site: what the customer sees and how ordering works. */
  site?: {
    headline?: string
    about?: string
    hero?: string
    delivery: boolean
    pickup: boolean
    deliveryFee: number
    minOrder: number
    whatsapp?: string
    showHours: boolean
    published: boolean
  }
  ownerId: ID
  active?: boolean
  plan?: string
  /** pulled onto this device by the platform owner to manage it — never the owner's own shop */
  imported?: boolean
  modules?: string[]
  subscriptionStart?: string
  subscriptionEnd?: string
  theme?: { mode: 'dark' | 'light' | 'auto'; accent: string }
  /** Licence limits set by the platform owner. */
  maxBranches?: number
  maxUsers?: number
  maxBrands?: number
  /** Languages this business switched on (max 4). Falls back to the platform list when empty. */
  enabledLocales?: string[]
  defaultLocale?: string
  /** First-run wizard finished, or skipped on purpose. */
  onboardingDone?: boolean
  onboardingSkipped?: boolean
  createdAt: string
  /** 469: إعداد صريح من المالك — السماح بالبيع من غير وردية مفتوحة (افتراضي: ممنوع) */
  allowSaleWithoutShift?: boolean
  /** 463: حد الموافقة على الخصم — نسبة من الإجمالي ومبلغ (افتراضي 20% / 50) */
  discountApprovalPct?: number
  discountApprovalAmount?: number
}

export interface Brand {
  id: ID
  businessId: ID
  name: string
  /** data URL or remote URL */
  logo?: string
  primaryColor?: string
  secondaryColor?: string
  receiptFooter?: string
  active: boolean
}

export interface User {
  id: ID
  name: string
  email: string
  /** باسورد قديم (نص صريح) — بيتحوّل لهاش أول ما يقدر، ومش بيتزامن أبدًا */
  password?: string
  /** `pbkdf2$iter$salt$hash` — ده اللي بيتخزن، وهو كمان مش بيتزامن */
  passwordHash?: string
  /** لازم يغيّر باسورده قبل أي حاجة تانية (حساب كان ليه باسورد افتراضي معروف في الكود) */
  mustChangePassword?: boolean
  role: Role
  businessIds: ID[]
  /** الفروع المسموحة — بتتولد من `branchGrants` وبنسيبها عشان الفلترة القديمة */
  branchIds: ID[]
  permissions: Permission[]
  /**
   * نطاقات الوصول: فرع (أو كل الفروع) + دور + صلاحيات.
   * موجودة = هي المصدر. مش موجودة = بنشتقها من role/permissions/branchIds.
   * فاضية = المستخدم مالوش أي وصول (مابيتحفظش ومابيدخلش).
   */
  branchGrants?: BranchGrant[]
  /** مين بيرفعله تقريره في التسلسل الإداري (مدير فرع → مدير أعلى → محاسب → مالك) */
  reportsTo?: ID
  phone?: string
  avatar?: string
  active: boolean
  isPlatformOwner: boolean
  /** the account this person calls their own shop — resolved once, then trusted */
  homeAccount?: string
  presetId?: string
  theme?: { mode: 'dark' | 'light' | 'auto'; accent: string }
  /** Interface language for this user. */
  locale?: string
  /** true once the person picked a language themselves; until then the
   *  account follows its business language (Arabic by default) */
  localeExplicit?: boolean
  /** Monthly basic salary, used by HR payroll. */
  salary?: number
  createdAt: string
}


/* ---------------- B2B wholesale ---------------- */
export type SaleChannel = 'b2c' | 'b2b'
export type PaymentTerms = 'cash' | 'net30' | 'net60'

export interface PriceTier {
  minQty: number
  price: number
}

export interface PriceList {
  id: ID
  businessId: ID
  name: string
  /** productId -> wholesale price + quantity tiers */
  items: { productId: ID; price: number; tiers?: PriceTier[] }[]
  active: boolean
  /**
   * القناة اللي القائمة بتسري عليها: توصيل / تيك أوي / صالة / كل القنوات.
   * سعر القناة بيغلب سعر قائمة العميل، وقائمة العميل بتغلب سعر الصنف.
   */
  channel?: 'all' | 'delivery' | 'takeaway' | 'dine-in'
  /** فاضي = قائمة عامة لكل العملاء · مليان = قائمة خاصة بالعميل ده */
  customerId?: ID
}

export interface WholesaleOrder {
  id: ID
  businessId: ID
  branchId: ID
  customerId: ID
  number: string
  status: 'quote' | 'confirmed' | 'invoiced' | 'paid' | 'cancelled'
  lines: { productId: ID; name: string; qty: number; price: number }[]
  subtotal: number
  tax: number
  total: number
  paid: number
  terms: PaymentTerms
  dueDate?: string
  notes?: string
  createdAt: string
}

/* ---------------- Staff / payroll ---------------- */
export interface WorkShift {
  id: ID
  businessId: ID
  branchId: ID
  userId: ID
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number
  start: string
  end: string
  active: boolean
}

export interface Attendance {
  id: ID
  businessId: ID
  branchId: ID
  userId: ID
  date: string
  checkIn?: string
  checkOut?: string
  lateMinutes: number
  overtimeMinutes: number
  note?: string
}

export interface Advance {
  id: ID
  businessId: ID
  userId: ID
  amount: number
  date: string
  /** how much has been deducted from payroll so far */
  deducted: number
  note?: string
}

export interface PayrollLine {
  id: ID
  businessId: ID
  branchId: ID
  userId: ID
  month: string
  basic: number
  allowances: number
  overtime: number
  deductions: number
  advanceDeduction: number
  net: number
  status: 'draft' | 'paid'
  createdAt: string
}

export type TranslationMap = Record<string, { name: string; description?: string }>

export interface Category {
  id: ID
  businessId: ID
  name: string
  sort: number
  color?: string
  /** Per-language names from the menu template (ar/en/de/fr). */
  translations?: TranslationMap
  /** Optional parent category: main → sub → sub-sub. */
  parentId?: ID
}

export interface ModifierOption {
  id: ID
  name: string
  price: number
  cost?: number
}

export interface ModifierGroup {
  id: ID
  businessId: ID
  name: string
  required: boolean
  multiple: boolean
  maxSelect?: number
  options: ModifierOption[]
}

export interface StockItem {
  id: ID
  businessId: ID
  branchId?: ID
  /** رصيد كل فرع على حدة: { branchId: qty } — الترحيل بيحط الرصيد القديم على الفرع الرئيسي */
  stockByBranch?: Record<string, number>
  sku: string
  name: string
  translations?: TranslationMap
  /** كجم / جرام / لتر / مل / قطعة / علبة / كرتونة */
  unit: string
  description?: string
  cost: number
  qty: number
  minQty: number
  categoryId?: ID
  active: boolean
  /** produced in-house (prep item) — its cost can come from its own recipe */
  produced?: boolean
}

export interface RecipeLine {
  id: ID
  businessId: ID
  /** product (or prep stock item when ownerType = 'stock') */
  ownerType: 'product' | 'stock'
  ownerId: ID
  stockItemId: ID
  qty: number
}

export interface Product {
  id: ID
  businessId: ID
  kind: 'product' | 'service'
  name: string
  description?: string
  categoryId?: ID
  price: number
  cost: number
  stock: number
  /** رصيد كل فرع على حدة — أي فرع مالوش قيمة بياخد الباقي من رصيد الصنف الإجمالي */
  branchStock?: Record<ID, number>
  /** سعر خاص لكل فرع — الفرع اللي مالوش سعر بياخد السعر العام */
  branchPrices?: Record<ID, number>
  /** إتاحة الصنف لكل فرع — الفرع اللي مالوش قيمة بياخد `active` العام */
  branchAvailability?: Record<ID, boolean>
  trackStock: boolean
  /** بيتباع بالوزن (كيلو) — الكاشير بيدخل الوزن أو باركود الميزان */
  soldByWeight?: boolean
  /** رقم الصنف على الميزان (PLU) — 5 أرقام */
  plu?: string
  lowStock: number
  unit?: string
  calories?: number
  taxRate?: number
  translations?: TranslationMap
  sku: string
  barcode?: string
  /** الأحجام/الأنواع: كل متغير بسعره وباركوده — لو موجودة، الكاشير بيسأل يختار */
  variants?: ProductVariant[]
  active: boolean
  color?: string
  image?: string
  /** true = the typed cost wins; false/undefined = cost is computed from the recipe */
  fixedCost?: boolean
  /** A service shows in the appointment book only when it is meant to be booked. */
  bookable?: boolean
  modifierGroupIds: ID[]
  durationMin?: number
  quotaUnit?: 'day' | 'month' | 'none'
  staffIds?: ID[]
}

export interface ComboItem {
  productId: ID
  qty: number
}

export interface Combo {
  id: ID
  businessId: ID
  name: string
  price: number
  items: ComboItem[]
  active: boolean
}

export interface Customer {
  id: ID
  businessId: ID
  name: string
  phone?: string
  /** delivery address captured from a website order */
  address?: string
  email?: string
  birthday?: string
  nationalId?: string
  notes?: string
  points: number
  balance: number
  visits: number
  totalSpent: number
  lastVisit?: string
  inviteCode?: string
  invitedBy?: string
  tags?: string[]
  /** wholesale (B2B) profile */
  isWholesale?: boolean
  companyName?: string
  commercialRegister?: string
  taxNumber?: string
  creditLimit?: number
  terms?: PaymentTerms
  priceListId?: ID
  createdAt: string
}

export interface Supplier {
  id: ID
  businessId: ID
  name: string
  phone?: string
  notes?: string
}

export interface Expense {
  id: ID
  businessId: ID
  branchId?: ID
  date: string
  category: string
  amount: number
  note?: string
  staffId?: ID
}

export type PaymentMethod = 'cash' | 'card' | 'wallet' | 'pos' | 'account' | 'gift' | 'points'

export const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'كاش' },
  { key: 'wallet', label: 'محفظة إلكترونية' },
  { key: 'card', label: 'كارت بنكي' },
  { key: 'pos', label: 'ماكينة POS' },
  { key: 'account', label: 'على الحساب' },
  { key: 'gift', label: 'بطاقة هدايا' },
  { key: 'points', label: 'نقاط' }
]

export type OrderType = 'dine-in' | 'takeaway' | 'delivery'

export const ORDER_TYPES: { key: OrderType; label: string }[] = [
  { key: 'dine-in', label: 'صالة' },
  { key: 'takeaway', label: 'تيك أواي' },
  { key: 'delivery', label: 'توصيل' }
]

export interface CartMod {
  groupId: ID
  groupName: string
  optionId: ID
  name: string
  price: number
}

export interface ProductVariant {
  id: ID
  name: string
  price: number
  cost?: number
  barcode?: string
  sku?: string
}

export interface CartLine {
  id: ID
  productId: ID
  /** المتغير المختار (حجم/نوع) لو الصنف ليه متغيرات */
  variantId?: ID
  variantName?: string
  name: string
  price: number
  cost: number
  qty: number
  note?: string
  mods: CartMod[]
  trackStock?: boolean
  /** السطر ده بالوزن: الكمية بالكيلو */
  soldByWeight?: boolean
  /** الكاشير عدّل السعر بنفسه: إعادة تسعير القناة مايلمسوش */
  manual?: boolean
  /** 517: الصنف ده مالوش وصفة — مفيش خصم مخزون ولا تكلفة محسوبة */
  noRecipe?: boolean
}

export type SaleStatus = 'paid' | 'held' | 'refunded' | 'partial' | 'void'
/** 351: حالة الاسترجاع منفصلة عن حالة الدفع */
export type RefundStatus = 'refunded' | 'partially_refunded'

export interface Sale {
  id: ID
  businessId: ID
  branchId?: ID
  number: number
  /**
   * 487: عدّاد المستند (ICV) — رقم صحيح يبدأ من 1 وبيزيد واحد لكل مستند على
   * **الجهاز/الشهادة**، أرقام بس، مبيتصفّرش ومبيتكررش ومبيتغيرش أبدًا بعد الحفظ
   * (حتى لو رقم الفاتورة اتغيّر في دمج المزامنة). متطلبات ZATCA (KSA-16).
   */
  icv?: number
  /** Why the invoice was voided / refunded, and by whom — kept for the void log. */
  voidReason?: string
  voidedBy?: string
  voidedAt?: string
  /** 517: تكلفة البيع (COGS) وقت الفاتورة — من وصفة كل صنف × تكلفة المكوّن */
  cogs?: number
  refundStatus?: RefundStatus
  refundedBy?: string
  refundedAt?: string
  at: string
  lines: CartLine[]
  subtotal: number
  discount: number
  discountType: 'none' | 'percent' | 'fixed'
  discountValue: number
  couponCode?: string
  tax: number
  tip: number
  total: number
  orderType: OrderType
  payments: { method: PaymentMethod; amount: number }[]
  /**
   * حالة دفع الطلب الأونلاين. «مش محصّل» معناها الفاتورة معلّقة لحد ما
   * التحصيل يتأكد؛ الطلب الكاش بيتحسب مدفوع عند التسليم.
   */
  payment?: {
    method: PaymentMethod
    provider?: 'paymob'
    status: 'unpaid' | 'paid' | 'failed' | 'refunded'
    /** رقم العملية من مزود الدفع */
    ref?: string
    paidAt?: string
  }
  staffId: ID
  staffName: string
  customerId?: ID
  customerName?: string
  tableId?: ID
  tableName?: string
  note?: string
  status: SaleStatus
  /** حالة التحضير في شاشة المطبخ */
  kitchen?: 'new' | 'preparing' | 'ready' | 'served'
  /** توقيع ZATCA المرحلة التانية للفاتورة (hash + signature + QR تسعة حقول) */
  zatca?: ZatcaSigned
  /** 556: إشعارات دائن (مرتجعات) — مستند مستقل بسلسلته، مربوط بالفاتورة دي */
  creditNotes?: {
    uuid: string
    icv?: number
    hash: string
    pih: string
    at: string
    /** مبلغ سالب — إشعار دائن */
    amount: number
    reason?: string
    by?: string
    status: 'pending-certificate' | 'signed' | 'sent'
  }[]
  /** 518: سلسلة ZATCA — UUID + ICV + hash + PIH (الأساس قبل الشهادة) */
  zatcaChain?: { uuid: string; hash: string; pih: string; icv?: number; at: string; status: 'pending-certificate' | 'signed' | 'sent' }
  /** وقت ما المطبخ بدأ التحضير ووقت ما خلّص — لمتوسط زمن التحضير */
  kitchenAt?: string
  readyAt?: string
  refundedAmount: number
  /** 459: كل استرجاع جزئي بحركة مستقلة — مش آخر واحد بس */
  refunds?: { at: string; amount: number; reason?: string; by?: string }[]
  source: 'pos' | 'qr' | 'booking' | 'online'
  synced: boolean
  shiftId?: ID
  createdAt: string
}

/** طريقة دفع يعرّفها العميل بنفسه — كاش/إنستا بي/محفظة/تحويل بنكي/أخرى. تسجيل ومتابعة فقط، مفيش فلوس بتتحرك. */
export interface PaymentAccount {
  id: ID
  businessId: ID
  name: string
  kind: 'cash' | 'instapay' | 'wallet' | 'card' | 'bank' | 'other'
  active: boolean
  /** الطرق الثلاثة الافتراضية — تتعدّل وتتعطّل، بس مش بتتحذف */
  system?: boolean
  /** رقم المحفظة أو الحساب، اختياري */
  ref?: string
  note?: string
}

/** معاملة ملك الدفع: داخلة أو خارجة، مربوطة بفاتورة أو مستقلة. */
export interface PaymentTxn {
  id: ID
  businessId: ID
  branchId?: ID
  at: string
  methodId: ID
  methodName: string
  methodKind: PaymentAccount['kind']
  direction: 'in' | 'out'
  amount: number
  /** نوع المستند المرتبط: فاتورة، أمر شراء، أو أي نوع مرتجع/مردود/استبدال */
  invoiceType?: 'sale' | 'purchase' | 'saleReturn' | 'purchaseReturn' | 'refund' | 'exchange' | 'expense' | 'wholesale'
  /** الكاش: المدفوع من العميل */
  cashReceived?: number
  /** الكاش: الباقي اللي اترجع للعميل */
  change?: number
  invoiceId?: ID
  invoiceNumber?: number
  ref?: string
  note?: string
  status: 'done' | 'pending' | 'cancelled'
  staffId?: ID
  staffName?: string
}

export interface Shift {
  id: ID
  businessId: ID
  branchId?: ID
  staffId: ID
  staffName: string
  /** 470: مين فتح ومين قفل — على صف الوردية نفسه مش على السجل بس */
  openedBy?: ID
  openedByName?: string
  closedBy?: ID
  closedByName?: string
  /** 472: الجهاز اللي اتفتحت منه الوردية (الدرج مربوط بالجهاز) */
  deviceId?: string
  openedAt: string
  closedAt?: string
  openingCash: number
  closingCash?: number
  expectedCash?: number
  difference?: number
  note?: string
  status: 'open' | 'closed'
}

export interface StockMove {
  id: ID
  businessId: ID
  productId: ID
  productName: string
  /** set when the movement belongs to an inventory material instead of a sellable product */
  itemId?: ID
  type: 'in' | 'out' | 'adjust' | 'sale' | 'refund' | 'receive' | 'transfer' | 'waste'
  qty: number
  reason?: string
  at: string
  staffName?: string
  refId?: string
  /** في التحويل بين الفروع: الفرع اللي الحركة طالعة منه */
  fromBranchId?: ID
  /** في التحويل بين الفروع: الفرع اللي الحركة داخلة له */
  toBranchId?: ID
  /** قيمة الهالك وقت التسجيل (للتقارير) */
  cost?: number
  /** الفرع اللي الحركة حصلت فيه */
  branchId?: ID
}

export interface PurchaseLine {
  productId: ID
  name: string
  qty: number
  cost: number
}

export interface PurchaseOrder {
  id: ID
  businessId: ID
  number: number
  /** دفعات مسجّلة على أمر الشراء من ملك الدفع */
  payments?: { method: string; amount: number }[]
  supplierId?: ID
  supplierName?: string
  at: string
  status: 'draft' | 'ordered' | 'received'
  lines: PurchaseLine[]
  total: number
  note?: string
}

export interface TableSection {
  id: ID
  businessId: ID
  branchId?: ID
  name: string
  sort: number
  color?: string
  active: boolean
}

export interface DiningTable {
  id: ID
  businessId: ID
  branchId?: ID
  name: string
  zone: string
  /** preferred: id of the section the table sits in (zone keeps older data working) */
  sectionId?: ID
  code?: string
  active?: boolean
  /** 463: سعر ساعة الجلسة على الطاولة — فاضي معناها جلسة وقت بس من غير فلوس */
  hourlyRate?: number
  seats: number
  status: 'free' | 'occupied' | 'reserved'
  saleId?: ID
  seatedAt?: string
}

export interface Reservation {
  id: ID
  businessId: ID
  branchId?: ID
  tableId?: ID
  customerName: string
  phone?: string
  date: string
  time: string
  partySize: number
  /** children coming with the party — kept from the online booking request */
  kids?: number
  status: 'booked' | 'seated' | 'cancelled' | 'done'
  note?: string
}

export interface WaitEntry {
  id: ID
  businessId: ID
  name: string
  phone?: string
  partySize: number
  at: string
  status: 'waiting' | 'seated' | 'left'
}

export interface Appointment {
  id: ID
  businessId: ID
  branchId: ID
  serviceIds: ID[]
  serviceNames: string
  staffId: ID
  staffName: string
  chairNo: number
  customerId?: ID
  customerName: string
  phone?: string
  date: string
  start: string
  end: string
  durationMin: number
  status: 'booked' | 'done' | 'cancelled' | 'noshow'
  price: number
  source: 'pos' | 'online'
  note?: string
  createdAt: string
}

export interface Plan {
  id: ID
  businessId: ID
  name: string
  price: number
  months: number
  quotaPerDay?: number
  quotaLabel?: string
  active: boolean
}

export interface Member {
  id: ID
  businessId: ID
  name: string
  phone?: string
  customerId?: ID
  planId: ID
  startDate: string
  endDate: string
  status: 'active' | 'frozen' | 'expired'
  frozenAt?: string
  note?: string
  createdAt: string
}

export interface CheckIn {
  id: ID
  businessId: ID
  memberId: ID
  memberName: string
  at: string
  note?: string
}

export interface Device {
  id: ID
  businessId: ID
  /** الفرع اللي الجهاز واقف فيه — الجلسات بتتحسب على فرعها */
  branchId?: ID
  name: string
  zone: string
  hourlyRate: number
  status: 'free' | 'busy'
  sessionId?: ID
}

export interface TimeSession {
  id: ID
  businessId: ID
  branchId?: ID
  /** 463: جلسة على طاولة — بتتحسب على سعر ساعة الطاولة لو محدد */
  tableId?: ID
  deviceId: ID
  deviceName: string
  customerName?: string
  startedAt: string
  endedAt?: string
  hourlyRate: number
  total?: number
  saleId?: ID
  status: 'running' | 'closed'
}

export interface Coupon {
  id: ID
  businessId: ID
  code: string
  type: 'percent' | 'fixed'
  value: number
  minTotal: number
  active: boolean
  usedCount: number
  customerId?: ID
  categoryId?: ID
  expiresAt?: string
  /** P0-7: الكوبون يتستخدم مرة واحدة لكل عميل */
  perCustomer?: boolean
  /** P0-7: أقصى عدد استخدامات كلي للكوبون */
  maxUses?: number
  /** P0-7: أقصى مبلغ خصم مهما كان النسبة */
  maxDiscount?: number
}

export interface OwnerAlert {
  id: ID
  businessId: ID
  kind: 'birthday' | 'expiry' | 'lowstock' | 'reservation' | 'appointment' | 'system'
  title: string
  body: string
  at: string
  read: boolean
  refId?: string
}

export interface RolePreset {
  id: ID
  name: string
  base: Role
  permissions: Permission[]
  system?: boolean
}

export interface DiagRow {
  id: string
  at: string
  kind: string
  target: string
  detail?: string
}

/** تقرير بيمشي في السلسلة الإدارية: مستني → معتمد → مقفول، أو مرجوع لصاحبه */
export type ReportStatus = 'pending' | 'approved' | 'returned' | 'closed' | 'canceled'
export type ReportKind = 'shift-close' | 'daily' | 'monthly' | 'purchase'
export type ReportAction = 'submit' | 'approve' | 'return' | 'self-approve' | 'cancel'

export interface ReportStep {
  userId: ID
  at: string
  action: ReportAction
  note?: string
}

export interface Report {
  id: ID
  businessId: ID
  branchId: ID
  kind: ReportKind
  periodFrom: string
  periodTo: string
  shiftId?: ID
  submittedBy: ID
  submittedAt: string
  /** لقطة وقت التقديم — الأرقام ما بتتغيرش بعد كده */
  totals: { sales: number; cash: number; card: number; refunds: number; expenses: number; purchases: number; discount: number; difference: number }
  status: ReportStatus
  /** مين المفروض يعتمد دلوقتي (userId من السلسلة) */
  step?: ID
  trail: ReportStep[]
  note?: string
  updatedAt?: string
}

export interface Tables {
  users: User[]
  businesses: Business[]
  branches: Branch[]
  categories: Category[]
  products: Product[]
  modifierGroups: ModifierGroup[]
  combos: Combo[]
  customers: Customer[]
  suppliers: Supplier[]
  expenses: Expense[]
  sales: Sale[]
  paymentAccounts: PaymentAccount[]
  paymentTxns: PaymentTxn[]
  shifts: Shift[]
  reports: Report[]
  stockMoves: StockMove[]
  purchaseOrders: PurchaseOrder[]
  tables: DiningTable[]
  tableSections: TableSection[]
  brands: Brand[]
  reservations: Reservation[]
  waitlist: WaitEntry[]
  appointments: Appointment[]
  plans: Plan[]
  members: Member[]
  checkIns: CheckIn[]
  devices: Device[]
  sessions: TimeSession[]
  coupons: Coupon[]
  pointsTxns: PointsTxn[]
  manualEntries: ManualEntry[]
  /** 349: سجل العمليات بيتزامن مع السحابة عشان أي مدير يشوفه من أي جهاز */
  auditLog: AuditRow[]
  /**
   * 490: سجل تشخيص منفصل — ضوضاء المزامنة (تعارضات، إعادة ترقيم، حجوزات بلوكات)
   * مكانها هنا، مش في سجل العمليات اللي المدير بيراجعه. مبيتزامنش ومحدود.
   */
  diagnostics?: DiagRow[]
  purchaseInvoices: PurchaseInvoice[]
  alerts: OwnerAlert[]
  rolePresets: RolePreset[]
  priceLists: PriceList[]
  wholesaleOrders: WholesaleOrder[]
  workShifts: WorkShift[]
  attendance: Attendance[]
  advances: Advance[]
  payroll: PayrollLine[]
  stockItems: StockItem[]
  stockCategories: Category[]
  recipes: RecipeLine[]
  platform: {
    currency: string
    taxRate: number
    /** Platform-level identity (King POS itself), set by the platform owner only. */
    brandName?: string
    brandLogo?: string
    brandAccent?: string
    brandMode?: 'dark' | 'light'
    /** where a business owner asks to renew — shown on their subscription card */
    contactPhone?: string
    plans: { id: string; name: string; price: number; maxBranches: number; maxUsers: number; modules: string[] }[]
    availableLocales?: string[]
    localesVersion?: number
    templates: { id: string; name: string; note: string }[]
  }
}

export type TableName = keyof Tables
