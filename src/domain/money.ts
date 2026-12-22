import type { Price } from './types'

const full = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
const round = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' })
const percent = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })

export const eur = (cents: number) => full.format(cents / 100)
export const eurRound = (cents: number) => (Math.abs(cents) >= 10_000 ? round : full).format(cents / 100)
export const priceText = (cents: number) => (cents > 0 ? eur(cents) : '–')
export const pct = (ratio: number) => percent.format(ratio)
export const int = (n: number) => n.toLocaleString('it-IT', { useGrouping: 'always' })

/** Legge "12,50", "12.50", "1.234,5", "€ 3" in centesimi. */
export function parseEur(text: string): number {
  let t = text.replace(/[^\d.,]/g, '')
  if (!t) return 0
  const last = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'))
  if (last >= 0) {
    const decimals = t.length - last - 1
    // Un solo separatore seguito da tre cifre è un migliaio: "1.234"
    if (decimals === 3 && t.indexOf(t[last]) === last && t[last] === '.') t = t.replace('.', '')
    else t = `${t.slice(0, last).replace(/[.,]/g, '')}.${t.slice(last + 1)}`
  }
  return Math.round(Number(t) * 100) || 0
}

/** Variazione sui 30 giorni; null se manca un termine di paragone. */
export function change(p: Price, over: 'd1' | 'd7' | 'd30' = 'd30'): number | null {
  return p.now > 0 && p[over] > 0 ? p.now / p[over] - 1 : null
}

/** "1 ogni N": la forma più leggibile per una probabilità piccola. */
export function odds(perUnit: number): string {
  if (perUnit <= 0) return 'mai'
  if (perUnit > 0.6 && perUnit < 0.98) return `${Math.round(perUnit * 100)}% delle`
  if (perUnit >= 0.98) return `${perUnit.toLocaleString('it-IT', { maximumFractionDigits: perUnit < 10 ? 1 : 0 })} per`
  return `1 ogni ${int(Math.round(1 / perUnit))}`
}
