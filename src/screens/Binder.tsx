import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Copy, CopyPlus, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { binderCards } from '../data/binders'
import { appraiser } from '../data/collection'
import { db } from '../data/db'
import { loadPokemon } from '../data/pokemon'
import { loadMtgSets, search } from '../data/scryfall'
import { loadYgo } from '../data/yugioh'
import { countsAnyPrint, matchesText, progress } from '../domain/filters'
import { eur, eurRound, int } from '../domain/money'
import { EMPTY_MTG, EMPTY_PKM, EMPTY_YGO, type Binder, type Card, type Game } from '../domain/types'
import { CardImage, CardTile, TileSkeletons } from '../ui/cards'
import type { Valuation } from '../domain/value'
import { setSettings, useAsync, useDebounced, useSession, useSettings } from '../ui/hooks'
import { Chip, Empty, Failed, Ring, SearchField, Segmented, Sheet, useIncremental, useToast } from '../ui/kit'
import { ValuationButton, ValuationSheet } from '../ui/valuation'
import { AddAll } from './AddAll'
import { BinderEditor } from './BinderEditor'

type Sort = 'set' | 'cheap' | 'dear' | 'name'

export function BinderScreen({ id, game, set }: { id?: string; game?: Game; set?: string }) {
  const [, go] = useLocation()
  const saved = useLiveQuery(async () => (id ? ((await db.binders.get(id)) ?? null) : undefined), [id])
  const official = useAsync(async (): Promise<Binder | null> => {
    if (!game || !set) return null
    const base = { id: '', game, include: [], exclude: [], added: 0, cover: '' }
    if (game === 'mtg') return { ...base, goal: 'card', name: (await loadMtgSets()).find((s) => s.code === set)?.name ?? set, mtg: { ...EMPTY_MTG, sets: [set] } }
    if (game === 'ygo') return { ...base, goal: 'card', name: (await loadYgo()).bySet.get(set)?.name ?? set, ygo: { ...EMPTY_YGO, sets: [set], prints: true } }
    const en = (await loadPokemon()).bySet.get(set)
    const s = en ?? (await loadPokemon(true)).bySet.get(set)
    return { ...base, goal: 'card', name: s?.name ?? set, pkm: { ...EMPTY_PKM, sets: [set], japanese: !en } }
  }, [game, set])
  if (id && saved === null) return <Empty title="Questa raccolta non c'è più" action={<button className="btn" onClick={() => go('/raccolte')}>Torna alle raccolte</button>} />
  if (official.error) return <Failed error={official.error} retry={official.retry} />
  const b = id ? saved : official.data
  return b ? <Inside b={b} official={!id} setKey={`${game}:${set}`} /> : null
}

