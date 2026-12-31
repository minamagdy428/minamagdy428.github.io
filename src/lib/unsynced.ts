// 364: أي حاجة اتحفظت على الجهاز ولسه ما اترفعتش للسيرفر لازم تبان في مكان
// ثابت — مش توست بيعدّي. الشاشات بتسجّل هنا، واللافتة في الـlayout بتقرا.
const KEY = 'mkp-unsynced'

export type UnsyncedItem = { label: string; at: string }

function read(): UnsyncedItem[] {
  try {
    const raw = localStorage.getItem(KEY)
    const all = raw ? (JSON.parse(raw) as UnsyncedItem[]) : []
    return Array.isArray(all) ? all : []
  } catch {
    return []
  }
}

function write(list: UnsyncedItem[]): void {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-20)))
    else localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export function getUnsynced(): UnsyncedItem[] {
  return read()
}

/** سجّل حاجة معلّقة (اسم المستخدم مثلًا) — بتظهر في اللافتة لحد ما الرفع ينجح */
export function markUnsynced(label: string): void {
  const all = read().filter((x) => x.label !== label)
  all.push({ label, at: new Date().toISOString() })
  write(all)
}

export function clearUnsynced(): void {
  write([])
}

export function clearUnsyncedLabel(label: string): void {
  write(read().filter((x) => x.label !== label))
}
