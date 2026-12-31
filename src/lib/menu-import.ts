import type { Category, ID, ModifierGroup, Product } from './types'
import { uid } from './utils'

export const MENU_COLUMNS = [
  'النوع',
  'الكود',
  'التصنيف الأب',
  'الاسم عربي',
  'الاسم إنجليزي',
  'الاسم ألماني',
  'الاسم فرنسي',
  'الوصف عربي',
  'الوصف إنجليزي',
  'الوصف ألماني',
  'الوصف فرنسي',
  'السعر',
  'سعر التكلفة',
  'الوحدة',
  'السعرات',
  'الضريبة %',
  'صورة عربي',
  'صورة إنجليزي',
  'صورة ألماني',
  'صورة فرنسي',
  'الترتيب',
  'الحالة',
  'إلزامي',
  'متعدد',
  'الحد الأدنى',
  'الحد الأعلى',
  'سعر إضافي',
  'المجموعة',
  'المنتج المرتبط',
  'الكمية في الوصفة',
  'حد المخزون الأدنى'
] as const

export const LANG_CODES = ['ar', 'en', 'de', 'fr'] as const
export type LangCode = (typeof LANG_CODES)[number]
export const LANG_LABEL: Record<LangCode, string> = { ar: 'عربي', en: 'إنجليزي', de: 'ألماني', fr: 'فرنسي' }

const TYPE_MAP: Record<string, 'category' | 'product' | 'group' | 'option' | 'stock'> = {
  'تصنيف': 'category',
  'تصنيفات': 'category',
  category: 'category',
  'منتج': 'product',
  'صنف': 'product',
  product: 'product',
  'مجموعة': 'group',
  'مجموعه': 'group',
  group: 'group',
  'خيار': 'option',
  option: 'option',
  'مخزون': 'stock',
  'مادة': 'stock',
  stock: 'stock'
}

export type ImportError = { row: number; column: string; message: string }
export type ImportWarning = { row: number; message: string }

export type ImportResult = {
  ok: boolean
  errors: ImportError[]
  warnings: ImportWarning[]
  summary: { categories: number; products: number; groups: number; options: number; stock: number }
  data?: { categories: Category[]; products: Product[]; groups: ModifierGroup[] }
}

