// Formati, banned list, uso delle carte per archetipo e mazzi dei tornei da Format Library (formatlibrary.com).
// È un sito di comunità: una richiesta al secondo, un tetto per esecuzione, e tutto ciò che è storico si legge una volta sola.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getJson, sleep } from './http.mjs'

const API = 'https://formatlibrary.com/api'
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function reader(cache, budget) {
  mkdirSync(cache, { recursive: true })
  const state = { left: budget, used: 0, failed: 0, skipped: 0 }
  const broken = new Set() // indirizzi che non rispondono: non si ritentano nella stessa esecuzione
  async function read(path, days) {
    const file = join(cache, `${slug(path)}.json`)
    const old = existsSync(file)
    if (old && Date.now() - statSync(file).mtimeMs < days * 86_400_000) return JSON.parse(readFileSync(file, 'utf8'))
    if (broken.has(path) || state.left <= 0 || state.failed > 20) {
      if (!old) state.skipped++
      return old ? JSON.parse(readFileSync(file, 'utf8')) : null
    }
    state.left--
    state.used++
    try {
      const data = await getJson(`${API}/${path}`, {}, 1)
      writeFileSync(file, JSON.stringify(data))
      await sleep(1000)
      return data
    } catch (e) {
      state.failed++
      broken.add(path)
      console.warn(`⚠ Format Library ${path}: ${e.message}`)
      await sleep(3000)
      return old ? JSON.parse(readFileSync(file, 'utf8')) : null
    }
  }
  return { read, state }
}

/** Il file .ydk elenca i codici delle carte in tre sezioni. */
export function parseYdk(ydk, resolve = (n) => n) {
  const part = (from, to) => ((ydk.split(from)[1] ?? '').split(to)[0].match(/\d+/g) ?? []).map((n) => resolve(Number(n)))
  return [part('#main', '#extra'), part('#extra', '!side'), part('!side', '\u0000')]
}

const LIMIT = { forbidden: 0, limited: 1, 'semi-limited': 2, 'no longer on list': 3, unlimited: 3 }

export function compactBanlist(raw, resolve) {
  const code = (s) => resolve(Number(s.card?.artworkId) || 0)
  const ids = (l) => (l ?? []).map(code).filter(Boolean)
  const all = [...(raw.forbidden ?? []), ...(raw.limited ?? []), ...(raw.semiLimited ?? []), ...(raw.unlimited ?? [])]
  return {
    d: all[0]?.date ?? '',
    f: ids(raw.forbidden),
    l: ids(raw.limited),
    s: ids(raw.semiLimited),
    // Variazioni rispetto alla lista precedente: [codice, prima, adesso]. Carte mai limitate contano come 3.
    c: all.map((x) => [code(x), LIMIT[x.previous] ?? 3, LIMIT[x.restriction] ?? 3]).filter(([id, a, b]) => id && a !== b),
  }
}

export function compactSummary(raw, resolve) {
  const part = (...lists) =>
    lists
      .flatMap((l) => l ?? [])
      .map((x) => [resolve(Number(x.card?.artworkId) || 0), x.oneCopyPercent ?? 0, x.twoCopyPercent ?? 0, x.threeCopyPercent ?? 0])
      .filter(([id, a, b, c]) => id && a + b + c >= 5)
      .sort((a, b) => b[1] + b[2] + b[3] - (a[1] + a[2] + a[3]))
  return { p: Number(raw.percent) || 0, m: part(raw.mainMonsters, raw.mainSpells, raw.mainTraps), e: part(raw.extraMonsters), s: part(raw.sideMonsters, raw.sideSpells, raw.sideTraps) }
}

