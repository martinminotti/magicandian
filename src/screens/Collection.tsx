import { motion } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowUpDown, RefreshCw, Settings2, SlidersHorizontal } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { refreshPrices, snapshot, valueOf, worth } from '../data/collection'
import { db } from '../data/db'
import { matchesText } from '../domain/filters'
import { change, eur, eurRound, int } from '../domain/money'
import { CONDITIONS, GAMES, LANGUAGE_LABEL, type Entry, type Game } from '../domain/types'
import { isShiny, rarityLabel } from '../domain/variants'
import { Risers } from './Rising'
import { CardImage, CardTile, useOpenCard } from '../ui/cards'
import { Trend } from '../ui/charts'
import { useSession, useSettings } from '../ui/hooks'
import { Chip, Delta, Empty, Picker, SearchField, Segmented, Sheet, spring, useIncremental, useToast } from '../ui/kit'

type Sort = 'value' | 'added' | 'name' | 'gain' | 'trend' | 'set'
const SORTS: { id: Sort; label: string }[] = [
  { id: 'value', label: 'Valore' },
  { id: 'added', label: 'Aggiunte di recente' },
  { id: 'trend', label: 'In crescita' },
  { id: 'gain', label: 'Guadagno sul pagato' },
  { id: 'set', label: 'Set e numero' },
  { id: 'name', label: 'Nome' },
]
const gain = (e: Entry) => (e.paid && valueOf(e) ? valueOf(e) / e.paid - 1 : -Infinity)
const trend = (e: Entry) => change((e.snap.variants.find((v) => v.code === e.finish) ?? e.snap.variants[0]).price) ?? -Infinity
const SORT: Record<Sort, (a: Entry, b: Entry) => number> = {
  value: (a, b) => valueOf(b) - valueOf(a),
  added: (a, b) => b.added - a.added,
  name: (a, b) => a.snap.name.localeCompare(b.snap.name),
  gain: (a, b) => gain(b) - gain(a) || 0,
  trend: (a, b) => trend(b) - trend(a) || 0,
  set: (a, b) => b.snap.released.localeCompare(a.snap.released) || a.snap.num.localeCompare(b.snap.num, 'en', { numeric: true }),
}
interface F {
  sets: string[]
  rarities: string[]
  langs: string[]
  conds: string[]
  shiny: boolean
  dupes: boolean
  graded: boolean
}
const EMPTY: F = { sets: [], rarities: [], langs: [], conds: [], shiny: false, dupes: false, graded: false }