/** Minimal RFC4180 CSV parser (quotes, commas inside quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
      continue
    }
    if (ch === '"') {
      quoted = true
    } else if (ch === ',' || ch === ';') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch === '\r') {
      // ignore, handled by \n
    } else cell += ch
  }
  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const num = (v?: string) => {
  if (v === undefined) return NaN
  const t = String(v).replace(/[^\d.,-]/g, '').replace(/,/g, '')
  return t === '' ? NaN : Number(t)
}
const isUrl = (v: string) => /^https?:\/\/\S+$/i.test(v.trim())
const yes = (v?: string) => ['نعم', 'yes', 'true', '1', '✓'].includes(String(v || '').trim().toLowerCase())

export function importMenu(opts: {
  rows: string[][]
  businessId: ID
  existingCategories: Category[]
  existingProducts: Product[]
  existingGroups: ModifierGroup[]
  requiredLanguages: LangCode[]
}): ImportResult {
  const { rows, businessId, existingCategories, existingProducts, existingGroups, requiredLanguages } = opts
  const errors: ImportError[] = []
  const warnings: ImportWarning[] = []
  const summary = { categories: 0, products: 0, groups: 0, options: 0, stock: 0 }

  if (rows.length < 2) {
    return { ok: false, errors: [{ row: 1, column: '—', message: 'الملف فاضي أو فيه عنوان بس' }], warnings, summary }
  }

  const header = rows[0].map((h) => h.trim())
  const idx = (name: string) => header.findIndex((h) => h.replace(/\s+/g, ' ').trim() === name)
  const missingCols = MENU_COLUMNS.filter((c) => idx(c) === -1)
  if (missingCols.length) {
    missingCols.forEach((c) => errors.push({ row: 1, column: c, message: 'عمود ناقص في الشيت' }))
    return { ok: false, errors, warnings, summary }
  }
  const col = (r: string[], name: string) => (r[idx(name)] ?? '').trim()

  const newCats: Category[] = []
  const newProducts: Product[] = []
  const newGroups: ModifierGroup[] = []
  const seenCodes = new Set(existingProducts.map((p) => p.sku.toLowerCase()).filter(Boolean))
  const catByName = new Map<string, Category>()
  existingCategories.forEach((c) => catByName.set(c.name.trim(), c))

  const pendingOptions: { group: string; name: string; price: number; row: number }[] = []
  const productGroupLinks: { product: string; group: string; row: number }[] = []

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    const rowNo = i + 1
    const rawType = col(r, 'النوع')
    const type = TYPE_MAP[rawType.toLowerCase()] || TYPE_MAP[rawType]
    if (!type) {
      errors.push({ row: rowNo, column: 'النوع', message: `نوع غير معروف «${rawType}» — استخدم تصنيف/منتج/مجموعة/خيار/مخزون` })
      continue
    }
    const code = col(r, 'الكود')
    const ar = col(r, 'الاسم عربي')

    // ---- language checks (Arabic always required, others follow the business languages) ----
    const langsToCheck = requiredLanguages.length ? requiredLanguages : (['ar'] as LangCode[])
    for (const lang of langsToCheck) {
      const nameCol = `الاسم ${LANG_LABEL[lang]}`
      if (!col(r, nameCol)) errors.push({ row: rowNo, column: nameCol, message: `الاسم ${LANG_LABEL[lang]} ناقص` })
    }
    for (const lang of LANG_CODES) {
      const img = col(r, `صورة ${LANG_LABEL[lang]}`)
      if (img && !isUrl(img)) errors.push({ row: rowNo, column: `صورة ${LANG_LABEL[lang]}`, message: 'لينك الصورة مش صالح (لازم يبدأ بـ http)' })
    }

    if (type === 'category') {
      if (!code) errors.push({ row: rowNo, column: 'الكود', message: 'كود التصنيف (SKU) مطلوب' })
      const parentName = col(r, 'التصنيف الأب')
      if (parentName && !catByName.has(parentName)) {
        errors.push({ row: rowNo, column: 'التصنيف الأب', message: `التصنيف الأب «${parentName}» مش موجود` })
      }
      const cat: Category = {
        id: uid('c'),
        businessId,
        name: ar,
        sort: Number.isFinite(num(col(r, 'الترتيب'))) ? num(col(r, 'الترتيب')) : newCats.length + 1,
        color: '#94a3b8',
        parentId: parentName ? catByName.get(parentName)?.id : undefined,
        translations: Object.fromEntries(
          LANG_CODES.map((l) => [l, { name: col(r, `الاسم ${LANG_LABEL[l]}`) || ar }])
        )
      }
      newCats.push(cat)
      catByName.set(ar, cat)
      summary.categories++
      continue
    }

    if (type === 'group') {
      const name = ar
      if (!name) errors.push({ row: rowNo, column: 'الاسم عربي', message: 'اسم المجموعة مطلوب' })
      const g: ModifierGroup = {
        id: uid('mg'),
        businessId,
        name,
        required: yes(col(r, 'إلزامي')),
        multiple: yes(col(r, 'متعدد')),
        maxSelect: Number.isFinite(num(col(r, 'الحد الأعلى'))) ? num(col(r, 'الحد الأعلى')) : undefined,
        options: []
      }
      newGroups.push(g)
      summary.groups++
      continue
    }

    if (type === 'option') {
      const groupName = col(r, 'المجموعة')
      if (!groupName) {
        errors.push({ row: rowNo, column: 'المجموعة', message: 'اسم المجموعة مطلوب للخيار' })
        continue
      }
      const price = num(col(r, 'سعر إضافي'))
      if (col(r, 'سعر إضافي') && !Number.isFinite(price)) {
        errors.push({ row: rowNo, column: 'سعر إضافي', message: 'سعر الإضافة مش رقم' })
      }
      pendingOptions.push({ group: groupName, name: ar, price: Number.isFinite(price) ? price : 0, row: rowNo })
      summary.options++
      continue
    }

    // ---- product / stock ----
    if (!code) errors.push({ row: rowNo, column: 'الكود', message: 'كود الصنف (SKU/باركود) مطلوب' })
    else if (seenCodes.has(code.toLowerCase())) errors.push({ row: rowNo, column: 'الكود', message: `الكود «${code}» مكرر` })
    else seenCodes.add(code.toLowerCase())

    const priceRaw = col(r, 'السعر')
    const price = num(priceRaw)
    if (type === 'product' && !priceRaw) errors.push({ row: rowNo, column: 'السعر', message: 'السعر مطلوب' })
    else if (priceRaw && (!Number.isFinite(price) || price < 0)) errors.push({ row: rowNo, column: 'السعر', message: 'السعر مش رقم صحيح' })

    const catName = col(r, 'التصنيف الأب')
    if (type === 'product' && !catName) errors.push({ row: rowNo, column: 'التصنيف الأب', message: 'التصنيف مطلوب للصنف' })
    if (catName && !catByName.has(catName)) errors.push({ row: rowNo, column: 'التصنيف الأب', message: `التصنيف «${catName}» مش موجود في الشيت ولا في النظام` })

    const cost = num(col(r, 'سعر التكلفة'))
    if (col(r, 'سعر التكلفة') && !Number.isFinite(cost)) errors.push({ row: rowNo, column: 'سعر التكلفة', message: 'التكلفة مش رقم' })

    const p: Product = {
      id: uid('p'),
      businessId,
      kind: 'product',
      name: ar,
      description: col(r, 'الوصف عربي') || undefined,
      categoryId: catName ? catByName.get(catName)?.id : undefined,
      price: Number.isFinite(price) ? price : 0,
      cost: Number.isFinite(cost) ? cost : 0,
      stock: type === 'stock' ? 0 : 0,
      trackStock: type === 'stock' || yes(col(r, 'الحالة')) === false ? type === 'stock' : false,
      lowStock: Number.isFinite(num(col(r, 'حد المخزون الأدنى'))) ? num(col(r, 'حد المخزون الأدنى')) : 5,
      unit: col(r, 'الوحدة') || undefined,
      calories: Number.isFinite(num(col(r, 'السعرات'))) ? num(col(r, 'السعرات')) : undefined,
      taxRate: Number.isFinite(num(col(r, 'الضريبة %'))) ? num(col(r, 'الضريبة %')) : undefined,
      active: col(r, 'الحالة') ? yes(col(r, 'الحالة')) || col(r, 'الحالة').includes('نشط') : true,
      sku: code,
      modifierGroupIds: [],
      translations: Object.fromEntries(
        LANG_CODES.map((l) => [
          l,
          { name: col(r, `الاسم ${LANG_LABEL[l]}`) || ar, description: col(r, `الوصف ${LANG_LABEL[l]}`) || undefined }
        ])
      )
    }
    const linkedGroup = col(r, 'المجموعة')
    if (linkedGroup) productGroupLinks.push({ product: p.id, group: linkedGroup, row: rowNo })
    newProducts.push(p)
    if (type === 'stock') summary.stock++
    else summary.products++
  }

  // attach options to their groups
  for (const o of pendingOptions) {
    const g = newGroups.find((x) => x.name === o.group) || existingGroups.find((x) => x.name === o.group)
    if (!g) {
      errors.push({ row: o.row, column: 'المجموعة', message: `المجموعة «${o.group}» مش موجودة` })
      continue
    }
    if (!newGroups.includes(g)) {
      // existing group: clone into the new set so the import never mutates in place
      const clone: ModifierGroup = { ...g, options: [...g.options] }
      newGroups.push(clone)
      clone.options.push({ id: uid('mo'), name: o.name, price: o.price })
    } else {
      g.options.push({ id: uid('mo'), name: o.name, price: o.price })
    }
  }

  // link products to groups
  for (const link of productGroupLinks) {
    const g = newGroups.find((x) => x.name === link.group) || existingGroups.find((x) => x.name === link.group)
    if (!g) {
      errors.push({ row: link.row, column: 'المجموعة', message: `المجموعة «${link.group}» مش موجودة` })
      continue
    }
    const prod = newProducts.find((p) => p.id === link.product)
    if (prod && !prod.modifierGroupIds.includes(g.id)) prod.modifierGroupIds.push(g.id)
  }

  if (newProducts.length === 0 && newCats.length === 0 && newGroups.length === 0 && errors.length === 0) {
    warnings.push({ row: 0, message: 'الشيت مفيهوش صفوف بيانات' })
  }

  return { ok: errors.length === 0, errors, warnings, summary, data: { categories: newCats, products: newProducts, groups: newGroups } }
}

export function templateCsv(): string {
  const rows = [
    [...MENU_COLUMNS],
    ['تصنيف', 'CAT-HOT', '', 'مشروبات ساخنة', 'Hot Drinks', 'Heißgetränke', 'Boissons chaudes', '', '', '', '', '', '', '', '', '', '', '', '', '', '1', 'نشط', '', '', '', '', '', '', '', '', ''],
    ['تصنيف', 'CAT-COFFEE', 'مشروبات ساخنة', 'قهوة', 'Coffee', 'Kaffee', 'Café', '', '', '', '', '', '', '', '', '', '', '', '', '', '1', 'نشط', '', '', '', '', '', '', '', '', ''],
    ['منتج', 'P-1001', 'قهوة', 'قهوة تركي', 'Turkish Coffee', 'Türkischer Kaffee', 'Café turc', 'قهوة تركي على الرمل', 'Turkish coffee on sand', 'Türkischer Kaffee auf Sand', 'Café turc sur sable', '25', '7', 'كوب', '5', '14', '', '', '', '', '1', 'نشط', '', '', '', '', '', 'حجم', '', '', ''],
    ['مجموعة', 'GRP-SIZE', '', 'الحجم', 'Size', 'Größe', 'Taille', '', '', '', '', '', '', '', '', '', '', '', '', '', '1', 'نشط', 'نعم', '', '', '1', '', '', '', '', ''],
    ['خيار', 'OPT-S', 'الحجم', 'صغير', 'Small', 'Klein', 'Petit', '', '', '', '', '', '', '', '', '', '', '', '', '', '1', 'نشط', '', '', '', '', '0', 'الحجم', '', '', ''],
    ['خيار', 'OPT-L', 'الحجم', 'كبير', 'Large', 'Groß', 'Grand', '', '', '', '', '', '', '', '', '', '', '', '', '', '2', 'نشط', '', '', '', '', '5', 'الحجم', '', '', ''],
    ['مخزون', 'INV-COFFEE', '', 'بن مطحون', 'Ground coffee', 'Gemahlener Kaffee', 'Café moulu', '', '', '', '', '', '180', 'كجم', '', '', '', '', '', '', '1', 'نشط', '', '', '', '', '', '', '', '', '3']
  ]
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',')).join('\r\n')
}
