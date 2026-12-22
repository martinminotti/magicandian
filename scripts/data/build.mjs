// Genera public/data: catalogo Pokémon, prezzi Cardmarket, prodotti sigillati, buste Magic, mazzi dei tornei.
// Sorgenti locali facoltative: TCGDEX_DIR, SEALED_DIR. OFFLINE=1 salta i servizi in rete.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { readCatalog, dexNames } from './tcgdex.mjs'
import { magicBans } from './bans.mjs'
import { formatLibrary } from './formatlibrary.mjs'
import { buildYgo, loadImages, loadYgo } from './ygo.mjs'
import { priceGuide, pricesFor, sealed, singles } from './cardmarket.mjs'
import { buildBoosters } from './boosters.mjs'
import { gameChangers, winningDecks } from './topdeck.mjs'
import { getJson } from './http.mjs'

const OUT = resolve('public/data')
const OFFLINE = process.env.OFFLINE === '1'
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const save = (name, data) => {
  const text = JSON.stringify(data)
  writeFileSync(join(OUT, name), text)
  console.log(`✓ ${name} ${(text.length / 1024).toFixed(0)} KB`)
}

function repo(env, slug) {
  if (process.env[env]) return resolve(process.env[env])
  const dir = resolve('.cache', slug.replace('/', '__'))
  if (existsSync(dir)) execFileSync('git', ['-C', dir, 'pull', '-q', '--depth', '1', '--ff-only'], { stdio: 'inherit' })
  else execFileSync('git', ['clone', '-q', '--depth', '1', `https://github.com/${slug}`, dir], { stdio: 'inherit' })
  return dir
}

/** Una fonte secondaria che non risponde non deve fermare la pubblicazione. */
async function optional(label, fn, fallback) {
  if (OFFLINE) return fallback
  try {
    return await fn()
  } catch (e) {
    console.warn(`⚠ ${label}: ${e.message}`)
    return fallback
  }
}

const tcgdex = repo('TCGDEX_DIR', 'tcgdex/cards-database')
const pkm = readCatalog(tcgdex, 'data', ['en'])
const asia = readCatalog(tcgdex, 'data-asia', ['ja'])
{
  // Delle stampe asiatiche teniamo quelle giapponesi.
  const keep = asia.sets.map((s) => s.l === 'ja')
  const remap = []
  let n = 0
  asia.sets.forEach((_, i) => (remap[i] = keep[i] ? n++ : -1))
  asia.sets = asia.sets.filter((_, i) => keep[i])
  asia.cards = asia.cards.filter((c) => keep[c[0]]).map((c) => [remap[c[0]], ...c.slice(1)])
}
save('pokemon.json', pkm)
save('pokemon-ja.json', asia)
save('dex.json', dexNames(pkm))

const ids = (cat) => new Set(cat.cards.flatMap((c) => c[10].map((v) => v[1]).filter(Boolean)))
const sealedOut = { at: null, mtg: [], pkm: [], ygo: [] }

if (OFFLINE) {
  save('prices.json', { at: null, p: {} })
  save('prices-ja.json', { at: null, p: {} })
  save('prices-mtg.json', { at: null, p: {} })
} else {
  // I prezzi sono il cuore dell'app: se mancano, la pubblicazione si ferma e resta online quella di ieri.
  const guide = await priceGuide('pkm')
  save('prices.json', { at: guide.at, p: pricesFor(guide, ids(pkm)) })
  save('prices-ja.json', { at: guide.at, p: pricesFor(guide, ids(asia)) })
  const mtg = await priceGuide('mtg')
  sealedOut.at = mtg.at
  save('prices-mtg.json', { at: mtg.at, p: pricesFor(mtg, [...mtg.map.values()].filter((p) => p.idCategory === 1).map((p) => p.idProduct)) })
  for (const [game, g] of [['mtg', mtg], ['pkm', guide]]) {
    const { items, categories } = await sealed(game, g)
    sealedOut[game] = items
    console.log(game, items.length, 'sigillati', JSON.stringify(categories))
  }
}

// Yu-Gi-Oh: se una fonte manca, il resto dell'app esce lo stesso.
await optional('Yu-Gi-Oh', async () => {
  const cache = resolve('.cache/ygo')
  const { raw, italian, sets } = await loadYgo(cache)
  const guide = await priceGuide('ygo')
  const catalog = buildYgo(raw, italian, sets, await singles('ygo'), guide)
  const cm = new Set(catalog.cards.flatMap((c) => c[12].flatMap((p) => p[2].map((v) => v[1]).filter(Boolean))))
  save('ygo-prices.json', { at: guide.at, p: pricesFor(guide, cm) })
  const { items } = await sealed('ygo', guide)
  sealedOut.ygo = items
  console.log('ygo', items.length, 'sigillati')
  const fl = await optional('Format Library', () => formatLibrary(resolve('.cache/fl'), Number(process.env.FL_BUDGET ?? 60), catalog.alias), null)
  save('ygo-formats.json', fl?.index ?? { formats: [], banlists: {} })
  mkdirSync(join(OUT, 'ygo'), { recursive: true })
  for (const f of fl?.files ?? []) writeFileSync(join(OUT, 'ygo', `${f.slug}.json`), JSON.stringify(f.data))
  const images = await optional('Immagini Yu-Gi-Oh', () => loadImages(raw, fl?.used ?? new Set(), resolve('.cache/ygo-img'), join(OUT, 'ygo-img'), Number(process.env.IMG_BUDGET ?? 0)), [])
  save('ygo.json', { ...catalog, images })
}, null)

const bans = await optional('Bandi Magic', () => magicBans(resolve('.cache/bans')), { events: [] })
save('mtg-bans.json', bans)

const byCm = new Map(pkm.sets.filter((s) => s.cm).map((s) => [s.cm, s.id]))
for (const it of sealedOut.pkm) it.s = byCm.get(it.e)
const boosters = buildBoosters(repo('SEALED_DIR', 'taw/magic-sealed-data'), OUT, sealedOut.mtg)
console.log(`✓ ${boosters.length} buste Magic, ${sealedOut.mtg.filter((s) => s.s).length}/${sealedOut.mtg.length} sigillati abbinati a un set`)
save('sealed.json', sealedOut)

const changers = await optional('Game Changer', gameChangers, [])
const key = process.env.TOPDECK_API_KEY
const decks = key ? await optional('TopDeck', () => winningDecks(key, changers), null) : null
save('decks.json', decks ?? { tournaments: 0, names: [], decks: {} })

const fx = await optional('Cambio', () => getJson('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR'), null)
save('meta.json', {
  generated: new Date().toISOString(),
  usdEur: fx?.rates?.EUR ?? 0.87,
  gameChangers: changers,
  winningDecks: Boolean(decks),
})
