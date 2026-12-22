import { useMemo } from 'react'
import { Link } from 'wouter'
import { popularCommanders } from '../data/edhrec'
import { imageById, search } from '../data/scryfall'
import { int } from '../domain/money'
import type { Card } from '../domain/types'
import { Back } from './Competitive'
import { CardImage, TileSkeletons } from '../ui/cards'
import { useAsync, useDebounced, useSession } from '../ui/hooks'
import { Chip, Empty, Failed, SearchField, Segmented } from '../ui/kit'

export const stub = (id: string, name: string): Card => ({
  id: `mtg:${id}`, game: 'mtg', name, alt: '', set: '', setName: '', num: '', rarity: '', artist: '', released: '', lang: 'en', images: [imageById(id)], large: [], variants: [], types: [], kind: '', dex: [], cameo: [], colors: [], url: '',
})
const COLORS = [['w', 'Bianco', '#e9dfb8'], ['u', 'Blu', '#3f7fb5'], ['b', 'Nero', '#3d3a42'], ['r', 'Rosso', '#c25136'], ['g', 'Verde', '#3f8455']] as const

export function Commanders() {
  const [q, setQ] = useSession('m.q', '')
  const [colors, setColors] = useSession<string[]>('m.c', [])
  const [period, setPeriod] = useSession<'week' | 'month' | 'year'>('m.p', 'month')
  const text = useDebounced(q.trim(), 400)
  const searching = text.length > 1 || colors.length > 0
  const popular = useAsync(() => popularCommanders(period), [period], true)
  const id = useMemo(() => [...colors].sort().join(''), [colors])
  const found = useAsync(async () => (searching ? search(`is:commander game:paper ${text} ${id ? `id=${id}` : ''}`, 1, { order: 'edhrec' }) : null), [searching, text, id], true)
  const list = searching ? found.data?.cards.map((c) => ({ name: c.name, card: c, note: c.kind.split('—')[1]?.trim() ?? '' })) : popular.data?.map((c) => ({ name: c.name, card: stub(c.id, c.name), note: `${int(c.decks)} mazzi` }))
  const s = searching ? found : popular
  return (
    <>
      <header className="head"><Back to="/competitivo" /><div className="grow"><h1>Commander</h1><p className="sub">Cosa gioca chi lo usa davvero</p></div></header>
      <div className="stack">
        <SearchField value={q} onChange={setQ} placeholder="Atraxa, Krenko, dragon…" />
        <div className="chips">{COLORS.map(([c, l, h]) => <Chip key={c} on={colors.includes(c)} onClick={() => setColors((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}><i className="dot" style={{ background: h }} />{l}</Chip>)}</div>
        {!searching && <Segmented label="Periodo" value={period} onChange={setPeriod} options={[{ id: 'week', label: 'Settimana' }, { id: 'month', label: 'Mese' }, { id: 'year', label: '2 anni' }]} />}
      </div>
      <section className="section">
        <div className="title"><h2>{searching ? 'Risultati' : 'I più giocati'}</h2></div>
        {s.error ? <Failed error={s.error} retry={s.retry} /> : !list ? <TileSkeletons /> : !list.length ? <Empty title="Nessun Commander trovato">Prova con il nome inglese o togli un colore.</Empty> : (
          <div className="grid" style={{ opacity: s.loading ? 0.6 : 1 }}>
            {list.map((c, i) => (
              <Link key={c.name} href={`/competitivo/commander/${encodeURIComponent(c.name)}`} className="tile" style={{ color: 'inherit' }}>
                <span className="hit">
                  <CardImage card={c.card} eager={i < 6} />
                  <span><span className="name ellipsis" style={{ display: 'block' }}>{c.name.split(' // ')[0]}</span><span className="small muted ellipsis" style={{ display: 'block' }}>{c.note}</span></span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
