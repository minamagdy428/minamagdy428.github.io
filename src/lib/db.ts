// Tiny IndexedDB layer (with a localStorage fallback) used for the local-first demo store.
const DB_NAME = 'kingpos'
const DB_VERSION = 1
const KV = 'kv'
const OUTBOX = 'outbox'

export interface OutboxOp {
  id?: number
  type: 'sale' | 'refund' | 'void' | 'appointment' | 'member' | 'session'
  refId: string
  payload?: unknown
  at: string
  tries: number
}

let dbPromise: Promise<IDBDatabase> | null = null

// 365: التخزين ممكن يكون ممنوع (تصفح خاص · إعدادات المتصفح · بيانات ممسوحة
// والتاب مفتوح). أي لمسة لـlocalStorage ممكن ترمي استثناء وتقفل الصفحة،
// فكل حاجة هنا محمية — ومفيش شاشة بيضة على /login.
export let storageBlocked = false
// 483: التطبيق وقع على localStorage بدل IndexedDB — لازم يبان للمستخدم، مش يفضل ساكت
export let idbFallback = false

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    storageBlocked = true
    return null
  }
}
function lsSet(key: string, val: string): boolean {
  try {
    localStorage.setItem(key, val)
    return true
  } catch {
    storageBlocked = true
    return false
  }
}
function lsDel(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    storageBlocked = true
  }
}
function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
/** هل المتصفح رافض يخزّن أي حاجة؟ الشاشة بتستخدمها عشان تقول للمستخدم السبب */
export function isStorageBlocked(): boolean {
  if (storageBlocked) return true
  try {
    const k = '__mkp_probe__'
    localStorage.setItem(k, '1')
    localStorage.removeItem(k)
    return false
  } catch {
    storageBlocked = true
    return true
  }
}

function idbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null
  } catch {
    return false
  }
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV)
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'id', autoIncrement: true })
    }
    req.onsuccess = () => {
      // لو الاتصال اتقفل (التاب فضل مفتوح والبيانات اتمسحت) لازم نفتح واحد جديد
      req.result.onclose = () => {
        dbPromise = null
      }
      resolve(req.result)
    }
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
    req.onblocked = () => {
      dbPromise = null
      reject(new Error('idb blocked'))
    }
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode)
        const req = fn(t.objectStore(store))
        req.onsuccess = () => resolve(req.result as T)
        req.onerror = () => reject(req.error)
      })
  )
}

const LS = 'kingpos:'

