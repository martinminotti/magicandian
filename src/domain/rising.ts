import type { Card, Entry, Price } from './types'

export type Pace = 'fast' | 'steady' | 'cooling'
export interface Rise {
  entry: Entry
  price: Price
  gain: number // rispetto alla media di 30 giorni
  delta: number // centesimi per copia
  pace: Pace
  /** Il prezzo di oggi si stacca da quello degli ultimi giorni: poche vendite o annuncio isolato. */
  weak: boolean
}
/** Confronta il prezzo di oggi con le medie a 1, 7 e 30 giorni. */
export function riseOf(entry: Entry): Rise | null {
  const price = (entry.snap.variants.find((v) => v.code === entry.finish) ?? entry.snap.variants[0])?.price
  if (!price?.now || !price.d30) return null
  const gain = price.now / price.d30 - 1
  const week = price.d7 ? price.d7 / price.d30 - 1 : 0
  const last = price.d7 ? price.now / price.d7 - 1 : gain
  return { entry, price, gain, delta: price.now - price.d30, pace: last >= 0.1 ? 'fast' : last <= -0.05 ? 'cooling' : 'steady', weak: gain > 0.2 && week < gain * 0.15 && (price.d1 || price.now) < price.d30 * (1 + gain * 0.4) }
}
export const PACE_LABEL: Record<Pace, string> = { fast: 'Sta accelerando', steady: 'Salita stabile', cooling: 'Sta già rallentando' }

/** Carte possedute in crescita rapida, dalla salita più forte. Sotto l'euro le percentuali non dicono nulla. */
export function rising(entries: Entry[], min = 0.2): Rise[] {
  const seen = new Map<string, Rise>()
  for (const e of entries) {
    const k = `${e.card}#${e.finish}`
    if (seen.has(k)) continue
    const r = riseOf(e)
    if (r && r.gain >= min && r.price.now >= 100 && r.delta >= 30) seen.set(k, r)
  }
  return [...seen.values()].sort((a, b) => Number(a.weak) - Number(b.weak) || b.gain * Math.sqrt(b.price.now) - a.gain * Math.sqrt(a.price.now))
}

export interface News {
  /** Per nome della carta (minuscolo): cosa è cambiato di recente. */
  cards: Map<string, string>
  archetypes: Map<string, string>
}
export const reasonFor = (c: Card, n?: News) => n?.cards.get(`${c.game}:${c.name.toLowerCase()}`) ?? (c.archetype ? n?.archetypes.get(c.archetype) : undefined)
