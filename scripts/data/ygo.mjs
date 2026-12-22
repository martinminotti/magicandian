// Catalogo Yu-Gi-Oh da YGOPRODeck, con i prezzi Cardmarket abbinati stampa per stampa.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getJson, sleep } from './http.mjs'

const API = 'https://db.ygoprodeck.com/api/v7'

/** Copia locale con scadenza; se la fonte non risponde si riusa quella vecchia. */
export async function stored(file, days, load) {
  const fresh = existsSync(file) && Date.now() - statSync(file).mtimeMs < days * 86_400_000
  if (fresh) return JSON.parse(readFileSync(file, 'utf8'))
  try {
    const data = await load()
    writeFileSync(file, JSON.stringify(data))
    return data
  } catch (e) {
    if (!existsSync(file)) throw e
    console.warn(`⚠ uso la copia di ${file}: ${e.message}`)
    return JSON.parse(readFileSync(file, 'utf8'))
  }
}

export const norm = (s) =>
  s
    .replace(/\s*\((V\.\s*\d+|version \d+)[^)]*\)/i, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Dalla più comune alla più rara: serve ad abbinare più versioni della stessa stampa ai rispettivi prezzi. */
const ORDER = ['common', 'short print', 'super short print', 'duel terminal normal', 'normal parallel', 'rare', 'mosaic', 'shatterfoil', 'starfoil', 'super rare', 'gold rare', 'premium gold', 'ultra rare', 'ultimate rare', 'secret rare', 'platinum', 'collector', 'prismatic', 'ghost', 'quarter century', '10000', 'starlight']
export const rarityRank = (r) => {
  const n = r.toLowerCase()
  let best = 6.5
  ORDER.forEach((k, i) => n.includes(k) && (best = i))
  return best
}

/**
 * Cardmarket non pubblica i nomi delle espansioni: si riconoscono dalle carte che contengono.
 * Ogni set prende l'espansione con la maggiore sovrapposizione di nomi; a parità, quella più vicina per data.
 */
export function matchExpansions(sets, expansions) {
  const byName = new Map()
  for (const [id, e] of expansions) for (const n of e.names) byName.has(n) ? byName.get(n).push(id) : byName.set(n, [id])
  const pairs = []
  for (const [set, s] of sets) {
    const hits = new Map()
    for (const n of s.names) for (const id of byName.get(n) ?? []) hits.set(id, (hits.get(id) ?? 0) + 1)
    for (const [id, both] of hits) {
      const e = expansions.get(id)
      const score = both / (s.names.size + e.names.size - both)
      if (score < 0.5 || (s.names.size < 3 && score < 1)) continue
      const gap = s.date && e.date > '2007-02' ? Math.min(5, Math.abs(Date.parse(s.date) - Date.parse(e.date)) / 31_536_000_000) : 0
      pairs.push([score - gap * 0.03, set, id])
    }
  }
  pairs.sort((a, b) => b[0] - a[0])
  const out = new Map()
  const used = new Set()
  for (const [, set, id] of pairs) {
    if (out.has(set) || used.has(id)) continue
    out.set(set, id)
    used.add(id)
  }
  return out
}

/** Abbina le rarità di una stampa ai prodotti Cardmarket. Il terzo campo vale 1 se l'abbinamento è dedotto dal prezzo. */
export function matchPrint(rarities, products, priceOf) {
  const sorted = [...rarities].sort((a, b) => rarityRank(a) - rarityRank(b))
  if (!products.length) return sorted.map((r) => [r, 0, 0])
  if (products.length === 1) return sorted.map((r, i) => (sorted.length === 1 ? [r, products[0], 0] : [r, i === 0 ? products[0] : 0, 1]))
  const byPrice = [...products].sort((a, b) => priceOf(a) - priceOf(b))
  // Una sola rarità ma più prodotti: sono varianti (illustrazione, ristampa); si tiene la meno cara.
  if (sorted.length === 1) return [[sorted[0], byPrice.find((p) => priceOf(p)) ?? byPrice[0], 1]]
  return sorted.map((r, i) => [r, byPrice[Math.round((i * (byPrice.length - 1)) / (sorted.length - 1))], 1])
}

