import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { addCard } from '../data/collection'
import type { LoadedPack, PackProduct } from '../data/packs'
import { eur, eurRound, priceText } from '../domain/money'
import { opener } from '../domain/simulator'
import { isShiny, rarityLabel } from '../domain/variants'
import { CardImage, useOpenCard } from '../ui/cards'
import { haptic } from '../ui/hooks'
import { spring, useToast } from '../ui/kit'

const HUES = [['#2f8f8a', '#123a52'], ['#a9552f', '#4a1d2f'], ['#5a6fb8', '#26224f'], ['#6d8a34', '#1e3f2c'], ['#a03b56', '#34163f'], ['#b08a2e', '#4d2c14']]

/** Apertura a mano: si strappa la busta, si girano le carte dalla meno alla più preziosa. */
export function PackOpener(p: { product: PackProduct; pack: LoadedPack; packs: number; cost: number; onClose: () => void }) {
  const toast = useToast()
  const show = useOpenCard()
  const calm = useReducedMotion()
  const open = useMemo(() => opener(p.pack.model), [p.pack])
  const [done, setDone] = useState(0)
  const [cards, setCards] = useState<number[] | null>(null)
  const [at, setAt] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [pulls, setPulls] = useState<number[]>([])
  const [end, setEnd] = useState(false)
  const [saved, setSaved] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const model = p.pack.model
  const value = (i: number) => model.cards[i].value
  const seen = [...pulls, ...(cards ? cards.slice(0, at + (flipped ? 1 : 0)) : [])]
  const total = seen.reduce((s, i) => s + value(i), 0)
  const hue = HUES[[...p.product.set].reduce((s, c) => s + c.charCodeAt(0), 0) % HUES.length]

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => void (document.body.style.overflow = '')
  }, [])

  const tear = () => {
    haptic(14)
    setCards(open().sort((a, b) => value(a) - value(b)))
    setAt(0)
    setFlipped(false)
  }
  const next = () => {
    if (!cards) return
    if (!flipped) {
      setFlipped(true)
      if (value(cards[at]) >= 1000) haptic(24)
      return
    }
    if (at < cards.length - 1) (setAt(at + 1), setFlipped(false))
    else finishPack()
  }
  const finishPack = () => {
    if (!cards) return
    // Va dritto alla carta migliore; se è già scoperta passa alla busta dopo.
    if (at < cards.length - 1) (setAt(cards.length - 1), setFlipped(true))
    else {
      setPulls((x) => [...x, ...cards])
      setCards(null)
      setDone(done + 1)
      if (done + 1 >= p.packs) setEnd(true)
    }
  }
  const all = () => {
    const rest = [...pulls, ...(cards ?? [])]
    for (let k = done + (cards ? 1 : 0); k < p.packs; k++) rest.push(...open())
    setPulls(rest)
    setCards(null)
    setDone(p.packs)
    setEnd(true)
  }
  const grouped = useMemo(() => {
    const m = new Map<number, number>()
    for (const i of pulls) m.set(i, (m.get(i) ?? 0) + 1)
    return [...m].sort((a, b) => model.cards[b[0]].value - model.cards[a[0]].value)
  }, [pulls, model])

  const save = async () => {
    const undo: (() => Promise<void>)[] = []
    for (const [i, qty] of grouped) {
      const { card, finish } = p.pack.cards.get(model.cards[i].ref)!
      undo.push(await addCard(card, { finish, qty }))
    }
    setSaved(true)
    toast(`${pulls.length} carte aggiunte alla collezione`, async () => {
      for (const u of undo) await u()
      setSaved(false)
    })
  }

  const current = cards ? p.pack.cards.get(model.cards[cards[at]].ref)! : null
  return createPortal(
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Apertura di ${p.product.name}`} className="opening felt" style={{ outline: 'none' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} onKeyDown={(e) => {
      if (e.key === 'Escape') p.onClose()
      if (e.key === ' ' || e.key === 'ArrowRight') (e.preventDefault(), cards ? next() : !end && tear())
    }}>
      <div className="top">
        <button className="icon-btn" aria-label="Chiudi" onClick={p.onClose}><X /></button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <div className="num" style={{ fontSize: '1.5rem', fontWeight: 720, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{eur(total)}</div>
          <div className="small muted">{p.cost ? `su ${eurRound(p.cost)} spesi` : 'trovati finora'}</div>
        </div>
        <span className="small num" style={{ width: '2.75rem', textAlign: 'right' }}>{Math.min(done + (cards ? 1 : 0), p.packs)}/{p.packs}</span>
      </div>

      {end ? (
        <div style={{ overflowY: 'auto', margin: '1rem -1rem 0', padding: '0.5rem 1rem 1rem' }}>
          <p style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.025em', textAlign: 'center', marginBottom: '1.25rem', textWrap: 'balance' }}>
            {p.cost ? (total >= p.cost ? `Sei sopra di ${eurRound(total - p.cost)}.` : `Mancano ${eurRound(p.cost - total)} per rientrare.`) : `Hai trovato ${eurRound(total)}.`}
          </p>
          <div className="pulls" style={{ maxWidth: '60rem', margin: '0 auto' }}>
            {grouped.slice(0, 60).map(([i, qty], k) => {
              const { card, finish } = p.pack.cards.get(model.cards[i].ref)!
              return (
                <motion.button key={i} className="stack" style={{ gap: '0.35rem' }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(k, 14) * 0.025 }} onClick={() => show(card, finish)}>
                  <CardImage card={card} />
                  <span className="small num" style={{ textAlign: 'center' }}><b>{priceText(model.cards[i].value)}</b>{qty > 1 && ` ×${qty}`}</span>
                </motion.button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="table-top">
          <AnimatePresence mode="popLayout" initial={false}>
            {!cards ? (
              <Pack key={`p${done}`} hue={hue} product={p.product} onTear={tear} calm={!!calm} />
            ) : (
              <motion.div key={`c${done}`} className="stage" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, y: -40 }} transition={spring}>
                {cards.length - at > 1 && <div className="card-img" style={{ position: 'absolute', inset: 0, translate: '0 0.7rem', scale: '0.96', background: '#0b2e23' }} />}
                <AnimatePresence initial={false}>
                  <motion.button key={at} aria-label={flipped && current ? `${current.card.name}, ${eur(value(cards[at]))}. Avanti` : 'Gira la carta'} style={{ position: 'absolute', inset: 0 }} initial={{ y: 10, scale: 0.97 }} animate={{ y: 0, scale: 1, x: 0, opacity: 1 }} exit={calm ? { opacity: 0 } : { x: '-125%', rotate: -14, opacity: 0 }} transition={{ type: 'spring', bounce: 0, duration: 0.42 }} onClick={next}>
                    <motion.div className="flip" initial={false} animate={{ rotateY: flipped ? 0 : 180 }} transition={calm ? { duration: 0 } : { type: 'spring', bounce: 0.12, duration: 0.55 }}>
                      <div>{current && flipped && <><CardImage card={current.card} large eager />{isShiny(current.finish) && value(cards[at]) >= 200 && <Shine />}</>}</div>
                      <div className="back" />
                    </motion.div>
                  </motion.button>
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <div className="stack" style={{ gap: '0.8rem' }}>
        {!end && (
          <div style={{ textAlign: 'center', minHeight: '3.1rem' }} aria-live="polite">
            {!cards ? <span className="muted">Trascina o tocca la busta per aprirla</span> : flipped && current ? (
              <motion.div key={at} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
                <b style={{ fontSize: '1.0625rem' }}>{current.card.name.split(' // ')[0]}</b>
                <div className="small muted num">{rarityLabel(current.card.rarity)}, {priceText(value(cards[at]))}</div>
              </motion.div>
            ) : <span className="muted">Carta {at + 1} di {cards.length}. Tocca per girarla</span>}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          {end ? (
            <>
              <button className="btn grow" style={{ maxWidth: '14rem' }} onClick={() => (setPulls([]), setDone(0), setEnd(false), setSaved(false))}>Riapri</button>
              <button className="btn primary grow" style={{ maxWidth: '18rem' }} disabled={saved} onClick={save}>{saved ? 'Aggiunte' : 'Le ho trovate davvero'}</button>
            </>
          ) : (
            <>
            {cards && <button className="btn" onClick={finishPack}>{at < cards.length - 1 ? 'Vai alla migliore' : 'Busta successiva'}</button>}
            <button className="btn" onClick={all}>{p.packs - done > 1 ? 'Apri tutte' : 'Mostra tutto'}</button>
            </>
          )}
        </div>
      </div>
    </motion.div>,
    document.body,
  )
}

const Shine = () => <motion.span className="sheen" initial={{ backgroundPositionX: '120%', opacity: 0.75 }} animate={{ backgroundPositionX: '-20%', opacity: 0.2 }} transition={{ duration: 1.1, ease: 'easeOut' }} />

function Pack({ hue, product, onTear, calm }: { hue: string[]; product: PackProduct; onTear: () => void; calm: boolean }) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-200, 200], [-9, 9])
  const [bad, setBad] = useState(false)
  const moved = useRef(false)
  return (
    <motion.button
      className="pack"
      aria-label="Apri la busta"
      style={{ '--p1': hue[0], '--p2': hue[1], x, rotate } as never as CSSProperties}
      initial={calm ? { opacity: 0 } : { y: 260, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={calm ? { opacity: 0 } : { scale: 1.12, opacity: 0, filter: 'blur(8px)' }}
      transition={{ type: 'spring', bounce: 0.1, duration: 0.5 }}
      whileTap={{ scale: 0.97 }}
      drag={calm ? false : 'x'}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      onDragStart={() => (moved.current = true)}
      onDragEnd={(_, i) => {
        if (Math.abs(i.offset.x + i.velocity.x * 0.2) > 110) onTear()
        else animate(x, 0, { type: 'spring', bounce: 0.2, duration: 0.4, velocity: i.velocity.x })
        setTimeout(() => (moved.current = false), 60)
      }}
      onClick={() => !moved.current && onTear()}
    >
      {product.icon && !bad && <img src={product.icon} alt="" onError={() => setBad(true)} style={product.game === 'mtg' ? { filter: 'invert(1)' } : { width: '9rem', maxHeight: '5rem' }} draggable={false} />}
      {(product.game === 'mtg' || bad) && <b>{product.name}</b>}
      <span className="small">{product.kind}</span>
    </motion.button>
  )
}
