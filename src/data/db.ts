import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Deck } from '../domain/deck'
import type { Coefficients, Valuation } from '../domain/value'
import { getSettings, setSettings } from '../ui/hooks'
import type { Binder, Entry, Watch } from '../domain/types'

export interface Snapshot {
  day: string // AAAA-MM-GG
  mtg: number
  pkm: number
  ygo?: number
  paid: number
}
interface Cached {
  key: string
  at: number
  data: unknown
}

export const db = new Dexie('magicandian') as Dexie & {
  entries: EntityTable<Entry, 'id'>
  binders: EntityTable<Binder, 'id'>
  decks: EntityTable<Deck, 'id'>
  watch: EntityTable<Watch, 'id'>
  days: EntityTable<Snapshot, 'day'>
  cache: Table<Cached, string>
}
db.version(1).stores({ entries: 'id, card, game, added', binders: 'id, game, added', watch: 'id, game, added', days: 'day', cache: 'key, at' })
db.version(2).stores({ decks: 'id, game, added' })

export const HOUR = 3_600_000

/** Legge dalla copia locale se è fresca; se la rete manca, usa anche quella vecchia. */
export async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = await db.cache.get(key).catch(() => undefined)
  if (hit && Date.now() - hit.at < ttl) return hit.data as T
  try {
    const data = await load()
    await db.cache.put({ key, at: Date.now(), data }).catch(() => {})
    return data
  } catch (e) {
    if (hit) return hit.data as T
    throw e
  }
}

export const pruneCache = () => db.cache.where('at').below(Date.now() - 14 * 24 * HOUR).delete()

export const uid = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface Backup {
  app: 'magicandian'
  version: 1
  at: string
  entries: Entry[]
  binders: Binder[]
  decks?: Deck[]
  watch: Watch[]
  days: Snapshot[]
  coef?: Coefficients
  setValue?: Record<string, Valuation>
}
export async function exportBackup(): Promise<Backup> {
  const [entries, binders, decks, watch, days] = await Promise.all([db.entries.toArray(), db.binders.toArray(), db.decks.toArray(), db.watch.toArray(), db.days.toArray()])
  return { app: 'magicandian', version: 1, at: new Date().toISOString(), entries, binders, decks, watch, days, coef: getSettings().coef, setValue: getSettings().setValue }
}
export async function importBackup(raw: unknown) {
  const b = raw as Backup
  if (b?.app !== 'magicandian' || !Array.isArray(b.entries)) throw new Error('Questo file non è un backup di Magicandian.')
  await db.transaction('rw', db.entries, db.binders, db.decks, db.watch, db.days, async () => {
    await db.entries.bulkPut(b.entries)
    await db.binders.bulkPut(b.binders ?? [])
    await db.decks.bulkPut(b.decks ?? [])
    await db.watch.bulkPut(b.watch ?? [])
    await db.days.bulkPut(b.days ?? [])
  })
  if (b.coef) setSettings({ coef: b.coef, setValue: b.setValue ?? {} })
  return b.entries.length
}
