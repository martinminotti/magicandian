import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, type ReactNode } from 'react'
import { Link } from 'wouter'
import { db } from '../data/db'
import { valueOf } from '../data/collection'
import { loadNews } from '../data/news'
import { eur, eurRound } from '../domain/money'
import { PACE_LABEL, reasonFor, rising, type News, type Rise } from '../domain/rising'
import { GAMES, type Entry, type Game } from '../domain/types'
import { CardImage, useOpenCard } from '../ui/cards'
import { useAsync, useSession } from '../ui/hooks'
import { Chip, Delta, Empty, Segmented } from '../ui/kit'
import { Back } from './Competitive'

const useNews = (list: Entry[] | undefined) => {
  const ygo = !!list?.some((e) => e.game === 'ygo')
  const mtg = !!list?.some((e) => e.game === 'mtg')
  return useAsync(async () => (ygo || mtg ? loadNews(ygo, mtg) : undefined), [ygo, mtg]).data ?? undefined
}

function Row({ r, news }: { r: Rise; news?: News }) {
  const open = useOpenCard()
  const { entry: e } = r
  const why = reasonFor(e.snap, news)
  return (
    <button className="item" onClick={() => open(e.snap, e.finish)}>
      <span className="thumb-img"><CardImage card={e.snap} /></span>
      <span className="grow">
        <span className="t ellipsis" style={{ display: 'block' }}>{e.snap.name.split(' // ')[0]}</span>
        <span className="small muted" style={{ display: 'block' }}>{r.weak ? 'Poche vendite, da confermare' : PACE_LABEL[r.pace]}</span>
        {why && <span className="tag ok" style={{ whiteSpace: 'normal', marginTop: '0.2rem' }}>{why}</span>}
      </span>
      <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><b className="num">{eur(valueOf(e))}</b><br /><Delta ratio={r.gain} /></span>
    </button>
  )
}

/** In collezione: le salite più forti, con il collegamento all'elenco completo. */
export function Risers({ entries, fallback }: { entries: Entry[]; fallback: ReactNode }) {
  const list = useMemo(() => rising(entries), [entries])
  const news = useNews(list.map((r) => r.entry))
  if (!list.length) return fallback
  return (
    <section className="section">
      <div className="title"><h2>In rapida crescita</h2><Link href="/crescita" className="small" style={{ fontWeight: 600 }}>{list.length > 3 ? `Tutte ${list.length}` : 'Dettagli'}</Link></div>
      <div className="list">{list.slice(0, 3).map((r) => <Row key={r.entry.id} r={r} news={news} />)}</div>
    </section>
  )
}

const STEPS = [0.2, 0.5, 1]
export function Rising() {
  const [game, setGame] = useSession<'all' | Game>('c.game', 'all')
  const [min, setMin] = useSession('r.min', 0.2)
  const entries = useLiveQuery(() => db.entries.toArray(), [])
  const mine = useMemo(() => (entries ?? []).filter((e) => game === 'all' || e.game === game), [entries, game])
  const list = useMemo(() => rising(mine, min), [mine, min])
  const news = useNews(list.map((r) => r.entry))
  const total = list.reduce((s, r) => s + r.delta * mine.filter((e) => e.card === r.entry.card && e.finish === r.entry.finish).reduce((n, e) => n + e.qty, 0), 0)
  if (!entries) return null
  return (
    <>
      <header className="head"><Back to="/" /><div className="grow"><h1>In crescita</h1><p className="sub">Prezzo di oggi contro la media di 30 giorni</p></div></header>
      <div className="stack">
        <Segmented label="Gioco" value={game} onChange={setGame} options={[{ id: 'all', label: 'Tutte' }, ...GAMES]} />
        <div className="chips">{STEPS.map((s) => <Chip key={s} on={min === s} onClick={() => setMin(s)}>{s === 1 ? 'Raddoppiate' : `Oltre +${s * 100}%`}</Chip>)}</div>
      </div>
      <div style={{ marginTop: '1.25rem' }} className="stack">
        {list.length ? (
          <>
            <p className="muted">Le tue copie valgono {eurRound(total)} in più di un mese fa.</p>
            <div className="list">{list.map((r) => <Row key={r.entry.id} r={r} news={news} />)}</div>
            <p className="small muted">Le etichette verdi sono indizi: banned list appena cambiate o nuove carte dello stesso archetipo. Non è detto che siano la causa della salita, e un prezzo che sale può tornare giù.</p>
          </>
        ) : (
          <Empty title="Nessuna salita così forte">{mine.length ? 'Guardo le carte da 1 € in su. I prezzi cambiano ogni notte.' : 'Aggiungi le tue carte: qui trovi quelle che stanno salendo.'}</Empty>
        )}
      </div>
    </>
  )
}