/** 0 inglese moderno, 1 vecchia stampa americana, 2 vecchia stampa europea, 3 altro. */
const region = (code) => {
  const n = code.split('-').pop()
  return /^EN/.test(n) ? 0 : /^\d/.test(n) ? 1 : /^E\d/.test(n) ? 2 : 3
}
/**
 * I set vecchi elencano la stessa carta con i codici di ogni regione (LOB-001, LOB-E001, LOB-EN001).
 * Per il prezzo e per completare il set è una carta sola: resta un codice, gli altri servono alla ricerca.
 */
export function mergeRegions(prints) {
  const bySet = new Map()
  for (const p of prints) bySet.has(p.set) ? bySet.get(p.set).push(p) : bySet.set(p.set, [p])
  return [...bySet.values()].flatMap((l) => {
    const best = Math.min(...l.map((p) => region(p.code)))
    if (best === 3) return l
    const keep = l.filter((p) => region(p.code) === best).map((p) => ({ ...p, also: [] }))
    for (const p of l.filter((p) => region(p.code) !== best)) region(p.code) === 3 ? keep.push(p) : keep[0].also.push(p.code)
    return keep
  })
}

const EXTRA = /fusion|synchro|xyz|link/

/**
 * Prima uscita in Occidente. Il catalogo a volte non la riporta o segna una ristampa: vale il set più vecchio.
 * Le serie promozionali non contano, perché durano anni e portano la data della prima carta.
 */
export function debutOf(card, date, dates) {
  const sets = (card.card_sets ?? []).filter((p) => !/promo|tournament|championship|jump|prize|judge|league|day/i.test(p.set_name)).map((p) => dates.get(p.set_name)).filter(Boolean)
  return [date, ...sets].filter(Boolean).sort()[0] ?? (card.card_sets ?? []).map((p) => dates.get(p.set_name)).filter(Boolean).sort()[0] ?? 0
}

export function buildYgo(raw, italian, setDates, singles, guide) {
  const it = new Map(italian.map((c) => [c.id, c.name]))
  const dates = new Map(setDates.map((s) => [s.set_name, s.tcg_date ?? '']))
  const list = (l) => ({ values: l, of: (v) => (l.includes(v) ? l.indexOf(v) : l.push(v) - 1) })
  const rarities = list([])
  const archetypes = list([])
  const races = list([])
  const frames = list([])

  const sets = new Map() // nome → { names, date }
  for (const c of raw)
    for (const p of c.card_sets ?? []) {
      if (!sets.has(p.set_name)) sets.set(p.set_name, { names: new Set(), date: dates.get(p.set_name) ?? '' })
      sets.get(p.set_name).names.add(norm(c.name))
    }
  const expansions = new Map()
  const products = new Map()
  for (const p of singles) {
    const n = norm(p.name)
    if (!expansions.has(p.idExpansion)) expansions.set(p.idExpansion, { names: new Set(), date: '' })
    const e = expansions.get(p.idExpansion)
    e.names.add(n)
    if (!e.date || p.dateAdded < e.date) e.date = p.dateAdded.slice(0, 10)
    const k = `${p.idExpansion}#${n}`
    products.has(k) ? products.get(k).push(p.idProduct) : products.set(k, [p.idProduct])
  }
  const match = matchExpansions(sets, expansions)
  const priceOf = (id) => guide?.map.get(id)?.trend || guide?.map.get(id)?.avg || 0

  const setList = [...sets].map(([n, s]) => ({ n, d: s.date }))
  const setIndex = new Map(setList.map((s, i) => [s.n, i]))
  const alias = {}
  let priced = 0
  let total = 0
  const cards = raw.map((c) => {
    for (const img of c.card_images ?? []) if (img.id !== c.id) alias[img.id] = c.id
    const misc = c.misc_info?.[0] ?? c
    const prints = new Map()
    for (const p of c.card_sets ?? []) {
      const k = `${setIndex.get(p.set_name)}|${p.set_code}`
      if (!prints.has(k)) prints.set(k, new Set())
      prints.get(k).add(p.set_rarity || 'Common')
    }
    return [
      c.id,
      c.name,
      it.get(c.id) && it.get(c.id) !== c.name ? it.get(c.id) : 0,
      frames.of(c.frameType),
      races.of(c.race ?? ''),
      c.attribute ?? 0,
      c.level ?? c.linkval ?? 0,
      c.atk ?? -1,
      c.def ?? -1,
      c.archetype ? archetypes.of(c.archetype) : -1,
      debutOf(c, misc.tcg_date, dates),
      misc.genesys_points ?? 0,
      mergeRegions([...prints].map(([k, r]) => ({ set: Number(k.slice(0, k.indexOf('|'))), code: k.slice(k.indexOf('|') + 1), r }))).map(({ set: si, code, r, also }) => {
        const found = products.get(`${match.get(setList[si].n)}#${norm(c.name)}`) ?? []
        return [
          si,
          code,
          matchPrint([...r], found, priceOf).map(([rar, cm, guess]) => {
            total++
            if (cm && priceOf(cm)) priced++
            return guess ? [rarities.of(rar), cm, 1] : [rarities.of(rar), cm]
          }),
          ...(also?.length ? [also.join(' ')] : []),
        ]
      }),
      Math.round((Number(c.card_prices?.[0]?.cardmarket_price) || 0) * 100),
    ]
  })
  console.log(`  Yu-Gi-Oh: ${cards.length} carte, ${total} versioni, ${priced} con prezzo; ${match.size}/${sets.size} set abbinati a Cardmarket`)
  const lost = [...sets].filter(([n, s]) => !match.has(n) && s.names.size > 30).map(([n, s]) => `${n} (${s.names.size})`)
  if (lost.length) console.log(`  set grandi senza abbinamento: ${lost.length}: ${lost.slice(0, 15).join(' | ')}`)
  return { sets: setList, rarities: rarities.values, archetypes: archetypes.values, races: races.values, frames: frames.values, alias, cards }
}

