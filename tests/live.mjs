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
  await go('/commander')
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
