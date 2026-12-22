import type { Condition, Entry } from './types'

/** Percentuali sul prezzo di riferimento di Cardmarket, che mescola lingue e condizioni (in pratica: Near Mint). */
export interface Coefficients {
  cond: Record<Condition, number>
  lang: Record<string, number>
}
export const DEFAULT_COEF: Coefficients = { cond: { M: 100, NM: 100, EX: 85, GD: 70, LP: 55, PL: 40, PO: 25 }, lang: {} }

/** Condizione e lingua con cui si valuta una raccolta o un mazzo. */
export interface Valuation {
  cond: Condition
  lang: string
  all: boolean // vale anche per le copie già possedute; altrimenti contano com'è segnata ciascuna
}

export const langFactor = (c: Coefficients, lang: string) => c.lang[lang] ?? 100

/** Le stampe giapponesi hanno già un listino loro: la lingua non si applica una seconda volta. */
export function adjust(price: number, how: { cond: Condition; lang: string }, c: Coefficients, printLang = 'en'): number {
  const lang = printLang === 'ja' ? 100 : langFactor(c, how.lang)
  return Math.round((price * (c.cond[how.cond] ?? 100) * lang) / 10_000)
}

/** Una copia gradata vale per il suo voto, non per la condizione: si applica solo la lingua. */
export const adjustEntry = (price: number, e: Pick<Entry, 'cond' | 'lang' | 'grade' | 'snap'>, c: Coefficients) => adjust(price, { cond: e.grade ? 'NM' : e.cond, lang: e.lang }, c, e.snap.lang)
