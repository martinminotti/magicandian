// Prova dal vivo: apre l'app costruita in Chrome e usa i servizi veri, senza dati finti.
// Uso: npm run build && node tests/live.mjs  (CHROME per indicare il browser, OUT per gli screenshot)
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const OUT = process.env.OUT ?? 'live'
mkdirSync(OUT, { recursive: true })
const server = await preview({ preview: { port: 4199, host: '127.0.0.1' } })
const url = 'http://127.0.0.1:4199/'
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'it-IT', serviceWorkers: 'block' })
const page = await ctx.newPage()
const failedHosts = {}
page.on('requestfailed', (r) => (failedHosts[new URL(r.url()).host] = (failedHosts[new URL(r.url()).host] ?? 0) + 1))
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

let bad = 0
async function check(name, fn) {
  try {
    const note = await fn()
    console.log(`✓ ${name}${note ? ` — ${note}` : ''}`)
  } catch (e) {
    bad++
    console.log(`✗ ${name} — ${e.message.split('\n')[0]}`)
  }
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/${name.replace(/\W+/g, '-')}.png` })
}
const go = async (hash) => {
  await page.goto('about:blank')
  await page.goto(url + '#' + hash)
  await page.waitForTimeout(400)
}
const images = () => page.locator('.card-img img.in').count()
const need = (ok, msg) => {
  if (!ok) throw new Error(msg)
}
const J = (f) => JSON.parse(readFileSync(`dist/data/${f}`, 'utf8'))

await check('dati', async () => {
  const prices = Object.keys(J('prices.json').p).length
  const mtg = Object.keys(J('prices-mtg.json').p).length
  const s = J('sealed.json')
  const mapped = (g) => s[g].filter((x) => x.set || x.s).length
  need(prices > 10_000 && mtg > 40_000 && s.pkm.length > 500 && s.mtg.length > 500, `pochi prezzi: ${prices} ${mtg} ${s.pkm.length} ${s.mtg.length}`)
  for (const set of ['me03', 'sv08.5', 'sv03.5']) console.log(' ', set, s.pkm.filter((x) => x.s === set && /display|booster|etb|bundle/.test(x.k)).map((x) => `${x.k}:${x.n}=${x.p[0] / 100}`).slice(0, 12).join(' | '))
  for (const set of ['blb', 'fin', 'mh3']) console.log(' ', set, s.mtg.filter((x) => x.s === set).map((x) => `${x.k}:${x.n}=${x.p[0] / 100}`).slice(0, 12).join(' | '))
  return `${prices} prezzi Pokémon, ${mtg} Magic, sigillati ${mapped('pkm')}/${s.pkm.length} e ${mapped('mtg')}/${s.mtg.length}`
})
await check('set pokemon', async () => {
  await go('/set/pkm/sv03.5')
  await page.locator('.card-img img.in').first().waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Più care' }).click()
  await page.waitForTimeout(1500)
  for (let i = 0; i < 5; i++) await page.locator('.own:not(.has)').nth(i).click()
  return `${await images()} immagini, ${await page.locator('.summary').innerText().then((t) => t.replace(/\n/g, ' '))}`
})
await check('fonti delle immagini', async () => {
  const src = await page.locator('.card-img img.in').evaluateAll((l) => l.map((i) => `${new URL(i.src).host} ${i.naturalWidth}`))
  return [...new Set(src)].join(', ')
})
await check('collezione', async () => {
  await go('/')
  await page.locator('.fan img.in').first().waitFor({ timeout: 15_000 })
  return page.locator('.hero .value').innerText()
})
await check('scheda carta', async () => {
  await page.locator('.fan button').nth(2).click()
  await page.locator('.tilt img.in').waitFor({ timeout: 15_000 })
})
await check('ricerca magic', async () => {
  await go('/prezzi')
  await page.getByRole('button', { name: 'Magic' }).click()
  await page.getByRole('searchbox').fill('rhystic study')
  await page.locator('.grid img.in').first().waitFor({ timeout: 20_000 })
  return (await page.locator('.grid .price').allInnerTexts()).slice(0, 6).join(' ')
})
await check('apertura magic', async () => {
  await go('/apertura')
  await page.getByRole('button', { name: 'Magic' }).click()
  await page.locator('.verdict').waitFor({ timeout: 90_000 })
  return `${await page.locator('.panel.row b').first().innerText()}: ${await page.locator('.verdict').innerText().then((t) => t.replace(/\n/g, ' '))} / ${await page.locator('.note').last().innerText()}`
})
await check('apertura pokemon', async () => {
  await page.getByRole('button', { name: 'Pokémon', exact: true }).click()
  await page.waitForTimeout(3000)
  await page.locator('.verdict').waitFor({ timeout: 30_000 })
  return `${await page.locator('.panel.row b').first().innerText()}: ${await page.locator('.verdict').innerText().then((t) => t.replace(/\n/g, ' '))} / ${await page.locator('.cols .chip').allInnerTexts().then((t) => t.join(' ').replace(/\n/g, ' '))}`
})
await check('commander', async () => {
  await go('/competitivo')
  await page.getByRole('button', { name: 'Magic' }).click()
  await page.getByText('Studia un Commander').click()
  await page.locator('.grid img.in').first().waitFor({ timeout: 20_000 })
  await page.locator('.grid a').first().click()
  await page.locator('.hscroll img.in').first().waitFor({ timeout: 20_000 })
  return page.locator('.brackets').innerText().then((t) => t.replace(/\n/g, ' '))
})
await check('bracket e mazzo medio', async () => {
  await page.getByRole('button', { name: /Bracket 4/ }).click()
  await page.getByRole('button', { name: 'Mazzo medio' }).click()
  await page.locator('.deck-line').first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(4000)
  return page.locator('.facts').last().innerText().then((t) => t.replace(/\n/g, ' '))
})
await check('raccolta magic per soggetto', async () => {
  await go('/raccolte')
  await page.getByRole('button', { name: 'Nuova', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Magic' }).click()
  await page.getByPlaceholder(/squirrel/).fill('squirrel')
  await page.locator('.sheet .felt img').first().waitFor({ timeout: 20_000 })
  return page.locator('.sheet .felt').innerText().then((t) => t.split('\n')[0])
})
await check('aggiungi tutte e valore', async () => {
  await go('/set/pkm/sv01')
  await page.getByRole('button', { name: /^Aggiungi (tutte )?le/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Aggiungi/ }).click()
  await page.getByText(/carte aggiunte/).waitFor({ timeout: 20_000 })
  const read = () => page.locator('.summary').innerText().then((t) => t.replace(/\n/g, ' '))
  await page.waitForTimeout(800)
  const before = await read()
  await page.getByRole('button', { name: /^Valore per condizione/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Played', exact: true }).click()
  await page.getByRole('button', { name: 'Fatto' }).click()
  await page.waitForTimeout(800)
  return `${before} → ${await read()}`
})
const makeDeck = async (game, list) => {
  await go('/raccolte')
  await page.getByRole('button', { name: 'Mazzi', exact: true }).click()
  await page.getByRole('button', { name: 'Nuovo', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: game, exact: true }).click()
  await page.locator('textarea').fill(list)
  await page.getByRole('button', { name: 'Crea mazzo' }).click()
  await page.locator('.deck-section').first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(800)
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  need(wide <= 0, `pagina più larga dello schermo di ${wide}px`)
  return `${await page.locator('.summary').innerText()} / ${await page.locator('.deck-section .item').allInnerTexts().then((l) => l.join(' ; '))} / ${await page.locator('.toast').allInnerTexts()}`.replace(/\n/g, ' ')
}
await check('mazzo pokemon', () => makeDeck('Pokémon', 'Pokémon: 2\n4 Charizard ex OBF 125\n2 Pidgeot ex OBF 164\nTrainer: 2\n4 Rare Candy SVI 191\n4 Ultra Ball SVI 196\nEnergy: 1\n10 Basic Fire Energy SVE 2'))
await check('mazzo magic', () => makeDeck('Magic', 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring (CMM) 396\n1 Lightning Bolt\n1 Fable of the Mirror-Breaker\n30 Mountain'))
await check('cerca nel mazzo', async () => {
  await page.getByRole('button', { name: 'Aggiungi carte' }).click()
  await page.getByRole('dialog').getByRole('searchbox').fill('goblin')
  await page.getByRole('dialog').getByRole('button', { name: /^Metti/ }).first().waitFor({ timeout: 20_000 })
  await page.getByRole('dialog').getByRole('button', { name: /^Metti/ }).first().click()
  return page.getByRole('button', { name: /^Fatto/ }).innerText()
})
await check('dati yu-gi-oh', async () => {
  const cat = J('ygo.json')
  const prices = Object.keys(J('ygo-prices.json').p).length
  const { formats, banlists } = J('ygo-formats.json')
  need(cat.cards.length > 12_000 && prices > 25_000, `pochi dati: ${cat.cards.length} carte, ${prices} prezzi`)
  need(formats.some((f) => f.n === 'Goat') && formats.some((f) => f.n === 'Edison'), 'mancano Goat o Edison')
  // I mazzi piazzati devono rispettare le regole che l'app applica: è la controprova di banned list e date.
  const info = new Map(cat.cards.map((c) => [c[0], { n: c[1], d: c[10] }]))
  let decks = 0
  const odd = {}
  for (const f of formats) {
    const b = banlists[f.b]
    if (!b || ['Genesys', 'Traditional'].includes(f.n)) continue
    const cap = new Map([...b.s.map((x) => [x, 2]), ...b.l.map((x) => [x, 1]), ...b.f.map((x) => [x, 0])])
    for (const t of J(`ygo/${f.s}.json`).types)
      for (const d of t.decks) {
        decks++
        const n = new Map()
        for (const id of d.y.flat()) n.set(id, (n.get(id) ?? 0) + 1)
        for (const [id, q] of n) {
          const x = info.get(id)
          const why = !x ? `ignota ${id}` : q > (cap.get(id) ?? 3) ? `${q}x ${x.n}` : f.d && (!x.d || x.d > f.d) ? `${x.n} ${x.d}` : ''
          if (why) odd[`${f.n}: ${why}`] = (odd[`${f.n}: ${why}`] ?? 0) + 1
        }
      }
  }
  const list = Object.entries(odd).sort((a, b) => b[1] - a[1])
  console.log(`  irregolarità in ${decks} mazzi: ${list.length} — ${list.slice(0, 25).map(([k, v]) => `${k} (${v})`).join(' | ')}`)
  for (const s of ['goat', 'edison', 'advanced']) {
    const m = J(`ygo/${s}.json`)
    console.log(`  ${m.n}: ${m.types.slice(0, 8).map((t) => `${t.n} ${t.k}${t.sum ? '*' : ''}/${t.decks.length}`).join(', ')}`)
  }
  console.log('  LOB:', cat.cards.filter((c) => ['Blue-Eyes White Dragon', 'Dark Magician'].includes(c[1])).flatMap((c) => c[12].filter((p) => /^LOB/.test(p[1])).map((p) => `${c[1]} ${p[1]} ${cat.sets[p[0]].n} ${p[2].map(([r, cm]) => `${cat.rarities[r]}=${(J('ygo-prices.json').p[cm]?.[0] ?? 0) / 100}`)}`)).join(' | '))
  return `${cat.cards.length} carte, ${prices} prezzi, ${formats.length} formati, ${decks} mazzi, ${cat.images.length} immagini, ${J('sealed.json').ygo.length} sigillati`
})
await check('archetipi yu-gi-oh', async () => {
  await go('/competitivo')
  await page.getByRole('button', { name: 'Yu-Gi-Oh!' }).click()
  await page.getByText('Archetipi per formato').click()
  await page.locator('.grid .tile').first().waitFor({ timeout: 30_000 })
  const names = await page.locator('.grid .name').allInnerTexts()
  await page.locator('.grid .tile').first().click()
  await page.getByText('Main Deck').first().waitFor({ timeout: 15_000 })
  return `${names.slice(0, 5).join(', ')}; ${await images()} immagini`
})
await check('mazzo top yu-gi-oh', async () => {
  await page.getByRole('button', { name: /^Mazzi top/ }).click()
  await page.locator('.list .item').first().click()
  await page.getByText('Salva nei miei mazzi').click()
  await page.getByText(/Mazzo valido in/).waitFor({ timeout: 15_000 })
  return page.locator('.summary').innerText().then((t) => t.replace(/\n/g, ' '))
})
await check('banned list goat', async () => {
  await go('/competitivo/ygo/banlist')
  await page.locator('.item').first().click()
  await page.getByRole('dialog').getByRole('searchbox').fill('goat')
  await page.getByRole('dialog').locator('.item').first().click()
  await page.getByText('Vietate', { exact: true }).waitFor({ timeout: 15_000 })
  return (await page.locator('.section .title').allInnerTexts()).join(', ').replace(/\n/g, ' ')
})
await check('mazzo medio yu-gi-oh', async () => {
  await go('/competitivo/ygo/archetipi')
  await page.locator('.grid .tile').first().click()
  await page.getByRole('button', { name: 'Mazzo medio' }).click()
  await page.getByText('Mazzo intero').waitFor({ timeout: 15_000 })
  return page.locator('.panel.facts').innerText().then((t) => t.replace(/\n/g, ' '))
})
await check('ricerca yu-gi-oh', async () => {
  await go('/prezzi')
  await page.getByRole('button', { name: 'Yu-Gi-Oh!' }).click()
  await page.getByRole('searchbox').fill('drago bianco occhi blu')
  await page.locator('.grid .tile').first().waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Più care' }).click()
  return `${await page.getByText(/stampe/).first().innerText()}: ${(await page.locator('.grid .price').allInnerTexts()).slice(0, 5).join(' ')}`
})
await check('set yu-gi-oh', async () => {
  await go('/set/ygo/' + encodeURIComponent('Metal Raiders'))
  await page.locator('.own').first().waitFor({ timeout: 20_000 })
  for (let i = 0; i < 4; i++) await page.locator('.own:not(.has)').nth(i * 2).click()
  return page.locator('.summary').innerText().then((t) => t.replace(/\n/g, ' '))
})
await check('in crescita', async () => {
  await go('/crescita')
  await page.getByRole('heading', { name: 'In crescita' }).waitFor()
  await page.waitForTimeout(1500)
  return page.locator('.main').innerText().then((t) => t.replace(/\n/g, ' ').slice(0, 260))
})
await check('chiave topdeck', async () => {
  await go('/impostazioni')
  await page.getByLabel('Chiave TopDeck.gg').fill('chiave-di-prova')
  await page.getByRole('button', { name: 'Verifica e salva' }).click()
  await page.getByRole('alert').waitFor({ timeout: 20_000 })
  return page.getByRole('alert').innerText()
})
await check('ogni set simulabile', async () => {
  const cat = J('pokemon.json')
  const src = readFileSync('src/domain/pullrates.ts', 'utf8')
  const out = []
  for (const s of cat.sets) {
    if (!new RegExp(`^  '?${s.id.replace('.', '\\.')}'?: \\{`, 'm').test(src)) continue
    const i = cat.sets.indexOf(s)
    out.push(`${s.id}:${[...new Set(cat.cards.filter((c) => c[0] === i).map((c) => cat.rarities[c[8]]))].map((r) => r.split(' ').map((w) => w[0]).join('')).join(',')}`)
  }
  return out.join(' ')
})
console.log('Host che non rispondono:', JSON.stringify(failedHosts), 'errori:', errors)
await browser.close()
await server.close?.()
process.exit(bad || errors.length ? 1 : 0)
