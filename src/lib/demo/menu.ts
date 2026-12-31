// Menu, modifiers, stock, recipes for the "مثال" demo account.
import type { Category, Combo, ModifierGroup, Product, RecipeLine, StockItem } from '../types'
import { BIZ, B1, B2 } from './core'

const tr = (ar: string, en: string, de: string, fr: string) => ({
  ar: { name: ar }, en: { name: en }, de: { name: de }, fr: { name: fr }
})

type Cat = { id: string; name: string; parent?: string; color: string; en: string; de: string; fr: string }
const CATS: Cat[] = [
  { id: 'c_starter', name: 'مقبلات', color: '#f59e0b', en: 'Starters', de: 'Vorspeisen', fr: 'Entrées' },
  { id: 'c_salad', name: 'سلطات', parent: 'c_starter', color: '#10b981', en: 'Salads', de: 'Salate', fr: 'Salades' },
  { id: 'c_hot', name: 'مقبلات ساخنة', parent: 'c_starter', color: '#ef4444', en: 'Hot starters', de: 'Warme Vorspeisen', fr: 'Entrées chaudes' },
  { id: 'c_grill', name: 'مشويات', color: '#dc2626', en: 'Grill', de: 'Grill', fr: 'Grillades' },
  { id: 'c_meat', name: 'لحوم', parent: 'c_grill', color: '#b91c1c', en: 'Meat', de: 'Fleisch', fr: 'Viandes' },
  { id: 'c_poultry', name: 'دواجن', parent: 'c_grill', color: '#f97316', en: 'Poultry', de: 'Geflügel', fr: 'Volaille' },
  { id: 'c_sea', name: 'بحري', parent: 'c_grill', color: '#3b82f6', en: 'Seafood', de: 'Fisch', fr: 'Fruits de mer' },
  { id: 'c_main', name: 'أطباق رئيسية', color: '#8b5cf6', en: 'Main dishes', de: 'Hauptgerichte', fr: 'Plats principaux' },
  { id: 'c_rice', name: 'أرز ومكرونة', parent: 'c_main', color: '#a855f7', en: 'Rice and pasta', de: 'Reis und Pasta', fr: 'Riz et pâtes' },
  { id: 'c_drink', name: 'مشروبات', color: '#0ea5e9', en: 'Drinks', de: 'Getränke', fr: 'Boissons' },
  { id: 'c_hotdrink', name: 'مشروبات ساخنة', parent: 'c_drink', color: '#b45309', en: 'Hot drinks', de: 'Heißgetränke', fr: 'Boissons chaudes' },
  { id: 'c_cold', name: 'مشروبات باردة', parent: 'c_drink', color: '#0891b2', en: 'Cold drinks', de: 'Kaltgetränke', fr: 'Boissons froides' },
  { id: 'c_juice', name: 'عصائر', parent: 'c_drink', color: '#22c55e', en: 'Juices', de: 'Säfte', fr: 'Jus' },
  { id: 'c_dessert', name: 'حلويات', color: '#ec4899', en: 'Desserts', de: 'Desserts', fr: 'Desserts' },
  { id: 'c_service', name: 'خدمات', color: '#14b8a6', en: 'Services', de: 'Leistungen', fr: 'Services' }
]

export const categories: Category[] = CATS.map((c, i) => ({
  id: c.id, businessId: BIZ, name: c.name, sort: i + 1, color: c.color, parentId: c.parent,
  translations: tr(c.name, c.en, c.de, c.fr)
}))

