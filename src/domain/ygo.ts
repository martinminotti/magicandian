import type { DeckLine, ListRow, Zone } from './deck'
import type { Card, YgoFilter } from './types'
import { bestPrice, matchesText } from './filters'

/** Copie permesse per codice della carta. Chi non c'è vale 3. */
export interface YgoRules {
  id: string
  name: string
  banlist: string
  /** Ultimo giorno di uscita delle carte ammesse. Vuoto nei formati che seguono le uscite correnti. */
  until: string
  limit: Map<number, 0 | 1 | 2>
  /** Tetto di punti (Genesys); 0 negli altri formati. */
  points: number
}
export interface Banlist {
  d: string
  f: number[]
  l: number[]
  s: number[]
  c: [number, number, number][]
}
export interface YgoFormat {
  n: string
  s: string
  d: string
  b: string
  ev: string
  era: string
  pop: 0 | 1
  k: number
}

const MONTHS: Record<string, string> = { January: 'gennaio', February: 'febbraio', March: 'marzo', April: 'aprile', May: 'maggio', June: 'giugno', July: 'luglio', August: 'agosto', September: 'settembre', October: 'ottobre', November: 'novembre', December: 'dicembre' }
/** "March 2010" → "marzo 2010" */
export const banlistLabel = (b: string) => b.replace(/^[A-Z][a-z]+/, (m) => MONTHS[m] ?? m)

export function rulesOf(f: YgoFormat, b?: Banlist): YgoRules {
  const limit = new Map<number, 0 | 1 | 2>()
  const points = f.n === 'Genesys' ? 100 : 0
  if (b && !points) {
    for (const id of b.s) limit.set(id, 2)
    for (const id of b.l) limit.set(id, 1)
    // In Traditional nulla è vietato: le carte proibite diventano limitate.
    for (const id of b.f) limit.set(id, f.n === 'Traditional' ? 1 : 0)
  }
  return { id: f.s, name: f.n, banlist: points ? '' : banlistLabel(f.b), until: f.d, limit, points }
}
export const allowed = (r: YgoRules | undefined, c: Card): number => (c.kid !== undefined ? (r?.limit.get(c.kid) ?? 3) : 3)
export const LIMIT_LABEL: Record<number, string> = { 0: 'Vietata', 1: 'Limitata', 2: 'Semi-limitata', 3: 'Libera' }
/** Una carta senza data di uscita non è ancora stata stampata in Occidente. */
export const inPool = (r: YgoRules | undefined, c: Card, today = new Date().toISOString().slice(0, 10)) => !!c.debut && c.debut <= (r?.until || today)

export const isExtra = (c: Card) => c.game === 'ygo' && /Fusione|Synchro|Xyz|Link/.test(c.kind)
export const groupYgo = (c: Card) => (/Magia/.test(c.kind) ? 'Magie' : /Trappola/.test(c.kind) ? 'Trappole' : 'Mostri')

export function checkYgo(lines: DeckLine[], rules?: YgoRules): string[] {
  const out: string[] = []
  const used = lines.filter((l) => l.zone !== 'maybe')
  if (!used.length) return out
  const size = (z: Zone) => used.reduce((n, l) => n + (l.zone === z ? l.qty : 0), 0)
  const names = (l: string[]) => `${l.slice(0, 4).join(', ')}${l.length > 4 ? ` e altre ${l.length - 4}` : ''}`
  const [main, extra, side] = [size('main'), size('extra'), size('side')]
  if (main < 40) out.push(`${40 - main === 1 ? 'Manca una carta' : `Mancano ${40 - main} carte`} per arrivare a 40 nel Main Deck`)
  if (main > 60) out.push(`Il Main Deck ha ${main} carte, il massimo è 60`)
  if (extra > 15) out.push(`L'Extra Deck ha ${extra} carte, il massimo è 15`)
  if (side > 15) out.push(`Il Side Deck ha ${side} carte, il massimo è 15`)
  const wrong = used.filter((l) => (l.zone === 'main' && isExtra(l.snap)) || (l.zone === 'extra' && !isExtra(l.snap))).map((l) => l.snap.name)
  if (wrong.length) out.push(`Nella parte sbagliata del mazzo: ${names(wrong)}`)
  const copies = new Map<string, { c: Card; n: number }>()
  for (const l of used) {
    const k = String(l.snap.kid ?? l.snap.name)
    const x = copies.get(k) ?? { c: l.snap, n: 0 }
    x.n += l.qty
    copies.set(k, x)
  }
  const all = [...copies.values()]
  const banned = all.filter((x) => allowed(rules, x.c) === 0).map((x) => x.c.name)
  if (banned.length) out.push(`Vietate in ${rules!.name}: ${names(banned)}`)
  for (const n of [1, 2, 3]) {
    const over = all.filter((x) => allowed(rules, x.c) === n && x.n > n).map((x) => x.c.name)
    if (over.length) out.push(`${n === 1 ? 'Ammessa una sola copia' : `Ammesse ${n} copie`}: ${names(over)}`)
  }
  if (rules) {
    const late = all.filter((x) => !inPool(rules, x.c)).map((x) => x.c.name)
    if (late.length) out.push(rules.until ? `Uscite dopo ${rules.name}: ${names(late)}` : `Non ancora uscite in Occidente: ${names(late)}`)
  }
  if (rules?.points) {
    const total = pointsOf(used)
    if (total > rules.points) out.push(`${total} punti Genesys, il massimo è ${rules.points}`)
    const off = all.filter((x) => /Link|Pendulum/.test(x.c.kind)).map((x) => x.c.name)
    if (off.length) out.push(`Genesys non ammette mostri Link e Pendulum: ${names(off)}`)
  }
  return out
}
export const pointsOf = (lines: DeckLine[]) => lines.reduce((n, l) => n + (l.zone === 'maybe' ? 0 : l.qty * (l.snap.points ?? 0)), 0)

