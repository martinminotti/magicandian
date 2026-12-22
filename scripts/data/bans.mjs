// Bandi e sbandi di Magic. Scryfall dà solo la situazione di oggi: le variazioni si ricavano confrontandola con quella di ieri.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getJson, sleep } from './http.mjs'

const LISTS = { commander: 'banned', standard: 'banned', pioneer: 'banned', modern: 'banned', legacy: 'banned', pauper: 'banned', vintage: 'restricted' }

export const compareBans = (old, now, day) =>
  Object.keys(now).flatMap((f) =>
    old[f]
      ? [...old[f].filter((n) => !now[f].includes(n)).map((n) => ({ d: day, n, f, up: 1 })), ...now[f].filter((n) => !old[f].includes(n)).map((n) => ({ d: day, n, f, up: 0 }))]
      : [],
  )

export async function magicBans(cache) {
  mkdirSync(cache, { recursive: true })
  const file = join(cache, 'mtg.json')
  const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { lists: {}, events: [] }
  const lists = {}
  for (const [format, word] of Object.entries(LISTS)) {
    lists[format] = []
    let url = `https://api.scryfall.com/cards/search?unique=cards&q=${encodeURIComponent(`${word}:${format} game:paper`)}`
    while (url) {
      const page = await getJson(url)
      lists[format].push(...page.data.map((c) => c.name))
      url = page.has_more ? page.next_page : null
      await sleep(150)
    }
  }
  const day = new Date().toISOString().slice(0, 10)
  const limit = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10)
  // Se una lista cambia di colpo per decine di carte è un errore della fonte, non un annuncio.
  const fresh = compareBans(before.lists, lists, day)
  const events = [...before.events.filter((e) => e.d >= limit), ...(fresh.length <= 40 ? fresh : [])]
  writeFileSync(file, JSON.stringify({ lists, events }))
  console.log(`  bandi Magic: ${Object.entries(lists).map(([f, l]) => `${f} ${l.length}`).join(', ')}; ${fresh.length} variazioni da ieri`)
  return { events }
}
