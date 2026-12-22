import type { Card } from './types'
import type { PackModel, PackSheet } from './simulator'
import { isShiny } from './variants'

/**
 * Frequenze di ritrovamento per busta dei set Pokémon.
 * Pokémon non le pubblica: sono i campioni aperti da TCGplayer (Authentication Center)
 * raccolti nelle fonti elencate in docs/fonti.md. `est` = dato non misurato per quel set.
 */
export interface Rates {
  packs: string // dimensione del campione
  est?: boolean
  hit: Partial<Record<string, number>> // rarità → probabilità per busta
  ball?: { poke: number; master: number }
}

const one = (n: number) => 1 / n
const DR = 'Double rare'
const UR = 'Ultra Rare'
const IR = 'Illustration rare'
const SIR = 'Special illustration rare'
const HR = 'Hyper rare'
const MHR = 'Mega Hyper Rare'
const ACE = 'ACE SPEC Rare'

export const RATES: Record<string, Rates> = {
  sv01: { packs: 'TCGplayer', hit: { [DR]: 0.1376, [UR]: 0.0657, [IR]: 0.0767, [SIR]: 0.0315, [HR]: one(54) } },
  sv02: { packs: 'TCGplayer', hit: { [DR]: one(7), [UR]: one(15), [IR]: one(13), [SIR]: 0.0317, [HR]: one(54) } },
  sv03: { packs: 'TCGplayer', hit: { [DR]: one(7), [UR]: one(15), [IR]: one(13), [SIR]: one(32), [HR]: one(54) } },
  'sv03.5': { packs: 'TCGplayer', hit: { [DR]: one(8), [UR]: one(16), [IR]: one(12), [SIR]: one(32), [HR]: one(54) } },
  sv04: { packs: 'TCGplayer', hit: { [DR]: one(6), [UR]: one(15), [IR]: one(13), [SIR]: one(47), [HR]: 0.0122 } },
  'sv04.5': {
    packs: '1.500+ buste',
    hit: { [DR]: 0.1589, [UR]: 0.0661, 'Shiny rare': 0.2544, 'Shiny Ultra Rare': 0.0772, [IR]: 0.0722, [SIR]: 0.0172, [HR]: 0.0161 },
  },
  sv05: { packs: '8.000+ buste', hit: { [DR]: one(6), [UR]: one(15), [ACE]: one(20), [IR]: one(13), [SIR]: one(86), [HR]: one(139) } },
  sv06: { packs: 'TCGplayer', hit: { [DR]: one(6), [UR]: one(15), [ACE]: one(20), [IR]: one(13), [SIR]: one(86), [HR]: one(139) } },
  'sv06.5': { packs: 'community', est: true, hit: { [DR]: one(6), [UR]: one(15), [ACE]: one(20), [IR]: one(12), [SIR]: one(66), [HR]: one(139) } },
  sv07: { packs: 'TCGplayer', hit: { [DR]: one(6), [UR]: one(15), [ACE]: one(20), [IR]: one(13), [SIR]: one(90), [HR]: one(139) } },
  sv08: { packs: 'TCGplayer', hit: { [DR]: one(6), [UR]: 0.068, [ACE]: 0.0503, [IR]: 0.077, [SIR]: one(87), [HR]: one(180) } },
  'sv08.5': { packs: '1.200 buste', hit: { [DR]: one(6), [UR]: one(13), [ACE]: one(21), [SIR]: one(45), [HR]: one(180) }, ball: { poke: one(3), master: one(20) } },
  sv09: { packs: 'TCGplayer', hit: { [DR]: one(5), [UR]: one(15), [IR]: one(12), [SIR]: one(86), [HR]: one(139) } },
  sv10: { packs: '8.000+ buste', hit: { [DR]: 0.1983, [UR]: 0.0639, [IR]: 0.0829, [SIR]: 0.0106, [HR]: 0.0067 } },
  'sv10.5b': { packs: '700+ buste', hit: { [DR]: 0.2111, [UR]: 0.0583, [IR]: 0.1639, [SIR]: 0.0125, 'Black White Rare': one(500) }, ball: { poke: 0.3056, master: 0.0514 } },
  'sv10.5w': { packs: '700+ buste', hit: { [DR]: 0.2111, [UR]: 0.0583, [IR]: 0.1639, [SIR]: 0.0125, 'Black White Rare': one(500) }, ball: { poke: 0.3056, master: 0.0514 } },
  me01: { packs: 'TCGplayer', hit: { [DR]: one(5), [UR]: one(12), [IR]: one(9), [SIR]: 0.0099, [MHR]: one(1260) } },
  me02: { packs: 'TCGplayer', hit: { [DR]: one(5), [UR]: one(12), [IR]: one(9), [SIR]: 0.0125, [MHR]: one(1260) } },
  'me02.5': { packs: '2.000+ buste', hit: { [DR]: 0.2037, [UR]: 0.0481, [IR]: 0.1125, 'Mega Attack Rare': 0.0347, [SIR]: 0.0144, [MHR]: 0.0019 } },
  me03: { packs: '3.500+ buste', hit: { [DR]: 0.2097, [UR]: 0.0854, [IR]: 0.112, [SIR]: 0.0123, [MHR]: one(1786) } },
  me04: { packs: '1.200+ buste', hit: { [DR]: one(5), [UR]: one(12), [IR]: one(9), [SIR]: 0.0121, [MHR]: one(956) } },
  me05: { packs: 'TCGplayer', hit: { [DR]: 0.2102, [UR]: 0.083, [IR]: 0.1101, [SIR]: 0.0125, [MHR]: one(1081) } },
  me06: { packs: 'da Pitch Black', est: true, hit: { [DR]: 0.2079, [UR]: 0.0828, [IR]: 0.1095, [SIR]: 0.0119, [MHR]: one(1250) } },
}

