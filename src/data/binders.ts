import { mtgQuery, pkmMatches } from '../domain/filters'
import { isBlankYgo, onePrint, ygoMatches } from '../domain/ygo'
import type { Binder, Card, PkmFilter, YgoFilter } from '../domain/types'
import { loadPokemon, type Catalog } from './pokemon'
import { collection, searchAll, type Identifier } from './scryfall'
import { loadYgo, type YgoCatalog } from './yugioh'

export const filterPokemon = (cat: Catalog, f: PkmFilter) => cat.cards.filter((c) => pkmMatches(c, cat.bySet.get(c.set)?.serie ?? '', f))
export const isBlank = (f: PkmFilter) => !(f.dex.length || f.sets.length || f.series.length || f.rarities.length || f.types.length || f.artists.length || f.kinds.length || f.text || f.from || f.to || f.min || f.max)

export function filterYgo(cat: YgoCatalog, f: YgoFilter): Card[] {
  if (isBlankYgo(f)) return []
  const l = cat.cards.filter((c) => c.num && ygoMatches(c, f))
  return f.prints ? l : onePrint(l)
}

/** Le carte di una raccolta: quelle dei filtri, meno le escluse, più quelle messe a mano. */
export async function binderCards(b: Binder, onProgress?: (n: number, total: number) => void): Promise<Card[]> {
  let cards: Card[]
  if (b.game === 'pkm') {
    const cat = await loadPokemon(b.pkm!.japanese || b.include.some((i) => i.startsWith('pkj:')))
    cards = isBlank(b.pkm!) ? [] : filterPokemon(cat, b.pkm!)
    const have = new Set(cards.map((c) => c.id))
    cards = [...cards, ...b.include.filter((i) => !have.has(i)).flatMap((i) => cat.byId.get(i) ?? [])]
  } else if (b.game === 'ygo') {
    const cat = await loadYgo()
    cards = filterYgo(cat, b.ygo!)
    const have = new Set(cards.map((c) => c.id))
    cards = [...cards, ...b.include.filter((i) => !have.has(i)).flatMap((i) => cat.byId.get(i) ?? [])]
  } else {
    const q = mtgQuery(b.mtg!)
    cards = q ? await searchAll(q, { unique: b.mtg!.prints ? 'prints' : 'cards', order: b.mtg!.sets.length ? 'set' : 'released' }, 3500, onProgress) : []
    const have = new Set(cards.map((c) => c.id))
    const extra = b.include.filter((i) => !have.has(i))
    if (extra.length) cards = [...cards, ...(await collection(extra.map((i): Identifier => ({ id: i.slice(4) })))).values()]
  }
  const out = new Set(b.exclude)
  return cards.filter((c) => !out.has(c.id))
}
