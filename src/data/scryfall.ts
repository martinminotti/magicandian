import type { Card, Price, Variant } from '../domain/types'
import { NO_PRICE } from '../domain/types'
import { FINISH_LABEL } from '../domain/variants'
import { cached, db, HOUR } from './db'
import { basePrice, cardmarketUrl, dataFile, foilPrice, loadMeta, type PriceFile } from './files'

const API = 'https://api.scryfall.com'
const DAY = 20 * HOUR

/** Coda unica: Scryfall ammette 2 ricerche al secondo e 10 altre richieste. */
let chain: Promise<unknown> = Promise.resolve()
function call<T>(path: string, init?: RequestInit): Promise<T> {
  const slow = /^\/cards\/(search|collection|named)/.test(path)
  const run = chain.then(async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(path.startsWith('http') ? path : API + path, { ...init, headers: { Accept: 'application/json', ...init?.headers } })
      await new Promise((r) => setTimeout(r, res.status === 429 ? 2500 * (attempt + 1) : slow ? 520 : 110))
      if (res.status === 429 && attempt < 3) continue
      if (res.status === 404) return { data: [], total_cards: 0, has_more: false } as T
      if (!res.ok) throw new Error(res.status === 400 ? 'La ricerca non è valida.' : `Scryfall non risponde (${res.status}).`)
      return (await res.json()) as T
    }
  })
  chain = run.catch(() => {})
  return run
}

interface Face {
  name: string
  image_uris?: Record<string, string>
  type_line?: string
  oracle_text?: string
  colors?: string[]
}
export interface RawCard extends Face {
  id: string
  oracle_id?: string
  lang: string
  printed_name?: string
  released_at: string
  set: string
  set_name: string
  collector_number: string
  rarity: string
  artist?: string
  finishes: string[]
  color_identity: string[]
  prices: Record<string, string | null>
  cardmarket_id?: number
  card_faces?: Face[]
  edhrec_rank?: number
  scryfall_uri: string
  cmc?: number
}
interface List {
  data: RawCard[]
  total_cards?: number
  has_more?: boolean
  not_found?: unknown[]
}

let guide: PriceFile = { at: null, p: {} }
let usdEur = 0.87
let ready: Promise<void> | undefined
/** Listino Cardmarket di Magic: aggiunge tendenza e minimo ai prezzi di Scryfall. */
export const loadGuide = () =>
  (ready ??= Promise.all([dataFile<PriceFile>('prices-mtg.json').catch(() => guide), loadMeta().catch(() => null)]).then(([g, m]) => {
    guide = g
    if (m) usdEur = m.usdEur
  }))
export const forgetGuide = () => (ready = undefined)

const cents = (v?: string | null) => Math.round(Number(v ?? 0) * 100) || 0

export function toCard(r: RawCard): Card {
  const face = r.image_uris ?? r.card_faces?.[0]?.image_uris ?? {}
  const row = r.cardmarket_id ? guide.p[r.cardmarket_id] : undefined
  let approx = false
  const variants = (r.finishes?.length ? r.finishes : ['nonfoil']).map((f): Variant => {
    let price: Price = f === 'nonfoil' ? basePrice(row) : foilPrice(row)
    const suffix = f === 'nonfoil' ? '' : `_${f}`
    const live = cents(r.prices[`eur${suffix}`]) || (f === 'etched' ? cents(r.prices.eur_foil) : 0)
    if (live) price = { ...price, now: live }
    if (!price.now) {
      const usd = cents(r.prices[`usd${suffix}`])
      if (usd) {
        price = { ...NO_PRICE, now: Math.round(usd * usdEur) }
        approx = true
      }
    }
    return { code: f, label: FINISH_LABEL[f] ?? f, cm: r.cardmarket_id ?? 0, price }
  })
  return {
    id: `mtg:${r.id}`,
    game: 'mtg',
    name: r.name,
    alt: r.printed_name ?? '',
    set: r.set,
    setName: r.set_name,
    num: r.collector_number,
    rarity: r.rarity,
    artist: r.artist ?? '',
    released: r.released_at,
    lang: r.lang,
    images: [face.normal, face.small].filter(Boolean),
    large: [face.png, face.large, face.normal].filter(Boolean),
    variants,
    types: [],
    kind: r.type_line ?? r.card_faces?.[0]?.type_line ?? '',
    dex: [],
    cameo: [],
    colors: r.color_identity ?? [],
    url: r.cardmarket_id ? cardmarketUrl('mtg', r.cardmarket_id) : r.scryfall_uri,
    oracle: r.oracle_id,
    ...(approx ? { approx } : {}),
    ...(r.cmc !== undefined ? { cmc: r.cmc } : {}),
  }
}