export const isExtra = (frame) => EXTRA.test(frame)

export async function loadYgo(cache) {
  mkdirSync(cache, { recursive: true })
  const raw = await stored(join(cache, 'cards.json'), 0.8, async () => (await getJson(`${API}/cardinfo.php?misc=yes`)).data)
  await sleep(300)
  const italian = await stored(join(cache, 'it.json'), 6, async () => (await getJson(`${API}/cardinfo.php?language=it`)).data.map((c) => ({ id: c.id, name: c.name })))
  await sleep(300)
  const sets = await stored(join(cache, 'sets.json'), 0.8, () => getJson(`${API}/cardsets.php`))
  return { raw, italian, sets }
}

/**
 * YGOPRODeck chiede di scaricare ogni immagine una volta sola e di servirla in proprio.
 * Se ne prende un blocco a ogni esecuzione, sotto il limite di 20 richieste al secondo, partendo dalle carte più viste.
 */
export async function loadImages(raw, first, cache, out, budget) {
  const { default: sharp } = await import('sharp')
  mkdirSync(cache, { recursive: true })
  mkdirSync(out, { recursive: true })
  const have = new Set(readdirSync(cache).map((f) => Number(f.split('.')[0])))
  const views = (c) => c.misc_info?.[0]?.views ?? 0
  const queue = [...raw].filter((c) => !have.has(c.id)).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)) || views(b) - views(a)).slice(0, budget)
  let failed = 0
  for (let i = 0; i < queue.length && failed < 30; i += 8) {
    const start = Date.now()
    await Promise.all(
      queue.slice(i, i + 8).map(async (c) => {
        try {
          const res = await fetch(`https://images.ygoprodeck.com/images/cards/${c.id}.jpg`, { headers: { 'User-Agent': 'Magicandian/1.0 (+https://github.com/martinminotti/magicandian)' }, signal: AbortSignal.timeout(30_000) })
          if (!res.ok) throw new Error(String(res.status))
          writeFileSync(join(cache, `${c.id}.webp`), await sharp(Buffer.from(await res.arrayBuffer())).resize(300).webp({ quality: 62 }).toBuffer())
          have.add(c.id)
        } catch {
          failed++
        }
      }),
    )
    await sleep(Math.max(0, 700 - (Date.now() - start)))
  }
  const known = new Set(raw.map((c) => c.id))
  const files = readdirSync(cache).filter((f) => known.has(Number(f.split('.')[0])))
  for (const f of files) writeFileSync(join(out, f), readFileSync(join(cache, f)))
  console.log(`  immagini Yu-Gi-Oh: ${files.length}/${raw.length}, nuove ${queue.length - failed}, non riuscite ${failed}`)
  return files.map((f) => Number(f.split('.')[0]))
}
