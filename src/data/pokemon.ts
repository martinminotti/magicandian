import { fold } from '../domain/filters'
import { NO_PRICE, type Card } from '../domain/types'
import { variantLabel } from '../domain/variants'
import { basePrice, cardmarketUrl, dataFile, foilPrice, type PriceFile } from './files'

interface RawSet {
  id: string
  n: string
  it?: string
  s: string
  sn: string
  d: string
  o: number
  a?: string
  cm?: number
  l: string
}
type RawCard = [number, string, string, string | 0, number[], number[], number, string, number, number, [string, number][]]
interface RawCatalog {
  sets: RawSet[]
  rarities: string[]
  artists: string[]
  cards: RawCard[]
}

export interface PkmSet {
  id: string
  name: string
  serie: string
  serieName: string
  date: string
  official: number
  abbr: string
  lang: string
  logo: string
  symbol: string
  count: number
}
export interface Catalog {
  at: string | null
  sets: PkmSet[]
  bySet: Map<string, PkmSet>
  cards: Card[]
  byId: Map<string, Card>
  rarities: string[]
  artists: string[]
}

export const TYPES: Record<string, { name: string; it: string; color: string }> = {
  Gr: { name: 'Grass', it: 'Erba', color: '#5aa845' }, Fi: { name: 'Fire', it: 'Fuoco', color: '#e2572b' }, Wa: { name: 'Water', it: 'Acqua', color: '#3f9ad6' },
  Li: { name: 'Lightning', it: 'Lampo', color: '#e8b51f' }, Ps: { name: 'Psychic', it: 'Psico', color: '#9b5fb0' }, Fg: { name: 'Fighting', it: 'Lotta', color: '#b8643a' },
  Da: { name: 'Darkness', it: 'Oscurità', color: '#3b4a55' }, Me: { name: 'Metal', it: 'Metallo', color: '#8b98a3' }, Dr: { name: 'Dragon', it: 'Drago', color: '#a88a2c' },
  Fa: { name: 'Fairy', it: 'Folletto', color: '#d96a9c' }, Co: { name: 'Colorless', it: 'Incolore', color: '#a3a09a' },
}
export const typeInfo = (name: string) => Object.values(TYPES).find((t) => t.name === name)
export const KINDS = ['Pokémon', 'Allenatore', 'Energia']

const ptcgSet = (id: string) => id.replace(/\.5/, 'pt5').replace(/([a-z])0+(\d)/, '$1$2')
const typesOf = (packed: string) => {
  const out: string[] = []
  for (let i = 0; i < packed.length; i += 2) {
    const t = TYPES[packed.slice(i, i + 2)]
    if (t) out.push(t.name)
  }
  return out
}

function expand(raw: RawCatalog, prices: PriceFile, japanese: boolean, dex: DexNames): Pick<Catalog, 'sets' | 'cards'> {
  const lang = japanese ? 'ja' : 'en'
  const counts = new Array<number>(raw.sets.length).fill(0)
  const cards = raw.cards.map((c): Card => {
    const s = raw.sets[c[0]]
    counts[c[0]]++
    const base = `https://assets.tcgdex.net/${lang}/${s.s}/${s.id}/${c[1]}`
    const alt = `https://images.scrydex.com/pokemon/${ptcgSet(s.id)}-${c[1].replace(/^0+(?=\d)/, '')}`
    const variants = c[10].map(([code, cm]) => {
      const row = prices.p[cm]
      // Su Cardmarket la reverse sta spesso nella stessa scheda della normale, con listino a parte.
      const shared = code[0] === 'R' && c[10].some(([o, id]) => o[0] !== 'R' && id === cm)
      const price = shared ? foilPrice(row) : basePrice(row).now ? basePrice(row) : foilPrice(row)
      return { code, label: variantLabel(code), cm, price: cm ? price : NO_PRICE }
    })
    const cm = variants.find((v) => v.cm)?.cm
    const species = japanese && c[4][0] ? dex.get(c[4][0]) : undefined
    return {
      id: `${japanese ? 'pkj' : 'pkm'}:${s.id}-${c[1]}`,
      game: 'pkm',
      name: c[2],
      alt: species ? `${species.en} ${species.it}` : c[3] || '',
      set: s.id,
      setName: s.it && !japanese ? s.it : s.n,
      num: c[1],
      rarity: raw.rarities[c[8]],
      artist: c[9] >= 0 ? raw.artists[c[9]] : '',
      released: s.d,
      lang,
      images: japanese ? [`${base}/low.webp`] : [`${base}/low.webp`, `${alt}/small`],
      large: japanese ? [`${base}/high.webp`] : [`${base}/high.webp`, `${alt}/large`],
      variants,
      types: typesOf(c[7]),
      kind: KINDS[c[6]],
      dex: c[4],
      cameo: c[5],
      colors: [],
      url: cm ? cardmarketUrl('pkm', cm) : `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(c[2])}`,
    }
  })
  const sets = raw.sets.map((s, i) => ({
    id: s.id,
    name: s.it && !japanese ? s.it : s.n,
    serie: s.s,
    serieName: s.sn,
    date: s.d,
    official: s.o,
    abbr: s.a ?? s.id.toUpperCase(),
    lang,
    logo: `https://assets.tcgdex.net/${lang}/${s.s}/${s.id}/logo.webp`,
    symbol: `https://assets.tcgdex.net/univ/${s.s}/${s.id}/symbol.webp`,
    count: counts[i],
  }))
  return { sets, cards }
}

