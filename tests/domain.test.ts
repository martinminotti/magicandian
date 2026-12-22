import { describe, expect, it, vi } from 'vitest'
import { change, odds, parseEur } from '../src/domain/money'
import { mtgQuery, pkmMatches, progress } from '../src/domain/filters'
import { EMPTY_MTG, EMPTY_PKM, NO_PRICE, type Card, type Entry } from '../src/domain/types'
import { edhrecSlug, estimateBracket } from '../src/domain/bracket'
import { chanceIn, expectedPerPack, histogram, opener, quantile, seeded, simulate, type PackModel } from '../src/domain/simulator'
import { pokemonPack, RATES } from '../src/domain/pullrates'
import { parseCsv, parseMagicImport, toCsv } from '../src/domain/exchange'
import relay from '../relay/worker.js'
import { collector } from '../src/domain/tournaments'
import { deckState, deckText, parseDeckList, setLine, type Deck } from '../src/domain/deck'
import { adjust, DEFAULT_COEF } from '../src/domain/value'
import { variantLabel } from '../src/domain/variants'

const card = (o: Partial<Card> = {}): Card => ({
  id: 'pkm:base1-4', game: 'pkm', name: 'Charizard', alt: '', set: 'base1', setName: 'Base Set', num: '4', rarity: 'Rare', artist: 'Mitsuhiro Arita', released: '1999-01-09',
  lang: 'en', images: [], large: [], types: ['Fire'], kind: 'Pokémon', dex: [6], cameo: [], colors: [], url: '',
  variants: [{ code: 'N', label: 'Normale', cm: 1, price: { ...NO_PRICE, now: 500 } }, { code: 'R', label: 'Reverse', cm: 1, price: { ...NO_PRICE, now: 900 } }], ...o,
})
const entry = (o: Partial<Entry> = {}): Entry => ({
  id: 'e', card: 'pkm:base1-4', game: 'pkm', finish: 'N', qty: 1, lang: 'it', cond: 'NM', paid: 0, grade: '', note: '', added: 0, snap: card(), ...o,
})

describe('importi', () => {
  it('legge i formati italiani e inglesi', () => {
    expect(['12,50', '12.50', '€ 3', '1.234,5', '1.234', '', '1,234.50'].map(parseEur)).toEqual([1250, 1250, 300, 123450, 123400, 0, 123450])
  })
  it('variazione e probabilità', () => {
    expect(change({ ...NO_PRICE, now: 150, d30: 100 })).toBeCloseTo(0.5)
    expect(change({ ...NO_PRICE, now: 150 })).toBeNull()
    expect(odds(1 / 70)).toBe('1 ogni 70')
  })
})

describe('raccolte', () => {
  const f = { ...EMPTY_PKM, dex: [6] }
  it('trova il Pokémon anche quando compare solo nel disegno', () => {
    const cameo = card({ dex: [25], cameo: [6] })
    expect(pkmMatches(card(), 'base', f)).toBe(true)
    expect(pkmMatches(cameo, 'base', f)).toBe(true)
    expect(pkmMatches(cameo, 'base', { ...f, cameo: false })).toBe(false)
  })
  it('combina i filtri', () => {
    expect(pkmMatches(card(), 'base', { ...f, to: '1998' })).toBe(false)
    expect(pkmMatches(card(), 'base', { ...f, to: '1999' })).toBe(true)
    expect(pkmMatches(card(), 'base', { ...f, min: 600 })).toBe(false)
    expect(pkmMatches(card({ lang: 'ja' }), 'base', f)).toBe(false)
    expect(pkmMatches(card(), 'base', { ...EMPTY_PKM, text: 'base chari' })).toBe(true)
  })
  it('calcola quanto manca e quanto si possiede', () => {
    const other = card({ id: 'pkm:x-1' })
    const a = progress([card(), other], 'card', [entry({ finish: 'R', qty: 2 })])
    expect([a.total, a.have, a.ownedValue, a.missingCost]).toEqual([2, 1, 1800, 500])
    const b = progress([card(), other], 'variant', [entry({ finish: 'R' })])
    expect([b.total, b.have, b.ownedValue, b.missingCost]).toEqual([4, 1, 900, 1900])
  })
  it('scrive la ricerca Scryfall', () => {
    expect(mtgQuery({ ...EMPTY_MTG, art: 'Squirrel', colors: ['G'], sets: ['blb', 'mh3'], max: 500 })).toBe('art:squirrel (set:blb or set:mh3) c>=G eur<=5 game:paper')
    expect(mtgQuery(EMPTY_MTG)).toBe('')
  })
})