function Inside({ b, official, setKey }: { b: Binder; official: boolean; setKey: string }) {
  const [, go] = useLocation()
  const toast = useToast()
  const [load, setLoad] = useState<[number, number] | null>(null)
  const cards = useAsync(() => binderCards(b, (n, t) => setLoad([n, t])), [JSON.stringify(b.pkm ?? b.mtg ?? b.ygo), b.include.join(), b.exclude.join()], true)
  const entries = useLiveQuery(() => db.entries.where('game').equals(b.game).toArray(), [b.game])
  const [view, setView] = useSession<'all' | 'missing' | 'owned'>(`b.view.${b.id || b.name}`, 'all')
  const [goal, setGoal] = useState(b.goal)
  const [sort, setSort] = useSession<Sort>('b.sort', 'set')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(false)
  const [adding, setAdding] = useState(false)
  const [prune, setPrune] = useState(false)
  const { coef, setValue } = useSettings()
  const [valuing, setValuing] = useState(false)
  const [bulk, setBulk] = useState(false)
  const value = official ? setValue[setKey] : b.value
  const evaluate = (v: Valuation | undefined) => {
    if (!official) return void db.binders.update(b.id, { value: v })
    const { [setKey]: _, ...rest } = setValue
    setSettings({ setValue: v ? { ...rest, [setKey]: v } : rest })
  }
  const effective = official ? goal : b.goal
  const p = useMemo(() => (cards.data && entries ? progress(cards.data, effective, entries, appraiser(value, coef), countsAnyPrint(b)) : null), [cards.data, entries, effective, value, coef])
  const list = useMemo(() => {
    if (!p) return []
    const l = p.slots.filter((s) => (view === 'all' || (view === 'owned') === s.owned > 0) && (!q || matchesText(`${s.card.name} ${s.card.alt} ${s.card.setName} ${s.card.num}`, q)))
    if (sort === 'set') return l
    if (sort === 'name') return [...l].sort((a, z) => a.card.name.localeCompare(z.card.name))
    return [...l].sort((a, z) => (sort === 'dear' ? z.price - a.price : (a.price || Infinity) - (z.price || Infinity)))
  }, [p, view, q, sort])
  const key = `${view}${q}${sort}${effective}`
  const { n, sentinel } = useIncremental(list.length, key)
  const missing = p?.slots.filter((s) => !s.owned) ?? []

  // Con una ricerca attiva si aggiungono solo le carte trovate.
  const addable = (q ? list : (p?.slots ?? [])).filter((s) => !s.owned)
  const items = useMemo(() => (bulk ? addable.map((s) => ({ card: s.card, finish: s.variant?.code ?? s.card.variants[0].code, qty: 1 })) : []), [bulk, p, list, q]) // eslint-disable-line

  const copy = async () => {
    await navigator.clipboard.writeText(missing.map((s) => `1 ${s.card.name.split(' // ')[0]} (${s.card.setName}) ${s.card.num}${s.variant ? ` ${s.variant.label}` : ''}${s.price ? ` ${eur(s.price)}` : ''}`).join('\n'))
    toast(`${missing.length} carte mancanti copiate`)
  }
  const remove = async () => {
    await db.binders.delete(b.id)
    go('/raccolte')
    toast('Raccolta eliminata', () => void db.binders.put(b))
  }
  return (
    <>
      <header className="head">
        <button className="icon-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : go('/raccolte'))}><ArrowLeft /></button>
        <h1 style={{ fontSize: '1.625rem' }}>{b.name}</h1>
        {!official && <button className="icon-btn" aria-label="Modifica" onClick={() => setEdit(true)}><Pencil /></button>}
      </header>
      {cards.error && <Failed error={cards.error} retry={cards.retry} />}
      {!p && !cards.error && (
        <>
          {load && load[1] > 175 && <p className="note" style={{ marginBottom: '1rem' }}>Carico le carte: {int(load[0])} di {int(load[1])}</p>}
          <TileSkeletons />
        </>
      )}
      {p && (
        <>
          <section className="felt summary">
            <Ring share={p.total ? p.have / p.total : 0}>{p.total ? Math.floor((p.have / p.total) * 100) : 0}%<small>{p.have} di {p.total}</small></Ring>
            <div className="facts">
              <div className="fact"><div className="k">Possiedi</div><div className="v">{eurRound(p.ownedValue)}</div></div>
              <div className="fact"><div className="k">{missing.length ? 'Per finirla' : 'Completa'}</div><div className="v">{missing.length ? eurRound(p.missingCost) : 'Sì'}</div></div>
              {p.unpriced > 0 && <div className="small muted" style={{ gridColumn: '1 / -1' }}>{p.unpriced} mancanti senza prezzo, non contate</div>}
            </div>
            <ValuationButton value={value} onClick={() => setValuing(true)} />
          </section>
          <div className="stack" style={{ margin: '1.1rem 0' }}>
            {addable.length > 0 && <button className="btn primary full" onClick={() => setBulk(true)}><CopyPlus /> {q ? `Aggiungi le ${int(addable.length)} trovate` : p.have ? `Aggiungi le ${int(addable.length)} mancanti` : `Aggiungi tutte le ${int(addable.length)} carte`}</button>}
            <Segmented label="Mostra" value={view} onChange={setView} options={[{ id: 'all', label: `Tutte ${int(p.total)}` }, { id: 'missing', label: `Mancano ${int(p.total - p.have)}` }, { id: 'owned', label: `Ho ${int(p.have)}` }]} />
            {p.total > 12 && <SearchField value={q} onChange={setQ} placeholder="Cerca in questa raccolta" />}
            <div className="chips">
              {official && <Chip on={goal === 'variant'} onClick={() => setGoal(goal === 'card' ? 'variant' : 'card')}>Ogni versione</Chip>}
              {([['set', 'Per set'], ['cheap', 'Meno care'], ['dear', 'Più care'], ['name', 'Nome']] as const).map(([s, l]) => <Chip key={s} on={sort === s} onClick={() => setSort(s)}>{l}</Chip>)}
              {missing.length > 0 && <Chip onClick={copy}><Copy /> Copia mancanti</Chip>}
              {!official && <Chip onClick={() => setAdding(true)}><Plus /> Aggiungi a mano</Chip>}
              {!official && <Chip on={prune} onClick={() => setPrune(!prune)}><EyeOff /> Escludi carte</Chip>}
            </div>
            {prune && <p className="note">Tocca <b>Escludi</b> sulle carte che non vuoi in questa raccolta.{b.exclude.length > 0 && <> <button style={{ color: 'var(--accent)', fontWeight: 600 }} onClick={() => db.binders.update(b.id, { exclude: [] })}>Rimetti le {b.exclude.length} escluse</button></>}</p>}
          </div>
          {list.length ? (
            <div className="grid">
              {list.slice(0, n).map((s) => (
                <div key={s.key}>
                  <CardTile card={s.card} finish={s.variant?.code} owned={s.owned} ghost={!s.owned} price={s.price} label={s.variant ? `${s.card.num} ${s.variant.label}` : `${s.card.setName} ${s.card.num}`} quick={!prune} />
                  {prune && <button className="btn full" style={{ marginTop: '0.4rem', minHeight: '2.4rem' }} onClick={() => db.binders.update(b.id, { exclude: [...b.exclude, s.card.id], include: b.include.filter((x) => x !== s.card.id) })}>Escludi</button>}
                </div>
              ))}
            </div>
          ) : (
            <Empty title={view === 'missing' && !missing.length && p.total ? 'Raccolta completa' : 'Niente da mostrare'}>{p.total ? undefined : 'Nessuna carta corrisponde ai filtri. Modifica la raccolta per allargarli.'}</Empty>
          )}
          {sentinel}
        </>
      )}
      <ValuationSheet open={valuing} onClose={() => setValuing(false)} value={value} onChange={evaluate} />
      <AddAll open={bulk} onClose={() => setBulk(false)} items={items} value={value} />
      {!official && (
        <>
          <button className="btn danger full" style={{ marginTop: '2.5rem', background: 'none' }} onClick={remove}><Trash2 /> Elimina raccolta</button>
          <BinderEditor open={edit} onClose={() => setEdit(false)} binder={b} />
          <AddByHand open={adding} onClose={() => setAdding(false)} b={b} />
        </>
      )}
    </>
  )
}

