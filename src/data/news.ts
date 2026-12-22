import type { News } from '../domain/rising'
import { dataFile } from './files'
import { loadFormats, loadYgo } from './yugioh'

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
const month = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
const WAS = ['vietata', 'limitata', 'semi-limitata', 'libera']

/** Perché una carta potrebbe salire: liste appena cambiate e set nuovi. Sono indizi, non cause accertate. */
export async function loadNews(ygo: boolean, mtg: boolean): Promise<News> {
  const news: News = { cards: new Map(), archetypes: new Map() }
  if (mtg) {
    const bans = await dataFile<{ events: { d: string; n: string; f: string; up: 0 | 1 }[] }>('mtg-bans.json').catch(() => ({ events: [] }))
    for (const e of bans.events) if (e.up && e.d >= day(-180)) news.cards.set(`mtg:${e.n.toLowerCase()}`, `${e.f === 'vintage' ? 'Non più ristretta' : 'Sbannata'} in ${e.f[0].toUpperCase()}${e.f.slice(1)}, ${month(e.d)}`)
  }
  if (ygo) {
    const [cat, file] = await Promise.all([loadYgo(), loadFormats().catch(() => null)])
    // Archetipi con carte inedite in un set appena uscito o in arrivo.
    const fresh = new Map<string, { n: number; set: string; date: string }>()
    for (const [, prints] of cat.byKid) {
      const first = prints[prints.length - 1]
      if (!first.archetype || !first.released || first.released < day(-75) || first.released > day(90)) continue
      const x = fresh.get(first.archetype)
      if (x) x.n++
      else fresh.set(first.archetype, { n: 1, set: first.setName, date: first.released })
    }
    for (const [a, x] of fresh) if (x.n >= 2) news.archetypes.set(a, `Nuove carte ${a} in ${x.set}`)
    const f = file?.formats.find((x) => x.n === 'Advanced')
    const list = f && file!.banlists[f.b]
    if (list && list.d >= day(-180))
      for (const [id, from, to] of list.c) {
        const c = cat.byKid.get(id)?.[0]
        if (!c || to <= from) continue
        news.cards.set(`ygo:${c.name.toLowerCase()}`, `Da ${WAS[from]} a ${WAS[to]}, lista di ${month(list.d)}`)
        if (c.archetype && !news.archetypes.has(c.archetype)) news.archetypes.set(c.archetype, `${c.name} è tornata ${to === 3 ? 'libera' : 'giocabile'}`)
      }
  }
  return news
}