/** Rarità che occupano lo spazio della rara; le altre sostituiscono la seconda reverse. */
const RARE_SLOT = new Set([DR, UR, 'Shiny Ultra Rare'])

export function pokemonPack(cards: Card[], rates: Rates): PackModel {
  const model: PackModel = { cards: [], sheets: [], layouts: [{ weight: 1, picks: [] }] }
  const seen = new Map<string, number>()
  const add = (card: Card, code: string) => {
    const key = `${card.id}#${code}`
    let i = seen.get(key)
    if (i === undefined) {
      const v = card.variants.find((x) => x.code === code)
      i = model.cards.push({ ref: key, name: card.name + code + card.num, value: v?.price.now ?? 0, rarity: card.rarity }) - 1
      seen.set(key, i)
    }
    return i
  }
  const sheet = (name: string, count: number) => {
    const s: PackSheet = { name, dup: false, cards: [], weights: [] }
    model.layouts[0].picks.push([model.sheets.push(s) - 1, count])
    return s
  }
  const fill = (s: PackSheet, list: [Card, string][], share: number) => {
    for (const [c, code] of list) {
      s.cards.push(add(c, code))
      s.weights.push(share / list.length)
    }
    return list.length ? share : 0
  }
  const main = (c: Card) => (c.variants.find((v) => /^[NH]$/.test(v.code)) ?? c.variants[0]).code
  const of = (r: string) => cards.filter((c) => c.rarity === r)
  const base = (r: string) => of(r).map((c): [Card, string] => [c, main(c)])
  const reverse = (code: string) =>
    cards.filter((c) => ['Common', 'Uncommon', 'Rare'].includes(c.rarity) && c.variants.some((v) => v.code === code)).map((c): [Card, string] => [c, code])

  fill(sheet('Comuni', 4), base('Common'), 1)
  fill(sheet('Non comuni', 3), base('Uncommon'), 1)

  const hits = Object.entries(rates.hit) as [string, number][]
  const plain = reverse('R')
  const revA = sheet('Reverse', 1)
  const ace = fill(revA, base(ACE), rates.hit[ACE] ?? 0)
  const poke = rates.ball ? fill(revA, reverse('R.pokeball'), rates.ball.poke) : 0
  fill(revA, plain, 1 - ace - poke)

  const revB = sheet('Seconda reverse', 1)
  let used = rates.ball ? fill(revB, reverse('R.masterball'), rates.ball.master) : 0
  for (const [r, p] of hits) if (r !== ACE && !RARE_SLOT.has(r)) used += fill(revB, base(r), p)
  fill(revB, plain, 1 - used)

  const rare = sheet('Rara', 1)
  let high = 0
  for (const [r, p] of hits) if (RARE_SLOT.has(r)) high += fill(rare, base(r), p)
  fill(rare, base('Rare'), 1 - high)
  return model
}

export const shinyRef = (ref: string) => isShiny(ref.split('#')[1] ?? '')
