import { BRACKETS, edhrecSlug } from '../domain/bracket'
import { cached, HOUR } from './db'

const API = 'https://json.edhrec.com/pages'

export interface RecCard {
  id: string
  name: string
  synergy: number | null
  share: number // quota di mazzi che la giocano
  decks: number
}
export interface RecList {
  tag: string
  title: string
  cards: RecCard[]
}
export interface CommanderPage {
  decks: number
  rank: number | null
  salt: number | null
  brackets: Record<string, number>
  themes: { name: string; count: number }[]
  similar: string[]
  lists: RecList[]
}
export interface PopularCommander {
  id: string
  name: string
  decks: number
}

interface View {
  id: string
  name: string
  synergy?: number
  num_decks?: number
  inclusion?: number
  potential_decks?: number
}
interface Raw {
  bracket_counts?: Record<string, number>
  tag_counts?: { count: number; value: string }[]
  similar?: (string | { name: string })[]
  container?: { json_dict?: { card?: { num_decks?: number; rank?: number; salt?: number }; cardlists?: { header: string; tag: string; cardviews: View[] }[] } }
  deck?: { commander?: string[]; cards?: Record<string, [string, number][]> }
}

async function get(path: string): Promise<Raw> {
  return cached(`edh:${path}`, 24 * HOUR, async () => {
    const res = await fetch(`${API}/${path}.json`)
    if (res.status === 403 || res.status === 404) throw new Error('EDHREC non ha ancora dati per questa combinazione.')
    if (!res.ok) throw new Error(`EDHREC non risponde (${res.status}).`)
    return (await res.json()) as Raw
  })
}

const TITLES: Record<string, string> = {
  newcards: 'Carte nuove', highsynergycards: 'Alta sinergia', topcards: 'Le più giocate', gamechangers: 'Game Changer', creatures: 'Creature', instants: 'Istantanei', sorceries: 'Stregonerie',
  utilityartifacts: 'Artefatti', enchantments: 'Incantesimi', planeswalkers: 'Planeswalker', utilitylands: 'Terre utili', manaartifacts: 'Artefatti da mana', lands: 'Terre', battles: 'Battaglie',
}
const ORDER = ['topcards', 'highsynergycards', 'gamechangers', 'newcards', 'creatures', 'instants', 'sorceries', 'utilityartifacts', 'manaartifacts', 'enchantments', 'planeswalkers', 'battles', 'utilitylands', 'lands']
const rank = (tag: string) => (ORDER.indexOf(tag) + 99) % 99

export function readPage(raw: Raw): CommanderPage {
  const dict = raw.container?.json_dict ?? {}
  return {
    decks: dict.card?.num_decks ?? 0,
    rank: dict.card?.rank ?? null,
    salt: dict.card?.salt ?? null,
    brackets: raw.bracket_counts ?? {},
    themes: (raw.tag_counts ?? []).slice(0, 12).map((t) => ({ name: t.value, count: t.count })),
    similar: (raw.similar ?? []).map((s) => (typeof s === 'string' ? s : s.name)),
    lists: (dict.cardlists ?? [])
      .map((l) => ({
        tag: l.tag,
        title: TITLES[l.tag] ?? l.header,
        cards: l.cardviews.map((v) => {
          const decks = v.num_decks ?? v.inclusion ?? 0
          return { id: v.id, name: v.name, synergy: v.synergy ?? null, decks, share: v.potential_decks ? decks / v.potential_decks : 0 }
        }),
      }))
      .filter((l) => l.cards.length)
      .sort((a, b) => rank(a.tag) - rank(b.tag)),
  }
}

const slugOf = (bracket: number) => BRACKETS.find((b) => b.n === bracket)?.slug
export const commanderPage = (name: string, bracket = 0) => get(`commanders/${edhrecSlug(name)}${bracket ? `/${slugOf(bracket)}` : ''}`).then(readPage)

export async function averageDeck(name: string, bracket = 0): Promise<{ commander: string[]; cards: { name: string; qty: number; type: string }[] }> {
  const raw = await get(`average-decks/${edhrecSlug(name)}${bracket ? `/${slugOf(bracket)}` : ''}`)
  const cards = Object.entries(raw.deck?.cards ?? {}).flatMap(([type, list]) => list.map(([n, qty]) => ({ name: n, qty, type })))
  if (!cards.length) throw new Error('EDHREC non ha un mazzo medio per questo bracket.')
  return { commander: raw.deck?.commander ?? [name], cards }
}

export async function popularCommanders(period: 'week' | 'month' | 'year' = 'month'): Promise<PopularCommander[]> {
  const raw = await get(`commanders/${period}`)
  return (raw.container?.json_dict?.cardlists?.[0]?.cardviews ?? []).map((v) => ({ id: v.id, name: v.name, decks: v.num_decks ?? v.inclusion ?? 0 }))
}
