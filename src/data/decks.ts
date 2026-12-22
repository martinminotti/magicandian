import { defaultFormat, setLine, type Deck, type DeckLine, type ListRow, type Zone } from '../domain/deck'
import { bestPrice, fold } from '../domain/filters'
import { isExtra, onePrint } from '../domain/ygo'
import type { Card, Game } from '../domain/types'
import { db, uid } from './db'
import { loadPokemon } from './pokemon'
import { collection, type Identifier } from './scryfall'
import { loadFormats, loadYgo, type YgoCatalog } from './yugioh'

export async function createDeck(game: Game, name: string, format = defaultFormat(game), lines: DeckLine[] = []): Promise<string> {
  const id = uid()
  const formatName = game === 'ygo' ? await ygoFormatName(format) : undefined
  await db.decks.add({ id, game, name: name.trim() || 'Nuovo mazzo', format, formatName, lines, anyPrint: true, added: Date.now() })
  return id
}
export const ygoFormatName = async (id: string) => (await loadFormats().catch(() => null))?.formats.find((f) => f.s === id)?.n ?? id
/** Modifica letta e scritta nello stesso passo: due tocchi rapidi non si annullano a vicenda. */
export const editDeck = (id: string, fn: (d: Deck) => Partial<Deck>) => db.decks.where('id').equals(id).modify((d) => void Object.assign(d, fn(d)))
export const putLine = (id: string, card: Card, zone: Zone, qty: number) => editDeck(id, (d) => ({ lines: setLine(d.lines, card, zone, qty) }))

const front = (n: string) => n.split(' // ')[0]

/** Per ogni carta la stampa posseduta, altrimenti la meno cara. */
export function choosePrint(cat: YgoCatalog, kid: number, owned?: Set<string>): Card | undefined {
  const prints = cat.byKid.get(cat.resolve(kid)) ?? []
  return prints.find((c) => owned?.has(c.id)) ?? onePrint(prints)[0]
}
export const ygoLines = (cat: YgoCatalog, parts: [Zone, [number, number][]][], owned?: Set<string>): DeckLine[] =>
  parts.flatMap(([zone, l]) => l.flatMap(([kid, qty]) => {
    const snap = choosePrint(cat, kid, owned)
    return snap ? [{ card: snap.id, qty, zone, snap }] : []
  }))
export const tally = (ids: number[]): [number, number][] => [...ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<number, number>())]
export const ownedIds = async (game: Game) => new Set((await db.entries.where('game').equals(game).toArray()).map((e) => e.card))

/** Trova le carte di una lista. `similar` elenca quelle prese in un'altra stampa, `failed` quelle non trovate. */
export async function resolveList(rows: ListRow[], game: Game, onProgress?: (s: number) => void): Promise<{ lines: DeckLine[]; failed: string[]; similar: string[] }> {
  const failed: string[] = []
  const similar: string[] = []
  let lines: DeckLine[] = []
  const put = (c: Card, r: ListRow) => {
    const old = lines.find((l) => l.card === c.id && l.zone === r.zone)?.qty ?? 0
    lines = setLine(lines, c, r.zone, old + r.qty)
  }
  if (game === 'mtg') {
    const ids = (r: ListRow): Identifier => (r.set && r.num ? { set: r.set, collector_number: r.num } : r.set ? { name: front(r.name), set: r.set } : { name: front(r.name) })
    const key = (i: Identifier) => ('collector_number' in i ? `${i.set}:${i.collector_number}` : 'name' in i ? `n:${i.name.toLowerCase()}${'set' in i ? `|${i.set}` : ''}` : '')
    const found = await collection(rows.map(ids), onProgress)
    // Un numero di un'altra edizione può esistere ma essere un'altra carta: si controlla sempre il nome.
    const same = (c: Card | undefined, r: ListRow) => (c && front(c.name).toLowerCase() === front(r.name).toLowerCase() ? c : undefined)
    const again = rows.filter((r) => !same(found.get(key(ids(r))), r))
    const byName = again.length ? await collection(again.map((r): Identifier => ({ name: front(r.name) }))) : found
    for (const r of rows) {
      const c = same(found.get(key(ids(r))), r)
      const alt = c ?? byName.get(`n:${front(r.name).toLowerCase()}`)
      if (!alt) failed.push(r.name)
      else {
        if (!c && r.set) similar.push(r.name)
        put(alt, r)
      }
    }
    return { lines, failed, similar }
  }
  if (game === 'ygo') {
    const cat = await loadYgo()
    const owned = await ownedIds('ygo')
    const plain = (s: string) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim()
    const names = new Map<string, number>()
    for (const [kid, [c]] of cat.byKid) for (const n of [c.alt, c.name]) if (n) names.set(plain(n), kid)
    for (const r of rows) {
      const kid = r.num ? Number(r.num) : names.get(plain(r.name))
      const c = kid === undefined ? undefined : choosePrint(cat, kid, owned)
      if (c) put(c, { ...r, zone: r.zone === 'main' && isExtra(c) ? 'extra' : r.zone })
      else failed.push(r.name || `codice ${r.num}`)
    }
    return { lines, failed, similar }
  }
  const cat = await loadPokemon()
  const sets = new Map<string, string[]>()
  for (const s of cat.sets) for (const k of new Set([s.abbr.toLowerCase(), s.id.toLowerCase()])) sets.set(k, [...(sets.get(k) ?? []), s.id])
  const bare = (s: string) => s.toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1')
  const plain = (s: string) => fold(s).replace(/^basic /, '').replace(/\{(\w)\}/g, '$1').trim()
  const byNumber = new Map(cat.cards.map((c) => [`${c.set}#${bare(c.num)}`, c]))
  const byName = new Map<string, Card>()
  for (const c of cat.cards) {
    // Le carte sono dalla più recente: vince la prima che ha un prezzo.
    const k = plain(c.name)
    const old = byName.get(k)
    if (!old || (!bestPrice(old) && bestPrice(c))) byName.set(k, c)
  }
  for (const r of rows) {
    const c = (sets.get(r.set) ?? []).map((s) => byNumber.get(`${s}#${bare(r.num)}`)).find((x) => x && plain(x.name) === plain(r.name))
    const alt = c ?? byName.get(plain(r.name))
    if (!alt) failed.push(r.name)
    else {
      if (!c && r.set) similar.push(r.name)
      put(alt, r)
    }
  }
  return { lines, failed, similar }
}
