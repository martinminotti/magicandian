// Buste di Magic: fogli e pesi reali da taw/magic-sealed-data.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SKIP = /-(arena|mtgo|six|preview|fat-pack|duelspromo|starter|tournament|prerelease.*|promo.*|sample.*|welcome.*|theme-.*|jump.*|convention.*|box-topper|topper|.*-arena.*)$|arena|mtgo|prerelease/

export function mode(code, name) {
  if (/collector/i.test(name)) return 'collector'
  if (/play booster/i.test(name)) return 'play'
  if (/set booster/i.test(name)) return 'set'
  if (/draft booster/i.test(name) || !code.includes('-')) return 'draft'
  return 'other'
}

export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/magic:? the gathering|universes beyond|edition|core set/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function buildBoosters(source, outDir, sealedItems) {
  const all = JSON.parse(readFileSync(join(source, 'sealed_basic_data.json'), 'utf8'))
  mkdirSync(join(outDir, 'boosters'), { recursive: true })

  // Espansione Cardmarket di ogni set: quella con più prodotti il cui nome comincia col nome del set.
  const setNames = [...new Map(all.map((b) => [b.set_code, b.set_name]))].map(([code, name]) => [code, norm(name)]).sort((a, b) => b[1].length - a[1].length)
  const votes = new Map()
  for (const it of sealedItems) {
    const n = norm(it.n)
    const hit = setNames.find(([, s]) => s && (n === s || n.startsWith(`${s} `)))
    if (!hit) continue
    it.s = hit[0]
    const m = votes.get(hit[0]) ?? new Map()
    m.set(it.e, (m.get(it.e) ?? 0) + 1)
    votes.set(hit[0], m)
  }
  const byExpansion = new Map()
  for (const [code, m] of votes) for (const [e, c] of m) if ((byExpansion.get(e)?.[1] ?? 0) < c) byExpansion.set(e, [code, c])
  for (const it of sealedItems) it.s ??= byExpansion.get(it.e)?.[0]

  const index = []
  for (const b of all) {
    if (SKIP.test(b.code) || mode(b.code, b.name) === 'other') continue
    const names = Object.keys(b.sheets)
    const pack = {
      code: b.code,
      name: b.name,
      set: b.set_code,
      layouts: b.boosters.map((x) => [x.weight, Object.entries(x.sheets).map(([s, n]) => [names.indexOf(s), n])]),
      sheets: names.map((n) => ({ n, d: b.sheets[n].allow_duplicates ? 1 : 0, c: b.sheets[n].cards })),
    }
    writeFileSync(join(outDir, 'boosters', `${b.code}.json`), JSON.stringify(pack))
    index.push({ c: b.code, n: b.name, s: b.set_code, sn: b.set_name, m: mode(b.code, b.name) })
  }
  writeFileSync(join(outDir, 'boosters.json'), JSON.stringify(index))
  return index
}
