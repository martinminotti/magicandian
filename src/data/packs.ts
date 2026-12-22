import { bestPrice } from '../domain/filters'
import { pokemonPack, RATES } from '../domain/pullrates'
import type { PackModel } from '../domain/simulator'
import type { Card, Game } from '../domain/types'
import { loadBooster, loadBoosters, loadSealed, type BoosterRef, type SealedItem } from './files'
import { loadPokemon } from './pokemon'
import { collection, loadMtgSets, type Identifier } from './scryfall'

export interface PackProduct {
  id: string
  game: Game
  set: string
  name: string
  kind: string
  date: string
  icon: string
  packs: number
}
export interface LoadedPack {
  model: PackModel
  cards: Map<string, { card: Card; finish: string }>
  missing: number // carte senza prezzo
  source: string
  estimated: boolean
}

const KIND: Record<BoosterRef['m'], string> = { play: 'Play Booster', draft: 'Draft Booster', set: 'Set Booster', collector: 'Collector Booster' }
const magicPacks = (m: BoosterRef['m'], date: string) => (m === 'collector' ? 12 : m === 'set' ? 30 : m === 'play' && date >= '2025-01-01' ? 30 : 36)

export async function packProducts(game: Game): Promise<PackProduct[]> {
  if (game === 'pkm') {
    const cat = await loadPokemon()
    return cat.sets
      .filter((s) => RATES[s.id])
      .map((s) => ({ id: s.id, game, set: s.id, name: s.name, kind: 'Busta di espansione', date: s.date, icon: s.logo, packs: /\.5/.test(s.id) ? 9 : 36 }))
  }
  const [list, sets] = await Promise.all([loadBoosters(), loadMtgSets().catch(() => [])])
  const by = new Map(sets.map((s) => [s.code, s]))
  const today = new Date().toISOString().slice(0, 10)
  return list
    .filter((b) => !by.size || (by.has(b.s) && by.get(b.s)!.released_at <= today))
    .map((b) => {
      const date = by.get(b.s)?.released_at ?? ''
      return { id: b.c, game, set: b.s, name: b.sn, kind: KIND[b.m], date, icon: by.get(b.s)?.icon_svg_uri ?? '', packs: magicPacks(b.m, date) }
    })
}

export async function loadPack(p: PackProduct, onProgress: (share: number) => void): Promise<LoadedPack> {
  const cards = new Map<string, { card: Card; finish: string }>()
  if (p.game === 'pkm') {
    const cat = await loadPokemon()
    const list = cat.cards.filter((c) => c.set === p.set)
    const rates = RATES[p.set]
    const model = pokemonPack(list, rates)
    const byId = new Map(list.map((c) => [c.id, c]))
    for (const m of model.cards) {
      const [id, finish] = m.ref.split('#')
      cards.set(m.ref, { card: byId.get(id)!, finish })
    }
    return { model, cards, missing: model.cards.filter((c) => !c.value).length, source: rates.packs, estimated: !!rates.est }
  }
  const file = await loadBooster(p.id)
  const refs = [...new Set(file.sheets.flatMap((s) => Object.keys(s.c)))]
  const ids = refs.map((r): Identifier => {
    const [set, num] = r.split(':')
    return { set, collector_number: num }
  })
  const found = await collection(ids, onProgress)
  const index = new Map<string, number>()
  const model: PackModel = { cards: [], sheets: [], layouts: file.layouts.map(([weight, picks]) => ({ weight, picks })) }
  for (const r of refs) {
    const [set, num, finish] = r.split(':')
    const card = found.get(`${set}:${num}`)
    if (!card) continue
    const code = finish ?? 'nonfoil'
    const v = card.variants.find((x) => x.code === code)
    index.set(r, model.cards.push({ ref: r, name: card.name, value: v ? v.price.now : bestPrice(card), rarity: card.rarity }) - 1)
    cards.set(r, { card, finish: v ? code : card.variants[0].code })
  }
  model.sheets = file.sheets.map((s) => {
    const list = Object.entries(s.c).filter(([r]) => index.has(r))
    return { name: s.n, dup: !!s.d, cards: list.map(([r]) => index.get(r)!), weights: list.map(([, w]) => w) }
  })
  return { model, cards, missing: refs.length - model.cards.length + model.cards.filter((c) => !c.value).length, source: 'fogli di stampa', estimated: false }
}

const FIT: Record<string, RegExp> = { play: /play/i, draft: /^(?!.*(collector|play|set booster|jumpstart|theme)).*$/i, set: /set booster/i, collector: /collector/i }

/** I prodotti in vendita che contengono queste buste, con quante buste hanno dentro. */
export async function sealedFor(p: PackProduct): Promise<{ item: SealedItem; packs: number }[]> {
  const { items } = await loadSealed()
  const mode = p.id.split('-').pop()!
  const fit = p.game === 'mtg' ? (FIT[mode] ?? FIT.draft) : /^(?!.*(japanese|sleeve|\bcase\b|mini tin display|build)).*$/i
  return items
    .filter((s) => s.game === p.game && s.set === p.set && ['display', 'booster', 'bundle', 'etb'].includes(s.kind) && fit.test(s.name) && !/sleeved|gift|omega|sample|promo|prerelease|\(\d+ cards\)/i.test(s.name))
    .map((item) => ({ item, packs: packCount(item, p) }))
    .filter((x) => x.packs > 0)
    .sort((a, b) => Number(b.item.kind === 'display') - Number(a.item.kind === 'display') || b.packs - a.packs || a.item.name.length - b.item.name.length)
}

export function packCount(s: Pick<SealedItem, 'kind' | 'name' | 'game'>, p: Pick<PackProduct, 'packs' | 'kind'>): number {
  const n = s.name.match(/(\d+)[ -]?(pack|booster)/i)
  if (n) return Number(n[1])
  if (s.kind === 'booster') return 1
  if (s.game === 'pkm') return s.kind === 'etb' ? (/pok[eé]mon center/i.test(s.name) ? 11 : 9) : s.kind === 'bundle' ? 6 : 36
  if (s.kind === 'bundle') return p.kind === 'Play Booster' ? 9 : p.kind === 'Set Booster' ? 8 : p.kind === 'Draft Booster' ? 10 : 0
  return p.packs
}