export interface Page {
  cards: Card[]
  total: number
  more: boolean
}
export async function search(q: string, page = 1, o: { unique?: 'cards' | 'prints' | 'art'; order?: string; dir?: 'asc' | 'desc' } = {}): Promise<Page> {
  await loadGuide()
  const p = new URLSearchParams({ q, page: String(page), unique: o.unique ?? 'cards', order: o.order ?? 'name', dir: o.dir ?? 'auto' })
  const list = await cached(`sf:${p}`, 12 * HOUR, async () => {
    const l = await call<List>(`/cards/search?${p}`)
    return { ...l, data: l.data.map(slim) }
  })
  return { cards: list.data.map(toCard), total: list.total_cards ?? list.data.length, more: Boolean(list.has_more) }
}

/** Tutte le pagine di una ricerca, con un tetto per non caricare mezzo gioco. */
export async function searchAll(q: string, o: Parameters<typeof search>[2], limit = 3500, onProgress?: (n: number, total: number) => void): Promise<Card[]> {
  const out: Card[] = []
  for (let page = 1; ; page++) {
    const r = await search(q, page, o)
    out.push(...r.cards)
    onProgress?.(out.length, r.total)
    if (!r.more || out.length >= limit) return out
  }
}

export type Identifier = { id: string } | { name: string } | { name: string; set: string } | { set: string; collector_number: string }
const keyOf = (i: Identifier) => ('id' in i ? i.id : 'collector_number' in i ? `${i.set}:${i.collector_number}` : `n:${i.name.toLowerCase()}${'set' in i ? `|${i.set}` : ''}`)

/** Carte per id, nome o numero, a gruppi di 75, con copia locale giornaliera di ogni carta. */
export async function collection(ids: Identifier[], onProgress?: (share: number) => void, fresh = false): Promise<Map<string, Card>> {
  await loadGuide()
  const out = new Map<string, Card>()
  const unique = [...new Map(ids.map((i) => [keyOf(i), i])).entries()]
  const hits = fresh ? [] : await db.cache.bulkGet(unique.map(([k]) => `c:${k}`))
  const missing: Identifier[] = []
  unique.forEach(([k, i], n) => {
    const h = hits[n]
    if (h && Date.now() - h.at < DAY) out.set(k, toCard(h.data as RawCard))
    else missing.push(i)
  })
  onProgress?.(missing.length ? out.size / unique.length : 1)
  for (let n = 0; n < missing.length; n += 75) {
    const part = missing.slice(n, n + 75)
    const res = await call<List>('/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: part }),
    })
    const puts: { key: string; at: number; data: RawCard }[] = []
    const found = new Map<string, RawCard>()
    for (const r of res.data) {
      for (const k of [r.id, `${r.set}:${r.collector_number}`, `n:${r.name.toLowerCase()}`, `n:${r.name.split(' // ')[0].toLowerCase()}`, `n:${r.name.toLowerCase()}|${r.set}`, `n:${r.name.split(' // ')[0].toLowerCase()}|${r.set}`]) found.set(k, r)
    }
    for (const i of part) {
      const r = found.get(keyOf(i))
      if (!r) continue
      out.set(keyOf(i), toCard(r))
      puts.push({ key: `c:${keyOf(i)}`, at: Date.now(), data: slim(r) })
    }
    await db.cache.bulkPut(puts).catch(() => {})
    onProgress?.(Math.min(1, (out.size + (n + part.length - out.size > 0 ? 0 : 0)) / unique.length))
  }
  onProgress?.(1)
  return out
}

/** Tiene solo i campi che servono: le risposte di Scryfall pesano 5 KB a carta. */
function slim(r: RawCard): RawCard {
  const face = (f: Face): Face => ({ name: f.name, image_uris: f.image_uris && { normal: f.image_uris.normal, small: f.image_uris.small, png: f.image_uris.png }, type_line: f.type_line })
  return {
    ...face(r), id: r.id, oracle_id: r.oracle_id, lang: r.lang, printed_name: r.printed_name, released_at: r.released_at, set: r.set, set_name: r.set_name,
    collector_number: r.collector_number, rarity: r.rarity, artist: r.artist, finishes: r.finishes, color_identity: r.color_identity, prices: r.prices,
    cardmarket_id: r.cardmarket_id, card_faces: r.image_uris ? undefined : r.card_faces?.map(face), scryfall_uri: r.scryfall_uri, cmc: r.cmc,
  }
}

export const byName = (m: Map<string, Card>, name: string) => m.get(`n:${name.toLowerCase()}`)

export interface MtgSet {
  code: string
  name: string
  released_at: string
  set_type: string
  card_count: number
  icon_svg_uri: string
  digital: boolean
  parent_set_code?: string
}
export async function loadMtgSets(): Promise<MtgSet[]> {
  const list = await cached('sf:sets', 24 * HOUR, () => call<{ data: MtgSet[] }>('/sets'))
  return list.data.filter((s) => !s.digital && s.card_count > 0)
}
/** Immagine di una stampa a partire dal suo id. */
export const imageById = (id: string, size: 'small' | 'normal' | 'art_crop' = 'normal') => `https://cards.scryfall.io/${size}/front/${id[0]}/${id[1]}/${id}.jpg`
