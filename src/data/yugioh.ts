import { rulesOf, type Banlist, type Usage, type YgoFormat, type YgoRules } from '../domain/ygo'
import { NO_PRICE, type Card } from '../domain/types'
import { rarityLabel } from '../domain/variants'
import { basePrice, cardmarketUrl, dataFile, type PriceFile } from './files'

type RawPrint = [number, string, [number, number, 1?][], string?]
type RawCard = [number, string, string | 0, number, number, string | 0, number, number, number, number, string | 0, number, RawPrint[], number]
interface RawCatalog {
  sets: { n: string; d: string }[]
  rarities: string[]
  archetypes: string[]
  races: string[]
  frames: string[]
  alias: Record<string, number>
  images: number[]
  cards: RawCard[]
}
export interface YgoSet {
  id: string
  name: string
  date: string
  code: string
  count: number
}
export interface YgoCatalog {
  at: string | null
  sets: YgoSet[]
  bySet: Map<string, YgoSet>
  /** Una voce per stampa. */
  cards: Card[]
  byId: Map<string, Card>
  byKid: Map<number, Card[]>
  resolve: (n: number) => number
  archetypes: string[]
  races: string[]
  rarities: string[]
}

const FRAME: Record<string, string> = {
  normal: 'Mostro Normale', effect: 'Mostro con Effetto', ritual: 'Mostro Rituale', fusion: 'Mostro Fusione', synchro: 'Mostro Synchro', xyz: 'Mostro Xyz', link: 'Mostro Link', token: 'Segna-mostro', skill: 'Carta Abilità',
}
export const YGO_KINDS = ['Mostro', 'Magia', 'Trappola', 'Normale', 'Effetto', 'Rituale', 'Fusione', 'Synchro', 'Xyz', 'Link', 'Pendulum']
export const ATTRIBUTES: { id: string; it: string; color: string }[] = [
  { id: 'DARK', it: 'Oscurità', color: '#6a4a86' }, { id: 'LIGHT', it: 'Luce', color: '#c9a72c' }, { id: 'EARTH', it: 'Terra', color: '#8a6a48' }, { id: 'WATER', it: 'Acqua', color: '#3f8fc4' },
  { id: 'FIRE', it: 'Fuoco', color: '#d1532e' }, { id: 'WIND', it: 'Vento', color: '#4d9a5b' }, { id: 'DIVINE', it: 'Divino', color: '#b08a2a' },
]
const RACE: Record<string, string> = {
  Spellcaster: 'Incantatore', Dragon: 'Drago', Zombie: 'Zombie', Warrior: 'Guerriero', 'Beast-Warrior': 'Guerriero-Bestia', Beast: 'Bestia', 'Winged Beast': 'Bestia Alata', Fiend: 'Demone', Fairy: 'Fata', Insect: 'Insetto',
  Dinosaur: 'Dinosauro', Reptile: 'Rettile', Fish: 'Pesce', 'Sea Serpent': 'Serpente Marino', Aqua: 'Acqua', Pyro: 'Pyro', Thunder: 'Tuono', Rock: 'Roccia', Plant: 'Pianta', Machine: 'Macchina', Psychic: 'Psichico',
  'Divine-Beast': 'Divinità-Bestia', Wyrm: 'Wyrm', Cyberse: 'Cyberse', Illusion: 'Illusione', Normal: 'Normale', Continuous: 'Continua', Equip: 'Equipaggiamento', 'Quick-Play': 'Rapida', Field: 'Terreno', Ritual: 'Rituale', Counter: 'Contro',
}
export const raceLabel = (r: string) => RACE[r] ?? r
const MONSTER = new Set(['Spellcaster', 'Dragon', 'Zombie', 'Warrior', 'Beast-Warrior', 'Beast', 'Winged Beast', 'Fiend', 'Fairy', 'Insect', 'Dinosaur', 'Reptile', 'Fish', 'Sea Serpent', 'Aqua', 'Pyro', 'Thunder', 'Rock', 'Plant', 'Machine', 'Psychic', 'Divine-Beast', 'Wyrm', 'Cyberse', 'Illusion', 'Creator God'])
export const isMonsterRace = (r: string) => MONSTER.has(r)

function kindOf(frame: string, race: string) {
  if (frame === 'spell') return `Magia ${raceLabel(race)}`
  if (frame === 'trap') return `Trappola ${raceLabel(race)}`
  const [base, pendulum] = frame.split('_')
  return `${FRAME[base] ?? 'Mostro'}${pendulum ? ' Pendulum' : ''}`
}

