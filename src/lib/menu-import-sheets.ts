import type { Category, ID, ModifierGroup, Product, RecipeLine, StockItem } from './types'
import { uid } from './utils'
import { parseCsv } from './menu-import'

export type SheetKind =
  | 'categories'
  | 'groups'
  | 'options'
  | 'productGroups'
  | 'stock'
  | 'productRecipes'
  | 'optionRecipes'
  | 'collections'
  | 'subcollections'
  | 'guide'
  | 'unknown'

export type SheetFile = { name: string; rows: string[][] }

export type SheetError = { sheet: string; row: number; message: string }

export type SheetImportResult = {
  ok: boolean
  errors: SheetError[]
  sheets: { name: string; kind: SheetKind; rows: number }[]
  summary: { categories: number; groups: number; options: number; stock: number; recipes: number; links: number; collections: number }
  data: {
    categories: Category[]
    groups: ModifierGroup[]
    stockItems: StockItem[]
    recipes: RecipeLine[]
    productGroupLinks: { productId: ID; groupId: ID }[]
    collections: { id: ID; name: string; parentId?: ID }[]
  }
}

const norm = (v?: string) => (v || '').trim()
const lower = (v?: string) => norm(v).toLowerCase()
const num = (v?: string) => {
  const t = norm(v).replace(/[^\d.-]/g, '')
  return t === '' ? NaN : Number(t)
}
const yes = (v?: string) => ['نعم', 'yes', 'true', '1', '✓', 'مطلوب'].includes(lower(v))

/** Guess which template sheet a CSV is, from its header row. */
export function classifySheet(header: string[]): SheetKind {
  const h = header.map((x) => norm(x))
  const has = (s: string) => h.includes(s)
  if (has('العمود / المرجع') || has('العمود')) return 'guide'
  if (has('اسم المادة عربي')) return 'stock'
  if (has('اسم الخيار عربي')) return 'options'
  if (has('اسم المجموعة عربي') && has('نوع المجموعة')) return 'collections'
  if (has('اسم المجموعة الفرعية عربي')) return 'subcollections'
  if (has('اسم المجموعة عربي')) return 'groups'
  if (has('كود الخيار') && has('كود المادة')) return 'optionRecipes'
  if (has('كود الصنف') && has('كود المادة')) return 'productRecipes'
  if (has('كود الصنف') && has('المجموعة')) return 'productGroups'
  if (has('SKU') && has('التصنيف الأب')) return 'categories'
  if (has('SKU') && has('الاسم عربي')) return 'categories'
  return 'unknown'
}