export const stockCategories: Category[] = [
  { id: 'sc_food', businessId: BIZ, name: 'مواد غذائية', sort: 1, color: '#f59e0b', translations: tr('مواد غذائية', 'Food', 'Lebensmittel', 'Aliments') },
  { id: 'sc_meat', businessId: BIZ, name: 'لحوم ودواجن', sort: 2, color: '#ef4444', parentId: 'sc_food', translations: tr('لحوم ودواجن', 'Meat and poultry', 'Fleisch und Geflügel', 'Viandes') },
  { id: 'sc_dry', businessId: BIZ, name: 'بقالة جافة', sort: 3, color: '#84cc16', parentId: 'sc_food', translations: tr('بقالة جافة', 'Dry goods', 'Trockenware', 'Épicerie sèche') },
  { id: 'sc_drinks', businessId: BIZ, name: 'مشروبات ومكوناتها', sort: 4, color: '#3b82f6', translations: tr('مشروبات ومكوناتها', 'Drinks', 'Getränke', 'Boissons') },
  { id: 'sc_pack', businessId: BIZ, name: 'تغليف', sort: 5, color: '#94a3b8', translations: tr('تغليف', 'Packaging', 'Verpackung', 'Emballage') },
  { id: 'sc_prep', businessId: BIZ, name: 'مواد مصنعة داخليًا', sort: 6, color: '#a855f7', translations: tr('مواد مصنعة داخليًا', 'Prepared in-house', 'Hausgemacht', 'Préparé maison') }
]

type SI = { id: string; name: string; en: string; de: string; fr: string; unit: string; cost: number; qty: number; min: number; cat: string; produced?: boolean }
const STOCK: SI[] = [
  { id: 'si_beef', name: 'لحم بقري', en: 'Beef', de: 'Rindfleisch', fr: 'Bœuf', unit: 'كجم', cost: 180, qty: 42, min: 10, cat: 'sc_meat' },
  { id: 'si_lamb', name: 'ريش ضاني', en: 'Lamb chops', de: 'Lammkoteletts', fr: 'Côtelettes', unit: 'كجم', cost: 260, qty: 18, min: 5, cat: 'sc_meat' },
  { id: 'si_chicken', name: 'فراخ', en: 'Chicken', de: 'Hähnchen', fr: 'Poulet', unit: 'كجم', cost: 95, qty: 55, min: 12, cat: 'sc_meat' },
  { id: 'si_shrimp', name: 'جمبري', en: 'Shrimp', de: 'Garnelen', fr: 'Crevettes', unit: 'كجم', cost: 320, qty: 3, min: 4, cat: 'sc_meat' },
  { id: 'si_bread', name: 'عيش بلدي', en: 'Baladi bread', de: 'Fladenbrot', fr: 'Pain baladi', unit: 'قطعة', cost: 1.5, qty: 480, min: 100, cat: 'sc_dry' },
  { id: 'si_rice', name: 'أرز', en: 'Rice', de: 'Reis', fr: 'Riz', unit: 'كجم', cost: 32, qty: 60, min: 10, cat: 'sc_dry' },
  { id: 'si_pasta', name: 'مكرونة', en: 'Pasta', de: 'Nudeln', fr: 'Pâtes', unit: 'كجم', cost: 28, qty: 30, min: 8, cat: 'sc_dry' },
  { id: 'si_oil', name: 'زيت', en: 'Oil', de: 'Öl', fr: 'Huile', unit: 'لتر', cost: 65, qty: 22, min: 5, cat: 'sc_dry' },
  { id: 'si_sugar', name: 'سكر', en: 'Sugar', de: 'Zucker', fr: 'Sucre', unit: 'كجم', cost: 28, qty: 25, min: 5, cat: 'sc_dry' },
  { id: 'si_cheese', name: 'جبنة شيدر', en: 'Cheddar', de: 'Cheddar', fr: 'Cheddar', unit: 'كجم', cost: 210, qty: 9, min: 3, cat: 'sc_dry' },
  { id: 'si_potato', name: 'بطاطس', en: 'Potatoes', de: 'Kartoffeln', fr: 'Pommes de terre', unit: 'كجم', cost: 18, qty: 40, min: 10, cat: 'sc_food' },
  { id: 'si_veg', name: 'خضار طازج', en: 'Fresh veg', de: 'Frisches Gemüse', fr: 'Légumes frais', unit: 'كجم', cost: 24, qty: 28, min: 8, cat: 'sc_food' },
  { id: 'si_tomato', name: 'طماطم', en: 'Tomatoes', de: 'Tomaten', fr: 'Tomates', unit: 'كجم', cost: 14, qty: 33, min: 8, cat: 'sc_food' },
  { id: 'si_coffee', name: 'بن مطحون', en: 'Ground coffee', de: 'Kaffeemehl', fr: 'Café moulu', unit: 'كجم', cost: 320, qty: 1, min: 2, cat: 'sc_drinks' },
  { id: 'si_milk', name: 'لبن', en: 'Milk', de: 'Milch', fr: 'Lait', unit: 'لتر', cost: 38, qty: 26, min: 6, cat: 'sc_drinks' },
  { id: 'si_orange', name: 'برتقال', en: 'Oranges', de: 'Orangen', fr: 'Oranges', unit: 'كجم', cost: 22, qty: 30, min: 8, cat: 'sc_drinks' },
  { id: 'si_cup', name: 'كوب ورقي', en: 'Paper cup', de: 'Pappbecher', fr: 'Gobelet papier', unit: 'قطعة', cost: 0.9, qty: 620, min: 120, cat: 'sc_pack' },
  { id: 'si_box', name: 'علبة تيك أواي', en: 'Takeaway box', de: 'Take-away-Box', fr: 'Boîte à emporter', unit: 'قطعة', cost: 2.4, qty: 340, min: 80, cat: 'sc_pack' },
  { id: 'si_marinade', name: 'تتبيلة المشويات', en: 'Grill marinade', de: 'Grillmarinade', fr: 'Marinade grill', unit: 'كجم', cost: 0, qty: 5, min: 1, cat: 'sc_prep', produced: true },
  { id: 'si_sauce', name: 'صوص الباربكيو', en: 'BBQ sauce', de: 'BBQ-Sauce', fr: 'Sauce BBQ', unit: 'لتر', cost: 0, qty: 0, min: 1, cat: 'sc_prep', produced: true }
]