function build(raw: RawCatalog, prices: PriceFile): YgoCatalog {
  const hosted = new Set(raw.images)
  const cards: Card[] = []
  const byKid = new Map<number, Card[]>()
  const codes = new Map<number, Map<string, number>>()
  const members = new Map<number, Set<number>>()
  const seen = new Set<string>()
  for (const c of raw.cards) {
    const [kid, name, it, frame, race, attribute, level, atk, def, archetype, debut, points, prints, fallback] = c
    const kind = kindOf(raw.frames[frame], raw.races[race])
    const monster = kind.startsWith('Mostro')
    const image = hosted.has(kid) ? [`${import.meta.env.BASE_URL}data/ygo-img/${kid}.webp`] : []
    const mine: Card[] = []
    const base = {
      game: 'ygo' as const, name, alt: it || '', artist: '', lang: 'en', images: image, large: [], types: [raw.races[race]], kind, dex: [], cameo: [], colors: attribute ? [attribute] : [], cmc: level,
      kid, archetype: archetype >= 0 ? raw.archetypes[archetype] : undefined, debut: debut || undefined, points: points || undefined,
      stats: monster ? `${/Link/.test(kind) ? 'Link' : /Xyz/.test(kind) ? 'Rango' : 'Livello'} ${level} · ATK ${atk < 0 ? '?' : atk}${/Link/.test(kind) ? '' : ` / DEF ${def < 0 ? '?' : def}`}` : undefined,
    }
    for (const [si, code, versions, also] of prints) {
      const s = raw.sets[si]
      let id = `ygo:${kid}@${code}`
      // Le ristampe commemorative riusano lo stesso codice: si distinguono dall'anno.
      if (seen.has(id)) id += `~${s.d.slice(0, 4)}`
      if (seen.has(id)) continue
      seen.add(id)
      const variants = versions.map(([r, cm, guess]) => ({ code: raw.rarities[r], label: rarityLabel(raw.rarities[r]), cm, price: cm ? basePrice(prices.p[cm]) : NO_PRICE, ...(guess ? { guess: true } : {}) }))
      const cm = variants.find((v) => v.cm)?.cm
      mine.push({
        ...base, id, set: s.n, setName: s.n, num: code, codes: also, rarity: variants[variants.length - 1].code, released: s.d || (debut || ''), variants,
        url: cm ? cardmarketUrl('ygo', cm) : `https://www.cardmarket.com/it/YuGiOh/Products/Search?searchString=${encodeURIComponent(name)}`,
      })
      const prefix = code.split('-')[0]
      if (!codes.has(si)) (codes.set(si, new Map()), members.set(si, new Set()))
      codes.get(si)!.set(prefix, (codes.get(si)!.get(prefix) ?? 0) + 1)
      members.get(si)!.add(cards.length + mine.length)
    }
    if (!mine.length)
      mine.push({
        ...base, id: `ygo:${kid}`, set: '', setName: 'Solo in Giappone o non ancora stampata', num: '', rarity: '', released: '', url: `https://www.cardmarket.com/it/YuGiOh/Products/Search?searchString=${encodeURIComponent(name)}`,
        variants: [{ code: 'Common', label: 'Carta', cm: 0, price: fallback ? { ...NO_PRICE, now: fallback } : NO_PRICE }],
      })
    mine.sort((a, b) => b.released.localeCompare(a.released))
    cards.push(...mine)
    byKid.set(kid, mine)
  }
  const sets = raw.sets
    .map((s, i) => ({ id: s.n, name: s.n, date: s.d, code: [...(codes.get(i) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '', count: members.get(i)?.size ?? 0 }))
    .filter((s) => s.count)
    .sort((a, b) => b.date.localeCompare(a.date))
  cards.sort((a, b) => b.released.localeCompare(a.released) || a.set.localeCompare(b.set) || a.num.localeCompare(b.num, 'en', { numeric: true }))
  return {
    at: prices.at,
    sets,
    bySet: new Map(sets.map((s) => [s.id, s])),
    cards,
    byId: new Map(cards.map((c) => [c.id, c])),
    byKid,
    resolve: (n) => raw.alias[n] ?? n,
    archetypes: [...raw.archetypes].sort((a, b) => a.localeCompare(b)),
    races: raw.races.filter(isMonsterRace).sort((a, b) => raceLabel(a).localeCompare(raceLabel(b))),
    rarities: [...raw.rarities].sort(),
  }
}

let memo: Promise<YgoCatalog> | undefined
export function loadYgo(): Promise<YgoCatalog> {
  memo ??= Promise.all([dataFile<RawCatalog>('ygo.json'), dataFile<PriceFile>('ygo-prices.json')]).then(([raw, prices]) => build(raw, prices))
  memo.catch(() => (memo = undefined))
  return memo
}
export const forgetYgo = () => (memo = undefined)

export interface FormatFile {
  formats: YgoFormat[]
  banlists: Record<string, Banlist>
}
export const loadFormats = () => dataFile<FormatFile>('ygo-formats.json')
export async function loadRules(id: string): Promise<YgoRules | undefined> {
  const { formats, banlists } = await loadFormats()
  const f = formats.find((x) => x.s === id)
  return f && rulesOf(f, banlists[f.b])
}

export interface TopDeck {
  id: number
  e: string // torneo
  p: number // piazzamento
  d: string
  y: [number[], number[], number[]]
}
export interface Archetype {
  n: string
  c: string
  k: number // mazzi arrivati in fondo a un torneo
  sum: { p: number; m: Usage[]; e: Usage[]; s: Usage[] } | null
  decks: TopDeck[]
}
export interface FormatMeta {
  n: string
  types: Archetype[]
}
export const loadFormatMeta = (id: string) => dataFile<FormatMeta>(`ygo/${id}.json`)