export function importSheets(opts: {
  files: SheetFile[]
  businessId: ID
  categories: Category[]
  products: Product[]
  groups: ModifierGroup[]
  stockItems: StockItem[]
  requiredLanguages: string[]
}): SheetImportResult {
  const { files, businessId, categories, products, groups, stockItems, requiredLanguages } = opts
  const errors: SheetError[] = []
  const out: SheetImportResult['data'] = { categories: [], groups: [], stockItems: [], recipes: [], productGroupLinks: [], collections: [] }
  const summary = { categories: 0, groups: 0, options: 0, stock: 0, recipes: 0, links: 0, collections: 0 }
  const sheets: SheetImportResult['sheets'] = []

  const catByName = new Map(categories.map((c) => [c.name, c] as const))
  const catBySku = new Map<string, Category>()
  const stockBySku = new Map(stockItems.map((s) => [lower(s.sku), s] as const))
  const productBySku = new Map(products.map((p) => [lower(p.sku), p] as const))
  const groupByName = new Map(groups.map((g) => [g.name, g] as const))
  const langCols = ['عربي', 'إنجليزي', 'ألماني', 'فرنسي'] as const

  const tr = (r: string[], idx: (n: string) => number, base: string) => {
    const map: Record<string, { name: string }> = {}
    for (const l of langCols) {
      const v = norm(r[idx(`${base} ${l}`)])
      if (v) map[l === 'عربي' ? 'ar' : l === 'إنجليزي' ? 'en' : l === 'ألماني' ? 'de' : 'fr'] = { name: v }
    }
    return map
  }

  for (const file of files) {
    if (!file.rows.length) {
      sheets.push({ name: file.name, kind: 'unknown', rows: 0 })
      continue
    }
    const header = file.rows[0]
    const kind = classifySheet(header)
    sheets.push({ name: file.name, kind, rows: file.rows.length - 1 })
    if (kind === 'guide' || kind === 'unknown') continue
    const idx = (name: string) => header.findIndex((h) => norm(h) === name)
    const col = (r: string[], name: string) => norm(r[idx(name)])

    for (let i = 1; i < file.rows.length; i++) {
      const r = file.rows[i]
      const row = i + 1
      if (!r.some((c) => norm(c))) continue

      if (kind === 'categories') {
        const sku = col(r, 'SKU')
        const ar = col(r, 'الاسم عربي')
        if (!sku) errors.push({ sheet: file.name, row, message: 'SKU ناقص' })
        if (!ar) errors.push({ sheet: file.name, row, message: 'الاسم عربي ناقص' })
        for (const l of requiredLanguages.filter((x) => x !== 'ar')) {
          const label = l === 'en' ? 'إنجليزي' : l === 'de' ? 'ألماني' : 'فرنسي'
          if (!col(r, `الاسم ${label}`)) errors.push({ sheet: file.name, row, message: `الاسم ${label} ناقص` })
        }
        const parentName = col(r, 'التصنيف الأب')
        const parentCat = parentName ? catByName.get(parentName) || catBySku.get(lower(parentName)) : undefined
        if (parentName && !parentCat) {
          errors.push({ sheet: file.name, row, message: `التصنيف الأب «${parentName}» مش موجود في الشيت ولا في النظام` })
        }
        const cat: Category = {
          id: uid('c'),
          businessId,
          name: ar,
          sort: Number.isFinite(num(col(r, 'الترتيب'))) ? num(col(r, 'الترتيب')) : out.categories.length + 1,
          color: '#94a3b8',
          parentId: parentCat?.id,
          translations: tr(r, idx, 'الاسم') as never
        }
        out.categories.push(cat)
        catByName.set(ar, cat)
        if (sku) catBySku.set(lower(sku), cat)
        summary.categories++
        continue
      }

      if (kind === 'stock') {
        const sku = col(r, 'SKU')
        if (!sku) errors.push({ sheet: file.name, row, message: 'SKU ناقص' })
        const ar = col(r, 'اسم المادة عربي')
        if (!ar) errors.push({ sheet: file.name, row, message: 'اسم المادة عربي ناقص' })
        if (sku && stockBySku.has(lower(sku))) errors.push({ sheet: file.name, row, message: `كود المادة «${sku}» موجود بالفعل` })
        const catName = col(r, 'التصنيف')
        const item: StockItem = {
          id: uid('si'),
          businessId,
          sku,
          name: ar,
          translations: tr(r, idx, 'اسم المادة') as never,
          unit: col(r, 'الوحدة') || 'كجم',
          cost: Number.isFinite(num(col(r, 'التكلفة'))) ? num(col(r, 'التكلفة')) : 0,
          qty: Number.isFinite(num(col(r, 'الرصيد'))) ? num(col(r, 'الرصيد')) : 0,
          minQty: Number.isFinite(num(col(r, 'الحد الأدنى'))) ? num(col(r, 'الحد الأدنى')) : 0,
          active: col(r, 'الحالة') ? yes(col(r, 'الحالة')) || col(r, 'الحالة').includes('نشط') : true,
          produced: yes(col(r, 'منتَج داخلي'))
        }
        out.stockItems.push(item)
        if (sku) stockBySku.set(lower(sku), item)
        if (catName && !catByName.has(catName)) errors.push({ sheet: file.name, row, message: `تصنيف المادة «${catName}» مش موجود — ضيفه في تصنيفات المواد` })
        summary.stock++
        continue
      }

      if (kind === 'groups' || kind === 'collections') {
        const ar = col(r, 'اسم المجموعة عربي')
        if (!ar) errors.push({ sheet: file.name, row, message: 'اسم المجموعة ناقص' })
        if (kind === 'collections') {
          out.collections.push({ id: uid('col'), name: ar })
          summary.collections++
          continue
        }
        if (groupByName.has(ar)) errors.push({ sheet: file.name, row, message: `المجموعة «${ar}» مكررة` })
        const g: ModifierGroup = {
          id: uid('mg'),
          businessId,
          name: ar,
          required: yes(col(r, 'إلزامي')),
          multiple: yes(col(r, 'متعدد')),
          maxSelect: Number.isFinite(num(col(r, 'الحد الأعلى'))) ? num(col(r, 'الحد الأعلى')) : undefined,
          options: []
        }
        out.groups.push(g)
        groupByName.set(ar, g)
        summary.groups++
        continue
      }

      if (kind === 'subcollections') {
        const name = col(r, 'اسم المجموعة الفرعية عربي')
        const parent = col(r, 'المجموعة')
        if (!name) errors.push({ sheet: file.name, row, message: 'اسم المجموعة الفرعية ناقص' })
        const parentCol = out.collections.find((c) => c.name === parent)
        if (parent && !parentCol) errors.push({ sheet: file.name, row, message: `المجموعة الأم «${parent}» مش موجودة` })
        out.collections.push({ id: uid('col'), name, parentId: parentCol?.id })
        summary.collections++
        continue
      }

      if (kind === 'options') {
        const groupName = col(r, 'المجموعة')
        const ar = col(r, 'اسم الخيار عربي')
        if (!ar) errors.push({ sheet: file.name, row, message: 'اسم الخيار ناقص' })
        if (!groupName) errors.push({ sheet: file.name, row, message: 'المجموعة ناقصة' })
        const g = groupByName.get(groupName)
        if (groupName && !g) errors.push({ sheet: file.name, row, message: `المجموعة «${groupName}» مش موجودة` })
        if (g) {
          const price = num(col(r, 'سعر إضافي'))
          const cost = num(col(r, 'تكلفة الخيار'))
          g.options.push({
            id: uid('mo'),
            name: ar,
            price: Number.isFinite(price) ? price : 0,
            cost: Number.isFinite(cost) ? cost : 0
          })
          summary.options++
        }
        continue
      }

      if (kind === 'productGroups') {
        const sku = col(r, 'كود الصنف')
        const groupName = col(r, 'المجموعة')
        const prod = productBySku.get(lower(sku))
        const g = groupByName.get(groupName)
        if (!prod) errors.push({ sheet: file.name, row, message: `الصنف «${sku}» مش موجود في النظام` })
        if (!g) errors.push({ sheet: file.name, row, message: `المجموعة «${groupName}» مش موجودة` })
        if (prod && g) {
          out.productGroupLinks.push({ productId: prod.id, groupId: g.id })
          summary.links++
        }
        continue
      }

      if (kind === 'productRecipes' || kind === 'optionRecipes') {
        const ownerSku = col(r, kind === 'productRecipes' ? 'كود الصنف' : 'كود الخيار')
        const matSku = col(r, 'كود المادة')
        const qty = num(col(r, 'الكمية'))
        const mat = stockBySku.get(lower(matSku))
        if (!mat) errors.push({ sheet: file.name, row, message: `المادة «${matSku}» مش موجودة` })
        if (!Number.isFinite(qty) || qty <= 0) errors.push({ sheet: file.name, row, message: 'الكمية لازم تكون رقم أكبر من صفر' })
        if (kind === 'productRecipes') {
          const prod = productBySku.get(lower(ownerSku))
          if (!prod) errors.push({ sheet: file.name, row, message: `الصنف «${ownerSku}» مش موجود` })
          if (prod && mat && Number.isFinite(qty)) {
            out.recipes.push({ id: uid('rc'), businessId, ownerType: 'product', ownerId: prod.id, stockItemId: mat.id, qty })
            summary.recipes++
          }
        } else {
          // option recipes: attach to the option's cost via the option name lookup is out of scope for now
          if (!ownerSku) errors.push({ sheet: file.name, row, message: 'كود الخيار ناقص' })
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, sheets, summary, data: out }
}

export function readSheetFiles(texts: { name: string; text: string }[]): SheetFile[] {
  return texts.map((t) => ({ name: t.name, rows: parseCsv(t.text) }))
}
