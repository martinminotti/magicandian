import { bestPrice, priceOf } from './filters'
import type { Card, Entry, Game } from './types'
import { checkYgo, groupYgo, type YgoRules } from './ygo'

export type Zone = 'commander' | 'main' | 'extra' | 'side' | 'maybe'
export interface DeckLine {
  card: string
  qty: number
  zone: Zone
  snap: Card
}
export interface Deck {
  id: string
  game: Game
  name: string
  format: string // per Yu-Gi-Oh! è il formato storico: goat, edison, advanced…
  formatName?: string
  lines: DeckLine[]
  /** Una copia di un'altra stampa vale lo stesso. Per i Pokémon solo Allenatori ed Energie: a parità di nome le carte sono diverse. */
  anyPrint: boolean
  value?: import('./value').Valuation
  added: number
}

export interface Format {
  id: string
  name: string
  game: Game
  size: number
  exact: boolean
  copies: number
  side: number
}
export const FORMATS: Format[] = [
  { id: 'commander', name: 'Commander', game: 'mtg', size: 100, exact: true, copies: 1, side: 0 },
  { id: 'constructed', name: '60 carte', game: 'mtg', size: 60, exact: false, copies: 4, side: 15 },
  { id: 'limited', name: 'Limited', game: 'mtg', size: 40, exact: false, copies: 99, side: 99 },
  { id: 'pokemon', name: 'Pokémon', game: 'pkm', size: 60, exact: true, copies: 4, side: 0 },
]
export const formatOf = (d: Pick<Deck, 'format' | 'game' | 'formatName'>): Format => d.game === 'ygo' ? { id: d.format, name: d.formatName ?? 'Yu-Gi-Oh!', game: 'ygo', size: 40, exact: false, copies: 3, side: 15 } : FORMATS.find((f) => f.id === d.format && f.game === d.game) ?? FORMATS.find((f) => f.game === d.game)!