export async function kvGet<T = unknown>(key: string): Promise<T | undefined> {
  if (!idbAvailable()) {
    return parseJson<T | undefined>(lsGet(LS + key), undefined)
  }
  try {
    return await tx<T>(KV, 'readonly', (s) => s.get(key))
  } catch {
    idbFallback = true
    return parseJson<T | undefined>(lsGet(LS + key), undefined)
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  if (!idbAvailable()) {
    lsSet(LS + key, JSON.stringify(value))
    return
  }
  try {
    await tx(KV, 'readwrite', (s) => s.put(value, key))
  } catch {
    idbFallback = true
    lsSet(LS + key, JSON.stringify(value))
  }
}

/**
 * 443: قراءة + دمج + كتابة **جوه معاملة واحدة**. الكتابة العادية كانت بتكتب
 * نسخة التبويب فوق اللي التبويب التاني كتبه (last write wins) فضاعت فواتير.
 * معاملات IndexedDB متسلسلة، فالدمج ده بيشوف أحدث نسخة على القرص دايمًا.
 */
export async function kvMergeSet<T extends object>(
  key: string,
  value: T,
  merge: (stored: T | null, incoming: T) => T
): Promise<void> {
  if (!idbAvailable()) {
    let stored: T | null = null
    try {
      const raw = localStorage.getItem(LS + key)
      stored = raw ? (JSON.parse(raw) as T) : null
    } catch {
      stored = null
    }
    lsSet(LS + key, JSON.stringify(merge(stored, value)))
    return
  }
  try {
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(KV, 'readwrite')
      const store = t.objectStore(KV)
      const get = store.get(key)
      get.onsuccess = () => {
        const stored = (get.result as T | undefined) ?? null
        store.put(merge(stored, value), key)
      }
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  } catch {
    lsSet(LS + key, JSON.stringify(value))
  }
}

/** 448: تخصيص رقم ذرّي (معاملة IndexedDB واحدة) — تبويبين بيفتحوا نفس اللحظة
 *  كانوا بياخدوا نفس رقم الفاتورة، فالورق يطبع رقم مكرر والداتا تتصحح بعدين.
 *  المعاملة بتتقفل على مستوى التخزين، فالتاني بياخد الرقم اللي بعده. */
export async function kvClaimNumber(key: string, floor: number): Promise<number> {
  const base = Math.max(0, Math.floor(Number(floor) || 0))
  if (!idbAvailable()) {
    let cur = 0
    try {
      cur = Number(localStorage.getItem(LS + key)) || 0
    } catch {
      cur = 0
    }
    const n = Math.max(cur, base) + 1
    try {
      lsSet(LS + key, String(n))
    } catch {
      /* ignore */
    }
    return n
  }
  try {
    const db = await openDB()
    return await new Promise<number>((resolve) => {
      const t = db.transaction(KV, 'readwrite')
      const store = t.objectStore(KV)
      const g = store.get(key)
      let claimed = base + 1
      g.onsuccess = () => {
        const cur = Number(g.result) || 0
        claimed = Math.max(cur, base) + 1
        store.put(claimed, key)
      }
      g.onerror = () => {
        claimed = base + 1
        store.put(claimed, key)
      }
      t.oncomplete = () => resolve(claimed)
      t.onerror = () => resolve(claimed)
      t.onabort = () => resolve(claimed)
    })
  } catch {
    return base + 1
  }
}

/**
 * 504: تحرير رقم اتخصّص لبيعة **فشلت** — العدّاد بيرجع لـ`n-1` بس لو لسه
 * واقف على `n`. من غير كده كل محاولة فاشلة بتحرق رقم فاتورة، وفجوة في ترقيم
 * الفواتير مشكلة ضريبية (ETA/ZATCA) مش تفصيلة.
 */
export async function kvReleaseNumber(key: string, n: number): Promise<number> {
  const target = Math.floor(Number(n) || 0)
  if (target <= 0) return 0
  if (!idbAvailable()) {
    try {
      const cur = Number(localStorage.getItem(LS + key)) || 0
      if (cur === target) lsSet(LS + key, String(target - 1))
      return cur === target ? target - 1 : cur
    } catch {
      return 0
    }
  }
  try {
    const db = await openDB()
    return await new Promise<number>((resolve) => {
      try {
        const tx = db.transaction('kv', 'readwrite')
        const store = tx.objectStore('kv')
        const get = store.get(key)
        get.onsuccess = () => {
          const cur = Number((get.result as { v?: number } | undefined)?.v) || 0
          if (cur === target) store.put({ k: key, v: target - 1 })
          tx.oncomplete = () => resolve(cur === target ? target - 1 : cur)
          tx.onerror = () => resolve(0)
        }
        get.onerror = () => resolve(0)
      } catch {
        resolve(0)
      }
    })
  } catch {
    return 0
  }
}

/** 509: تثبيت العدّاد على قيمة **بالظبط** (مش +1) — بعد ما الرقم يتخصّص،
 *  العدّاد لازم يساوي الرقم المستخدم نفسه. `kvClaimNumber` بيزوّد واحد فوق
 *  القيمة المطلوبة، فاستخدامه هنا كان بيحرق رقم مع كل بيعة (3524 · 3526 · 3528). */
export async function kvSetNumberFloor(key: string, value: number): Promise<number> {
  const target = Math.max(0, Math.floor(Number(value) || 0))
  if (!idbAvailable()) {
    let cur = 0
    try {
      cur = Number(localStorage.getItem(LS + key)) || 0
    } catch {
      cur = 0
    }
    const n = Math.max(cur, target)
    try {
      lsSet(LS + key, String(n))
    } catch {
      /* ignore */
    }
    return n
  }
  try {
    const db = await openDB()
    return await new Promise<number>((resolve) => {
      const t = db.transaction(KV, 'readwrite')
      const store = t.objectStore(KV)
      const g = store.get(key)
      let n = target
      g.onsuccess = () => {
        n = Math.max(Number(g.result) || 0, target)
        store.put(n, key)
      }
      t.oncomplete = () => resolve(n)
      t.onerror = () => resolve(n)
      t.onabort = () => resolve(n)
    })
  } catch {
    return target
  }
}

/** 455: رقم الفاتورة بيتخصّص **جوه معاملة واحدة** بتقرا المستند نفسه (مش حالة
 *  React) وتحسب أعلى رقم في النشاط — فالرقم اللي بيتحفظ هو اللي بيتطبع، ومفيش
 *  تبويب/جهاز ياخد رقم مستخدم، ومفيش إعادة ترقيم بعد كده. */
export async function kvClaimSaleNumber(docKey: string, counterKey: string, businessId: string): Promise<number> {
  const maxOf = (doc: unknown): number => {
    const rows = (doc as { sales?: { businessId?: string; number?: number }[] } | null)?.sales || []
    return rows.reduce((m, x) => (x && x.businessId === businessId ? Math.max(m, Number(x.number) || 0) : m), 0)
  }
  if (!idbAvailable()) {
    let cur = 0
    let doc: unknown = null
    try {
      cur = Number(localStorage.getItem(LS + counterKey)) || 0
      const raw = localStorage.getItem(LS + docKey)
      doc = raw ? JSON.parse(raw) : null
    } catch {
      cur = 0
    }
    const n = Math.max(cur, maxOf(doc)) + 1
    try {
      lsSet(LS + counterKey, String(n))
    } catch {
      /* ignore */
    }
    return n
  }
  try {
    const db = await openDB()
    return await new Promise<number>((resolve) => {
      const t = db.transaction(KV, 'readwrite')
      const store = t.objectStore(KV)
      let claimed = 1
      // 474: الحارس كان بيستنى **حدثين** (onerror + onabort) قبل ما يحل الوعد،
      // ولو الحدثين مش جم مع بعض الزرار يفضل «مضغوط» للأبد: مفيش بيعة ومفيش
      // رسالة. أي نهاية للمعاملة بتحل الوعد مرة واحدة، والـtimeout شبكة أمان.
      let settled = false
      const settle = () => {
        if (settled) return
        settled = true
        resolve(claimed)
      }
      const done = settle
      setTimeout(settle, 4000)
      const gDoc = store.get(docKey)
      const gCnt = store.get(counterKey)
      let docMax = 0
      let counter = 0
      let read = 0
      const compute = () => {
        read += 1
        if (read < 2) return
        claimed = Math.max(counter, docMax) + 1
        store.put(claimed, counterKey)
      }
      gDoc.onsuccess = () => {
        docMax = maxOf(gDoc.result)
        compute()
      }
      gCnt.onsuccess = () => {
        counter = Number(gCnt.result) || 0
        compute()
      }
      t.oncomplete = () => settle()
      t.onerror = () => done()
      t.onabort = () => done()
    })
  } catch {
    return 1
  }
}

export async function kvDel(key: string): Promise<void> {
  if (!idbAvailable()) {
    lsDel(LS + key)
    return
  }
  try {
    await tx(KV, 'readwrite', (s) => s.delete(key))
  } catch {
    lsDel(LS + key)
  }
}

export async function outboxAdd(op: Omit<OutboxOp, 'id'>): Promise<void> {
  if (!idbAvailable()) {
    const all = parseJson(lsGet(LS + 'outbox'), []) as OutboxOp[]
    all.push({ ...op, id: Date.now() + all.length })
    lsSet(LS + 'outbox', JSON.stringify(all))
    return
  }
  try {
    await tx(OUTBOX, 'readwrite', (s) => s.add(op))
  } catch {
    const all = parseJson(lsGet(LS + 'outbox'), []) as OutboxOp[]
    all.push({ ...op, id: Date.now() + all.length })
    lsSet(LS + 'outbox', JSON.stringify(all))
  }
}

export async function outboxList(): Promise<OutboxOp[]> {
  if (!idbAvailable()) return parseJson(lsGet(LS + 'outbox'), [])
  try {
    return await tx<OutboxOp[]>(OUTBOX, 'readonly', (s) => s.getAll())
  } catch {
    return parseJson(lsGet(LS + 'outbox'), [])
  }
}

export async function outboxDelete(id: number): Promise<void> {
  if (!idbAvailable()) {
    const all = (parseJson(lsGet(LS + 'outbox'), []) as OutboxOp[]).filter((o) => o.id !== id)
    lsSet(LS + 'outbox', JSON.stringify(all))
    return
  }
  try {
    await tx(OUTBOX, 'readwrite', (s) => s.delete(id))
  } catch {
    /* ignore */
  }
}

export async function outboxClear(): Promise<void> {
  if (!idbAvailable()) {
    lsDel(LS + 'outbox')
    return
  }
  try {
    await tx(OUTBOX, 'readwrite', (s) => s.clear())
  } catch {
    /* ignore */
  }
}
