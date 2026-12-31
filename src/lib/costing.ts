import type { ModifierGroup, ModifierOption, Product, RecipeLine, StockItem } from './types'

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100

/** Cost of one unit of a stock item, using its own recipe when it is produced in-house. */
export function stockItemCost(item: StockItem | undefined, recipes: RecipeLine[], stock: StockItem[], depth = 0): number {
  if (!item) return 0
  if (!item.produced || depth > 4) return round2(item.cost)
  const lines = recipes.filter((r) => r.ownerType === 'stock' && r.ownerId === item.id)
  if (!lines.length) return round2(item.cost)
  const sum = lines.reduce((a, l) => {
    const child = stock.find((s) => s.id === l.stockItemId)
    return a + stockItemCost(child, recipes, stock, depth + 1) * l.qty
  }, 0)
  return round2(sum)
}

export function recipeCost(ownerType: 'product' | 'stock', ownerId: string, recipes: RecipeLine[], stock: StockItem[]): number {
  const lines = recipes.filter((r) => r.ownerType === ownerType && r.ownerId === ownerId)
  return round2(
    lines.reduce((a, l) => a + stockItemCost(stock.find((s) => s.id === l.stockItemId), recipes, stock) * l.qty, 0)
  )
}

export type CostInfo = { cost: number; source: 'fixed' | 'recipe' | 'none'; recipeCost: number }

/** The typed cost wins when the product is marked as a fixed cost; otherwise the recipe decides. */
export function productCost(product: Product, recipes: RecipeLine[], stock: StockItem[]): CostInfo {
  const fromRecipe = recipeCost('product', product.id, recipes, stock)
  if (product.fixedCost && product.cost > 0) return { cost: round2(product.cost), source: 'fixed', recipeCost: fromRecipe }
  if (fromRecipe > 0) return { cost: fromRecipe, source: 'recipe', recipeCost: fromRecipe }
  return { cost: round2(product.cost), source: product.cost > 0 ? 'fixed' : 'none', recipeCost: fromRecipe }
}

export function optionCost(option: ModifierOption): number {
  return round2(option.cost || 0)
}

/** Cost of the modifier options attached to a line (sum of the chosen options' costs). */
export function modifiersCost(groups: ModifierGroup[], chosenOptionIds: string[]): number {
  let total = 0
  for (const g of groups) for (const o of g.options) if (chosenOptionIds.includes(o.id)) total += optionCost(o)
  return round2(total)
}