const face = (n: string) => n.split(' // ')[0]
const key = (c: Card) => face(c.name).toLowerCase().replace(/^basic /, '')
export const isBasic = (c: Card) => c.game !== 'ygo' && (c.game === 'mtg' ? /\bBasic\b.*\bLand\b/i.test(c.kind) || /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(face(c.name)) : c.kind === 'Energia' && /^(Basic )?(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy$/i.test(c.name))
/** Carte che si possono giocare in qualunque numero di copie per testo proprio. */
const UNLIMITED = /^(Relentless Rats|Rat Colony|Shadowborn Apostle|Persistent Petitioners|Dragon's Approach|Slime Against Humanity|Hare Apparent|Tempest Hawk|Templar Knight|Cid, Timeless Artificer|Nazgûl|Seven Dwarves)$/

export const matchesPrint = (d: Pick<Deck, 'anyPrint'>, c: Card) => !d.anyPrint || (c.game === 'pkm' && c.kind === 'Pokémon')

export interface DeckRow {
  line: DeckLine
  basic: boolean
  owned: number // copie usabili in questa riga
  missing: number
  price: number // di una copia
}
export interface DeckState {
  rows: DeckRow[]
  size: number
  side: number
  have: number
  missing: number
  value: number
  cost: number
  unpriced: number
  issues: string[]
  /** Copie per costo di mana, terre escluse: 0…6, 7 o più. */
  curve: number[]
}
export const defaultFormat = (g: Game) => FORMATS.find((f) => f.game === g)?.id ?? 'advanced'

/** Confronta il mazzo con la collezione. Una copia posseduta copre una sola riga: quella della zona più importante. */
export function deckState(d: Deck, entries: Entry[], worth: { missing: (price: number, c: Card) => number; owned: (price: number, e: Entry) => number }, rules?: YgoRules): DeckState {
  const pool = new Map<string, { e: Entry; left: number }[]>()
  const push = (k: string, x: { e: Entry; left: number }) => (pool.has(k) ? pool.get(k)!.push(x) : pool.set(k, [x]))
  // A parità di carta si usano prima le copie che valgono meno: le più preziose restano in collezione.
  const cheap = entries.map((e) => ({ e, v: worth.owned(priceOf(e.snap, e.finish), e) })).sort((a, b) => a.v - b.v || a.e.id.localeCompare(b.e.id))
  for (const { e } of cheap) {
    const x = { e, left: e.qty }
    push(`#${e.card}`, x)
    push(key(e.snap), x)
  }
  const s: DeckState = { rows: [], size: 0, side: 0, have: 0, missing: 0, value: 0, cost: 0, unpriced: 0, issues: [], curve: Array(8).fill(0) }
  const order: Zone[] = ['commander', 'main', 'extra', 'side', 'maybe']
  const rows = new Map<DeckLine, DeckRow>()
  const take = (line: DeckLine, list: { e: Entry; left: number }[] | undefined, need: number) => {
    let got = 0
    for (const x of list ?? []) {
      const n = Math.min(x.left, need - got)
      if (n <= 0) continue
      x.left -= n
      got += n
      if (line.zone !== 'maybe') s.value += n * worth.owned(priceOf(x.e.snap, x.e.finish), x.e)
    }
    return got
  }
  const sorted = [...d.lines].sort((a, b) => order.indexOf(a.zone) - order.indexOf(b.zone))
  // Prima le stampe esatte di tutte le righe, poi le altre: così nessuna riga ruba la copia giusta a un'altra.
  const exact = new Map(sorted.map((l) => [l, take(l, pool.get(`#${l.card}`), l.qty)]))
  for (const line of sorted) {
    let owned = exact.get(line)!
    if (!matchesPrint(d, line.snap)) owned += take(line, pool.get(key(line.snap)), line.qty - owned)
    const basic = isBasic(line.snap)
    const missing = basic ? 0 : line.qty - owned
    const price = worth.missing(bestPrice(line.snap), line.snap)
    rows.set(line, { line, basic, owned, missing, price })
    if (line.zone === 'maybe') continue
    if (line.zone === 'side') s.side += line.qty
    else {
      s.size += line.qty
      if (d.game === 'mtg' && !/\bLand\b/.test(face(line.snap.kind))) s.curve[Math.min(7, Math.floor(line.snap.cmc ?? 0))] += line.qty
    }
    s.have += line.qty - missing
    s.missing += missing
    if (missing && price) s.cost += missing * price
    else if (missing) s.unpriced += missing
  }
  s.rows = d.lines.map((l) => rows.get(l)!)
  s.issues = d.game === 'ygo' ? checkYgo(d.lines, rules) : check(d, s)
  return s
}

function check(d: Deck, s: DeckState): string[] {
  if (!d.lines.length) return []
  const f = formatOf(d)
  const out: string[] = []
  const count = (n: number) => `${n} ${n === 1 ? 'carta' : 'carte'}`
  if (s.size < f.size) out.push(`${f.size - s.size === 1 ? 'Manca' : 'Mancano'} ${count(f.size - s.size)} per arrivare a ${f.size}`)
  if (f.exact && s.size > f.size) out.push(`${count(s.size - f.size)} di troppo: il mazzo è da ${f.size}`)
  if (f.side < 99 && s.side > f.side) out.push(f.side ? `La sideboard ha ${s.side} carte, il massimo è ${f.side}` : 'Questo formato non usa la sideboard')
  const copies = new Map<string, { name: string; n: number }>()
  for (const l of d.lines) {
    if (l.zone === 'maybe' || isBasic(l.snap) || UNLIMITED.test(l.snap.name)) continue
    const x = copies.get(key(l.snap)) ?? { name: face(l.snap.name), n: 0 }
    x.n += l.qty
    copies.set(key(l.snap), x)
  }
  const over = [...copies.values()].filter((x) => x.n > f.copies).map((x) => x.name)
  if (over.length) out.push(`Più di ${f.copies === 1 ? 'una copia' : `${f.copies} copie`}: ${over.slice(0, 4).join(', ')}${over.length > 4 ? ` e altre ${over.length - 4}` : ''}`)
  if (f.id === 'commander') {
    const lead = d.lines.filter((l) => l.zone === 'commander')
    if (!lead.length) out.push('Scegli il Commander')
    else {
      const identity = new Set(lead.flatMap((l) => l.snap.colors))
      const off = d.lines.filter((l) => l.zone === 'main' && l.snap.colors.some((c) => !identity.has(c))).map((l) => face(l.snap.name))
      if (off.length) out.push(`Fuori dai colori del Commander: ${off.slice(0, 4).join(', ')}${off.length > 4 ? ` e altre ${off.length - 4}` : ''}`)
    }
  }
  if (f.id === 'pokemon' && !d.lines.some((l) => l.zone === 'main' && l.snap.kind === 'Pokémon')) out.push('Serve almeno un Pokémon')
  return out
}

const TYPES = [['Creature', 'Creature'], ['Planeswalker', 'Planeswalker'], ['Battle', 'Battaglie'], ['Instant', 'Istantanei'], ['Sorcery', 'Stregonerie'], ['Artifact', 'Artefatti'], ['Enchantment', 'Incantesimi']] as const
/** Gruppo in cui mostrare una riga. */
export function groupOf(l: DeckLine): string {
  if (l.zone === 'commander') return 'Commander'
  if (l.zone === 'extra') return 'Extra Deck'
  if (l.zone === 'side') return l.snap.game === 'ygo' ? 'Side Deck' : 'Sideboard'
  if (l.zone === 'maybe') return 'Forse'
  if (l.snap.game === 'ygo') return groupYgo(l.snap)
  if (l.snap.game === 'pkm') return { Pokémon: 'Pokémon', Allenatore: 'Allenatori', Energia: 'Energie' }[l.snap.kind] ?? 'Pokémon'
  const kind = face(l.snap.kind)
  return /\bLand\b/.test(kind) ? 'Terre' : (TYPES.find(([t]) => kind.includes(t))?.[1] ?? 'Altro')
}
export const GROUPS = ['Commander', 'Pokémon', 'Allenatori', 'Energie', ...TYPES.map((t) => t[1]), 'Altro', 'Terre', 'Mostri', 'Magie', 'Trappole', 'Extra Deck', 'Sideboard', 'Side Deck', 'Forse']

/** Aggiunge copie a una riga esistente o ne crea una nuova; a zero la riga sparisce. */
export function setLine(lines: DeckLine[], card: Card, zone: Zone, qty: number): DeckLine[] {
  const i = lines.findIndex((l) => l.card === card.id && l.zone === zone)
  if (qty <= 0) return lines.filter((_, k) => k !== i || i < 0)
  if (i < 0) return [...lines, { card: card.id, qty, zone, snap: card }]
  return lines.map((l, k) => (k === i ? { ...l, qty } : l))
}
export const qtyIn = (lines: DeckLine[], card: string, zone: Zone) => lines.find((l) => l.card === card && l.zone === zone)?.qty ?? 0

export interface ListRow {
  qty: number
  name: string
  set: string
  num: string
  zone: Zone
}
/** Legge liste Moxfield/Arena/Archidekt e quelle di Pokémon TCG Live ("4 Charizard ex OBF 125"). */
export function parseDeckList(text: string, game: Game): ListRow[] {
  const out: ListRow[] = []
  let zone: Zone = 'main'
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const head = line.replace(/^\/\/\s*/, '').replace(/[:\s(]*\d*\)?$/, '').toLowerCase()
    if (/^(commander|comandante)s?$/.test(head)) { zone = 'commander'; continue }
    if (/^(deck|main|mainboard|mazzo|pok[eé]mon|trainer|allenatori|energy|energie)$/.test(head)) { zone = 'main'; continue }
    if (/^side(board)?$/.test(head)) { zone = 'side'; continue }
    if (/^(maybeboard|considering|forse)$/.test(head)) { zone = 'maybe'; continue }
    if (/^(\/\/|#|total cards|carte totali|about$|name )/i.test(line)) continue
    let z = zone
    let body = line.replace(/\s+\*(F|E|CMDR)\*/gi, (m) => (/cmdr/i.test(m) && (z = 'commander'), '')).replace(/^SB:\s*/i, () => ((z = 'side'), ''))
    const q = body.match(/^(\d+)x?\s+/)
    if (q) body = body.slice(q[0].length)
    const qty = q ? Number(q[1]) : 1
    const m = game === 'pkm' ? body.match(/^(.+?)\s+([A-Za-z][\w.-]{1,7})\s+([A-Za-z]*\d+[a-z]?)(?:\s+PH)?$/) : body.match(/^(.+?)\s+[([]([A-Za-z0-9]{2,6})[)\]](?:\s+([\w★†-]+))?/)
    out.push(m ? { qty, name: m[1], set: m[2].toLowerCase(), num: m[3] ?? '', zone: z } : { qty, name: body, set: '', num: '', zone: z })
  }
  return out
}

export function deckText(rows: { line: DeckLine; qty: number }[], abbr?: (set: string) => string): string {
  if (rows[0]?.line.snap.game === 'ygo') {
    const list = (z: Zone, title: string) => {
      const by = new Map<string, number>()
      for (const r of rows) if (r.line.zone === z) by.set(r.line.snap.name, (by.get(r.line.snap.name) ?? 0) + r.qty)
      return by.size ? `${title}\n${[...by].map(([n, q]) => `${q} ${n}`).join('\n')}` : ''
    }
    return [list('main', 'Main Deck'), list('extra', 'Extra Deck'), list('side', 'Side Deck')].filter(Boolean).join('\n\n')
  }
  const row = ({ line: { snap: c }, qty }: { line: DeckLine; qty: number }) => (c.game === 'pkm' ? `${qty} ${c.name} ${abbr?.(c.set) ?? c.set} ${c.num.replace(/^0+(?=\d)/, '')}` : `${qty} ${face(c.name)} (${c.set.toUpperCase()}) ${c.num}`)
  const part = (z: Zone, title: string) => {
    const l = rows.filter((r) => r.line.zone === z)
    return l.length ? `${title}\n${l.map(row).join('\n')}` : ''
  }
  const extra = rows.some((r) => r.line.zone !== 'main')
  return [part('commander', 'Commander'), extra ? part('main', 'Deck') : rows.map(row).join('\n'), part('side', 'Sideboard')].filter(Boolean).join('\n\n')
}
