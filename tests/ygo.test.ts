import { describe, expect, it } from 'vitest'
import { buildYgo, debutOf, matchExpansions, matchPrint, mergeRegions, norm } from '../scripts/data/ygo.mjs'
import { compactBanlist, compactSummary, parseYdk } from '../scripts/data/formatlibrary.mjs'

describe('pipeline Yu-Gi-Oh', () => {
  it('normalizza i nomi come li scrive Cardmarket', () => {
    expect([norm('""A"" Cell Breeding Device'), norm('"A" Cell Breeding Device'), norm('Dark Magician (V.2 - Ultra Rare)')]).toEqual(['a cell breeding device', 'a cell breeding device', 'dark magician'])
  })
  it('riconosce le espansioni dalle carte e usa la data per le ristampe identiche', () => {
    const n = (...x: string[]) => new Set(x)
    const sets = new Map([['LOB', { names: n('a', 'b', 'c', 'd'), date: '2002-03-08' }], ['LOB 25', { names: n('a', 'b', 'c', 'd'), date: '2023-04-20' }], ['Altro', { names: n('x', 'y', 'z'), date: '' }]])
    const exp = new Map([[1, { names: n('a', 'b', 'c', 'd'), date: '2023-04-01' }], [2, { names: n('a', 'b', 'c', 'd'), date: '2007-01-01' }], [3, { names: n('a', 'q', 'r', 's'), date: '2010-01-01' }]])
    expect([...matchExpansions(sets, exp)].sort()).toEqual([['LOB 25', 1], ['LOB', 2]])
  })
  it('abbina rarità e prezzi, segnalando ciò che è dedotto', () => {
    const price = (id: number) => ({ 1: 50, 2: 1, 3: 5 })[id] ?? 0
    expect(matchPrint(['Ultra Rare'], [7], price)).toEqual([['Ultra Rare', 7, 0]])
    expect(matchPrint(['Secret Rare', 'Common', 'Super Rare'], [1, 2, 3], price)).toEqual([['Common', 2, 1], ['Super Rare', 3, 1], ['Secret Rare', 1, 1]])
    expect(matchPrint(['Rare', 'Ultra Rare'], [2], price)).toEqual([['Rare', 2, 1], ['Ultra Rare', 0, 1]])
  })
  it('prima uscita: vince il set più vecchio, non le promo', () => {
    const d = new Map([['IOC', '2004-03-01'], ['Shonen Jump Promos', '2003-01-01']])
    const c = (...n: string[]) => ({ card_sets: n.map((set_name) => ({ set_name })) })
    expect([debutOf(c('IOC'), '2005-10-20', d), debutOf(c('Shonen Jump Promos'), '2010-01-01', d), debutOf(c('Shonen Jump Promos'), undefined, d), debutOf(c(), undefined, d)]).toEqual(['2004-03-01', '2010-01-01', '2003-01-01', 0])
  })
  it('unisce i codici delle regioni', () => {
    const p = (code: string, set = 0) => ({ set, code, r: new Set(['Rare']) })
    expect(mergeRegions([p('LOB-001'), p('LOB-E001'), p('LOB-EN001'), p('SDK-001', 1), p('ABC-EN001', 2), p('ABC-EN101', 2)]).map((x: { code: string; also: string[] }) => [x.code, x.also.join()])).toEqual([['LOB-EN001', 'LOB-001,LOB-E001'], ['SDK-001', ''], ['ABC-EN001', ''], ['ABC-EN101', '']])
  })
  it('costruisce il catalogo', () => {
    const raw = [{ id: 10, name: 'Pot of Greed', frameType: 'spell', race: 'Normal', card_images: [{ id: 10 }, { id: 11 }], card_sets: [{ set_name: 'S', set_code: 'S-EN001', set_rarity: 'Rare' }], misc_info: [{ tcg_date: '2002-03-08' }] }]
    const g = { map: new Map([[5, { trend: 2 }]]) }
    const c = buildYgo(raw, [{ id: 10, name: 'Anfora dell’Avidità' }], [{ set_name: 'S', tcg_date: '2002-01-01' }], [{ idProduct: 5, idExpansion: 9, name: 'Pot of Greed', dateAdded: '2007-01-01 00:00:00' }], g)
    expect(c.alias).toEqual({ 11: 10 })
    expect(c.cards[0][12]).toEqual([[0, 'S-EN001', [[0, 5]]]])
    expect(c.cards[0][2]).toBe('Anfora dell’Avidità')
  })
  it('legge ydk, banned list e uso delle carte', () => {
    expect(parseYdk('created by x\n#main\n0010\n11\n#extra\n20\n!side\n30\n30', (n: number) => (n === 11 ? 10 : n))).toEqual([[10, 10], [20], [30, 30]])
    const s = (artworkId: string, restriction: string, previous: string) => ({ restriction, previous, date: '2010-03-01', card: { artworkId } })
    expect(compactBanlist({ forbidden: [s('1', 'forbidden', 'limited')], limited: [s('2', 'limited', 'limited')], semiLimited: [], unlimited: [s('3', 'no longer on list', 'semi-limited')] }, (n: number) => n)).toEqual({ d: '2010-03-01', f: [1], l: [2], s: [], c: [[1, 1, 0], [3, 2, 3]] })
    expect(compactSummary({ percent: 16, mainMonsters: [{ card: { artworkId: '4' }, oneCopyPercent: 1, twoCopyPercent: 1, threeCopyPercent: 1 }, { card: { artworkId: '5' }, oneCopyPercent: 100 }] }, (n: number) => n)).toEqual({ p: 16, m: [[5, 100, 0, 0]], e: [], s: [] })
  })
})
import { deckState, type Deck, type DeckLine, type Zone } from '../src/domain/deck'
import { progress } from '../src/domain/filters'
import { rising } from '../src/domain/rising'
import type { Card, Entry, Price } from '../src/domain/types'
import { isShiny } from '../src/domain/variants'
import { averageList, checkYgo, onePrint, parseYgoList, rulesOf, toYdk } from '../src/domain/ygo'
// @ts-ignore moduli della pipeline senza tipi
import { compareBans } from '../scripts/data/bans.mjs'

