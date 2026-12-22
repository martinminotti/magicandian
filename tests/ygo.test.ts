import { describe, expect, it } from 'vitest'
// @ts-expect-error moduli della pipeline senza tipi
import { buildYgo, matchExpansions, matchPrint, norm } from '../scripts/data/ygo.mjs'
// @ts-expect-error moduli della pipeline senza tipi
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