export const stockItems: StockItem[] = STOCK.map((s) => ({
  id: s.id, businessId: BIZ, categoryId: s.cat, sku: s.id.toUpperCase().replace('SI_', 'INV-'),
  name: s.name, translations: tr(s.name, s.en, s.de, s.fr), unit: s.unit,
  cost: s.cost, qty: s.qty, minQty: s.min, active: true, produced: s.produced
}))

export const modifierGroups: ModifierGroup[] = [
  {
    id: 'mg_doneness', businessId: BIZ, name: 'درجة السواء', required: true, multiple: false, maxSelect: 1,
    options: [
      { id: 'mo_med', name: 'ميديوم', price: 0 },
      { id: 'mo_well', name: 'ويل دَن', price: 0 },
      { id: 'mo_rare', name: 'رير', price: 0 }
    ]
  },
  {
    id: 'mg_grilladd', businessId: BIZ, name: 'إضافات المشويات', required: false, multiple: true, maxSelect: 4,
    options: [
      { id: 'mo_cheese', name: 'جبنة شيدر', price: 15, cost: 6 },
      { id: 'mo_onion', name: 'بصل مكرمل', price: 10, cost: 3 },
      { id: 'mo_bbq', name: 'صوص باربكيو', price: 8, cost: 2 },
      { id: 'mo_extra_bread', name: 'عيش زيادة', price: 5, cost: 1.5 }
    ]
  },
  {
    id: 'mg_size', businessId: BIZ, name: 'الحجم', required: true, multiple: false, maxSelect: 1,
    options: [
      { id: 'mo_small', name: 'وسط', price: 0 },
      { id: 'mo_large', name: 'كبير', price: 12 }
    ]
  },
  {
    id: 'mg_coffee', businessId: BIZ, name: 'إضافات القهوة', required: false, multiple: true, maxSelect: 3,
    options: [
      { id: 'mo_milk', name: 'لبن زيادة', price: 7, cost: 2 },
      { id: 'mo_caramel', name: 'كراميل', price: 9, cost: 3 },
      { id: 'mo_shot', name: 'شوت اسبريسو', price: 12, cost: 4 }
    ]
  },
  {
    id: 'mg_sauce', businessId: BIZ, name: 'الصوصات', required: false, multiple: true, maxSelect: 3,
    options: [
      { id: 'mo_garlic', name: 'تومية', price: 6, cost: 2 },
      { id: 'mo_tahini', name: 'طحينة', price: 6, cost: 2 },
      { id: 'mo_hot', name: 'شطة', price: 4, cost: 1 }
    ]
  },
  {
    id: 'mg_packing', businessId: BIZ, name: 'التغليف', required: false, multiple: false, maxSelect: 1,
    options: [
      { id: 'mo_takeaway', name: 'تيك أواي', price: 5, cost: 2.4 },
      { id: 'mo_nopack', name: 'بدون تغليف', price: 0 }
    ]
  }
]

