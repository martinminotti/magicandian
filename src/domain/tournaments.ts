/**
 * Riduce i tornei di TopDeck.gg ai soli mazzi arrivati in fondo.
 * Usato sia dalla pipeline (Node esegue direttamente questo file) sia dall'app: solo sintassi cancellabile.
 */
export interface TourneyDeck {
  t: string // torneo
  id: string
  d: number // data, secondi Unix
  n: number // partecipanti
  p: number // piazzamento
  r: [number, number, number] // vittorie, sconfitte, pareggi
  b: number // bracket
  g: number // Game Changer
  c: (number | [number, number])[] // carte: indice in names, con quantità se diversa da 1
}
export interface TourneyData {
  tournaments: number
  names: string[]
  decks: Record<string, TourneyDeck[]>
}
type Section = Record<string, { count?: number } | number> | undefined
export interface RawTournament {
  TID: string
  tournamentName: string
  startDate: number
  topCut?: number
  standings?: { wins?: number; losses?: number; draws?: number; leader?: string; decklist?: string | null; deckObj?: { Commanders?: Section; Mainboard?: Section } | null }[]
}

export const FORMATS = [
  { format: 'EDH', competitive: true, min: 32 },
  { format: 'Casual EDH', competitive: false, min: 8 },
]

export const tournamentQuery = (f: (typeof FORMATS)[number], start: number, end: number) => ({
  game: 'Magic: The Gathering',
  format: f.format,
  start,
  end,
  participantMin: f.min,
  columns: ['decklist', 'wins', 'draws', 'losses'],
})

const listOf = (s: Section): [string, number][] => (s && typeof s === 'object' ? Object.entries(s).map(([n, v]) => [n, Number(typeof v === 'object' ? v?.count : v) || 1]) : [])

/** Accetta sia l'oggetto strutturato sia la lista testuale "~~Mainboard~~". */
export function parseDeck(row: { decklist?: string | null; deckObj?: { Mainboard?: Section } | null }): [string, number][] {
  const main = listOf(row.deckObj?.Mainboard)
  if (main.length) return main
  const text = typeof row.decklist === 'string' ? row.decklist : ''
  if (!/\n/.test(text)) return []
  let inMain = !/~~/.test(text)
  const out: [string, number][] = []
  for (const line of text.split('\n')) {
    const h = line.match(/~~(.+?)~~/)
    if (h) {
      inMain = /main/i.test(h[1])
      continue
    }
    const m = inMain && line.trim().match(/^(\d+)x?\s+(.+)$/)
    if (m) out.push([m[2], Number(m[1])])
  }
  return out
}

/** I tornei competitivi sono sempre 5; gli altri si stimano dai Game Changer. */
export const tourneyBracket = (competitive: boolean, changers: number) => (competitive ? 5 : changers > 3 ? 4 : changers > 0 ? 3 : 2)

export function collector(gameChangers: string[], perCommander = 12) {
  const gc = new Set(gameChangers)
  const names: string[] = []
  const index = new Map<string, number>()
  const decks: Record<string, TourneyDeck[]> = {}
  let tournaments = 0
  const id = (n: string) => {
    if (!index.has(n)) index.set(n, names.push(n) - 1)
    return index.get(n)!
  }
  return {
    add(list: RawTournament[], competitive: boolean) {
      for (const t of list) {
        tournaments++
        const rows = t.standings ?? []
        rows.slice(0, Math.max(4, Math.min(16, t.topCut || 4))).forEach((row, i) => {
          const leaders = listOf(row.deckObj?.Commanders).map(([n]) => n)
          const leader = leaders.length ? leaders.sort().join(' / ') : row.leader
          if (!leader) return
          const deck = parseDeck(row)
          const g = deck.filter(([n]) => gc.has(n)).length
          ;(decks[leader] ??= []).push({
            t: t.tournamentName, id: t.TID, d: t.startDate, n: rows.length, p: i + 1, r: [row.wins ?? 0, row.losses ?? 0, row.draws ?? 0],
            b: tourneyBracket(competitive, g), g, c: deck.map(([n, q]) => (q === 1 ? id(n) : [id(n), q])),
          })
        })
      }
    },
    done(): TourneyData {
      for (const k of Object.keys(decks)) {
        const seen: Record<number, number> = {}
        decks[k] = decks[k].sort((a, b) => b.b - a.b || a.p - b.p || b.n - a.n || b.d - a.d).filter((d) => (seen[d.b] = (seen[d.b] ?? 0) + 1) <= perCommander)
      }
      return { tournaments, names, decks }
    },
  }
}