describe('commander', () => {
  it('slug EDHREC', () => {
    expect(["Atraxa, Praetors' Voice", 'Éowyn, Shieldmaiden', 'Esika, God of the Tree // The Prismatic Bridge', 'K-9, Mark I'].map(edhrecSlug)).toEqual([
      'atraxa-praetors-voice', 'eowyn-shieldmaiden', 'esika-god-of-the-tree', 'k-9-mark-i',
    ])
  })
  it('stima il bracket dai Game Changer', () => {
    const gc = new Set(['A', 'B', 'C', 'D'])
    expect([[], ['A'], ['A', 'B', 'C', 'D']].map((d) => estimateBracket(d, gc).bracket)).toEqual([2, 3, 4])
  })
})

describe('simulatore', () => {
  const model: PackModel = {
    cards: [
      { ref: 'a', name: 'a', value: 100, rarity: 'c' },
      { ref: 'b', name: 'b', value: 0, rarity: 'c' },
      { ref: 'c', name: 'c', value: 1000, rarity: 'r' },
      { ref: 'd', name: 'd', value: 200, rarity: 'r' },
    ],
    sheets: [
      { name: 'comuni', dup: false, cards: [0, 1], weights: [1, 1] },
      { name: 'rare', dup: false, cards: [2, 3], weights: [1, 9] },
    ],
    layouts: [{ weight: 1, picks: [[0, 2], [1, 1]] }],
  }
  it('non ripete carte nello stesso foglio e rispetta i pesi', () => {
    const open = opener(model, seeded(7))
    let top = 0
    for (let i = 0; i < 20_000; i++) {
      const p = open()
      expect(new Set(p.slice(0, 2)).size).toBe(2)
      if (p[2] === 2) top++
    }
    expect(top / 20_000).toBeCloseTo(0.1, 1)
    expect([...expectedPerPack(model)]).toEqual([1, 1, 0.1, 0.9].map((x) => expect.closeTo(x)))
  })
  it('media simulata = valore atteso, quantili ordinati, soglia e commissioni applicate', () => {
    const r = simulate(model, { packs: 10, runs: 4000, floor: 0, fee: 0, cost: 3800, seed: 1 })
    expect(r.expected).toBeCloseTo(3800)
    expect(r.mean / r.expected).toBeCloseTo(1, 1)
    expect(r.p10).toBeLessThan(r.median)
    expect(r.path).toHaveLength(10)
    expect(r.bins.reduce((s, b) => s + b.share, 0)).toBeCloseTo(1)
    expect(simulate(model, { packs: 10, runs: 50, floor: 300, fee: 0.1, cost: 0, seed: 1 }).expected).toBeCloseTo(900)
  })
  it('strumenti statistici', () => {
    expect(quantile([0, 10], 0.5)).toBe(5)
    expect(histogram([5, 5, 5]).reduce((s, b) => s + b.share, 0)).toBeCloseTo(1)
    expect(chanceIn(1 / 36, 36)).toBeCloseTo(0.632, 2)
  })
  it('la busta Pokémon rispetta le frequenze pubblicate', () => {
    const mk = (rarity: string, n: number) => Array.from({ length: n }, (_, i) => card({ id: `${rarity}${i}`, num: `${rarity}${i}`, name: `${rarity}${i}`, rarity }))
    const set = [...mk('Common', 20), ...mk('Uncommon', 15), ...mk('Rare', 10), ...mk('Double rare', 8), ...mk('Ultra Rare', 9), ...mk('Illustration rare', 11), ...mk('Special illustration rare', 6), ...mk('Mega Hyper Rare', 1)]
    const m = pokemonPack(set, RATES.me03)
    const e = expectedPerPack(m)
    const sum = (r: string) => m.cards.reduce((s, c, i) => s + (c.rarity === r ? e[i] : 0), 0)
    expect(sum('Special illustration rare')).toBeCloseTo(0.0123)
    expect(sum('Double rare')).toBeCloseTo(0.2097)
    expect(e.reduce((a, b) => a + b, 0)).toBeCloseTo(10)
    expect(opener(m, seeded(3))()).toHaveLength(10)
  })
})