type P = {
  id: string; name: string; en: string; de: string; fr: string; cat: string; price: number; cost: number
  track?: boolean; stock?: number; mods?: string[]; kind?: 'product' | 'service'; duration?: number; desc?: string
  calories?: number; fixed?: boolean
  /** صنف بالكيلو + باركود الميزان (PLU) — عشان الوزن يتختبر في الديمو */
  weight?: boolean; barcode?: string; unit?: string; plu?: string
}
const PRODUCTS: P[] = [
  { id: 'p_hummus', name: 'حمص بالطحينة', en: 'Hummus', de: 'Hummus', fr: 'Houmous', cat: 'c_salad', price: 45, cost: 12, calories: 210 },
  { id: 'p_tabouleh', name: 'تبولة', en: 'Tabbouleh', de: 'Tabouleh', fr: 'Taboulé', cat: 'c_salad', price: 40, cost: 10, calories: 160 },
  { id: 'p_greek', name: 'سلطة يوناني', en: 'Greek salad', de: 'Griechischer Salat', fr: 'Salade grecque', cat: 'c_salad', price: 55, cost: 18, calories: 240 },
  { id: 'p_sambousek', name: 'سمبوسك جبنة', en: 'Cheese sambousek', de: 'Käse-Sambousek', fr: 'Sambousek au fromage', cat: 'c_hot', price: 38, cost: 11 },
  { id: 'p_fries', name: 'بطاطس مقلية', en: 'French fries', de: 'Pommes frites', fr: 'Frites', cat: 'c_hot', price: 35, cost: 9, mods: ['mg_sauce', 'mg_packing'] },
  { id: 'p_wings', name: 'أجنحة دجاج حارة', en: 'Hot wings', de: 'Scharfe Flügel', fr: 'Ailes épicées', cat: 'c_hot', price: 65, cost: 22, mods: ['mg_sauce'] },
  { id: 'p_kofta', name: 'كفتة مشوية', en: 'Grilled kofta', de: 'Gegrillte Kofta', fr: 'Kofta grillée', cat: 'c_meat', price: 145, cost: 50.75, mods: ['mg_doneness', 'mg_grilladd'], calories: 520 },
  { id: 'p_reyash', name: 'ريش ضاني', en: 'Lamb chops', de: 'Lammkoteletts', fr: 'Côtelettes d’agneau', cat: 'c_meat', price: 210, cost: 73.5, mods: ['mg_doneness', 'mg_grilladd'], calories: 640 },
  { id: 'p_steak', name: 'ستيك بقري', en: 'Beef steak', de: 'Rindersteak', fr: 'Steak de bœuf', cat: 'c_meat', price: 240, cost: 84.0, mods: ['mg_doneness', 'mg_grilladd'] },
  { id: 'p_shish', name: 'شيش طاووق', en: 'Shish tawook', de: 'Schisch Tawook', fr: 'Chich taouk', cat: 'c_poultry', price: 135, cost: 47.25, mods: ['mg_grilladd'] },
  { id: 'p_shawarma', name: 'شاورما فراخ', en: 'Chicken shawarma', de: 'Hähnchen-Schawarma', fr: 'Chawarma poulet', cat: 'c_poultry', price: 95, cost: 33.25, mods: ['mg_sauce', 'mg_packing'] },
  { id: 'p_shrimp', name: 'جمبري مشوي', en: 'Grilled shrimp', de: 'Gegrillte Garnelen', fr: 'Crevettes grillées', cat: 'c_sea', price: 265, cost: 92.75, mods: ['mg_grilladd'] },
  { id: 'p_fish', name: 'سمك بلطي', en: 'Tilapia', de: 'Tilapia', fr: 'Tilapia', cat: 'c_sea', price: 175, cost: 61.25 },
  { id: 'p_rice', name: 'أرز بالشعرية', en: 'Rice with vermicelli', de: 'Reis mit Nudeln', fr: 'Riz aux vermicelles', cat: 'c_rice', price: 40, cost: 14.0 },
  { id: 'p_pasta', name: 'مكرونة بشاميل', en: 'Bechamel pasta', de: 'Béchamel-Pasta', fr: 'Pâtes béchamel', cat: 'c_rice', price: 85, cost: 24 },
  { id: 'p_mixgrill', name: 'مشكل مشويات', en: 'Mixed grill', de: 'Grillplatte', fr: 'Grillade mixte', cat: 'c_main', price: 320, cost: 112.0, mods: ['mg_doneness', 'mg_grilladd'] },
  { id: 'p_turkish', name: 'قهوة تركي', en: 'Turkish coffee', de: 'Türkischer Kaffee', fr: 'Café turc', cat: 'c_hotdrink', price: 30, cost: 10.5, mods: ['mg_size', 'mg_coffee'] },
  { id: 'p_espresso', name: 'اسبريسو', en: 'Espresso', de: 'Espresso', fr: 'Espresso', cat: 'c_hotdrink', price: 35, cost: 12.25, mods: ['mg_coffee'] },
  { id: 'p_latte', name: 'لاتيه', en: 'Latte', de: 'Latte', fr: 'Latte', cat: 'c_hotdrink', price: 55, cost: 19.25, mods: ['mg_size', 'mg_coffee'] },
  { id: 'p_tea', name: 'شاي', en: 'Tea', de: 'Tee', fr: 'Thé', cat: 'c_hotdrink', price: 20, cost: 4 },
  { id: 'p_soft', name: 'مشروب غازي', en: 'Soft drink', de: 'Limonade', fr: 'Soda', cat: 'c_cold', price: 25, cost: 8, track: true, stock: 120, mods: ['mg_size'] },
  { id: 'p_juice_mango', name: 'عصير مانجو', en: 'Mango juice', de: 'Mangosaft', fr: 'Jus de mangue', cat: 'c_juice', price: 45, cost: 15, track: true, stock: 14 },
  { id: 'p_juice_lemon', name: 'ليمون بالنعناع', en: 'Lemon mint', de: 'Zitrone-Minze', fr: 'Citron menthe', cat: 'c_juice', price: 35, cost: 9, track: true, stock: 60 },
  { id: 'p_coffee_turkish', name: 'قهوة تركي', en: 'Turkish coffee', de: 'Türkischer Kaffee', fr: 'Café turc', cat: 'c_hotdrink', price: 30, cost: 7, track: true, stock: 8 },
  { id: 'p_water', name: 'مياه معدنية', en: 'Mineral water', de: 'Mineralwasser', fr: 'Eau minérale', cat: 'c_cold', price: 15, cost: 5, track: true, stock: 200 },
  { id: 'p_dessert_umali', name: 'أم علي', en: 'Om Ali', de: 'Om Ali', fr: 'Om Ali', cat: 'c_dessert', price: 55, cost: 18, track: true, stock: 12 },
  { id: 'p_orange', name: 'عصير برتقال', en: 'Orange juice', de: 'Orangensaft', fr: 'Jus d’orange', cat: 'c_juice', price: 45, cost: 15.75, mods: ['mg_size'] },
  { id: 'p_lemon', name: 'ليمون بالنعناع', en: 'Lemon mint', de: 'Zitrone-Minze', fr: 'Citron menthe', cat: 'c_juice', price: 40, cost: 14.0, mods: ['mg_size'] },
  { id: 'p_mango', name: 'عصير مانجو', en: 'Mango juice', de: 'Mangosaft', fr: 'Jus de mangue', cat: 'c_juice', price: 55, cost: 16 },
  { id: 'p_omali', name: 'أم علي', en: 'Om Ali', de: 'Om Ali', fr: 'Om Ali', cat: 'c_dessert', price: 60, cost: 18 },
  { id: 'p_basbousa', name: 'بسبوسة', en: 'Basbousa', de: 'Basbousa', fr: 'Basbousa', cat: 'c_dessert', price: 45, cost: 12 },
  { id: 'p_cheesecake', name: 'تشيز كيك', en: 'Cheesecake', de: 'Käsekuchen', fr: 'Cheesecake', cat: 'c_dessert', price: 65, cost: 20 },
  { id: 'p_delivery', name: 'توصيل أوردر', en: 'Delivery', de: 'Lieferung', fr: 'Livraison', cat: 'c_service', price: 25, cost: 8.75, kind: 'service', duration: 30, bookable: false },
  { id: 'p_catering', name: 'خدمة بوفيه', en: 'Buffet service', de: 'Buffet-Service', fr: 'Service buffet', cat: 'c_service', price: 900, cost: 315.0, kind: 'service', duration: 120, bookable: false },
  { id: 'p_room', name: 'حجز قاعة VIP', en: 'VIP room booking', de: 'VIP-Raum', fr: 'Salle VIP', cat: 'c_service', price: 500, cost: 175.0, kind: 'service', duration: 90, bookable: true },
  // أصناف بالكيلو: الوزن والباركود بيتختبروا في الديمو من غير حساب حقيقي
  { id: 'p_meat_kg', name: 'لحم مفروم — كجم', en: 'Minced meat — kg', de: 'Hackfleisch — kg', fr: 'Viande hachée — kg', cat: 'c_meat', price: 320, cost: 260, track: true, stock: 40, weight: true, barcode: '200123', plu: '00123', unit: 'كجم' },
  { id: 'p_cheese_kg', name: 'جبنة رومي — كجم', en: 'Roumy cheese — kg', de: 'Roumy-Käse — kg', fr: 'Fromage roumy — kg', cat: 'c_salad', price: 380, cost: 300, track: true, stock: 25, weight: true, barcode: '200124', plu: '00124', unit: 'كجم' }
]

