import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, BellRing, ExternalLink, PackageOpen } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { KIND_LABEL, sealedWatchId, toggleWatchSealed, underTarget, watchUrl } from '../data/collection'
import { db } from '../data/db'
import { cardmarketUrl, loadSealed, type SealedItem } from '../data/files'
import { bestPrice, matchesText } from '../domain/filters'
import { change, eur, int, priceText } from '../domain/money'
import type { Card, Game } from '../domain/types'
import { CardImage, CardTile, useOpenCard, useOwned } from '../ui/cards'
import { useAsync, useDebounced, useSession } from '../ui/hooks'
import { Chip, Delta, Empty, Failed, MoneyField, SearchField, Segmented, Sheet, useIncremental, useToast } from '../ui/kit'
import { useCardSearch } from './Binder'

type What = 'cards' | 'sealed' | 'watch'

export function Prices() {
  const [what, setWhat] = useSession<What>('p.what', 'cards')
  const [game, setGame] = useSession<Game>('p.game', 'pkm')
  const [q, setQ] = useSession('p.q', '')
  return (
    <>
      <header className="head"><h1>Prezzi</h1></header>
      <div className="stack">
        <Segmented label="Cosa cerchi" value={what} onChange={setWhat} options={[{ id: 'cards', label: 'Carte' }, { id: 'sealed', label: 'Box e buste' }, { id: 'watch', label: 'Seguiti' }]} />
        {what !== 'watch' && (
          <>
            <SearchField value={q} onChange={setQ} placeholder={what === 'cards' ? (game === 'pkm' ? 'Charizard 151, Pikachu 25…' : 'Sol Ring, Black Lotus…') : 'Nome del set o del prodotto'} />
            <Segmented label="Gioco" value={game} onChange={setGame} options={[{ id: 'pkm', label: 'Pokémon' }, { id: 'mtg', label: 'Magic' }]} />
          </>
        )}
      </div>
      <div style={{ marginTop: '1.25rem' }}>{what === 'cards' ? <Cards game={game} q={q} /> : what === 'sealed' ? <Sealed game={game} q={q} /> : <Watched />}</div>
    </>
  )
}

const SORTS = [['best', 'Più recenti'], ['dear', 'Più care'], ['cheap', 'Meno care'], ['up', 'In crescita']] as const
const rise = (c: Card) => Math.max(...c.variants.map((v) => (v.price.now >= 100 ? (change(v.price) ?? -9) : -9)))

function Cards({ game, q }: { game: Game; q: string }) {
  const r = useCardSearch(game, q)
  const owned = useOwned()
  const [sort, setSort] = useSession<(typeof SORTS)[number][0]>('p.sort', 'best')
  const list = useMemo(() => {
    const l = r.data?.cards ?? []
    if (sort === 'best') return l
    return [...l].sort((a, b) => (sort === 'dear' ? bestPrice(b) - bestPrice(a) : sort === 'cheap' ? (bestPrice(a) || Infinity) - (bestPrice(b) || Infinity) : rise(b) - rise(a)))
  }, [r.data, sort])
  const { n, sentinel } = useIncremental(list.length, list)
  if (q.trim().length < 2) return <Empty title="Cerca una carta">Scrivi nome, set o numero, anche insieme. I prezzi sono la tendenza di Cardmarket in euro, aggiornata ogni giorno.</Empty>
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <div className="skeleton" style={{ height: '16rem' }} />
  if (!list.length) return r.loading ? null : <Empty title={`Nessuna carta per “${q}”`}>Controlla il gioco selezionato o prova con il nome inglese.</Empty>
  return (
    <div className="stack" style={{ opacity: r.loading ? 0.6 : 1 }}>
      <div className="chips">{SORTS.map(([id, l]) => <Chip key={id} on={sort === id} onClick={() => setSort(id)}>{l}</Chip>)}</div>
      <p className="small muted num">{int(r.data.total)} {r.data.total === 1 ? 'stampa' : 'stampe'}{r.data.total > list.length ? `, mostro le prime ${list.length}` : ''}</p>
      <div className="grid">{list.slice(0, n).map((c) => <CardTile key={c.id} card={c} owned={owned?.get(c.id)} sub={sort === 'up' && rise(c) > -9 ? <Delta ratio={rise(c)} /> : undefined} />)}</div>
      {sentinel}
    </div>
  )
}

const FILTERS = ['display', 'booster', 'bundle', 'etb', 'deck', 'box', 'tin'] as const
const PLURAL: Record<string, string> = { display: 'Box', booster: 'Buste', bundle: 'Bundle', etb: 'Allenatore Fuoriclasse', deck: 'Mazzi', box: 'Cofanetti', tin: 'Tin' }

