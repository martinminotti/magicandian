import { DEFAULT_COEF, type Coefficients, type Valuation } from '../domain/value'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export interface Async<T> {
  data?: T
  error?: string
  loading: boolean
  retry: () => void
}
/** Carica dati asincroni ignorando le risposte arrivate fuori tempo; i dati vecchi restano visibili nel frattempo. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], keep = false): Async<T> {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true })
  const [n, bump] = useState(0)
  useEffect(() => {
    let live = true
    set((s) => ({ data: keep ? s.data : undefined, loading: true }))
    load().then(
      (data) => live && set({ data, loading: false }),
      (e) => live && set({ error: navigator.onLine ? (e instanceof TypeError ? 'Il servizio non risponde. Riprova tra poco.' : e.message) : 'Sei senza connessione.', loading: false }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line
  }, [...deps, n])
  return { ...state, retry: useCallback(() => bump((x) => x + 1), []) }
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, set] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => set(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export interface Settings {
  theme: 'auto' | 'light' | 'dark'
  lang: string
  floor: number
  fee: number
  refreshed: number
  coef: Coefficients
  setValue: Record<string, Valuation> // set ufficiali, che non hanno una raccolta salvata
}
const KEY = 'mc:settings'
const defaults: Settings = { theme: 'auto', lang: 'it', floor: 100, fee: 5, refreshed: 0, coef: DEFAULT_COEF, setValue: {} }
let settings: Settings = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return defaults
  }
})()
const subs = new Set<() => void>()
export const getSettings = () => settings
export function setSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* navigazione privata: vale per questa sessione */
  }
  const root = document.documentElement
  if (settings.theme === 'auto') delete root.dataset.theme
  else root.dataset.theme = settings.theme
  subs.forEach((f) => f())
}
export const useSettings = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => settings,
  )

/** Stato che sopravvive al cambio di schermata, per ritrovare filtri e ricerche dove li si è lasciati. */
const session = new Map<string, unknown>()
export function useSession<T>(key: string, initial: T) {
  const [v, set] = useState<T>(() => (session.has(key) ? (session.get(key) as T) : initial))
  const ref = useRef(v)
  const update = useCallback(
    (next: T | ((p: T) => T)) => {
      ref.current = typeof next === 'function' ? (next as (p: T) => T)(ref.current) : next
      session.set(key, ref.current)
      set(ref.current)
    },
    [key],
  )
  return [v, update] as const
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, set] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => set(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export const haptic = (ms = 8) => {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* non supportata */
  }
}
export const useMedia = (q: string) =>
  useSyncExternalStore(
    (f) => {
      const m = matchMedia(q)
      m.addEventListener('change', f)
      return () => m.removeEventListener('change', f)
    },
    () => matchMedia(q).matches,
  )
