import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { ArrowDown, ArrowUp, Check, Minus, Plus, Search, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fold } from '../domain/filters'
import { change, parseEur, pct } from '../domain/money'
import type { Price } from '../domain/types'
import { useMedia } from './hooks'

export const spring = { type: 'spring', bounce: 0, duration: 0.36 } as const

export function Segmented<T extends string | number>(p: { value: T; onChange: (v: T) => void; options: { id: T; label: string; disabled?: boolean }[]; label: string }) {
  const id = useId()
  return (
    <div className="seg" role="group" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.id} type="button" disabled={o.disabled} aria-pressed={o.id === p.value} onClick={() => p.onChange(o.id)}>
          {o.id === p.value && <motion.i layoutId={id} className="thumb" transition={spring} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Chip(p: { on?: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" className="chip" aria-pressed={p.on ?? false} aria-label={p.label} onClick={p.onClick}>
      {p.children}
    </button>
  )
}

export function SearchField(p: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; onSubmit?: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        ref.current?.blur()
        p.onSubmit?.()
      }}
    >
      <Search aria-hidden />
      <input ref={ref} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={p.autoFocus} aria-label={p.placeholder} placeholder={p.placeholder} value={p.value} onChange={(e) => p.onChange(e.target.value)} />
      {p.value && (
        <button
          type="button"
          className="clear"
          aria-label="Cancella la ricerca"
          onClick={() => {
            p.onChange('')
            ref.current?.focus()
          }}
        >
          <X />
        </button>
      )}
    </form>
  )
}

export function Stepper(p: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <span className="stepper" role="group" aria-label={p.label}>
      <button type="button" aria-label="Diminuisci" disabled={p.value <= (p.min ?? 0)} onClick={() => p.onChange(p.value - 1)}>
        <Minus />
      </button>
      <b className="num">{p.value}</b>
      <button type="button" aria-label="Aumenta" disabled={p.value >= (p.max ?? 999)} onClick={() => p.onChange(p.value + 1)}>
        <Plus />
      </button>
    </span>
  )
}

export function Toggle(p: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={p.on} className="toggle" onClick={() => p.onChange(!p.on)}>
      <span className="grow">
        <span style={{ fontWeight: 540 }}>{p.label}</span>
        {p.hint && <span className="small muted" style={{ display: 'block' }}>{p.hint}</span>}
      </span>
      <span className="track">
        <i />
      </span>
    </button>
  )
}

/** Campo importo: si scrive libero, si salva in centesimi all'uscita. */
export function MoneyField(p: { label: string; value: number; onChange: (cents: number) => void; placeholder?: string }) {
  const show = (v: number) => (v ? (v / 100).toFixed(2).replace('.', ',').replace(',00', '') : '')
  const [text, set] = useState(show(p.value))
  const focus = useRef(false)
  useEffect(() => {
    if (!focus.current) set(show(p.value))
  }, [p.value])
  return (
    <label className="field">
      {p.label}
      <input
        inputMode="decimal"
        placeholder={p.placeholder ?? '€'}
        value={text}
        onFocus={() => (focus.current = true)}
        onChange={(e) => {
          set(e.target.value)
          p.onChange(parseEur(e.target.value))
        }}
        onBlur={() => {
          focus.current = false
          set(show(parseEur(text)))
        }}
      />
    </label>
  )
}

export function Delta({ price, ratio, over = 'd30' }: { price?: Price; ratio?: number | null; over?: 'd1' | 'd7' | 'd30' }) {
  const r = price ? change(price, over) : (ratio ?? null)
  if (r === null || !Number.isFinite(r)) return null
  const dir = Math.abs(r) < 0.005 ? 'flat' : r > 0 ? 'up' : 'down'
  return (
    <span className={`delta ${dir}`}>
      {dir === 'up' && <ArrowUp size={13} strokeWidth={2.75} aria-hidden />}
      {dir === 'down' && <ArrowDown size={13} strokeWidth={2.75} aria-hidden />}
      {pct(r)}
    </span>
  )
}