/** Uso di una carta: codice e percentuale di mazzi con una, due e tre copie. */
export type Usage = [number, number, number, number]
export const share = (u: Usage) => Math.min(100, u[1] + u[2] + u[3])
export const average = (u: Usage) => (share(u) ? (u[1] + u[2] * 2 + u[3] * 3) / (u[1] + u[2] + u[3]) : 0)

/** Mazzo medio: si prendono le copie più probabili (la prima, la seconda, la terza di ogni carta) finché c'è posto. */
export function averageList(usage: Usage[], size: number, max: (id: number) => number = () => 3): [number, number][] {
  const picks = usage.flatMap((u) => {
    const odds = [u[1] + u[2] + u[3], u[2] + u[3], u[3]]
    return odds.slice(0, max(u[0])).map((p, i) => ({ id: u[0], p, i }))
  })
  const out = new Map<number, number>()
  for (const x of picks.filter((x) => x.p > 0).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, size)) out.set(x.id, (out.get(x.id) ?? 0) + 1)
  return [...out]
}

export const isBlankYgo = (f: YgoFilter) => !(f.archetypes.length || f.sets.length || f.rarities.length || f.kinds.length || f.races.length || f.attributes.length || f.text || f.from || f.to || f.min || f.max)

export function ygoMatches(c: Card, f: YgoFilter): boolean {
  if (f.archetypes.length && !f.archetypes.includes(c.archetype ?? '')) return false
  if (f.sets.length && !f.sets.includes(c.set)) return false
  if (f.kinds.length && !f.kinds.some((k) => c.kind.includes(k))) return false
  if (f.races.length && !c.types.some((t) => f.races.includes(t))) return false
  if (f.attributes.length && !c.colors.some((t) => f.attributes.includes(t))) return false
  if (f.rarities.length && !c.variants.some((v) => f.rarities.includes(v.code))) return false
  if (f.from && c.released < f.from) return false
  if (f.to && (!c.released || c.released.slice(0, f.to.length) > f.to)) return false
  if (f.min || f.max) {
    const p = bestPrice(c)
    if (!p || (f.min && p < f.min) || (f.max && p > f.max)) return false
  }
  return !f.text || matchesText(`${c.name} ${c.alt}`, f.text)
}

/** Una stampa per carta: la meno cara con un prezzo, altrimenti la più recente. */
export function onePrint(cards: Card[]): Card[] {
  const best = new Map<number, Card>()
  for (const c of cards) {
    const old = best.get(c.kid!)
    const p = bestPrice(c)
    if (!old || (p > 0 && (!bestPrice(old) || p < bestPrice(old)))) best.set(c.kid!, c)
  }
  return [...best.values()]
}

const decode = (s: string): number[] => {
  const raw = atob(s)
  const bytes = Uint8Array.from(raw, (x) => x.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  return Array.from({ length: Math.floor(bytes.length / 4) }, (_, i) => view.getUint32(i * 4, true))
}
/** Legge .ydk, link ydke:// e liste scritte ("3 Ash Blossom & Joyous Spring", "Pot of Greed x2"). */
export function parseYgoList(text: string): ListRow[] {
  const rows = new Map<string, ListRow>()
  const put = (key: string, zone: Zone, row: Partial<ListRow>, qty = 1) => {
    const k = `${zone}#${key}`
    const old = rows.get(k)
    if (old) old.qty += qty
    else rows.set(k, { qty, name: '', set: '', num: '', zone, ...row })
  }
  const link = text.match(/ydke:\/\/([^!\s]*)!([^!\s]*)!([^!\s]*)!?/)
  if (link) {
    ;(['main', 'extra', 'side'] as const).forEach((z, i) => decode(link[i + 1]).forEach((n) => put(String(n), z, { num: String(n) })))
    return [...rows.values()]
  }
  let zone: Zone = 'main'
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const head = line.replace(/^[#!=\-\s]+/, '').replace(/[:\s(=-]*\d*\)?[=\-\s]*$/, '').toLowerCase()
    if (/^main( ?deck)?$|^(mostri|magie|trappole|monsters?|spells?|traps?)$/.test(head)) { zone = 'main'; continue }
    if (/^extra( ?deck)?$/.test(head)) { zone = 'extra'; continue }
    if (/^side( ?deck|board)?$/.test(head)) { zone = 'side'; continue }
    if (!line || /^(#|\/\/)/.test(line)) continue
    if (/^\d{2,}$/.test(line)) { put(String(Number(line)), zone, { num: String(Number(line)) }); continue }
    const m = line.match(/^([1-3])\s*x?\s+(.+)$/i) ?? null
    const t = m ? null : line.match(/^(.+?)\s+x\s?(\d{1,2})$/i)
    const name = (m ? m[2] : t ? t[1] : line).trim()
    put(name.toLowerCase(), zone, { name }, Number(m ? m[1] : t ? t[2] : 1))
  }
  return [...rows.values()]
}

/** Mazzo in formato .ydk, leggibile da EDOPro, YGOPRODeck, DuelingBook e simili. */
export function toYdk(rows: { line: DeckLine; qty: number }[]): string {
  const part = (z: Zone) => rows.filter((r) => r.line.zone === z).flatMap((r) => Array<string>(r.qty).fill(String(r.line.snap.kid ?? '').padStart(8, '0')))
  return ['#created by Magicandian', '#main', ...part('main'), '#extra', ...part('extra'), '!side', ...part('side'), ''].join('\n')
}
