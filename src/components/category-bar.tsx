'use client'
import { useMemo } from 'react'
import type { Category, ID } from '@/lib/types'
import { childrenOf, rootsOf, pathOf } from '@/lib/categories'
import { useT } from '@/i18n/useT'

/**
 * Hierarchical category picker: one row per level.
 * Picking a main category reveals its sub-categories (and their sub-sub-categories).
 */
export function CategoryBar({
  categories,
  value,
  onChange,
  allLabel
}: {
  categories: Category[]
  value: string
  onChange: (id: string) => void
  allLabel?: string
}) {
  const { tx } = useT()
  const all = allLabel || tx('الكل')
  const chain = useMemo(() => {
    if (value === 'all') return [] as Category[]
    const out: Category[] = []
    let cur = categories.find((c) => c.id === value)
    const guard = new Set<string>()
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id)
      out.unshift(cur)
      cur = cur.parentId ? categories.find((c) => c.id === cur!.parentId) : undefined
    }
    return out
  }, [categories, value])

  const rows: { parent?: ID; items: Category[]; selected: string }[] = []
  rows.push({ items: rootsOf(categories), selected: chain[0]?.id || '' })
  chain.forEach((c, i) => {
    const kids = childrenOf(categories, c.id)
    if (kids.length) rows.push({ parent: c.id, items: kids, selected: chain[i + 1]?.id || '' })
  })

  return (
    <div className="space-y-1.5">
      {rows.map((row, idx) => (
        <div key={idx} className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {idx === 0 && (
            <button className={`chip ${value === 'all' ? 'chip-on' : ''}`} onClick={() => onChange('all')}>
              {all}
            </button>
          )}
          {row.items.map((c) => {
            const active = row.selected === c.id
            const hasKids = childrenOf(categories, c.id).length > 0
            return (
              <button
                key={c.id}
                className={`chip whitespace-nowrap ${active ? 'chip-on' : ''}`}
                onClick={() => onChange(c.id)}
                title={pathOf(categories, c.id)}
              >
                {c.name}
                {hasKids && <span className="text-[10px] opacity-70">▾</span>}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