export function useCardSearch(game: Game, text: string) {
  const q = useDebounced(text.trim(), game === 'mtg' ? 450 : 120)
  return useAsync(async (): Promise<{ cards: Card[]; total: number }> => {
    if (q.length < 2) return { cards: [], total: 0 }
    if (game === 'mtg') return search(`${q} game:paper`, 1, { unique: 'prints', order: 'released' })
    const cards = (game === 'ygo' ? await loadYgo() : await loadPokemon()).cards.filter((c) => matchesText(`${c.name} ${c.alt} ${c.setName} ${c.num} ${c.codes ?? ''} ${c.artist}`, q))
    return { cards, total: cards.length }
  }, [game, q], true)
}

function AddByHand({ open, onClose, b }: { open: boolean; onClose: () => void; b: Binder }) {
  const [q, setQ] = useState('')
  const r = useCardSearch(b.game, q)
  return (
    <Sheet open={open} onClose={onClose} title="Aggiungi a mano" wide>
      <div className="stack">
        <SearchField value={q} onChange={setQ} placeholder="Nome, set o numero" />
        <div className="grid dense">
          {r.data?.cards.slice(0, 60).map((c) => {
            const on = b.include.includes(c.id)
            return (
              <button key={c.id} className="stack" style={{ gap: '0.3rem' }} aria-pressed={on} onClick={() => db.binders.update(b.id, { include: on ? b.include.filter((x) => x !== c.id) : [...b.include, c.id], exclude: b.exclude.filter((x) => x !== c.id) })}>
                <CardImage card={c} />
                <span className={`tag ${on ? 'ok' : ''}`}>{on ? 'Aggiunta' : 'Aggiungi'}</span>
              </button>
            )
          })}
        </div>
        {q.length > 1 && r.data?.cards.length === 0 && <Empty title="Nessuna carta trovata" />}
      </div>
    </Sheet>
  )
}
