export type Game = 'mtg' | 'pkm'
export type Finish = string // Magic: nonfoil | foil | etched — Pokémon: codice variante (N, H, R, R.pokeball…)
export type Condition = 'M' | 'NM' | 'EX' | 'GD' | 'LP' | 'PL' | 'PO'
export const CONDITIONS: { id: Condition; label: string }[] = [
  { id: 'M', label: 'Mint' },
  { id: 'NM', label: 'Near Mint' },
  { id: 'EX', label: 'Excellent' },
  { id: 'GD', label: 'Good' },
  { id: 'LP', label: 'Light Played' },
  { id: 'PL', label: 'Played' },
  { id: 'PO', label: 'Poor' },
]
export const LANGUAGES = ['it', 'en', 'ja', 'de', 'fr', 'es', 'pt', 'ko', 'zh'] as const
export const LANGUAGE_LABEL: Record<string, string> = {
  it: 'Italiano', en: 'Inglese', ja: 'Giapponese', de: 'Tedesco', fr: 'Francese', es: 'Spagnolo', pt: 'Portoghese', ko: 'Coreano', zh: 'Cinese',
}

/** Prezzi in centesimi di euro. 0 = sconosciuto. */
export interface Price {
  now: number
  d1: number
  d7: number
  d30: number
  low: number
}
export const NO_PRICE: Price = { now: 0, d1: 0, d7: 0, d30: 0, low: 0 }

export interface Variant {
  code: Finish
  label: string
  cm: number
  price: Price
}

/** Carta normalizzata: la stessa forma per i due giochi. */
export interface Card {
  id: string // mtg:<scryfall id> | pkm:<set>-<numero> | pkj:<set>-<numero>
  game: Game
  name: string
  alt: string // altro nome utile alla ricerca (italiano)
  set: string
  setName: string
  num: string
  rarity: string
  artist: string
  released: string
  lang: string
  images: string[] // in ordine di preferenza
  large: string[]
  variants: Variant[]
  types: string[]
  kind: string // Pokémon | Allenatore | Energia | riga del tipo Magic
  dex: number[]
  cameo: number[]
  colors: string[]
  url: string
  approx?: boolean // prezzo stimato dal dollaro
  oracle?: string
  cmc?: number
}

export interface Entry {
  id: string
  card: string
  game: Game
  finish: Finish
  qty: number
  lang: string
  cond: Condition
  paid: number // centesimi per copia, 0 = non indicato
  grade: string
  note: string
  added: number
  /** Fotografia della carta: la collezione si legge anche senza rete. */
  snap: Card
}

export interface Watch {
  id: string // carta#finitura oppure sealed:<gioco>:<id prodotto>
  game: Game
  kind: 'card' | 'sealed'
  name: string
  sub: string
  image: string
  target: number // 0 = nessun obiettivo
  last: Price
  added: number
  card?: Card
  finish?: Finish
}

export interface PkmFilter {
  dex: number[]
  cameo: boolean
  text: string
  sets: string[]
  series: string[]
  rarities: string[]
  types: string[]
  artists: string[]
  kinds: string[]
  from: string
  to: string
  min: number
  max: number
  japanese: boolean
}
export const EMPTY_PKM: PkmFilter = {
  dex: [], cameo: true, text: '', sets: [], series: [], rarities: [], types: [], artists: [], kinds: [], from: '', to: '', min: 0, max: 0, japanese: false,
}

export interface MtgFilter {
  text: string
  art: string // soggetto raffigurato (tag di Scryfall)
  sets: string[]
  rarities: string[]
  colors: string[]
  type: string
  artist: string
  from: string
  to: string
  min: number
  max: number
  raw: string
  prints: boolean
}
export const EMPTY_MTG: MtgFilter = {
  text: '', art: '', sets: [], rarities: [], colors: [], type: '', artist: '', from: '', to: '', min: 0, max: 0, raw: '', prints: true,
}

export interface Binder {
  id: string
  game: Game
  name: string
  pkm?: PkmFilter
  mtg?: MtgFilter
  include: string[]
  exclude: string[]
  goal: 'card' | 'variant'
  added: number
  cover: string
  value?: import('./value').Valuation
}
