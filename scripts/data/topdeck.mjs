// Mazzi vincenti dai tornei Commander di TopDeck.gg (serve TOPDECK_API_KEY, gratuita).
import { getJson, sleep } from './http.mjs'

const FORMATS = [
  ['EDH', 1],
  ['Casual EDH', 0],
]

export async function gameChangers() {
  const names = []
  let url = 'https://api.scryfall.com/cards/search?q=is%3Agamechanger&unique=cards'
  while (url) {
    const page = await getJson(url)
    names.push(...page.data.map((c) => c.name))
    url = page.has_more ? page.next_page : null
    await sleep(600)
  }
  return names
}

function listOf(section) {
  if (!section || typeof section !== 'object') return []
  return Object.entries(section).map(([name, v]) => [name, Number(v?.count ?? v) || 1])
}

/** Accetta sia l'oggetto strutturato sia la lista testuale "~~Mainboard~~". */
export function parseDeck(row) {
  const main = listOf(row.deckObj?.Mainboard)
  if (main.length) return main
  const text = typeof row.decklist === 'string' ? row.decklist : ''
  if (!/\n/.test(text)) return []
  let inMain = !/~~/.test(text)
  const out = []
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

/** Stima del Bracket dal numero di Game Changer; i tornei competitivi sono sempre 5. */
export const estimateBracket = (competitive, changers) => (competitive ? 5 : changers > 3 ? 4 : changers > 0 ? 3 : 2)

export async function winningDecks(key, changers, { days = 180, perCommander = 12 } = {}) {
  const gc = new Set(changers)
  const names = []
  const nameIndex = new Map()
  const id = (n) => {
    if (!nameIndex.has(n)) nameIndex.set(n, names.push(n) - 1)
    return nameIndex.get(n)
  }
  const byCommander = {}
  let tournaments = 0
  const now = Math.floor(Date.now() / 1000)
  for (const [format, competitive] of FORMATS) {
    for (let from = days; from > 0; from -= 30) {
      const data = await getJson('https://topdeck.gg/api/v2/tournaments', {
        method: 'POST',
        headers: { Authorization: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game: 'Magic: The Gathering',
          format,
          start: now - from * 86400,
          end: now - (from - 30) * 86400,
          participantMin: competitive ? 32 : 8,
          columns: ['decklist', 'wins', 'draws', 'losses'],
        }),
      })
      for (const t of data) {
        tournaments++
        const rows = t.standings ?? []
        const cut = Math.max(4, Math.min(16, t.topCut || 4))
        rows.slice(0, cut).forEach((row, i) => {
          const commanders = listOf(row.deckObj?.Commanders).map(([n]) => n)
          const leader = commanders.length ? commanders.sort().join(' / ') : row.leader
          if (!leader) return
          const deck = parseDeck(row)
          const changersCount = deck.filter(([n]) => gc.has(n)).length
          ;(byCommander[leader] ??= []).push({
            t: t.tournamentName,
            id: t.TID,
            d: t.startDate,
            n: rows.length,
            p: i + 1,
            r: [row.wins ?? 0, row.losses ?? 0, row.draws ?? 0],
            b: estimateBracket(competitive, changersCount),
            g: changersCount,
            c: deck.map(([n, q]) => (q === 1 ? id(n) : [id(n), q])),
          })
        })
      }
      await sleep(13_000) // limite: 5 richieste al minuto
    }
  }
  for (const k of Object.keys(byCommander)) {
    const brackets = {}
    byCommander[k] = byCommander[k]
      .sort((a, b) => b.b - a.b || a.p - b.p || b.n - a.n || b.d - a.d)
      .filter((d) => (brackets[d.b] = (brackets[d.b] ?? 0) + 1) <= perCommander)
  }
  return { tournaments, names, decks: byCommander }
}