const memo: { en?: Promise<Catalog>; ja?: Promise<Catalog> } = {}

function finish(at: string | null, parts: Pick<Catalog, 'sets' | 'cards'>[]): Catalog {
  const sets = parts.flatMap((p) => p.sets).filter((s) => s.count)
  const order = new Map(sets.map((s) => [s.id, s.date]))
  const cards = parts
    .flatMap((p) => p.cards)
    .sort((a, b) => (order.get(b.set) ?? '').localeCompare(order.get(a.set) ?? '') || a.set.localeCompare(b.set) || a.num.localeCompare(b.num, 'en', { numeric: true }))
  return {
    at,
    sets: sets.sort((a, b) => b.date.localeCompare(a.date)),
    bySet: new Map(sets.map((s) => [s.id, s])),
    cards,
    byId: new Map(cards.map((c) => [c.id, c])),
    rarities: [...new Set(cards.map((c) => c.rarity))].sort(),
    artists: [...new Set(cards.map((c) => c.artist).filter(Boolean))].sort(),
  }
}

/** Catalogo completo; con `japanese` include anche le stampe giapponesi. */
export function loadPokemon(japanese = false): Promise<Catalog> {
  const key = japanese ? 'ja' : 'en'
  if (!memo[key]) {
    memo[key] = (async () => {
      const dex = await loadDex()
      const [raw, prices] = await Promise.all([dataFile<RawCatalog>('pokemon.json'), dataFile<PriceFile>('prices.json')])
      if (!japanese) return finish(prices.at, [expand(raw, prices, false, dex)])
      const [rawJa, pricesJa] = await Promise.all([dataFile<RawCatalog>('pokemon-ja.json'), dataFile<PriceFile>('prices-ja.json')])
      return finish(prices.at, [expand(raw, prices, false, dex), expand(rawJa, pricesJa, true, dex)])
    })()
    memo[key]!.catch(() => delete memo[key])
  }
  return memo[key]!
}
export const forgetPokemon = () => {
  delete memo.en
  delete memo.ja
}

export interface Species {
  n: number
  en: string
  it: string
  key: string
}
type DexNames = Map<number, Species>
let dexMemo: Promise<DexNames> | undefined
export function loadDex(): Promise<DexNames> {
  dexMemo ??= dataFile<Record<string, string | [string, string]>>('dex.json').then(
    (raw) =>
      new Map(
        Object.entries(raw).map(([n, v]) => {
          const [en, it] = typeof v === 'string' ? [v, v] : v
          return [Number(n), { n: Number(n), en, it, key: fold(`${en} ${it} ${n}`) }]
        }),
      ),
  )
  dexMemo.catch(() => (dexMemo = undefined))
  return dexMemo
}
export const artwork = (n: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${n}.png`
export const sprite = (n: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${n}.png`
