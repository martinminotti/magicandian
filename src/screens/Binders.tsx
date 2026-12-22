import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useLocation } from 'wouter'
import { binderCards } from '../data/binders'
import { appraiser } from '../data/collection'
import { db } from '../data/db'
import { artwork, loadPokemon, typeInfo } from '../data/pokemon'
import { loadMtgSets } from '../data/scryfall'
import { loadYgo } from '../data/yugioh'
import { countsAnyPrint, progress } from '../domain/filters'
import { eurRound } from '../domain/money'
import { GAMES, type Binder, type Game } from '../domain/types'
import { useAsync, useSession, useSettings } from '../ui/hooks'
import { Empty, Failed, SearchField, Segmented, useIncremental } from '../ui/kit'
import { fold } from '../domain/filters'
import { BinderEditor } from './BinderEditor'
import { DeckEditor, Decks } from './Decks'

export function Cover({ b }: { b: Binder }) {
  const dex = b.pkm?.dex[0]
  const color = b.pkm?.types[0] ? typeInfo(b.pkm.types[0])?.color : undefined
  return (
    <span className="cover" style={{ background: `radial-gradient(circle at 30% 20%, ${color ?? 'var(--felt-a)'}, ${color ? `color-mix(in srgb, ${color} 55%, #000)` : 'var(--felt-b)'})` } as CSSProperties}>
      {b.cover ? <img className="art" src={b.cover} alt="" loading="lazy" /> : dex ? <img src={artwork(dex)} alt="" loading="lazy" /> : <b style={{ color: '#fff', fontSize: '1.75rem' }}>{b.name.slice(0, 1).toUpperCase()}</b>}
    </span>
  )
}

export function Binders() {
  const [view, setView] = useSession<'mine' | 'decks' | 'sets'>('b.view', 'mine')
  const [edit, setEdit] = useState(false)
  const [deck, setDeck] = useState(false)
  const [, go] = useLocation()
  const binders = useLiveQuery(() => db.binders.orderBy('added').reverse().toArray(), [])
  return (
    <>
      <header className="head">
        <h1>Raccolte</h1>
        <button className="btn primary" onClick={() => (view === 'decks' ? setDeck(true) : setEdit(true))}><Plus /> {view === 'decks' ? 'Nuovo' : 'Nuova'}</button>
      </header>
      <Segmented label="Vista" value={view} onChange={setView} options={[{ id: 'mine', label: 'Le mie' }, { id: 'decks', label: 'Mazzi' }, { id: 'sets', label: 'Set ufficiali' }]} />
      <div style={{ marginTop: '1.1rem' }}>
        {view === 'sets' ? (
          <OfficialSets />
        ) : view === 'decks' ? (
          <Decks onNew={() => setDeck(true)} />
        ) : !binders ? null : binders.length ? (
          <div className="binders">{binders.map((b) => <BinderCard key={b.id} b={b} />)}</div>
        ) : (
          <Empty title="Crea il set che non esiste" action={<button className="btn primary" onClick={() => setEdit(true)}><Plus /> Nuova raccolta</button>}>
            Tutte le carte che raffigurano Charizard, le illustrazioni di un artista, le reverse sotto i 5 €: scegli i filtri e l'app ti dice cosa hai, cosa manca e quanto costa finirla.
          </Empty>
        )}
      </div>
      <DeckEditor open={deck} onClose={() => setDeck(false)} />
      <BinderEditor open={edit} onClose={() => setEdit(false)} onSaved={(id) => go(`/raccolte/${id}`)} />
    </>
  )
}

function BinderCard({ b }: { b: Binder }) {
  const { coef } = useSettings()
  const cards = useAsync(() => binderCards(b), [b.id, JSON.stringify(b.pkm ?? b.mtg ?? b.ygo), b.include.length, b.exclude.length])
  const entries = useLiveQuery(() => db.entries.where('game').equals(b.game).toArray(), [b.game])
  const p = useMemo(() => (cards.data && entries ? progress(cards.data, b.goal, entries, appraiser(b.value, coef), countsAnyPrint(b)) : null), [cards.data, entries, b.goal, b.value, coef])
  return (
    <Link href={`/raccolte/${b.id}`} className="binder">
      <Cover b={b} />
      <span style={{ display: 'grid', gap: '0.45rem', minWidth: 0 }}>
        <h3 className="ellipsis">{b.name}</h3>
        <span className="small muted num">{p ? `${p.have} di ${p.total}${p.missingCost ? `, mancano ${eurRound(p.missingCost)}` : ''}` : cards.error ? 'Non disponibile senza rete' : 'Conto le carte…'}</span>
        <span className="progress"><i style={{ width: p?.total ? `${(p.have / p.total) * 100}%` : 0 }} /></span>
      </span>
    </Link>
  )
}

const TYPES_OK = new Set(['core', 'expansion', 'masters', 'commander', 'draft_innovation', 'box', 'starter', 'masterpiece', 'funny', 'promo', 'eternal'])

function OfficialSets() {
  const [game, setGame] = useSession<Game>('b.game', 'pkm')
  const [q, setQ] = useSession('b.q', '')
  const [ja, setJa] = useSession('b.ja', 'en')
  const sets = useAsync(
    async () =>
      game === 'ygo'
        ? (await loadYgo()).sets.map((s) => ({ id: s.id, name: s.name, group: s.date.slice(0, 4) || 'Senza data', date: s.date, img: '', code: s.code, count: s.count }))
        : game === 'pkm'
        ? (await loadPokemon(ja === 'ja')).sets.filter((s) => s.lang === ja).map((s) => ({ id: s.id, name: s.name, group: s.serieName, date: s.date, img: s.logo, count: s.count }))
        : (await loadMtgSets()).filter((s) => TYPES_OK.has(s.set_type)).map((s) => ({ id: s.code, name: s.name, group: s.released_at.slice(0, 4), date: s.released_at, img: s.icon_svg_uri, count: s.card_count })),
    [game, ja],
  )
  const owned = useLiveQuery(async () => {
    const m = new Map<string, Set<string>>()
    await db.entries.where('game').equals(game).each((e) => void (m.get(e.snap.set) ?? m.set(e.snap.set, new Set()).get(e.snap.set)!).add(e.card))
    return m
  }, [game])
  const list = useMemo(() => (sets.data ?? []).filter((s) => fold(`${s.name} ${s.id} ${s.group} ${'code' in s ? s.code : ''}`).includes(fold(q))), [sets.data, q])
  const { n, sentinel } = useIncremental(list.length, list, 40)
  let group = ''
  return (
    <div className="stack">
      <div className="two">
        <Segmented label="Gioco" value={game} onChange={setGame} options={GAMES} />
        {game === 'pkm' && <Segmented label="Lingua delle stampe" value={ja} onChange={setJa} options={[{ id: 'en', label: 'Occidentali' }, { id: 'ja', label: 'Giapponesi' }]} />}
      </div>
      <SearchField value={q} onChange={setQ} placeholder="Nome del set o sigla" />
      {sets.error && <Failed error={sets.error} retry={sets.retry} />}
      {sets.loading && <div className="skeleton" style={{ height: '20rem' }} />}
      {sets.data && !list.length && <Empty title="Nessun set con questo nome" />}
      {list.length > 0 && (
        <div className="list">
          {list.slice(0, n).map((s) => {
            const head = s.group !== group ? (group = s.group) : null
            const have = owned?.get(s.id)?.size ?? 0
            return (
              <div key={s.id}>
                {head && <div className="small muted" style={{ padding: '1rem 1rem 0.3rem', fontWeight: 640 }}>{head}</div>}
                <Link href={`/set/${game}/${encodeURIComponent(s.id)}`} className="item">
                  <SetMark src={s.img} name={'code' in s && s.code ? String(s.code) : s.name} mono={game === 'mtg'} />
                  <span className="grow">
                    <span className="t">{s.name}</span>
                    <span className="small muted num" style={{ display: 'block' }}>{have ? `${have} di ${s.count}` : `${s.count} carte`}</span>
                    {have > 0 && <span className="progress" style={{ display: 'block', marginTop: '0.35rem' }}><i style={{ width: `${Math.min(100, (have / s.count) * 100)}%` }} /></span>}
                  </span>
                  <span className="small muted num">{s.date.slice(0, 4)}</span>
                </Link>
              </div>
            )
          })}
        </div>
      )}
      {sentinel}
    </div>
  )
}

export function SetMark({ src, name, mono, size = '3.2rem' }: { src: string; name: string; mono?: boolean; size?: string }) {
  const [bad, set] = useState(false)
  return (
    <span style={{ width: size, height: `calc(${size} * 0.66)`, flex: 'none', display: 'grid', placeItems: 'center' }} aria-hidden>
      {bad || !src ? (
        <b className="tag">{name.slice(0, 4).trim().toUpperCase()}</b>
      ) : mono ? (
        <span style={{ width: '1.75rem', height: '1.75rem', background: 'var(--ink)', mask: `url("${src}") center / contain no-repeat`, WebkitMask: `url("${src}") center / contain no-repeat` }} />
      ) : (
        <img src={src} alt="" loading="lazy" onError={() => set(true)} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      )}
    </span>
  )
}