function Sealed({ game, q }: { game: Game; q: string }) {
  const data = useAsync(loadSealed, [])
  const [kind, setKind] = useSession('p.kind', 'display')
  const [sort, setSort] = useSession<'new' | 'up' | 'down'>('p.ssort', 'new')
  const [open, setOpen] = useState<SealedItem | null>(null)
  const [shown, setShown] = useState(false)
  const text = useDebounced(q, 120)
  const list = useMemo(() => {
    const l = (data.data?.items ?? []).filter((s) => s.game === game && (kind === 'all' || s.kind === kind) && (!text || matchesText(s.name, text)))
    if (sort === 'new') return l.sort((a, b) => b.id - a.id)
    const m = (s: SealedItem) => change(s.price) ?? (sort === 'up' ? -9 : 9)
    return l.filter((s) => s.price.now >= 300).sort((a, b) => (sort === 'up' ? m(b) - m(a) : m(a) - m(b)))
  }, [data.data, game, kind, text, sort])
  const { n, sentinel } = useIncremental(list.length, list)
  if (data.error) return <Failed error={data.error} retry={data.retry} />
  if (!data.data) return <div className="skeleton" style={{ height: '20rem' }} />
  const kinds = FILTERS.filter((k) => data.data!.items.some((s) => s.game === game && s.kind === k))
  return (
    <div className="stack">
      <div className="chips">
        <Chip on={kind === 'all'} onClick={() => setKind('all')}>Tutto</Chip>
        {kinds.map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{PLURAL[k]}</Chip>)}
      </div>
      <Segmented label="Ordine" value={sort} onChange={setSort} options={[{ id: 'new', label: 'Recenti' }, { id: 'up', label: 'In salita' }, { id: 'down', label: 'In calo' }]} />
      {list.length ? (
        <div className="list">
          {list.slice(0, n).map((s) => (
            <button key={s.id} className="item" onClick={() => (setOpen(s), setShown(true))}>
              <span className="grow"><span className="t">{s.name}</span><span className="small muted" style={{ display: 'block' }}>{KIND_LABEL[s.kind]}</span></span>
              <span style={{ textAlign: 'right' }}><b className="num">{eur(s.price.now)}</b><br /><Delta price={s.price} /></span>
            </button>
          ))}
        </div>
      ) : (
        <Empty title={data.data.items.length ? 'Nessun prodotto trovato' : 'Prezzi dei prodotti in arrivo'}>{data.data.items.length ? 'Prova con il nome inglese del set.' : 'Vengono scaricati ogni notte da Cardmarket.'}</Empty>
      )}
      {sentinel}
      {data.data.at && <p className="small muted" style={{ textAlign: 'center' }}>Listino Cardmarket del {new Date(data.data.at.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}</p>}
      <Sheet open={shown} onClose={() => setShown(false)} title={open?.name ?? ''}>{open && <SealedDetail s={open} close={() => setShown(false)} />}</Sheet>
    </div>
  )
}

function SealedDetail({ s, close }: { s: SealedItem; close: () => void }) {
  const [, go] = useLocation()
  const toast = useToast()
  const w = useLiveQuery(() => db.watch.get(sealedWatchId(s)), [s.id])
  const sim = s.set && ['display', 'booster', 'etb', 'bundle'].includes(s.kind)
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div>
        <div className="num" style={{ fontSize: '2.5rem', fontWeight: 720, letterSpacing: '-0.035em', lineHeight: 1.1 }}>{eur(s.price.now)}</div>
        <div className="row"><Delta price={s.price} /><span className="small muted">rispetto alla media di 30 giorni</span></div>
      </div>
      <dl className="panel facts" style={{ margin: 0 }}>
        {([['Minimo in vendita', s.price.low], ['Media di ieri', s.price.d1], ['Media 7 giorni', s.price.d7], ['Media 30 giorni', s.price.d30]] as const).map(([k, v]) => <div className="fact" key={k}><dt>{k}</dt><dd className="v" style={{ margin: 0 }}>{priceText(v)}</dd></div>)}
      </dl>
      <div className="row">
        <button className={`btn grow ${w ? '' : 'primary'}`} onClick={async () => (await toggleWatchSealed(s), toast(w ? 'Prezzo non più seguito' : 'Seguo il prezzo'))}>{w ? <BellRing /> : <Bell />}{w ? 'Non seguire più' : 'Segui il prezzo'}</button>
      </div>
      {w && <MoneyField label="Avvisami in app quando scende sotto" value={w.target} onChange={(target) => db.watch.update(w.id, { target })} />}
      <div className="list">
        {sim && <button className="item" onClick={() => (close(), go('/apertura'), sessionStorage.setItem('mc:open', JSON.stringify({ game: s.game, set: s.set, id: s.id })), dispatchEvent(new Event('mc:open')))}><PackageOpen size={20} /><span className="grow t">Conviene aprirlo?</span></button>}
        <a className="item" href={cardmarketUrl(s.game, s.id)} target="_blank" rel="noreferrer"><ExternalLink size={20} /><span className="grow t">Vedi le offerte su Cardmarket</span></a>
      </div>
    </div>
  )
}

function Watched() {
  const open = useOpenCard()
  const list = useLiveQuery(() => db.watch.toArray(), [])
  if (!list) return null
  if (!list.length) return <Empty title="Nessun prezzo seguito">Apri una carta o un box e tocca la campanella. Puoi impostare un obiettivo: quando il prezzo scende sotto, lo trovi in cima a questa lista.</Empty>
  const sorted = [...list].sort((a, b) => Number(underTarget(b)) - Number(underTarget(a)) || b.added - a.added)
  return (
    <div className="list">
      {sorted.map((w) => (
        <button key={w.id} className="item" onClick={() => (w.card ? open(w.card, w.finish) : window.open(watchUrl(w), '_blank', 'noreferrer'))}>
          {w.card && <span className="thumb-img"><CardImage card={w.card} /></span>}
          <span className="grow">
            <span className="t">{w.name.split(' // ')[0]}</span>
            <span className="small muted" style={{ display: 'block' }}>{w.sub}</span>
            {w.target > 0 && <span className={`tag ${underTarget(w) ? 'ok' : ''}`}>{underTarget(w) ? `Sotto i ${eur(w.target)}` : `Obiettivo ${eur(w.target)}`}</span>}
          </span>
          <span style={{ textAlign: 'right' }}><b className="num">{priceText(w.last.now)}</b><br /><Delta price={w.last} /></span>
        </button>
      ))}
    </div>
  )
}