const price = (now: number, d30 = now, d7 = now, d1 = now): Price => ({ now, d1, d7, d30, low: 0 })
const card = (kid: number, o: Partial<Card> = {}, p = price(100)): Card => ({
  id: `ygo:${kid}@${o.num ?? 'A-1'}`, game: 'ygo', name: `Carta ${kid}`, alt: '', set: 'S', setName: 'S', num: 'A-1', rarity: 'Common', artist: '', released: '2004-01-01', lang: 'en', images: [], large: [],
  variants: [{ code: 'Common', label: 'Comune', cm: 1, price: p }], types: [], kind: 'Mostro con Effetto', dex: [], cameo: [], colors: [], url: '', kid, debut: '2004-01-01', ...o,
})
const line = (c: Card, qty: number, zone: Zone = 'main'): DeckLine => ({ card: c.id, qty, zone, snap: c })
const entry = (c: Card, qty = 1): Entry => ({ id: c.id, card: c.id, game: 'ygo', finish: 'Common', qty, lang: 'it', cond: 'NM', paid: 0, grade: '', note: '', added: 0, snap: c })
const fmt = (n: string, d: string) => ({ n, s: n.toLowerCase(), d, b: 'X', ev: '', era: '', pop: 1 as const, k: 0 })
const ban = { d: '2005-04-01', f: [1], l: [2], s: [3], c: [] }
const filler = (n: number) => Array.from({ length: n }, (_, i) => line(card(100 + i), 3))

