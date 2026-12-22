import { NO_PRICE, type Price } from '../domain/types'

/** File generati ogni notte dalla pipeline (scripts/data). Il service worker li tiene per l'uso offline. */
const memo = new Map<string, Promise<unknown>>()
export function dataFile<T>(name: string): Promise<T> {
  let p = memo.get(name) as Promise<T> | undefined
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${name}`).then((r) => {
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(`Dati non disponibili (${name})`)
      return r.json() as Promise<T>
    })
    p.catch(() => memo.delete(name))
    memo.set(name, p)
  }
  return p
}
export const forgetFiles = () => memo.clear()

export type PriceRow = number[]
export interface PriceFile {
  at: string | null
  p: Record<string, PriceRow>
}
const at = (r: PriceRow, o: number): Price => ({ now: r[o] ?? 0, d1: r[o + 1] ?? 0, d7: r[o + 2] ?? 0, d30: r[o + 3] ?? 0, low: r[o + 4] ?? 0 })
export const basePrice = (r?: PriceRow) => (r ? at(r, 0) : NO_PRICE)
export const foilPrice = (r?: PriceRow) => (r && r.length > 5 ? at(r, 5) : NO_PRICE)

export interface Meta {
  generated: string
  usdEur: number
  gameChangers: string[]
  winningDecks: boolean
}
export const loadMeta = () => dataFile<Meta>('meta.json')

export interface SealedItem {
  game: 'mtg' | 'pkm'
  id: number
  name: string
  kind: string
  set?: string
  price: Price
}
interface SealedRow {
  i: number
  n: string
  k: string
  e: number
  s?: string
  p: PriceRow
}
let sealedMemo: Promise<{ at: string | null; items: SealedItem[] }> | undefined
export function loadSealed() {
  sealedMemo ??= dataFile<{ at: string | null; mtg: SealedRow[]; pkm: SealedRow[] }>('sealed.json').then((f) => ({
    at: f.at,
    items: (['mtg', 'pkm'] as const).flatMap((game) => f[game].map((r) => ({ game, id: r.i, name: r.n, kind: r.k, set: r.s, price: basePrice(r.p) }))),
  }))
  sealedMemo.catch(() => (sealedMemo = undefined))
  return sealedMemo
}

export const cardmarketUrl = (game: 'mtg' | 'pkm', id: number) => `https://www.cardmarket.com/it/${game === 'mtg' ? 'Magic' : 'Pokemon'}/Products?idProduct=${id}`

export interface BoosterRef {
  c: string
  n: string
  s: string
  sn: string
  m: 'play' | 'draft' | 'set' | 'collector'
}
export const loadBoosters = () => dataFile<BoosterRef[]>('boosters.json')
export interface BoosterFile {
  code: string
  name: string
  set: string
  layouts: [number, [number, number][]][]
  sheets: { n: string; d: 0 | 1; c: Record<string, number> }[]
}
export const loadBooster = (code: string) => dataFile<BoosterFile>(`boosters/${code}.json`)

export interface TourneyDeck {
  t: string
  id: string
  d: number
  n: number
  p: number
  r: [number, number, number]
  b: number
  g: number
  c: (number | [number, number])[]
}
export const loadDecks = () => dataFile<{ tournaments: number; names: string[]; decks: Record<string, TourneyDeck[]> }>('decks.json')