export function Collection() {
  const entries = useLiveQuery(() => db.entries.toArray(), [])
  const [game, setGame] = useSession<'all' | Game>('c.game', 'all')
  const [q, setQ] = useSession('c.q', '')
  const [sort, setSort] = useSession<Sort>('c.sort', 'value')
  const [f, setF] = useSession<F>('c.f', EMPTY)
  const [panel, setPanel] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [picking, setPicking] = useState<'sets' | 'rarities' | null>(null)
  const [busy, setBusy] = useState(false)
  const { refreshed } = useSettings()
  const toast = useToast()

  useEffect(() => {
    if (entries) void snapshot()
  }, [entries])

  const inGame = useMemo(() => (entries ?? []).filter((e) => game === 'all' || e.game === game), [entries, game])
  const list = useMemo(
    () =>
      inGame
        .filter(
          (e) =>
            (!q || matchesText(`${e.snap.name} ${e.snap.alt} ${e.snap.setName} ${e.snap.num} ${e.snap.artist} ${e.note} ${e.grade}`, q)) &&
            (!f.sets.length || f.sets.includes(e.snap.set)) &&
            (!f.rarities.length || f.rarities.includes(e.snap.rarity)) &&
            (!f.langs.length || f.langs.includes(e.lang)) &&
            (!f.conds.length || f.conds.includes(e.cond)) &&
            (!f.shiny || isShiny(e.finish)) &&
            (!f.dupes || e.qty > 1) &&
            (!f.graded || !!e.grade),
        )
        .sort(SORT[sort]),
    [inGame, q, f, sort],
  )
  const { n, sentinel } = useIncremental(list.length, list)
  const active = f.sets.length + f.rarities.length + f.langs.length + f.conds.length + Number(f.shiny) + Number(f.dupes) + Number(f.graded)
  const options = (key: (e: Entry) => [string, string]) => {
    const m = new Map<string, { label: string; n: number }>()
    for (const e of inGame) {
      const [id, label] = key(e)
      m.set(id, { label, n: (m.get(id)?.n ?? 0) + e.qty })
    }
    return [...m].map(([id, o]) => ({ id, label: o.label, hint: `${int(o.n)} carte` })).sort((a, b) => a.label.localeCompare(b.label))
  }
  const toggle = (key: 'langs' | 'conds', id: string) => setF((x) => ({ ...x, [key]: x[key].includes(id) ? x[key].filter((y) => y !== id) : [...x[key], id] }))

  const refresh = async () => {
    setBusy(true)
    try {
      const r = await refreshPrices(true)
      toast(r?.missing ? `Prezzi aggiornati, ${r.missing} carte non trovate` : 'Prezzi aggiornati')
    } catch {
      toast('Non sono riuscito ad aggiornare i prezzi')
    }
    setBusy(false)
  }

  if (!entries) return null
  return (
    <>
      <header className="head">
        <h1>Collezione</h1>
        {entries.length > 0 && (
          <button className="icon-btn" aria-label="Aggiorna i prezzi" disabled={busy} onClick={refresh}>
            <motion.span style={{ display: 'grid' }} animate={{ rotate: busy ? 360 : 0 }} transition={busy ? { repeat: Infinity, duration: 0.9, ease: 'linear' } : { duration: 0 }}><RefreshCw /></motion.span>
          </button>
        )}
        <Link href="/impostazioni" className="icon-btn" aria-label="Impostazioni" style={{ color: 'inherit' }}><Settings2 /></Link>
      </header>

      <Hero entries={inGame} game={game} />

      {entries.length === 0 ? (
        <Start />
      ) : (
        <>
          <Risers entries={inGame} fallback={<Movers entries={inGame} />} />
          <section className="section">
            <div className="title">
              <h2>Le tue carte</h2>
              <span className="small muted num">{int(list.reduce((s, e) => s + e.qty, 0))} carte, {eur(list.reduce((s, e) => s + worth(e), 0))}</span>
            </div>
            <div className="stack" style={{ marginBottom: '1.1rem' }}>
              <Segmented label="Gioco" value={game} onChange={(g) => (setGame(g), setF(EMPTY))} options={[{ id: 'all', label: 'Tutte' }, ...GAMES]} />
              <div className="row">
                <div className="grow"><SearchField value={q} onChange={setQ} placeholder="Nome, set, artista, nota" /></div>
                <button className={`icon-btn ${active ? 'on' : ''}`} aria-label={active ? `Filtri, ${active} attivi` : 'Filtri'} onClick={() => setPanel(true)}><SlidersHorizontal /></button>
                <button className="icon-btn" aria-label="Ordina" onClick={() => setSorting(true)}><ArrowUpDown /></button>
              </div>
            </div>
            {list.length ? (
              <div className="grid">
                {list.slice(0, n).map((e) => (
                  <CardTile
                    key={e.id}
                    card={e.snap}
                    finish={e.finish}
                    quick={false}
                    badge={[e.qty > 1 && `×${e.qty}`, e.grade].filter(Boolean).join(' ') || undefined}
                    sub={sort === 'gain' && e.paid ? <Delta ratio={gain(e)} /> : sort === 'trend' && trend(e) > -Infinity ? <Delta ratio={trend(e)} /> : undefined}
                  />
                ))}
              </div>
            ) : (
              <Empty title="Nessuna carta con questi filtri" action={<button className="btn" onClick={() => (setQ(''), setF(EMPTY))}>Togli i filtri</button>} />
            )}
            {sentinel}
            {refreshed > 0 && <p className="small muted" style={{ textAlign: 'center', marginTop: '2rem' }}>Prezzi controllati {new Date(refreshed).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>}
          </section>
        </>
      )}

      <Picker open={sorting} onClose={() => setSorting(false)} title="Ordina per" single options={SORTS} value={[sort]} onChange={([s]) => setSort(s as Sort)} />
      <Sheet
        open={panel}
        onClose={() => setPanel(false)}
        title="Filtra la collezione"
        foot={<>{active > 0 && <button className="btn" onClick={() => setF(EMPTY)}>Azzera</button>}<button className="btn primary" onClick={() => setPanel(false)}>Mostra {int(list.length)}</button></>}
      >
        <div className="stack" style={{ gap: '1.25rem' }}>
          <div className="list">
            <button className="item" onClick={() => setPicking('sets')}><span className="grow t">Set</span><span className="muted">{f.sets.length || 'Tutti'}</span></button>
            <button className="item" onClick={() => setPicking('rarities')}><span className="grow t">Rarità</span><span className="muted">{f.rarities.length || 'Tutte'}</span></button>
          </div>
          <div className="chips wrap">
            <Chip on={f.shiny} onClick={() => setF((x) => ({ ...x, shiny: !x.shiny }))}>Solo foil e holo</Chip>
            <Chip on={f.dupes} onClick={() => setF((x) => ({ ...x, dupes: !x.dupes }))}>Doppioni</Chip>
            <Chip on={f.graded} onClick={() => setF((x) => ({ ...x, graded: !x.graded }))}>Gradate</Chip>
          </div>
          <div className="stack">
            <span className="small muted">Lingua</span>
            <div className="chips wrap">{[...new Set(inGame.map((e) => e.lang))].map((l) => <Chip key={l} on={f.langs.includes(l)} onClick={() => toggle('langs', l)}>{LANGUAGE_LABEL[l] ?? l}</Chip>)}</div>
            <span className="small muted">Condizione</span>
            <div className="chips wrap">{CONDITIONS.map((c) => <Chip key={c.id} on={f.conds.includes(c.id)} onClick={() => toggle('conds', c.id)}>{c.label}</Chip>)}</div>
          </div>
        </div>
      </Sheet>
      <Picker open={picking === 'sets'} onClose={() => setPicking(null)} title="Set" options={picking ? options((e) => [e.snap.set, e.snap.setName]) : []} value={f.sets} onChange={(sets) => setF((x) => ({ ...x, sets }))} />
      <Picker open={picking === 'rarities'} onClose={() => setPicking(null)} title="Rarità" options={picking ? options((e) => [e.snap.rarity, rarityLabel(e.snap.rarity)]) : []} value={f.rarities} onChange={(rarities) => setF((x) => ({ ...x, rarities }))} />
    </>
  )
}

function Hero({ entries, game }: { entries: Entry[]; game: 'all' | Game }) {
  const open = useOpenCard()
  const [history, setHistory] = useState(false)
  const days = useLiveQuery(() => db.days.orderBy('day').toArray(), []) ?? []
  const total = entries.reduce((s, e) => s + worth(e), 0)
  const paid = entries.reduce((s, e) => s + e.paid * e.qty, 0)
  const paidValue = entries.reduce((s, e) => s + (e.paid ? worth(e) : 0), 0)
  // Variazione sulle sole carte che hanno un prezzo di confronto.
  let now = 0
  let then = 0
  for (const e of entries) {
    const p = (e.snap.variants.find((v) => v.code === e.finish) ?? e.snap.variants[0]).price
    if (p.now && p.d30) (now += p.now * e.qty), (then += p.d30 * e.qty)
  }
  const top = useMemo(() => [...new Map([...entries].sort((a, b) => valueOf(b) - valueOf(a)).map((e) => [e.card, e])).values()].slice(0, 5), [entries])
  const order = [3, 1, 0, 2, 4].filter((i) => i < top.length)
  const points = days.map((d) => ({ label: new Date(`${d.day}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }), value: game === 'all' ? d.mtg + d.pkm + (d.ygo ?? 0) : (d[game] ?? 0) }))
  return (
    <section className="felt hero" aria-label="Valore della collezione">
      <div>
        <div className="muted">{entries.length ? `${int(entries.reduce((s, e) => s + e.qty, 0))} carte valgono` : 'Il tuo tavolo è pronto'}</div>
        <div className="value">{eurRound(total)}</div>
        <div className="row wrap small" style={{ minHeight: '1.5rem' }}>
          {then > 0 && <><Delta ratio={now / then - 1} /><span className="muted">sulla media di 30 giorni</span></>}
          {paid > 0 && <span className="muted">Pagate {eurRound(paid)}, <Delta ratio={paidValue / paid - 1} /></span>}
        </div>
        {points.length > 1 && (
          <button className="btn" style={{ marginTop: '0.75rem', background: 'rgb(255 255 255 / 0.14)', minHeight: '2.4rem' }} onClick={() => setHistory(true)}>Andamento</button>
        )}
      </div>
      <div className="fan">
        {(top.length ? order : [0, 1, 2]).map((i, pos, all) => {
          const c = pos - (all.length - 1) / 2
          const pose = { rotate: c * 11, x: c * 30, y: Math.abs(c) * 7 }
          const e = top[i]
          return (
            <motion.button
              key={e?.card ?? pos}
              aria-label={e ? `${e.snap.name}, ${eur(valueOf(e))}` : undefined}
              tabIndex={e ? 0 : -1}
              aria-hidden={!e}
              disabled={!e}
              style={{ zIndex: 10 - Math.abs(Math.round(c * 2)) }}
              initial={{ rotate: 0, x: 0, y: 160 }}
              animate={pose}
              whileHover={e ? { y: pose.y - 22 } : undefined}
              whileTap={e ? { y: pose.y - 22, scale: 0.98 } : undefined}
              transition={{ ...spring, delay: 0.03 * pos }}
              onClick={() => e && open(e.snap, e.finish)}
            >
              {e ? <CardImage card={e.snap} eager /> : <span className="card-img" style={{ background: 'linear-gradient(160deg, #2a9272, #0d4534)', boxShadow: 'inset 0 0 0 0.45rem #0b2e23, inset 0 0 0 0.5rem rgb(255 255 255 / 0.25), 0 10px 26px rgb(0 0 0 / 0.4)' }} />}
            </motion.button>
          )
        })}
      </div>
      <Sheet open={history} onClose={() => setHistory(false)} title="Andamento del valore">
        {history && <div className="panel"><Trend points={points} height={230} /></div>}
        <p className="small muted" style={{ marginTop: '0.8rem' }}>Un punto per ogni giorno in cui hai aperto l'app. Comprende le carte aggiunte o tolte nel frattempo.</p>
      </Sheet>
    </section>
  )
}

function Movers({ entries }: { entries: Entry[] }) {
  const open = useOpenCard()
  const list = useMemo(
    () => [...new Map(entries.filter((e) => valueOf(e) >= 200 && Math.abs(trend(e)) >= 0.08 && Number.isFinite(trend(e))).map((e) => [e.card + e.finish, e])).values()].sort((a, b) => Math.abs(trend(b)) - Math.abs(trend(a))).slice(0, 4),
    [entries],
  )
  if (list.length < 2) return null
  return (
    <section className="section">
      <div className="title"><h2>Si stanno muovendo</h2></div>
      <div className="list">
        {list.map((e) => (
          <button key={e.id} className="item" onClick={() => open(e.snap, e.finish)}>
            <span className="thumb-img"><CardImage card={e.snap} /></span>
            <span className="grow"><span className="t ellipsis" style={{ display: 'block' }}>{e.snap.name.split(' // ')[0]}</span><span className="small muted">{e.snap.setName} {e.snap.num}</span></span>
            <span style={{ textAlign: 'right' }}><b className="num">{eur(valueOf(e))}</b><br /><Delta ratio={trend(e)} /></span>
          </button>
        ))}
      </div>
    </section>
  )
}

const Start = () => (
  <section className="section">
    <div className="list">
      {[
        ['/raccolte', 'Parti da un Pokémon o da un set', 'Scegli cosa collezioni e tocca le carte che hai già'],
        ['/prezzi', 'Cerca una carta', 'Magic, Pokémon e Yu-Gi-Oh!, con il prezzo europeo'],
        ['/impostazioni', 'Importa la tua lista', 'Da ManaBox, Moxfield, Archidekt o un semplice elenco'],
      ].map(([to, t, s]) => (
        <Link key={to} href={to} className="item">
          <span className="grow"><span className="t">{t}</span><span className="small muted" style={{ display: 'block' }}>{s}</span></span>
          <span className="muted" aria-hidden>›</span>
        </Link>
      ))}
    </div>
  </section>
)
