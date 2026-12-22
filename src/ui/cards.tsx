import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, BellRing, ExternalLink, Plus, Swords, Trash2 } from 'lucide-react'
import { createContext, memo, useContext, useEffect, useMemo, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { addCard, bestPrice, cardWatchId, setQty, toggleWatchCard, valueOf } from '../data/collection'
import { db } from '../data/db'
import { typeInfo } from '../data/pokemon'
import { ATTRIBUTES } from '../data/yugioh'
import { eur, priceText } from '../domain/money'
import { CONDITIONS, LANGUAGE_LABEL, LANGUAGES, type Card, type Condition, type Entry } from '../domain/types'
import { isShiny, rarityLabel } from '../domain/variants'
import { getSettings, haptic } from './hooks'
import { Delta, MoneyField, Sheet, Stepper, useToast } from './kit'

const MTG_TINT: Record<string, string> = { W: '#c9b98b', U: '#3f7fb5', B: '#54505a', R: '#c25136', G: '#3f8455' }
const tint = (c: Card) => (c.game === 'ygo' ? (/Magia/.test(c.kind) ? '#1d8a7a' : /Trappola/.test(c.kind) ? '#a83a72' : ATTRIBUTES.find((a) => a.id === c.colors[0])?.color) : c.game === 'pkm' ? typeInfo(c.types[0])?.color : c.colors.length === 1 ? MTG_TINT[c.colors[0]] : c.colors.length > 1 ? '#a88b3f' : undefined) ?? '#6d7a74'

/** Immagine con riserve: se nessuna fonte risponde resta una carta leggibile, mai un riquadro vuoto. */
export const CardImage = memo(function CardImage({ card, large, eager }: { card: Card; large?: boolean; eager?: boolean }) {
  const list = large ? [...card.large, ...card.images] : card.images
  const [{ id, i, ok }, set] = useState({ id: card.id, i: 0, ok: false })
  // Si riparte durante il render, non dopo: un'immagine già in cache è pronta prima degli effetti.
  if (id !== card.id) set({ id: card.id, i: 0, ok: false })
  return (
    <span className="card-img">
      {!ok && (
        <span className="card-face" style={{ '--tint': tint(card) } as CSSProperties}>
          <b>{card.name.split(' // ')[0]}</b>
          {card.setName && (
            <small>
              {card.game === 'ygo' ? card.kind : card.setName}
              <br />
              {card.game === 'ygo' ? card.stats : `${card.num} · ${rarityLabel(card.rarity)}`}
            </small>
          )}
        </span>
      )}
      {list[i] && <img key={list[i]} src={list[i]} className={ok ? 'in' : ''} alt={card.name} loading={eager ? 'eager' : 'lazy'} decoding="async" onLoad={() => set({ id, i, ok: true })} onError={() => set({ id, i: i + 1, ok: false })} />}
    </span>
  )
})

/** Carta grande che segue il dito; le versioni lucide riflettono la luce. */
export function TiltCard({ card, shiny }: { card: Card; shiny?: boolean }) {
  const calm = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const cfg = { stiffness: 220, damping: 26 }
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [14, -14]), cfg)
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-16, 16]), cfg)
  const sx = useTransform(ry, [-16, 16], ['0%', '100%'])
  const move = (e: PointerEvent) => {
    if (calm) return
    const r = e.currentTarget.getBoundingClientRect()
    x.set(Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5)))
    y.set(Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5)))
  }
  const rest = () => (x.set(0), y.set(0))
  return (
    <div className="tilt" onPointerMove={move} onPointerLeave={rest} onPointerUp={rest} onPointerCancel={rest}>
      <motion.div className="inner" style={{ rotateX: rx, rotateY: ry }}>
        <CardImage card={card} large eager />
        {shiny && <motion.span className="sheen" style={{ '--sx': sx } as never} />}
      </motion.div>
    </div>
  )
}

/* ——— Apertura del dettaglio da qualunque punto dell'app ——— */

const Ctx = createContext<(card: Card, finish?: string) => void>(() => {})
export const useOpenCard = () => useContext(Ctx)
export function CardSheetProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState<{ card: Card; finish?: string } | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const close = () => setOpen(false)
    addEventListener('hashchange', close)
    return () => removeEventListener('hashchange', close)
  }, [])
  const show = useMemo(() => (card: Card, finish?: string) => (set({ card, finish }), setOpen(true)), [])
  return (
    <Ctx value={show}>
      {children}
      <CardSheet state={state} open={open && !!state} onClose={() => setOpen(false)} />
    </Ctx>
  )
}

export const useOwned = () =>
  useLiveQuery(async () => {
    const m = new Map<string, number>()
    await db.entries.each((e) => void m.set(e.card, (m.get(e.card) ?? 0) + e.qty))
    return m
  }, [])

