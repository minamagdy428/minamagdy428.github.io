import type { Category, ID, Product } from './types'

type Cat = Pick<Category, 'id' | 'name' | 'parentId' | 'sort'>

export function catsOf(cats: Cat[], businessId?: ID) {
  return cats
    .filter((c) => !businessId || (c as unknown as { businessId?: ID }).businessId === businessId)
    .slice()
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
}

export function childrenOf(cats: Cat[], parentId?: ID) {
  return cats.filter((c) => (c.parentId || '') === (parentId || ''))
}

export function rootsOf(cats: Cat[]) {
  return childrenOf(cats, undefined)
}

/** The category plus everything under it, any depth. */
export function subtreeIds(cats: Cat[], id: ID): ID[] {
  const out: ID[] = [id]
  const walk = (parent: ID) => {
    for (const c of cats) {
      if (c.parentId === parent) {
        out.push(c.id)
        walk(c.id)
      }
    }
  }
  walk(id)
  return out
}

export function depthOf(cats: Cat[], id: ID): number {
  let d = 0
  let cur = cats.find((c) => c.id === id)
  const guard = new Set<string>()
  while (cur?.parentId && !guard.has(cur.id)) {
    guard.add(cur.id)
    cur = cats.find((c) => c.id === cur!.parentId)
    d += 1
    if (d > 8) break
  }
  return d
}

export function pathOf(cats: Cat[], id: ID): string {
  const names: string[] = []
  let cur = cats.find((c) => c.id === id)
  const guard = new Set<string>()
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id)
    names.unshift(cur.name)
    cur = cur.parentId ? cats.find((c) => c.id === cur!.parentId) : undefined
  }
  return names.join(' › ')
}

/** Flat tree in display order: [{ cat, depth }] — parents immediately followed by their children. */
export function flatTree(cats: Cat[], parentId?: ID, depth = 0): { cat: Cat; depth: number }[] {
  const out: { cat: Cat; depth: number }[] = []
  for (const c of childrenOf(cats, parentId)) {
    out.push({ cat: c, depth })
    out.push(...flatTree(cats, c.id, depth + 1))
  }
  return out
}

export function productCount(products: Pick<Product, 'categoryId'>[], cats: Cat[], id: ID) {
  const ids = new Set(subtreeIds(cats, id))
  return products.filter((p) => p.categoryId && ids.has(p.categoryId)).length
}

/** True when setting `parentId` on `id` would create a loop. */
export function wouldLoop(cats: Cat[], id: ID, parentId?: ID) {
  if (!parentId) return false
  if (parentId === id) return true
  return subtreeIds(cats, id).includes(parentId)
}