export function Empty(p: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{p.title}</h3>
      {p.children && <p>{p.children}</p>}
      {p.action}
    </div>
  )
}
export const Failed = ({ error, retry }: { error: string; retry: () => void }) => (
  <Empty title="Non sono riuscito a caricare" action={<button className="btn" onClick={retry}>Riprova</button>}>
    {error}
  </Empty>
)

export function Ring({ share, children }: { share: number; children: ReactNode }) {
  const c = 2 * Math.PI * 44
  return (
    <div className="ring">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="44" fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="8" />
        {share > 0 && (
          <motion.circle cx="50" cy="50" r="44" fill="none" stroke="#9fe6c9" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - share) }} transition={{ type: 'spring', bounce: 0, duration: 0.9 }} />
        )}
      </svg>
      <div>{children}</div>
    </div>
  )
}

/* ——— Fogli ——— */

const project = (v: number) => (v / 1000) * (0.998 / (1 - 0.998))

export function Sheet(p: { open: boolean; onClose: () => void; title: string; children: ReactNode; foot?: ReactNode; wide?: boolean; lead?: ReactNode }) {
  return createPortal(<AnimatePresence>{p.open && <SheetBody key="sheet" {...p} />}</AnimatePresence>, document.body)
}

let locks = 0
function SheetBody(p: Parameters<typeof Sheet>[0]) {
  const desktop = useMedia('(min-width: 60rem)')
  const calm = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const y = useMotionValue(0)
  const scrim = useTransform(y, [0, 600], [1, 0])
  const drag = useDragControls()
  const close = useRef(p.onClose)
  close.current = p.onClose

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (locks++ === 0) document.body.style.overflow = 'hidden'
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    const el = ref.current
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const all = document.querySelectorAll('.sheet')
        if (all[all.length - 1] === el) close.current()
      }
      if (e.key === 'Tab' && el) {
        const all = document.querySelectorAll('.sheet')
        if (all[all.length - 1] !== el) return
        const f = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href]')].filter((x) => x.offsetParent)
        if (!f.length) return
        const edge = e.shiftKey ? f[0] : f[f.length - 1]
        if (document.activeElement === edge || document.activeElement === el) {
          e.preventDefault()
          ;(e.shiftKey ? f[f.length - 1] : f[0]).focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      if (--locks === 0) document.body.style.overflow = ''
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  const hidden = calm ? { opacity: 0 } : desktop ? { opacity: 0, scale: 0.96 } : { y: '100%' }
  const shown = calm ? { opacity: 1 } : desktop ? { opacity: 1, scale: 1 } : { y: 0 }
  return (
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} style={desktop ? undefined : { opacity: scrim }} onClick={p.onClose} />
      <div className="sheet-pos">
        <motion.div
          ref={ref}
          className={`sheet ${p.wide ? 'wide' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={p.title}
          tabIndex={-1}
          style={{ y, outline: 'none' }}
          initial={hidden}
          animate={shown}
          exit={hidden}
          transition={{ type: 'spring', bounce: 0, duration: 0.42 }}
          drag={desktop || calm ? false : 'y'}
          dragListener={false}
          dragControls={drag}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.06, bottom: 1 }}
          onDragEnd={(_, i) => {
            const h = ref.current?.offsetHeight ?? 600
            if (i.offset.y + project(i.velocity.y) > h / 2) p.onClose()
            else animate(y, 0, { type: 'spring', bounce: 0.1, duration: 0.4, velocity: i.velocity.y })
          }}
        >
          <div className="grab" onPointerDown={(e) => !(e.target as HTMLElement).closest('button') && drag.start(e)}>
            {p.lead}
            <h2>{p.title}</h2>
            <button className="icon-btn" aria-label="Chiudi" onClick={p.onClose}>
              <X />
            </button>
          </div>
          <div className="body">{p.children}</div>
          {p.foot && <div className="foot">{p.foot}</div>}
        </motion.div>
      </div>
    </>
  )
}

/* ——— Avvisi con annulla ——— */

interface ToastData {
  id: number
  text: string
  undo?: () => void
}
const ToastCtx = createContext<(text: string, undo?: () => void) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, set] = useState<ToastData | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    set({ id: Date.now(), text, undo })
    timer.current = setTimeout(() => set(null), undo ? 5000 : 2800)
  }, [])
  return (
    <ToastCtx value={show}>
      {children}
      <div role="status" aria-live="polite">
        <AnimatePresence mode="popLayout">
          {t && (
            <motion.div key={t.id} className="toast" style={{ x: '-50%' }} initial={{ opacity: 0, y: -24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16, scale: 0.97 }} transition={spring}>
              <span>{t.text}</span>
              {t.undo && (
                <button
                  onClick={() => {
                    t.undo?.()
                    set(null)
                  }}
                >
                  Annulla
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastCtx>
  )
}

/* ——— Scelta da un elenco lungo ——— */

export interface Option {
  id: string
  label: string
  hint?: string
  icon?: ReactNode
  group?: string
}
export function Picker(p: { open: boolean; onClose: () => void; title: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; single?: boolean; placeholder?: string }) {
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(80)
  useEffect(() => {
    if (p.open) {
      setQ('')
      setLimit(80)
    }
  }, [p.open])
  const list = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    const hits = p.options.filter((o) => {
      const h = fold(`${o.label} ${o.hint ?? ''} ${o.group ?? ''}`)
      return words.every((w) => h.includes(w))
    })
    return q || p.single ? hits : [...hits.filter((o) => p.value.includes(o.id)), ...hits.filter((o) => !p.value.includes(o.id))]
    // L'ordine si decide all'apertura: spuntare una voce non deve spostarla sotto il dito.
    // eslint-disable-next-line
  }, [q, p.options, p.open])
  let group: string | undefined
  return (
    <Sheet open={p.open} onClose={p.onClose} title={p.title} foot={p.single ? undefined : (
      <>
        {p.value.length > 0 && <button className="btn" onClick={() => p.onChange([])}>Azzera</button>}
        <button className="btn primary" onClick={p.onClose}>Fatto</button>
      </>
    )}>
      <div className="stack">
        {p.options.length > 9 && <SearchField value={q} onChange={(v) => (setQ(v), setLimit(80))} placeholder={p.placeholder ?? 'Cerca'} />}
        {list.length === 0 && <Empty title="Nessun risultato">Prova con un'altra parola.</Empty>}
        <div className="list" hidden={!list.length}>
          {list.slice(0, limit).map((o) => {
            const on = p.value.includes(o.id)
            const head = o.group && o.group !== group && !q ? (group = o.group) : null
            return (
              <div key={o.id}>
                {head && <div className="small muted" style={{ padding: '0.9rem 1rem 0.3rem', fontWeight: 600 }}>{head}</div>}
                <button
                  type="button"
                  className="item"
                  aria-pressed={on}
                  onClick={() => {
                    if (p.single) {
                      p.onChange([o.id])
                      p.onClose()
                    } else p.onChange(on ? p.value.filter((x) => x !== o.id) : [...p.value, o.id])
                  }}
                >
                  {o.icon}
                  <span className="grow">
                    <span className="t">{o.label}</span>
                    {o.hint && <span className="small muted" style={{ display: 'block' }}>{o.hint}</span>}
                  </span>
                  {on && <Check size={20} color="var(--accent)" strokeWidth={2.5} aria-hidden />}
                </button>
              </div>
            )
          })}
        </div>
        {list.length > limit && <button className="btn full" onClick={() => setLimit(limit + 200)}>Mostra altri {list.length - limit}</button>}
      </div>
    </Sheet>
  )
}

/** Mostra gli elementi a blocchi mentre si scorre: 20.000 carte senza rallentare. */
export function useIncremental(total: number, reset: unknown, step = 48) {
  const [n, set] = useState(step)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => set(step), [reset, step])
  useEffect(() => {
    if (!ref.current || n >= total) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && set((x) => x + step), { rootMargin: '900px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [n, total, step])
  return { n, sentinel: n < total ? <div ref={ref} style={{ height: 1 }} /> : null }
}