describe('importazione', () => {
  it('CSV con virgolette e separatori diversi', () => {
    expect(parseCsv('Name;Note\r\n"Sol ""x"" Ring";"a;b"\n')).toEqual([{ name: 'Sol "x" Ring', note: 'a;b' }])
  })
  it('ManaBox e liste di testo', () => {
    const [m] = parseMagicImport('Name,Set code,Collector number,Foil,Quantity,Scryfall ID,Purchase price,Condition,Language\n"Atraxa, Voice",2XM,190,foil,3,abc,12.5,near_mint,it')
    expect(m).toMatchObject({ name: 'Atraxa, Voice', set: '2xm', num: '190', finish: 'foil', qty: 3, scryfall: 'abc', paid: 1250, cond: 'NM', lang: 'it' })
    const l = parseMagicImport('Commander\n1x Sol Ring (CMM) 396 *F*\n4 Forest\nBrainstorm')
    expect(l.map((r) => [r.qty, r.name, r.set, r.num, r.finish])).toEqual([[1, 'Sol Ring', 'cmm', '396', 'foil'], [4, 'Forest', '', '', 'nonfoil'], [1, 'Brainstorm', '', '', 'nonfoil']])
  })
  it('esporta e reimporta', () => {
    const csv = toCsv([entry({ note: 'a, "b"' })], () => 500)
    expect(parseCsv(csv)[0]).toMatchObject({ name: 'Charizard', notes: 'a, "b"', 'market price': '5.00' })
  })
  it('etichette delle versioni', () => expect(variantLabel('R.pokeball')).toBe('Reverse Poké Ball'))
})

describe('tornei', () => {
  const deck = (names: string[]) => ({ Commanders: { Krenko: { count: 1 } }, Mainboard: Object.fromEntries(names.map((n) => [n, { count: 1 }])) })
  it('tiene i piazzati, stima il bracket e ordina', () => {
    const c = collector(['A', 'B', 'C', 'D'])
    c.add([{ TID: 'x', tournamentName: 'Casual', startDate: 1, standings: [{ deckObj: deck(['A']) }, { deckObj: deck(['A', 'B', 'C', 'D']) }, { decklist: '~~Commanders~~\n1 Krenko\n~~Mainboard~~\n4 Mountain\n1 Z', leader: 'Krenko' }, {}, { deckObj: deck([]) }] }], false)
    c.add([{ TID: 'y', tournamentName: 'cEDH', startDate: 2, standings: [{ deckObj: deck([]) }] }], true)
    const { decks, names, tournaments } = c.done()
    expect(tournaments).toBe(2)
    expect(decks.Krenko.map((d) => [d.b, d.p])).toEqual([[5, 1], [4, 2], [3, 1], [2, 3]])
    const last = decks.Krenko[3].c
    expect(last.map((x) => (Array.isArray(x) ? [names[x[0]], x[1]] : names[x]))).toEqual([['Mountain', 4], 'Z'])
  })
  it('il ponte inoltra solo dalle origini ammesse', async () => {
    const seen: [string, RequestInit][] = []
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => (seen.push([u, i]), new Response('[]', { status: 200 })))
    const call = (origin: string, method = 'POST') => relay.fetch(new Request('https://r.dev/', { method, headers: { Origin: origin, Authorization: 'k' }, ...(method === 'POST' ? { body: '{}' } : {}) }), {})
    expect((await call('https://altro.it')).status).toBe(403)
    expect(seen).toHaveLength(0)
    expect((await call('https://martinminotti.github.io', 'OPTIONS')).status).toBe(204)
    const ok = await call('https://martinminotti.github.io')
    expect([ok.status, ok.headers.get('Access-Control-Allow-Origin'), seen[0][0]]).toEqual([200, 'https://martinminotti.github.io', 'https://topdeck.gg/api/v2/tournaments'])
    expect((seen[0][1].headers as Record<string, string>).Authorization).toBe('k')
    vi.unstubAllGlobals()
  })
})

describe('valore per condizione e lingua', () => {
  it('applica le percentuali, non due volte sulle giapponesi', () => {
    const c = { ...DEFAULT_COEF, lang: { it: 80, ja: 50 } }
    expect(adjust(1000, { cond: 'EX', lang: 'it' }, c)).toBe(680)
    expect(adjust(1000, { cond: 'NM', lang: 'ja' }, c, 'ja')).toBe(1000)
    const p = progress([card()], 'card', [], { missing: (x) => adjust(x, { cond: 'PO', lang: 'en' }, c), owned: (x) => x })
    expect(p.missingCost).toBe(125)
  })
})