describe('regole dei formati', () => {
  const goat = rulesOf(fmt('Goat', '2005-08-20'), ban)
  it('mazzo valido', () => expect(checkYgo([...filler(13), line(card(2), 1)], goat)).toEqual([]))
  it('vietate, copie, date e dimensioni', () => {
    const issues = checkYgo([line(card(1), 1), line(card(2), 2), line(card(3), 2), line(card(3), 1, 'side'), line(card(9), 4), line(card(10, { debut: '2010-01-01' }), 1), line(card(11, { kind: 'Mostro Fusione' }), 1)], goat)
    expect(issues.join('|')).toMatch(/Mancano 29 carte.*Carta 11.*Vietate in Goat: Carta 1.*una sola copia: Carta 2.*Ammesse 2 copie: Carta 3.*Ammesse 3 copie: Carta 9.*Uscite dopo Goat: Carta 10/)
  })
  it('Traditional limita le vietate, Genesys conta i punti', () => {
    expect(checkYgo([...filler(13), line(card(1), 1)], rulesOf(fmt('Traditional', ''), ban))).toEqual([])
    const g = rulesOf(fmt('Genesys', ''), ban)
    expect(checkYgo([...filler(13), line(card(1, { points: 60 }), 2)], g)).toEqual(['120 punti Genesys, il massimo è 100'])
  })
  it('possedere un’altra stampa basta', () => {
    const d: Deck = { id: '', game: 'ygo', name: '', format: 'goat', anyPrint: true, added: 0, lines: [line(card(5, { num: 'A-1' }), 2)] }
    const s = deckState(d, [entry(card(5, { num: 'B-9' }))], { missing: (p) => p, owned: (p) => p }, goat)
    expect([s.have, s.missing, s.cost]).toEqual([1, 1, 100])
  })
})
describe('liste e raccolte', () => {
  it('legge ydk, ydke e testo', () => {
    expect(parseYgoList('#created by x\n#main\n00000010\n10\n#extra\n20\n!side\n30').map((r) => [r.num, r.qty, r.zone])).toEqual([['10', 2, 'main'], ['20', 1, 'extra'], ['30', 1, 'side']])
    expect(parseYgoList('ydke://CgAAAAoAAAA=!FAAAAA==!!').map((r) => [r.num, r.qty, r.zone])).toEqual([['10', 2, 'main'], ['20', 1, 'extra']])
    expect(parseYgoList('Main Deck (40)\n3 Ash Blossom & Joyous Spring\nPot of Greed x2\n\nSide Deck:\n2x Number 39: Utopia\n7 Colored Fish').map((r) => [r.name, r.qty, r.zone])).toEqual([['Ash Blossom & Joyous Spring', 3, 'main'], ['Pot of Greed', 2, 'main'], ['Number 39: Utopia', 2, 'side'], ["7 Colored Fish", 1, "side"]])
  })
  it('esporta ydk', () => expect(toYdk([{ line: line(card(10), 2), qty: 2 }])).toBe('#created by Magicandian\n#main\n00000010\n00000010\n#extra\n!side\n'))
  it('mazzo medio dalle copie più probabili', () => expect(averageList([[1, 0, 0, 100], [2, 50, 40, 0], [3, 30, 0, 0]], 5)).toEqual([[1, 3], [2, 2]]))
  it('una stampa per carta, la meno cara', () => {
    const a = card(1, { num: 'A' }, price(500)), b = card(1, { num: 'B' }, price(90)), c = card(1, { num: 'C' }, price(0))
    expect(onePrint([c, a, b]).map((x) => x.num)).toEqual(['B'])
    expect(progress([b], 'card', [entry(a)], undefined, true)).toMatchObject({ have: 1, ownedValue: 500 })
    expect(progress([b], 'card', [entry(a)]).have).toBe(0)
  })
  it('riconosce le rarità lucide', () => expect(['Common', 'Rare', 'Short Print', 'Ultra Rare', 'Holo', 'H', 'R.pokeball', 'N'].map(isShiny)).toEqual([false, false, false, true, false, true, true, false]))
})
describe('carte in rapida crescita', () => {
  it('ordina le salite e segnala quelle deboli', () => {
    const l = rising([entry(card(1, {}, price(5000, 500, 2500, 4500))), entry(card(2, {}, price(150, 120))), entry(card(3, {}, price(90, 20))), entry(card(4, {}, price(1000, 500, 500, 510)))])
    expect(l.map((r) => [r.entry.snap.kid, r.pace, r.weak])).toEqual([[1, 'fast', false], [2, 'steady', false], [4, 'fast', true]])
  })
  it('trova sbandi e bandi tra due giorni', () => expect(compareBans({ modern: ['A', 'B'] }, { modern: ['B', 'C'], legacy: ['Z'] }, 'oggi')).toEqual([{ d: 'oggi', n: 'A', f: 'modern', up: 1 }, { d: 'oggi', n: 'C', f: 'modern', up: 0 }]))
})
