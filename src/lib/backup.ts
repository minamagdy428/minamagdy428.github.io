import { kvGet, kvSet } from '@/lib/db'
import { dateKey, downloadFile } from '@/lib/utils'

const DATA_KEY = 'mkp.data.v1'
const BACKUP_KEY = 'mkp.backups'
const KEEP = 3

export type Snapshot = { date: string; at: string; json: string }

/** Keeps one automatic snapshot per day (max 3 days kept). Safe to call on every app load. */
export async function dailyBackup(): Promise<void> {
  try {
    const today = dateKey()
    const list = (await kvGet<Snapshot[]>(BACKUP_KEY)) || []
    if (list.some((s) => s.date === today)) return
    const data = await kvGet(DATA_KEY)
    if (!data) return
    const json = JSON.stringify(data)
    const next = [{ date: today, at: new Date().toISOString(), json }, ...list].slice(0, KEEP)
    await kvSet(BACKUP_KEY, next)
  } catch {
    /* backup is best-effort and never blocks the app */
  }
}

export async function getBackups(): Promise<Snapshot[]> {
  try {
    return (await kvGet<Snapshot[]>(BACKUP_KEY)) || []
  } catch {
    return []
  }
}

export async function downloadLatestBackup(): Promise<boolean> {
  const list = await getBackups()
  if (!list.length) return false
  downloadFile(`mina-king-pos-backup-${list[0].date}.json`, list[0].json, 'application/json')
  return true
}