export const products: Product[] = PRODUCTS.map((p, i) => ({
  id: p.id, businessId: BIZ, kind: p.kind || 'product', name: p.name, description: p.desc,
  categoryId: p.cat, price: p.price, cost: p.cost, stock: p.stock ?? 0, trackStock: !!p.track,
  lowStock: p.track ? 20 : 0, calories: p.calories,
  translations: tr(p.name, p.en, p.de, p.fr), sku: `SKU-${String(i + 1).padStart(3, '0')}`,
  active: true, fixedCost: p.cost > 0 && p.cost !== 0 ? true : undefined,
  modifierGroupIds: p.mods || [], durationMin: p.duration,
  quotaUnit: p.kind === 'service' ? 'none' : undefined,
  staffIds: p.kind === 'service' ? ['u_owner', 'u_manager'] : undefined,
  soldByWeight: p.weight ? true : undefined,
  barcode: p.barcode,
  plu: p.plu,
  unit: p.unit || 'قطعة'
}))

export const combos: Combo[] = [
  { id: 'cb_family', businessId: BIZ, name: 'عرض العيلة', price: 520, active: true, items: [{ productId: 'p_mixgrill', qty: 1 }, { productId: 'p_hummus', qty: 2 }, { productId: 'p_soft', qty: 4 }] },
  { id: 'cb_lunch', businessId: BIZ, name: 'عرض الغدا', price: 145, active: true, items: [{ productId: 'p_kofta', qty: 1 }, { productId: 'p_rice', qty: 1 }, { productId: 'p_soft', qty: 1 }] },
  { id: 'cb_coffee', businessId: BIZ, name: 'قهوة + حلو', price: 85, active: true, items: [{ productId: 'p_latte', qty: 1 }, { productId: 'p_basbousa', qty: 1 }] },
  { id: 'cb_breakfast', businessId: BIZ, name: 'فطار شرقي', price: 110, active: false, items: [{ productId: 'p_hummus', qty: 1 }, { productId: 'p_tea', qty: 2 }] }
]