export async function formatLibrary(cache, budget, alias) {
  const { read, state } = reader(cache, budget)
  const resolve = (n) => alias[n] ?? n
  const all = await read('formats', 1)
  if (!Array.isArray(all)) return null
  const living = new Set(['Advanced', 'Genesys', 'Traditional'])
  const rank = (f) => (f.isPopular ? 0 : living.has(f.name) ? 1 : 2)
  const formats = all.filter((f) => f.category === 'TCG' && f.banlist).sort((a, b) => rank(a) - rank(b) || (b.date ?? '').localeCompare(a.date ?? ''))

  const banlists = {}
  const current = new Set(formats.filter((f) => living.has(f.name)).map((f) => f.banlist))
  for (const f of formats) {
    if (banlists[f.banlist]) continue
    const raw = await read(`banlists/${f.banlist.replace(/ /g, '-')}`, current.has(f.banlist) ? 1 : 400)
    if (raw) banlists[f.banlist] = compactBanlist(raw, resolve)
  }

  const meta = []
  for (const f of formats) {
    const top = rank(f) < 2
    const q = (page) => `decks?limit=100&page=${page}&sort=placement:asc,publishDate:desc&filter=origin:eq:event,format:eq:${encodeURIComponent(f.name)}`
    const pages = [await read(q(1), top ? 1 : 20)]
    if (top && pages[0]?.length === 100) pages.push(await read(q(2), 3))
    const decks = pages.flatMap((p) => (Array.isArray(p) ? p : [])).filter((d) => d.deckTypeName && d.deckTypeName !== 'Other')
    const types = new Map()
    for (const d of decks) types.has(d.deckTypeName) ? types.get(d.deckTypeName).push(d) : types.set(d.deckTypeName, [d])
    meta.push({ f, top, count: decks.length, types: [...types].sort((a, b) => b[1].length - a[1].length).map(([n, l]) => ({ n, l, sum: null, decks: [] })) })
  }

  // I dettagli sono la parte lunga: si avanza a giri, prima i formati più giocati, così ogni notte la copertura cresce.
  for (const [max, wide, each] of [[2, 12, 1], [2, 30, 3], [3, 8, 2]]) {
    for (const m of meta) {
      if (rank(m.f) >= max) continue
      for (const t of m.types.slice(0, wide)) {
        t.sum ??= await read(`decktypes/summary?id=${encodeURIComponent(t.n.replace(/ /g, '_'))}&format=${encodeURIComponent(m.f.name)}`, m.top ? 21 : 200)
        for (const d of t.l.slice(0, each)) {
          if (t.decks.some((x) => x.id === d.id)) continue
          const full = await read(`decks/${d.id}`, 4000)
          if (full?.ydk) t.decks.push({ id: d.id, e: d.event?.name ?? d.eventAbbreviation ?? '', p: d.placement ?? 0, d: (d.publishDate ?? '').slice(0, 10), y: parseYdk(full.ydk, resolve) })
        }
      }
    }
  }
  const used = new Set()
  const files = meta.map((m) => ({
    slug: slug(m.f.name),
    data: {
      n: m.f.name,
      types: m.types.map((t) => {
        const sum = t.sum && !Array.isArray(t.sum) && t.sum.mainMonsters ? compactSummary(t.sum, resolve) : null
        for (const [id] of [...(sum?.m ?? []), ...(sum?.e ?? []), ...(sum?.s ?? [])]) used.add(id)
        for (const d of t.decks) for (const id of d.y.flat()) used.add(id)
        return { n: t.n, c: t.sum?.deckCategory ?? '', k: t.l.length, sum, decks: t.decks }
      }),
    },
  }))
  for (const b of Object.values(banlists)) for (const id of [...b.f, ...b.l, ...b.s]) used.add(id)
  const ready = files.reduce((n, f) => n + f.data.types.filter((t) => t.sum || t.decks.length).length, 0)
  console.log(`  Format Library: ${formats.length} formati, ${Object.keys(banlists).length} banned list, ${ready} archetipi con dettagli; richieste ${state.used}, rimandate ${state.skipped}, fallite ${state.failed}`)
  return {
    index: {
      formats: formats.map((f) => ({ n: f.name, s: slug(f.name), d: f.date ?? '', b: f.banlist, ev: f.eventName ?? '', era: f.era ?? '', pop: rank(f) < 2 ? 1 : 0, k: meta.find((m) => m.f === f).count })),
      banlists,
    },
    files,
    used,
  }
}
