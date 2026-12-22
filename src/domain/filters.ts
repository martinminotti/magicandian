import type { Binder, Card, Entry, MtgFilter, PkmFilter, Variant } from './types'

export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** Tutte le parole cercate devono comparire, in qualunque ordine. */
export function matchesText(haystack: string, query: string) {
  const h = fold(haystack)
  return fold(query).split(/\s+/).filter(Boolean).every((w) => h.includes(w))
}

export const bestPrice = (card: Card) => {
  let min = 0
  for (const v of card.variants) if (v.price.now > 0 && (min === 0 || v.price.now < min)) min = v.price.now
  return min
}

export function pkmMatches(card: Card, series: string, f: PkmFilter): boolean {
  if (card.lang === 'ja' && !f.japanese) return false
  if (f.dex.length) {
    const main = card.dex.some((d) => f.dex.includes(d))
    if (!main && !(f.cameo && card.cameo.some((d) => f.dex.includes(d)))) return false
  }
  if (f.sets.length && !f.sets.includes(card.set)) return false
  if (f.series.length && !f.series.includes(series)) return false
  if (f.rarities.length && !f.rarities.includes(card.rarity)) return false
  if (f.types.length && !card.types.some((t) => f.types.includes(t))) return false
  if (f.artists.length && !f.artists.includes(card.artist)) return false
  if (f.kinds.length && !f.kinds.includes(card.kind)) return false
  if (f.from && card.released < f.from) return false
  if (f.to && card.released.slice(0, f.to.length) > f.to) return false
  if (f.min || f.max) {
    const p = bestPrice(card)
    if (!p || (f.min && p < f.min) || (f.max && p > f.max)) return false
  }
  if (f.text && !matchesText(`${card.name} ${card.alt} ${card.setName} ${card.num}`, f.text)) return false
  return true
}

const quote = (s: string) => (/^[\w-]+$/.test(s) ? s : `"${s.replace(/"/g, '')}"`)

/** Traduce i filtri nella sintassi di ricerca di Scryfall. */
export function mtgQuery(f: MtgFilter): string {
  const any = (key: string, list: string[]) => (list.length > 1 ? `(${list.map((x) => `${key}:${x}`).join(' or ')})` : `${key}:${list[0]}`)
  const parts = [
    f.text && quote(f.text).replace(/^"|"$/g, ''),
    f.art && `art:${quote(f.art.trim().replace(/\s+/g, '-').toLowerCase())}`,
    f.sets.length && any('set', f.sets),
    f.rarities.length && any('r', f.rarities),
    f.colors.length && (f.colors.includes('C') ? 'c=c' : `c>=${f.colors.join('')}`),
    f.type && `t:${quote(f.type)}`,
    f.artist && `a:${quote(f.artist)}`,
    f.from && `date>=${f.from.length === 4 ? `${f.from}-01-01` : f.from}`,
    f.to && `date<=${f.to.length === 4 ? `${f.to}-12-31` : f.to}`,
    f.min && `eur>=${f.min / 100}`,
    f.max && `eur<=${f.max / 100}`,
    f.raw.trim(),
  ].filter(Boolean)
  return parts.length ? `${parts.join(' ')} game:paper` : ''
}

export interface Slot {
  key: string
  card: Card
  variant: Variant | null // null = va bene qualunque versione
  owned: number
  price: number
}

export interface Progress {
  slots: Slot[]
  total: number
  have: number
  ownedValue: number
  missingCost: number
  unpriced: number
}

/** Confronta le carte di una raccolta con ciò che si possiede. */
export function progress(cards: Card[], goal: Binder['goal'], entries: Entry[], worth?: { missing: (price: number, c: Card) => number; owned: (price: number, e: Entry) => number }, anyPrint = false): Progress {
  // Se basta una stampa qualsiasi si confronta il nome, non la stampa.
  const same = (c: Card) => (anyPrint ? c.name : c.id)
  const byCard = new Map<string, Entry[]>()
  for (const e of entries) {
    const list = byCard.get(same(e.snap))
    if (list) list.push(e)
    else byCard.set(same(e.snap), [e])
  }
  const out: Progress = { slots: [], total: 0, have: 0, ownedValue: 0, missingCost: 0, unpriced: 0 }
  for (const card of cards) {
    const mine = byCard.get(same(card)) ?? []
    for (const variant of goal === 'variant' && !anyPrint ? card.variants : [null]) {
      const copies = variant ? mine.filter((e) => e.finish === variant.code) : mine
      const owned = copies.reduce((n, e) => n + e.qty, 0)
      const raw = variant ? variant.price.now : bestPrice(card)
      const price = worth ? worth.missing(raw, card) : raw
      out.total++
      if (owned) {
        out.have++
        for (const e of copies) out.ownedValue += e.qty * (worth ? worth.owned(priceOf(anyPrint ? e.snap : card, e.finish), e) : priceOf(anyPrint ? e.snap : card, e.finish))
      } else if (price) out.missingCost += price
      else out.unpriced++
      out.slots.push({ key: variant ? `${card.id}#${variant.code}` : card.id, card, variant, owned, price })
    }
  }
  return out
}

/** Raccolte in cui conta la carta, non la singola stampa. */
export const countsAnyPrint = (b: Binder) => (b.game === 'mtg' ? b.mtg?.prints === false : b.game === 'ygo' && b.ygo?.prints === false)

export function priceOf(card: Card, finish: string): number {
  return (card.variants.find((v) => v.code === finish) ?? card.variants[0])?.price.now ?? 0
}
