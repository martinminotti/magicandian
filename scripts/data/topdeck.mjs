// Mazzi vincenti dai tornei Commander di TopDeck.gg (serve TOPDECK_API_KEY, gratuita).
import { collector, FORMATS, tournamentQuery } from '../../src/domain/tournaments.ts'
import { getJson, sleep } from './http.mjs'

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

export async function winningDecks(key, changers, days = 180) {
  const out = collector(changers)
  const now = Math.floor(Date.now() / 1000)
  for (const f of FORMATS) {
    for (let from = days; from > 0; from -= 30) {
      const list = await getJson('https://topdeck.gg/api/v2/tournaments', {
        method: 'POST',
        headers: { Authorization: key, 'Content-Type': 'application/json' },
        body: JSON.stringify(tournamentQuery(f, now - from * 86400, now - (from - 30) * 86400)),
      })
      out.add(list, f.competitive)
      await sleep(13_000) // limite: 5 richieste al minuto
    }
  }
  return out.done()
}