describe('mazzi', () => {
  const worth = { missing: (x: number) => x, owned: (x: number) => x }
  const mtg = (name: string, set = 'a', o: Partial<Card> = {}) => card({ id: `mtg:${name}-${set}`, game: 'mtg', name, set, num: '1', kind: 'Artifact', dex: [], colors: [], cmc: 1, variants: [{ code: 'nonfoil', label: '', cm: 0, price: { ...NO_PRICE, now: 100 } }], ...o })
  const own = (c: Card, qty = 1) => entry({ id: c.id, card: c.id, game: c.game, finish: c.variants[0].code, qty, snap: c })
  const deck = (o: Partial<Deck>): Deck => ({ id: 'd', game: 'mtg', name: 'd', format: 'constructed', lines: [], anyPrint: true, added: 0, ...o })
  it('conta le copie una volta sola, prima la stampa esatta', () => {
    const [a, b] = [mtg('Sol Ring', 'a'), mtg('Sol Ring', 'b')]
    const lines = [{ card: a.id, qty: 2, zone: 'main' as const, snap: a }, { card: b.id, qty: 1, zone: 'side' as const, snap: b }]
    const s = deckState(deck({ lines }), [own(b, 2)], worth)
    expect(s.rows.map((r) => [r.owned, r.missing])).toEqual([[1, 1], [1, 0]])
    expect([s.have, s.missing, s.cost, s.value]).toEqual([2, 1, 100, 200])
    expect(deckState(deck({ lines, anyPrint: false }), [own(b, 2)], worth).rows[0].missing).toBe(2)
  })
  it('un Pokémon omonimo è un’altra carta, un Allenatore no', () => {
    const p1 = card({ id: 'pkm:x-1' })
    const t1 = card({ id: 'pkm:x-2', name: 'Rare Candy', kind: 'Allenatore' })
    const t2 = card({ id: 'pkm:y-2', name: 'Rare Candy', kind: 'Allenatore' })
    const s = deckState(deck({ game: 'pkm', format: 'pokemon', lines: [p1, t1].map((c) => ({ card: c.id, qty: 1, zone: 'main', snap: c })) }), [own(card()), own(t2)], worth)
    expect(s.rows.map((r) => r.missing)).toEqual([1, 0])
  })
  it('controlla le regole Commander', () => {
    const k = mtg('Krenko', 'a', { colors: ['R'], kind: 'Legendary Creature — Goblin' })
    const blue = mtg('Ponder', 'a', { colors: ['U'], kind: 'Sorcery' })
    const land = mtg('Mountain', 'a', { colors: ['R'], kind: 'Basic Land — Mountain' })
    const s = deckState(deck({ format: 'commander', lines: [{ card: k.id, qty: 1, zone: 'commander', snap: k }, { card: blue.id, qty: 2, zone: 'main', snap: blue }, { card: land.id, qty: 97, zone: 'main', snap: land }] }), [], worth)
    expect(s.issues).toEqual(['Più di una copia: Ponder', 'Fuori dai colori del Commander: Ponder'])
    expect([s.missing, s.cost, s.curve[1]]).toEqual([3, 300, 3])
  })
  it('legge le liste e le riscrive', () => {
    const l = parseDeckList('Commander\n1 Krenko, Mob Boss (DDT) 52\n\nDeck (99)\n1x Sol Ring\nSB: 2 Pyroblast', 'mtg')
    expect(l.map((r) => [r.qty, r.name, r.set, r.num, r.zone])).toEqual([[1, 'Krenko, Mob Boss', 'ddt', '52', 'commander'], [1, 'Sol Ring', '', '', 'main'], [2, 'Pyroblast', '', '', 'side']])
    const p = parseDeckList('Pokémon: 2\n4 Charizard ex OBF 125\nTrainer: 1\n4 Rare Candy SVI 191\n10 Basic Fire Energy SVE 2\n\nTotal Cards: 60', 'pkm')
    expect(p.map((r) => [r.qty, r.name, r.set, r.num])).toEqual([[4, 'Charizard ex', 'obf', '125'], [4, 'Rare Candy', 'svi', '191'], [10, 'Basic Fire Energy', 'sve', '2']])
    const c = card({ num: '004' })
    expect(deckText([{ line: { card: c.id, qty: 4, zone: 'main', snap: c }, qty: 4 }], () => 'BS')).toBe('4 Charizard BS 4')
  })
  it('modifica le righe', () => {
    const a = mtg('A')
    const l = setLine(setLine([], a, 'main', 2), a, 'side', 1)
    expect(setLine(l, a, 'main', 0)).toEqual([{ card: a.id, qty: 1, zone: 'side', snap: a }])
    expect(setLine(l, mtg('Z'), 'main', 0)).toHaveLength(2)
  })
})
