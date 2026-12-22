// Listini ufficiali che Cardmarket pubblica ogni notte (prezzi in euro).
import { getJson } from './http.mjs'

const BASE = 'https://downloads.s3.cardmarket.com/productCatalog'
export const GAME = { mtg: 1, ygo: 3, pkm: 6 }

const cents = (v) => (typeof v === 'number' && v > 0 ? Math.round(v * 100) : 0)

export async function priceGuide(game) {
  const raw = await getJson(`${BASE}/priceGuide/price_guide_${GAME[game]}.json`)
  const map = new Map()
  for (const p of raw.priceGuides) map.set(p.idProduct, p)
  return { at: raw.createdAt, map }
}

/** [tendenza, media 1g, media 7g, media 30g, minimo] in centesimi. */
export const plain = (p) => [cents(p.trend) || cents(p.avg), cents(p.avg1), cents(p.avg7), cents(p.avg30), cents(p.low)]
export const holo = (p) => {
  const k = 'trend-holo' in p ? 'holo' : 'foil'
  return [cents(p[`trend-${k}`]) || cents(p[`avg-${k}`]), cents(p[`avg1-${k}`]), cents(p[`avg7-${k}`]), cents(p[`avg30-${k}`]), cents(p[`low-${k}`])]
}

/** Prezzi dei soli prodotti citati dal catalogo: { id: [t,1,7,30,min, tH,1H,7H,30H,minH] } */
export function pricesFor(guide, ids) {
  const out = {}
  for (const id of ids) {
    const p = guide.map.get(id)
    if (!p) continue
    const a = plain(p)
    const b = holo(p)
    if (!a[0] && !b[0]) continue
    out[id] = b[0] ? [...a, ...b] : a
  }
  return out
}

const KINDS = [
  ['booster', /booster$/i],
  ['display', /display|booster box/i],
  ['etb', /elite trainer/i],
  ['bundle', /fatpack|fat pack|bundle/i],
  ['box', /box set|gift/i],
  ['tin', /tin/i],
  ['deck', /deck|intropack|trainer kit|precon|starter/i],
]

export function kindOf(category, name) {
  if (/coin|ticket|mtg set|full set|\bset\b(?!.*booster)|lots|sleeve|album|dice|playmat|deck ?box|empty/i.test(category)) return null
  if (/\bempty\b|\bcase\b/i.test(name)) return null
  if (/bundle display|theme deck display|fun pack|sample pack|promo|mini tin/i.test(`${name} ${category}`)) return 'other'
  if (/elite trainer box/i.test(name)) return 'etb'
  if (/booster bundle|\bbundle\b/i.test(name)) return 'bundle'
  if (/(booster box|booster display)$/i.test(name)) return 'display'
  return KINDS.find(([, re]) => re.test(category))?.[0] ?? 'other'
}

export const singles = async (game) => (await getJson(`${BASE}/productList/products_singles_${GAME[game]}.json`)).products

export async function sealed(game, guide) {
  const raw = await getJson(`${BASE}/productList/products_nonsingles_${GAME[game]}.json`)
  const categories = {}
  const out = []
  for (const p of raw.products) {
    categories[p.categoryName] = (categories[p.categoryName] ?? 0) + 1
    const kind = kindOf(p.categoryName, p.name)
    if (!kind) continue
    const g = guide.map.get(p.idProduct)
    const price = g ? plain(g) : null
    if (!price?.[0]) continue
    out.push({ i: p.idProduct, n: p.name, k: kind, e: p.idExpansion, p: price })
  }
  return { items: out, categories }
}
