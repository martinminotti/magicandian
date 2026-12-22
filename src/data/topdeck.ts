import { useSyncExternalStore } from 'react'
import { collector, FORMATS, tournamentQuery, type RawTournament, type TourneyData } from '../domain/tournaments'
import { db, HOUR } from './db'
import { loadDecks, loadMeta } from './files'

/** Chiave e ponte restano su questo dispositivo: non finiscono nei backup né nel repository. */
export interface TopdeckConfig {
  key: string
  relay: string
}
const STORE = 'mc:topdeck'
const CACHE = 'topdeck:decks'
const DIRECT = 'https://topdeck.gg/api/v2/tournaments'

let config: TopdeckConfig = (() => {
  try {
    return { key: '', relay: '', ...JSON.parse(localStorage.getItem(STORE) ?? '{}') }
  } catch {
    return { key: '', relay: '' }
  }
})()
const subs = new Set<() => void>()
export const useTopdeck = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => config)
export async function setTopdeck(next: TopdeckConfig) {
  config = next
  try {
    if (next.key || next.relay) localStorage.setItem(STORE, JSON.stringify(next))
    else localStorage.removeItem(STORE)
  } catch {
    /* navigazione privata: vale per questa sessione */
  }
  await db.cache.delete(CACHE).catch(() => {})
  subs.forEach((f) => f())
}

export class Blocked extends Error {}

/** "ponte.workers.dev" → "https://ponte.workers.dev/"; vuoto se non è un indirizzo https valido. */
export function relayUrl(text: string): string {
  try {
    const u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`)
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : ''
  } catch {
    return ''
  }
}

async function ask(c: TopdeckConfig, body: unknown): Promise<RawTournament[]> {
  let res: Response
  try {
    res = await fetch(c.relay || DIRECT, { method: 'POST', headers: { Authorization: c.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    if (!navigator.onLine) throw new Error('Sei senza connessione.')
    throw c.relay ? new Error('Il ponte non risponde: controlla che l’indirizzo sia giusto.') : new Blocked('TopDeck non accetta richieste dirette dal browser: serve il ponte.')
  }
  if (res.status === 401 || (res.status === 403 && !c.relay)) throw new Error('TopDeck non riconosce questa chiave.')
  if (res.status === 403) throw new Error('Richiesta rifiutata: controlla la chiave e che il ponte ammetta questo sito.')
  if (res.status === 429) throw new Error('Troppe richieste a TopDeck. Riprova tra un minuto.')
  if (!res.ok) throw new Error(`TopDeck non risponde (${res.status}).`)
  const data = await res.json().catch(() => null)
  if (!Array.isArray(data)) throw new Error('Risposta inattesa: l’indirizzo del ponte non sembra giusto.')
  return data as RawTournament[]
}

const now = () => Math.floor(Date.now() / 1000)
/** Prova reale con la richiesta più leggera possibile. */
export const checkTopdeck = (c: TopdeckConfig) => ask(c, { ...tournamentQuery(FORMATS[0], now() - 86400, now()), participantMin: 500 }).then(() => {})

/** Finestre in giorni: quattro richieste, sotto il limite di cinque al minuto. */
const WINDOWS = [
  { f: 0, from: 30, to: 15, min: 48 },
  { f: 0, from: 15, to: 0, min: 48 },
  { f: 1, from: 90, to: 45, min: 8 },
  { f: 1, from: 45, to: 0, min: 8 },
]

export interface Wins {
  source: 'nightly' | 'device' | 'none'
  data: TourneyData
}
let running: Promise<TourneyData> | undefined

/** Usa i sei mesi preparati ogni notte se ci sono; altrimenti scarica gli ultimi tornei con la chiave del dispositivo. */
export async function loadWins(onProgress?: (share: number) => void): Promise<Wins> {
  const [nightly, meta] = await Promise.all([loadDecks(), loadMeta()])
  if (meta.winningDecks) return { source: 'nightly', data: nightly }
  const hit = await db.cache.get(CACHE).catch(() => undefined)
  if (hit && Date.now() - hit.at < 24 * HOUR) return { source: 'device', data: hit.data as TourneyData }
  if (!config.key) return { source: 'none', data: nightly }
  const used = config
  running ??= (async () => {
    const out = collector(meta.gameChangers)
    const t = now()
    for (const [i, w] of WINDOWS.entries()) {
      onProgress?.(i / WINDOWS.length)
      out.add(await ask(used, { ...tournamentQuery(FORMATS[w.f], t - w.from * 86400, t - w.to * 86400), participantMin: w.min }), FORMATS[w.f].competitive)
    }
    const data = out.done()
    if (used === config) await db.cache.put({ key: CACHE, at: Date.now(), data }).catch(() => {})
    return data
  })().finally(() => (running = undefined))
  try {
    return { source: 'device', data: await running }
  } catch (e) {
    if (hit) return { source: 'device', data: hit.data as TourneyData }
    throw e
  }
}