function CardSheet({ state, open, onClose }: { state: { card: Card; finish?: string } | null; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={state?.card.name.split(' // ')[0] ?? ''}>
      {state && <Detail key={state.card.id} card={state.card} initial={state.finish} close={onClose} />}
    </Sheet>
  )
}

function Detail({ card, initial, close }: { card: Card; initial?: string; close: () => void }) {
  const toast = useToast()
  const [, go] = useLocation()
  const [finish, setFinish] = useState(initial ?? card.variants[0].code)
  const [more, setMore] = useState(false)
  const [form, setForm] = useState({ qty: 1, lang: card.lang === 'ja' ? 'ja' : getSettings().lang, cond: 'NM' as Condition, paid: 0, grade: '', note: '' })
  const mine = useLiveQuery(() => db.entries.where('card').equals(card.id).toArray(), [card.id]) ?? []
  const watched = useLiveQuery(() => db.watch.get(cardWatchId(card, finish)), [card.id, finish])
  const v = card.variants.find((x) => x.code === finish) ?? card.variants[0]
  const patch = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))
  const add = async () => {
    const undo = await addCard(card, { finish: v.code, ...form })
    haptic()
    toast(form.qty > 1 ? `${form.qty} copie aggiunte` : 'Aggiunta alla collezione', undo)
    patch({ qty: 1 })
  }
  const commander = card.game === 'mtg' && /legendary/i.test(card.kind) && /creature|vehicle|planeswalker|spacecraft/i.test(card.kind)

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <TiltCard card={card} shiny={isShiny(v.code)} />
      <div style={{ textAlign: 'center' }}>
        <div className="muted small">
          {[card.setName, card.num, card.game === 'ygo' ? '' : rarityLabel(card.rarity)].filter(Boolean).join(' · ')}
        </div>
        <div style={{ fontSize: '2.25rem', fontWeight: 720, letterSpacing: '-0.035em', lineHeight: 1.15 }} className="num">
          {card.approx && v.price.now > 0 ? '≈ ' : ''}
          {priceText(v.price.now)}
        </div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Delta price={v.price} />
          {v.price.d30 > 0 && <span className="small muted">rispetto alla media di 30 giorni</span>}
        </div>
      </div>

      {card.variants.length > 1 && (
        <div className="chips wrap" style={{ justifyContent: 'center' }}>
          {card.variants.map((x) => (
            <button key={x.code} type="button" className="chip" aria-pressed={x.code === v.code} onClick={() => setFinish(x.code)}>
              {x.label}
              <span className="num" style={{ opacity: 0.75 }}>{priceText(x.price.now)}</span>
            </button>
          ))}
        </div>
      )}

      {(v.price.low > 0 || v.price.d7 > 0) && (
        <dl className="panel facts" style={{ margin: 0, gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {([['Minimo', v.price.low], ['Media 7 gg', v.price.d7], ['Media 30 gg', v.price.d30]] as const).map(([k, p]) => (
            <div className="fact" key={k}>
              <dt>{k}</dt>
              <dd className="v" style={{ margin: 0, fontSize: '1.0625rem' }}>{priceText(p)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!v.price.now && <p className="note">Cardmarket non ha un prezzo per questa versione: puoi comunque segnarla nella collezione.</p>}
      {v.guess && v.price.now > 0 && <p className="note">Cardmarket elenca più versioni di questa carta senza dire la rarità: ho dato il prezzo più basso alla più comune. Controlla sulla scheda.</p>}
      {card.approx && v.price.now > 0 && <p className="note">Prezzo europeo non disponibile: è una stima dal mercato americano.</p>}

      <div className="panel stack">
        <div className="row">
          <Stepper label="Copie da aggiungere" value={form.qty} min={1} onChange={(qty) => patch({ qty })} />
          <button className="btn primary grow" onClick={add}>
            <Plus /> Ce l'ho
          </button>
          <button
            className={`icon-btn ${watched ? 'on' : ''}`}
            aria-pressed={!!watched}
            aria-label={watched ? 'Non seguire più il prezzo' : 'Segui il prezzo'}
            onClick={async () => {
              await toggleWatchCard(card, v.code)
              toast(watched ? 'Prezzo non più seguito' : 'Seguo il prezzo: lo trovi in Prezzi')
            }}
          >
            {watched ? <BellRing /> : <Bell />}
          </button>
        </div>
        {!more ? (
          <button className="btn" onClick={() => setMore(true)}>Lingua, condizione, prezzo pagato</button>
        ) : (
          <>
            <div className="two">
              <label className="field">
                Lingua
                <select value={form.lang} onChange={(e) => patch({ lang: e.target.value })}>
                  {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
                </select>
              </label>
              <label className="field">
                Condizione
                <select value={form.cond} onChange={(e) => patch({ cond: e.target.value as Condition })}>
                  {CONDITIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <MoneyField label="Pagata (a copia)" value={form.paid} onChange={(paid) => patch({ paid })} />
              <label className="field">
                Gradazione
                <input placeholder="es. PSA 10" value={form.grade} onChange={(e) => patch({ grade: e.target.value })} />
              </label>
            </div>
            <label className="field">
              Nota
              <input placeholder="Scambio, regalo, raccoglitore…" value={form.note} onChange={(e) => patch({ note: e.target.value })} />
            </label>
          </>
        )}
        {watched && (
          <MoneyField label="Avvisami in app quando scende sotto" value={watched.target} onChange={(target) => db.watch.update(watched.id, { target })} />
        )}
      </div>

      {mine.length > 0 && (
        <div>
          <h3 style={{ fontSize: '1.0625rem', fontWeight: 660, marginBottom: '0.5rem' }}>Nella tua collezione</h3>
          <div className="list">
            {mine.map((e) => <Copy key={e.id} e={e} />)}
          </div>
        </div>
      )}

      <div className="list">
        {commander && (
          <button className="item" onClick={() => (close(), go(`/competitivo/commander/${encodeURIComponent(card.name)}`))}>
            <Swords size={20} />
            <span className="grow t">Usala come Commander</span>
          </button>
        )}
        {card.game === 'ygo' && (
          <button className="item" onClick={() => (close(), go(`/carta/${card.kid}`))}>
            <Swords size={20} />
            <span className="grow t">Stampe e formati</span>
          </button>
        )}
        <a className="item" href={card.url} target="_blank" rel="noreferrer">
          <ExternalLink size={20} />
          <span className="grow t">Vedi le offerte su Cardmarket</span>
        </a>
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>
        {card.artist && <>Illustrazione di {card.artist}. </>}
        {[card.kind, card.stats, card.archetype].filter(Boolean).join(' · ')}
      </p>
    </div>
  )
}

function Copy({ e }: { e: Entry }) {
  const toast = useToast()
  const v = e.snap.variants.find((x) => x.code === e.finish)
  const gain = e.paid && valueOf(e) ? valueOf(e) / e.paid - 1 : null
  const change = async (qty: number) => {
    await setQty(e.id, qty)
    if (!qty) toast('Rimossa dalla collezione', () => void db.entries.put(e))
  }
  return (
    <div className="item">
      <span className="grow">
        <span className="t">{v?.label ?? e.finish}</span>
        <span className="small muted" style={{ display: 'block' }}>
          {[LANGUAGE_LABEL[e.lang] ?? e.lang, e.grade || CONDITIONS.find((c) => c.id === e.cond)?.label, e.paid ? `pagata ${eur(e.paid)}` : '', e.note].filter(Boolean).join(' · ')}
        </span>
        <Delta ratio={gain} />
      </span>
      {e.qty === 1 ? (
        <button className="icon-btn" aria-label="Rimuovi" onClick={() => change(0)}><Trash2 /></button>
      ) : null}
      <Stepper label="Copie" value={e.qty} min={1} onChange={change} />
    </div>
  )
}

export function CardTile(p: { card: Card; owned?: number; ghost?: boolean; finish?: string; label?: string; price?: number; badge?: ReactNode; quick?: boolean; sub?: ReactNode }) {
  const open = useOpenCard()
  const toast = useToast()
  const c = p.card
  const v = p.finish ? c.variants.find((x) => x.code === p.finish) : undefined
  const price = p.price ?? v?.price.now ?? bestPrice(c)
  return (
    <div className={`tile ${p.ghost ? 'ghost' : ''}`}>
      <div className="pic">
        <button type="button" className="hit" style={{ width: '100%' }} aria-label={`${c.name}, ${c.setName} ${c.num}`} onClick={() => open(c, p.finish)}>
          <CardImage card={c} />
        </button>
        {p.badge && <span className="badge">{p.badge}</span>}
        {p.quick !== false && (
          <button
            type="button"
            className={`own ${p.owned ? 'has' : ''}`}
            aria-label={p.owned ? `Ne hai ${p.owned}. Aggiungi un'altra copia di ${c.name}` : `Segna ${c.name} come posseduta`}
            onClick={async () => {
              haptic()
              toast(`${c.name.split(' // ')[0]} aggiunta`, await addCard(c, { finish: p.finish }))
            }}
          >
            {p.owned ? p.owned : <Plus strokeWidth={2.75} />}
          </button>
        )}
      </div>
      <div>
        <div className="name ellipsis">{c.name.split(' // ')[0]}</div>
        <div className="meta">
          <span className="ellipsis">{p.sub ?? p.label ?? `${c.setName} ${c.num}`}</span>
          <span className="price">{priceText(price)}</span>
        </div>
      </div>
    </div>
  )
}

export const TileSkeletons = ({ n = 12 }: { n?: number }) => (
  <div className="grid" aria-hidden>
    {Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '63 / 88' }} />)}
  </div>
)
