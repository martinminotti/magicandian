export type Game = 'mtg' | 'pkm' | 'ygo'
export const GAMES: { id: Game; label: string }[] = [
  { id: 'pkm', label: 'Pokémon' },
  { id: 'mtg', label: 'Magic' },
  { id: 'ygo', label: 'Yu-Gi-Oh!' },
]
export const GAME_LABEL = Object.fromEntries(GAMES.map((g) => [g.id, g.label])) as Record<Game, string>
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
  guess?: boolean // versione dedotta dal prezzo: Cardmarket non pubblica la rarità
}

/** Carta normalizzata: la stessa forma per tutti i giochi. */
export interface Card {
  id: string // mtg:<scryfall id> | pkm:<set>-<numero> | pkj:<set>-<numero> | ygo:<codice>@<stampa>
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
  // Solo Yu-Gi-Oh!
  kid?: number // codice della carta, uguale per tutte le stampe
  archetype?: string
  debut?: string // prima uscita in Occidente
  points?: number // costo nel formato Genesys
  stats?: string
  codes?: string // codici delle altre regioni, solo per la ricerca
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

export interface YgoFilter {
  text: string
  archetypes: string[]
  sets: string[]
  rarities: string[]
  kinds: string[]
  races: string[]
  attributes: string[]
  from: string
  to: string
  min: number
  max: number
  prints: boolean
}
export const EMPTY_YGO: YgoFilter = {
  text: '', archetypes: [], sets: [], rarities: [], kinds: [], races: [], attributes: [], from: '', to: '', min: 0, max: 0, prints: false,
}

export interface Binder {
  id: string
  game: Game
  name: string
  pkm?: PkmFilter
  mtg?: MtgFilter
  ygo?: YgoFilter
  include: string[]
  exclude: string[]
  goal: 'card' | 'variant'
  added: number
  cover: string
  value?: import('./value').Valuation
}