const recipe = (owner: string, ownerType: 'product' | 'stock', lines: [string, number][]): RecipeLine[] =>
  lines.map(([item, qty], i) => ({ id: `rc_${owner}_${i}`, businessId: BIZ, ownerType, ownerId: owner, stockItemId: item, qty }))

export const recipes: RecipeLine[] = [
  ...recipe('p_kofta', 'product', [['si_beef', 0.18], ['si_marinade', 0.02], ['si_bread', 2]]),
  ...recipe('p_reyash', 'product', [['si_lamb', 0.32], ['si_marinade', 0.02]]),
  ...recipe('p_steak', 'product', [['si_beef', 0.28], ['si_marinade', 0.02], ['si_potato', 0.15]]),
  ...recipe('p_shish', 'product', [['si_chicken', 0.22], ['si_marinade', 0.02], ['si_bread', 1]]),
  ...recipe('p_shawarma', 'product', [['si_chicken', 0.15], ['si_bread', 1], ['si_box', 1]]),
  ...recipe('p_shrimp', 'product', [['si_shrimp', 0.22], ['si_marinade', 0.01]]),
  ...recipe('p_fish', 'product', [['si_marinade', 0.01], ['si_oil', 0.05]]),
  ...recipe('p_rice', 'product', [['si_rice', 0.12], ['si_oil', 0.01]]),
  ...recipe('p_mixgrill', 'product', [['si_beef', 0.15], ['si_chicken', 0.15], ['si_lamb', 0.1], ['si_marinade', 0.03]]),
  ...recipe('p_turkish', 'product', [['si_coffee', 0.008], ['si_sugar', 0.005], ['si_cup', 1]]),
  ...recipe('p_espresso', 'product', [['si_coffee', 0.009], ['si_cup', 1]]),
  ...recipe('p_latte', 'product', [['si_coffee', 0.009], ['si_milk', 0.2], ['si_cup', 1]]),
  ...recipe('p_orange', 'product', [['si_orange', 0.35], ['si_cup', 1]]),
  ...recipe('p_lemon', 'product', [['si_cup', 1], ['si_sugar', 0.02]]),
  ...recipe('si_marinade', 'stock', [['si_oil', 0.1], ['si_sugar', 0.05], ['si_tomato', 0.2]]),
  ...recipe('si_sauce', 'stock', [['si_tomato', 0.4], ['si_sugar', 0.08], ['si_oil', 0.05]])
]

export const menuIds = {
  products: PRODUCTS.map((p) => p.id),
  categories: CATS.map((c) => c.id),
  services: PRODUCTS.filter((p) => p.kind === 'service').map((p) => p.id),
  stock: STOCK.map((s) => s.id),
  branchIds: [B1, B2]
}
