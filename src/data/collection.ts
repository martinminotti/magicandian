import type { Card, Entry, Game, Watch } from '../domain/types'
import { bestPrice, priceOf } from '../domain/filters'
import { db, HOUR, today, uid } from './db'
import { basePrice, cardmarketUrl, forgetFiles, loadSealed, type SealedItem } from './files'
import { forgetPokemon, loadPokemon } from './pokemon'
import { collection, forgetGuide, type Identifier } from './scryfall'
import { getSettings, setSettings } from '../ui/hooks'

export const valueOf = (e: Entry) => priceOf(e.snap, e.finish)
export const worth = (e: Entry) => valueOf(e) * e.qty

export interface AddOptions {
  finish?: string
  qty?: number
  lang?: string
  cond?: Entry['cond']
  paid?: number
  grade?: string
  note?: string
}

/** Aggiunge copie: se ne esiste già una identica ne aumenta la quantità. Restituisce come annullare. */
export async function addCard(card: Card, o: AddOptions = {}): Promise<() => Promise<void>> {
  const finish = o.finish ?? card.variants[0]?.code ?? 'nonfoil'
  const lang = o.lang ?? (card.lang === 'ja' ? 'ja' : getSettings().lang)
  const qty = o.qty ?? 1
  const same = (await db.entries.where('card').equals(card.id).toArray()).find(
    (e) => e.finish === finish && e.lang === lang && e.cond === (o.cond ?? 'NM') && e.paid === (o.paid ?? 0) && e.grade === (o.grade ?? '') && e.note === (o.note ?? ''),
  )
  if (same) {
    await db.entries.update(same.id, { qty: same.qty + qty, snap: card })
    return async () => void (await setQty(same.id, same.qty))
  }
  const entry: Entry = { id: uid(), card: card.id, game: card.game, finish, qty, lang, cond: o.cond ?? 'NM', paid: o.paid ?? 0, grade: o.grade ?? '', note: o.note ?? '', added: Date.now(), snap: card }
  await db.entries.add(entry)
  return () => db.entries.delete(entry.id)
}
export const setQty = (id: string, qty: number) => (qty > 0 ? db.entries.update(id, { qty }) : db.entries.delete(id))

export async function snapshot() {
  const entries = await db.entries.toArray()
  const sum = (g: Game) => entries.reduce((s, e) => s + (e.game === g ? worth(e) : 0), 0)
  if (entries.length || (await db.days.count())) await db.days.put({ day: today(), mtg: sum('mtg'), pkm: sum('pkm'), paid: entries.reduce((s, e) => s + e.paid * e.qty, 0) })
}

export const cardWatchId = (card: Card, finish: string) => `${card.id}#${finish}`
export const sealedWatchId = (s: SealedItem) => `sealed:${s.game}:${s.id}`

/** Aggiorna i prezzi di collezione e preferiti, poi registra il valore del giorno. */
export async function refreshPrices(force = false): Promise<{ updated: number; missing: number } | null> {
  if (!force && Date.now() - getSettings().refreshed < 12 * HOUR) return null
  if (force) {
    forgetFiles()
    forgetPokemon()
    forgetGuide()
  }
  const [entries, watch] = await Promise.all([db.entries.toArray(), db.watch.toArray()])
  const cards = [...new Map([...entries.map((e) => e.snap), ...watch.flatMap((w) => w.card ?? [])].map((c) => [c.id, c])).values()]
  const fresh = new Map<string, Card>()
  const mtg = cards.filter((c) => c.game === 'mtg')
  if (mtg.length) for (const c of (await collection(mtg.map((c): Identifier => ({ id: c.id.slice(4) })), undefined, true)).values()) fresh.set(c.id, c)
  const pkm = cards.filter((c) => c.game === 'pkm')
  if (pkm.length) {
    const cat = await loadPokemon(pkm.some((c) => c.lang === 'ja'))
    for (const c of pkm) if (cat.byId.has(c.id)) fresh.set(c.id, cat.byId.get(c.id)!)
  }
  await db.transaction('rw', db.entries, async () => {
    for (const e of entries) if (fresh.has(e.card)) await db.entries.update(e.id, { snap: fresh.get(e.card)! })
  })
  if (watch.length) {
    const sealed = watch.some((w) => w.kind === 'sealed') ? new Map((await loadSealed()).items.map((s) => [sealedWatchId(s), s])) : new Map<string, SealedItem>()
    for (const w of watch) {
      const card = w.card && fresh.get(w.card.id)
      const last = card ? card.variants.find((v) => v.code === w.finish)?.price : sealed.get(w.id)?.price
      if (last) await db.watch.update(w.id, { last, ...(card ? { card } : {}) })
    }
  }
  setSettings({ refreshed: Date.now() })
  await snapshot()
  return { updated: fresh.size, missing: cards.length - fresh.size }
}

export async function toggleWatchCard(card: Card, finish: string, target = 0) {
  const id = cardWatchId(card, finish)
  if (await db.watch.get(id)) return void (await db.watch.delete(id))
  const v = card.variants.find((x) => x.code === finish) ?? card.variants[0]
  await db.watch.put({ id, game: card.game, kind: 'card', name: card.name, sub: `${card.setName} · ${v.label}`, image: card.images[0] ?? '', target, last: v.price, added: Date.now(), card, finish })
}
export async function toggleWatchSealed(s: SealedItem) {
  const id = sealedWatchId(s)
  if (await db.watch.get(id)) return void (await db.watch.delete(id))
  await db.watch.put({ id, game: s.game, kind: 'sealed', name: s.name, sub: KIND_LABEL[s.kind] ?? 'Prodotto', image: '', target: 0, last: s.price, added: Date.now() })
}
export const KIND_LABEL: Record<string, string> = {
  booster: 'Busta', display: 'Box di buste', etb: 'Set Allenatore Fuoriclasse', bundle: 'Bundle', box: 'Cofanetto', tin: 'Tin', deck: 'Mazzo', other: 'Altro prodotto',
}
export const watchUrl = (w: Watch) => (w.card ? w.card.url : cardmarketUrl(w.game, Number(w.id.split(':')[2])))
export const underTarget = (w: Watch) => w.target > 0 && w.last.now > 0 && w.last.now <= w.target
export { bestPrice, basePrice }
