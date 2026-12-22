import { useLiveQuery } from 'dexie-react-hooks'
import { Copy, ExternalLink, LibraryBig } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { appraiser } from '../data/collection'
import { db } from '../data/db'
import { choosePrint, createDeck, tally, ygoLines } from '../data/decks'
import { loadFormatMeta, loadFormats, loadRules, loadYgo, type Archetype, type TopDeck, type YgoCatalog } from '../data/yugioh'
import { deckState, deckText, GROUPS, groupOf, type Deck, type DeckLine, type DeckRow } from '../domain/deck'
import { bestPrice, matchesText } from '../domain/filters'
import { eurRound, int, priceText } from '../domain/money'
import type { Card, Entry } from '../domain/types'
import { average, averageList, LIMIT_LABEL, share, toYdk, type Usage, type YgoRules } from '../domain/ygo'
import { CardImage, TileSkeletons, useOpenCard, useOwned } from '../ui/cards'
import { FormatPicker } from '../ui/formats'
import { useAsync, useSession, useSettings } from '../ui/hooks'
import { Chip, Empty, Failed, SearchField, Segmented, Sheet, useIncremental, useToast } from '../ui/kit'
import { Back } from './Competitive'

type View = 'archetipi' | 'mazzi' | 'banlist'
const useFormat = () => useSession('y.format', 'edison')
const useMine = () => useLiveQuery(() => db.entries.where('game').equals('ygo').toArray(), [])
const kidsOf = (l: Entry[] | undefined) => {
  const m = new Map<number, number>()
  for (const e of l ?? []) if (e.snap.kid) m.set(e.snap.kid, (m.get(e.snap.kid) ?? 0) + e.qty)
  return m
}
const place = (n: number) => (!n ? 'Top' : n === 1 ? 'Vincitore' : `${n}° posto`)
const when = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' }) : '')

export function YgoFormats({ view: raw }: { view: string }) {
  const view: View = raw === 'mazzi' || raw === 'banlist' ? raw : 'archetipi'
  const [, go] = useLocation()
  const [format, setFormat] = useFormat()
  return (
    <>
      <header className="head"><Back to="/competitivo" /><div className="grow"><h1>Yu-Gi-Oh!</h1></div></header>
      <div className="stack">
        <FormatPicker value={format} onChange={setFormat} />
        <Segmented label="Cosa vedere" value={view} onChange={(v) => go(`/competitivo/ygo/${v}`, { replace: true })} options={[{ id: 'archetipi', label: 'Archetipi' }, { id: 'mazzi', label: 'Mazzi top' }, { id: 'banlist', label: 'Banned list' }]} />
      </div>
      <div style={{ marginTop: '1.25rem' }}>{view === 'banlist' ? <Bans key={format} format={format} /> : <Meta key={format} format={format} view={view} onFormat={setFormat} />}</div>
      <Credit />
    </>
  )
}
const Credit = () => <p className="small muted" style={{ textAlign: 'center', marginTop: '2rem' }}>Formati, statistiche e liste di <a href="https://formatlibrary.com" target="_blank" rel="noreferrer">Format Library</a></p>

/** La carta che rappresenta l'archetipo: la più giocata tra quelle col suo nome, altrimenti la più giocata. */
function coverOf(t: Archetype, cat: YgoCatalog): Card | undefined {
  const ids = [...(t.sum?.m ?? []), ...(t.sum?.e ?? [])].map((u) => u[0])
  const pool = (ids.length ? ids : (t.decks[0]?.y.slice(0, 2).flat() ?? [])).flatMap((id) => cat.byKid.get(id)?.[0] ?? [])
  const words = t.n.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  const score = (c: Card) => words.filter((w) => `${c.name} ${c.archetype ?? ''}`.toLowerCase().includes(w.replace(/s$/, ''))).length * 2 + Number(c.kind.startsWith('Mostro'))
  return pool.map((c, i) => ({ c, s: score(c) * 100 - i })).sort((a, b) => b.s - a.s)[0]?.c
}

function Meta({ format, view, onFormat }: { format: string; view: View; onFormat: (id: string) => void }) {
  const r = useAsync(async () => {
    const [meta, cat] = await Promise.all([loadFormatMeta(format), loadYgo()])
    const total = meta.types.reduce((n, t) => n + t.k, 0)
    const { formats } = await loadFormats()
    const latest = [...formats].filter((f) => f.k > 0 && f.d).sort((a, b) => b.d.localeCompare(a.d))[0]
    return { latest, current: !formats.find((f) => f.s === format)?.d, meta, cat, total, covers: new Map(meta.types.map((t) => [t.n, coverOf(t, cat)])) }
  }, [format])
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ d: TopDeck; t: string } | null>(null)
  const [shown, setShown] = useState(false)
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <TileSkeletons />
  const { meta, total, covers } = r.data
  const { latest, current } = r.data
  if (!meta.types.length && current && latest) return <Empty title="Il formato attuale è diviso per periodo" action={<button className="btn primary" onClick={() => onFormat(latest.s)}>Apri {latest.n}</button>}>Format Library raccoglie i tornei recenti sotto il nome del mazzo o del set che ha segnato quei mesi. Il più recente con mazzi piazzati è {latest.n}.</Empty>
  if (!meta.types.length) return <Empty title="Nessun torneo registrato">Format Library non ha ancora mazzi piazzati per questo formato. La banned list c'è comunque.</Empty>
  if (view === 'mazzi') {
    const decks = meta.types.flatMap((t) => t.decks.map((d) => ({ d, t: t.n }))).sort((a, b) => b.d.d.localeCompare(a.d.d) || a.d.p - b.d.p)
    const list = decks.filter((x) => matchesText(`${x.t} ${x.d.e}`, q))
    if (!decks.length) return <Empty title="Liste in arrivo">Le liste complete si scaricano poche alla volta ogni notte, partendo dai formati più giocati. Per questo formato non ci sono ancora.</Empty>
    return (
      <div className="stack">
        {decks.length > 8 && <SearchField value={q} onChange={setQ} placeholder="Archetipo o torneo" />}
        <div className="list">
          {list.map(({ d, t }) => (
            <button key={d.id} className="item" onClick={() => (setOpen({ d, t }), setShown(true))}>
              <span className="thumb-img">{covers.get(t) && <CardImage card={covers.get(t)!} />}</span>
              <span className="grow"><span className="t">{t}</span><span className="small muted" style={{ display: 'block' }}>{d.e}</span></span>
              <span className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><b>{place(d.p)}</b><br /><span className="muted">{when(d.d)}</span></span>
            </button>
          ))}
        </div>
        {!list.length && <Empty title="Nessun mazzo trovato" />}
        <DeckSheet open={shown} onClose={() => setShown(false)} state={open} format={format} name={meta.n} />
      </div>
    )
  }
  const list = meta.types.filter((t) => matchesText(t.n, q))
  return (
    <div className="stack">
      {meta.types.length > 8 && <SearchField value={q} onChange={setQ} placeholder="Cerca un archetipo" />}
      <p className="small muted">Quante volte compaiono tra i {int(total)} migliori piazzamenti raccolti.</p>
      <div className="grid">
        {list.map((t) => {
          const c = covers.get(t.n)
          const body = (
            <span className="hit">
              {c ? <CardImage card={c} /> : <span className="card-img"><span className="card-face"><b>{t.n}</b></span></span>}
              <span><span className="name ellipsis" style={{ display: 'block' }}>{t.n}</span><span className="small muted num" style={{ display: 'block' }}>{t.k} top, {Math.max(1, Math.round((t.k / total) * 100))}%</span></span>
            </span>
          )
          return <Link key={t.n} href={`/competitivo/ygo/${format}/${encodeURIComponent(t.n)}`} className="tile" style={{ color: 'inherit' }}>{body}</Link>
        })}
      </div>
      {!list.length && <Empty title="Nessun archetipo con questo nome" />}
    </div>
  )
}

export function YgoArchetype({ format, type }: { format: string; type: string }) {
  const [view, setView] = useSession<'cards' | 'deck' | 'tops'>('y.view', 'cards')
  const r = useAsync(async () => {
    const [meta, cat, rules] = await Promise.all([loadFormatMeta(format), loadYgo(), loadRules(format)])
    const t = meta.types.find((x) => x.n === type)
    return { cat, rules, t, name: meta.n, total: meta.types.reduce((n, x) => n + x.k, 0), cover: t && coverOf(t, cat) }
  }, [format, type])
  const mine = kidsOf(useMine())
  const open = useOpenCard()
  const [deck, setDeck] = useState<{ d: TopDeck; t: string } | null>(null)
  const [shown, setShown] = useState(false)
  const average = useMemo(() => {
    const s = r.data?.t?.sum
    if (!s) return null
    const max = (id: number) => r.data!.rules?.limit.get(id) ?? 3
    return ygoLines(r.data!.cat, [['main', averageList(s.m, 40, max)], ['extra', averageList(s.e, 15, max)], ['side', averageList(s.s, 15, max)]], new Set())
  }, [r.data])
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <TileSkeletons />
  const { t, cat, name, total, cover, rules } = r.data
  if (!t) return <Empty title="Archetipo non trovato in questo formato" action={<Link className="btn" href="/competitivo/ygo/archetipi">Torna agli archetipi</Link>} />
  const link = `https://formatlibrary.com/deckTypes/${encodeURIComponent(t.n.toLowerCase().replace(/ /g, '-'))}?format=${encodeURIComponent(name.toLowerCase().replace(/ /g, '_'))}`
  const later = <Empty title="Dati in arrivo" action={<a className="btn" href={link} target="_blank" rel="noreferrer"><ExternalLink /> Apri su Format Library</a>}>I dettagli si scaricano pochi alla volta ogni notte, dai formati e dagli archetipi più giocati. Questo non è ancora arrivato.</Empty>
  return (
    <>
      <header className="head" style={{ marginBottom: '0.75rem' }}><Back to="/competitivo/ygo/archetipi" /></header>
      <section className="felt cmd-hero">
        {cover ? <button aria-label={`Apri ${cover.name}`} onClick={() => open(cover)}><CardImage card={cover} eager /></button> : <span className="card-img" />}
        <div>
          <h1>{t.n}</h1>
          <p className="small muted" style={{ marginTop: '0.35rem' }}>{[name, t.c].filter(Boolean).join(' · ')}</p>
          <div className="facts" style={{ marginTop: '0.9rem', gridTemplateColumns: 'repeat(auto-fit, minmax(4.6rem, 1fr))', gap: '0.6rem 0.8rem' }}>
            <div className="fact"><div className="k">Mazzi top</div><div className="v">{t.k}</div></div>
            <div className="fact"><div className="k">Dei piazzati</div><div className="v">{Math.max(1, Math.round((t.k / total) * 100))}%</div></div>
          </div>
        </div>
      </section>
      <div style={{ margin: '1.1rem 0' }}><Segmented label="Vista" value={view} onChange={setView} options={[{ id: 'cards', label: 'Carte giocate' }, { id: 'deck', label: 'Mazzo medio' }, { id: 'tops', label: `Mazzi top${t.decks.length ? ` ${t.decks.length}` : ''}` }]} /></div>
      {view === 'cards' && (t.sum ? (
        <>
          {([['Main Deck', t.sum.m], ['Extra Deck', t.sum.e], ['Side Deck', t.sum.s]] as const).map(([title, l]) => l.length > 0 && <UsageRow key={title} title={title} list={l} cat={cat} mine={mine} />)}
        </>
      ) : later)}
      {view === 'deck' && (average ? (
        <div className="stack">
          <p className="muted" style={{ textWrap: 'pretty' }}>Le 40 carte più probabili tra tutti i mazzi {t.n} registrati: un punto di partenza, non una lista che ha vinto.</p>
          <DeckView lines={average} rules={rules} format={format} name={`${t.n} ${name}`} />
        </div>
      ) : later)}
      {view === 'tops' && (t.decks.length ? (
        <div className="list">
          {t.decks.map((d) => (
            <button key={d.id} className="item" onClick={() => (setDeck({ d, t: t.n }), setShown(true))}>
              <span className="grow"><span className="t">{place(d.p)}</span><span className="small muted" style={{ display: 'block' }}>{d.e}</span></span>
              <span className="small muted">{when(d.d)}</span>
            </button>
          ))}
        </div>
      ) : later)}
      <DeckSheet open={shown} onClose={() => setShown(false)} state={deck} format={format} name={name} />
      <Credit />
    </>
  )
}

function UsageRow({ title, list, cat, mine }: { title: string; list: Usage[]; cat: YgoCatalog; mine: Map<number, number> }) {
  const [full, setFull] = useState(false)
  const open = useOpenCard()
  const owned = useOwned()
  const tile = (u: Usage) => {
    const prints = cat.byKid.get(u[0])
    const c = prints && (prints.find((x) => owned?.has(x.id)) ?? choosePrint(cat, u[0]))
    if (!c) return null
    return (
      <button key={u[0]} className="tile" onClick={() => open(c)}>
        <span className="pic hit"><CardImage card={c} />{mine.has(c.kid!) && <span className="badge">Ne hai {mine.get(c.kid!)}</span>}</span>
        <span>
          <span className="name ellipsis" style={{ display: 'block' }}>{c.name}</span>
          <span className="small muted num" style={{ display: 'block' }}>{Math.round(share(u))}% dei mazzi</span>
          <span className="small muted num" style={{ display: 'block' }}>in media {average(u).toLocaleString('it-IT', { maximumFractionDigits: 1 })} {average(u) < 1.05 ? 'copia' : 'copie'}</span>
        </span>
      </button>
    )
  }
  return (
    <section className="section">
      <div className="title"><h2>{title}</h2>{list.length > 6 && <button className="small" style={{ color: 'var(--accent)', fontWeight: 600, minHeight: '2rem' }} onClick={() => setFull(!full)}>{full ? 'Riduci' : `Tutte ${list.length}`}</button>}</div>
      {full ? <div className="grid dense">{list.map(tile)}</div> : <div className="hscroll">{list.slice(0, 24).map(tile)}</div>}
    </section>
  )
}

function DeckSheet({ open, onClose, state, format, name }: { open: boolean; onClose: () => void; state: { d: TopDeck; t: string } | null; format: string; name: string }) {
  const r = useAsync(async () => {
    if (!state) return null
    const [cat, rules] = await Promise.all([loadYgo(), loadRules(format)])
    const [m, e, s] = state.d.y
    return { rules, lost: [...m, ...e, ...s].filter((id) => !cat.byKid.has(cat.resolve(id))).length, lines: ygoLines(cat, [['main', tally(m)], ['extra', tally(e)], ['side', tally(s)]]) }
  }, [state?.d.id, format])
  return (
    <Sheet open={open} onClose={onClose} title={state ? `${state.t}, ${place(state.d.p).toLowerCase()}` : ''} wide>
      {state && (
        <div className="stack">
          <p className="small muted">{[state.d.e, when(state.d.d)].filter(Boolean).join(', ')}. <a href={`https://formatlibrary.com/decks/${state.d.id}`} target="_blank" rel="noreferrer">Vedi l'originale</a></p>
          {!!r.data?.lost && <p className="note">{r.data.lost === 1 ? 'Una carta non è riconosciuta' : `${r.data.lost} carte non sono riconosciute`} dal catalogo e qui non {r.data.lost === 1 ? 'compare' : 'compaiono'}: guarda la lista originale.</p>}
          {r.data ? <DeckView lines={r.data.lines} rules={r.data.rules} format={format} name={`${state.t} ${name}`} /> : <TileSkeletons n={9} />}
        </div>
      )}
    </Sheet>
  )
}

/** Una lista confrontata con la collezione, da salvare tra i propri mazzi. */
function DeckView({ lines, rules, format, name }: { lines: DeckLine[]; rules?: YgoRules; format: string; name: string }) {
  const { coef } = useSettings()
  const entries = useMine()
  const open = useOpenCard()
  const toast = useToast()
  const [, go] = useLocation()
  const [only, setOnly] = useState(false)
  const d = useMemo((): Deck => ({ id: '', game: 'ygo', name, format, lines, anyPrint: true, added: 0 }), [lines, format, name])
  const s = useMemo(() => (entries ? deckState(d, entries, appraiser(undefined, coef), rules) : null), [d, entries, coef, rules])
  if (!s) return null
  const whole = lines.reduce((n, l) => n + bestPrice(l.snap) * l.qty, 0)
  const groups = GROUPS.map((g) => [g, s.rows.filter((r) => groupOf(r.line) === g && (!only || r.missing))] as const).filter(([, l]) => l.length)
  const all = s.rows.map((r) => ({ line: r.line, qty: r.line.qty }))
  const need = s.rows.filter((r) => r.missing).map((r) => ({ line: { ...r.line, zone: 'main' as const }, qty: r.missing }))
  const copy = async (text: string, done: string) => (await navigator.clipboard.writeText(text), toast(done))
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="panel facts">
        <div className="fact"><div className="k">Mazzo intero</div><div className="v">{eurRound(whole)}</div></div>
        <div className="fact"><div className="k">Ti mancano</div><div className="v">{s.missing ? eurRound(s.cost) : 'Nessuna'}</div></div>
        <div className="fact"><div className="k">Carte che hai</div><div className="v">{s.have} di {s.have + s.missing}</div></div>
      </div>
      <div className="chips">
        <Chip onClick={async () => { const id = await createDeck('ygo', name, format, lines); go(`/mazzi/${id}`); toast('Salvato in Raccolte, Mazzi') }}><LibraryBig /> Salva nei miei mazzi</Chip>
        <Chip on={only} onClick={() => setOnly(!only)}>Solo mancanti</Chip>
        {need.length > 0 && <Chip onClick={() => copy(deckText(need).replace(/^Main Deck\n/, ''), `${s.missing} carte da comprare copiate`)}><Copy /> Copia da comprare</Chip>}
        <Chip onClick={() => copy(toYdk(all), 'Mazzo copiato in formato YDK')}><Copy /> Copia YDK</Chip>
      </div>
      {groups.map(([g, rows]) => (
        <section key={g} className="deck-section">
          <div className="title"><h2>{g}</h2><span className="small muted num">{rows.reduce((n, r) => n + r.line.qty, 0)}</span></div>
          <div className="grid dense">{rows.map((r) => <Slot key={r.line.card + r.line.zone} r={r} onOpen={() => open(r.line.snap)} />)}</div>
        </section>
      ))}
      <p className="small muted">In grigio quelle che non hai. I prezzi sono della stampa meno cara.</p>
    </div>
  )
}
const Slot = ({ r, onOpen }: { r: DeckRow; onOpen: () => void }) => (
  <button className={`tile ${r.owned ? '' : 'ghost'}`} onClick={onOpen} aria-label={`${r.line.qty} ${r.line.snap.name}, ne hai ${r.owned}`}>
    <span className="pic hit"><CardImage card={r.line.snap} /><span className="badge">{r.missing && r.owned ? `${r.owned}/${r.line.qty}` : `×${r.line.qty}`}</span></span>
    <span><span className="name ellipsis small" style={{ display: 'block' }}>{r.line.snap.name}</span><span className="small muted num">{priceText(r.price)}</span></span>
  </button>
)

function Bans({ format }: { format: string }) {
  const [q, setQ] = useState('')
  const [only, setOnly] = useState(false)
  const mine = kidsOf(useMine())
  const r = useAsync(async () => {
    const [cat, file, rules] = await Promise.all([loadYgo(), loadFormats(), loadRules(format)])
    const f = file.formats.find((x) => x.s === format)
    return { cat, rules, f, list: f && file.banlists[f.b] }
  }, [format])
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <TileSkeletons />
  const { cat, rules, f, list } = r.data
  if (rules?.points) return <Points cat={cat} q={q} setQ={setQ} mine={mine} />
  if (!f || !list) return <Empty title="Banned list non ancora disponibile">Si scarica stanotte da Format Library.</Empty>
  const card = (id: number) => choosePrint(cat, id)
  const show = (ids: number[]) => ids.flatMap((id) => card(id) ?? []).filter((c) => matchesText(`${c.name} ${c.alt}`, q) && (!only || mine.has(c.kid!))).sort((a, b) => a.name.localeCompare(b.name))
  const parts = [[f.n === 'Traditional' ? 'Vietate altrove, qui una copia' : 'Vietate', 0, list.f], ['Limitate, una copia', 1, list.l], ['Semi-limitate, due copie', 2, list.s]] as const
  const changes = list.c.filter(([id]) => card(id) && matchesText(`${card(id)!.name} ${card(id)!.alt}`, q))
  return (
    <div className="stack">
      <SearchField value={q} onChange={setQ} placeholder="Cerca una carta nella lista" />
      {mine.size > 0 && <div className="chips"><Chip on={only} onClick={() => setOnly(!only)}>Solo quelle che ho</Chip></div>}
      {changes.length > 0 && !only && <Changes list={changes} card={(id) => card(id)!} />}
      {parts.map(([title, n, ids]) => {
        const l = show(ids)
        return l.length > 0 && (
          <section key={title} className="section" style={{ marginTop: '0.75rem' }}>
            <div className="title"><h2>{title}</h2><span className="small muted num">{l.length}</span></div>
            <div className="grid dense">{l.map((c) => <BanTile key={c.id} c={c} n={f.n === 'Traditional' && n === 0 ? 1 : n} have={mine.get(c.kid!)} />)}</div>
          </section>
        )
      })}
    </div>
  )
}
const WORD = ['vietata', 'limitata', 'semi-limitata', 'libera']
function Changes({ list, card }: { list: [number, number, number][]; card: (id: number) => Card }) {
  const open = useOpenCard()
  const [all, setAll] = useState(false)
  const sorted = [...list].sort((a, b) => b[2] - b[1] - (a[2] - a[1]))
  return (
    <section className="section" style={{ marginTop: '0.5rem' }}>
      <div className="title"><h2>Cosa è cambiato con questa lista</h2></div>
      <div className="list">
        {(all ? sorted : sorted.slice(0, 5)).map(([id, from, to]) => {
          const c = card(id)
          return (
            <button key={id} className="item" onClick={() => open(c)}>
              <span className="thumb-img"><CardImage card={c} /></span>
              <span className="grow"><span className="t">{c.name}</span><span className="small" style={{ display: 'block', color: to > from ? 'var(--up)' : 'var(--down)' }}>Da {WORD[from]} a {WORD[to]}</span></span>
              <span className="small muted num">{priceText(bestPrice(c))}</span>
            </button>
          )
        })}
      </div>
      {sorted.length > 5 && <button className="btn full" style={{ marginTop: '0.6rem' }} onClick={() => setAll(!all)}>{all ? 'Mostra meno' : `Tutti i ${sorted.length} cambi`}</button>}
    </section>
  )
}
function BanTile({ c, n, have, points }: { c: Card; n?: number; have?: number; points?: number }) {
  const open = useOpenCard()
  return (
    <button className="tile" onClick={() => open(c)} aria-label={`${c.name}, ${points ? `${points} punti` : LIMIT_LABEL[n!]}`}>
      <span className="pic hit"><CardImage card={c} />{have ? <span className="badge">Ne hai {have}</span> : null}<span className={`limit l${n ?? 'p'}`}>{points ?? (n || '✕')}</span></span>
      <span className="name ellipsis small">{c.name}</span>
    </button>
  )
}
function Points({ cat, q, setQ, mine }: { cat: YgoCatalog; q: string; setQ: (s: string) => void; mine: Map<number, number> }) {
  const all = useMemo(() => [...cat.byKid.keys()].filter((k) => cat.byKid.get(k)![0].points).map((k) => choosePrint(cat, k)!).sort((a, b) => b.points! - a.points! || a.name.localeCompare(b.name)), [cat])
  const list = all.filter((c) => matchesText(`${c.name} ${c.alt}`, q))
  const { n, sentinel } = useIncremental(list.length, q)
  return (
    <div className="stack">
      <p className="note">In Genesys nessuna carta è vietata: ognuna costa dei punti e il mazzo ne ha al massimo 100. I mostri Link e Pendulum non sono ammessi.</p>
      <SearchField value={q} onChange={setQ} placeholder="Cerca una carta" />
      <div className="grid dense">{list.slice(0, n).map((c) => <BanTile key={c.id} c={c} points={c.points} have={mine.get(c.kid!)} />)}</div>
      {sentinel}
      {!list.length && <Empty title={all.length ? 'Questa carta non costa punti' : 'Punti non ancora disponibili'} />}
    </div>
  )
}

/** Tutte le stampe di una carta e quante copie se ne possono giocare in ogni formato. */
export function YgoCardPage({ kid }: { kid: number }) {
  const owned = useOwned()
  const open = useOpenCard()
  const r = useAsync(async () => {
    const [cat, file] = await Promise.all([loadYgo(), loadFormats().catch(() => null)])
    const prints = cat.byKid.get(cat.resolve(kid)) ?? []
    const formats = await Promise.all((file?.formats ?? []).filter((f) => !prints[0]?.debut || !f.d || f.d >= prints[0].debut).map(async (f) => ({ f, n: (await loadRules(f.s))?.limit.get(kid) ?? 3 })))
    return { prints, formats: formats.filter((x) => x.f.pop || x.n < 3) }
  }, [kid])
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <TileSkeletons />
  const { prints, formats } = r.data
  const c = prints[0]
  if (!c) return <Empty title="Carta non trovata" />
  const sorted = [...prints].sort((a, b) => (bestPrice(a) || Infinity) - (bestPrice(b) || Infinity))
  return (
    <>
      <header className="head"><Back to="/prezzi" /><div className="grow"><h1 style={{ fontSize: '1.625rem' }}>{c.name}</h1><p className="sub">{[c.alt, c.kind].filter(Boolean).join(' · ')}</p></div></header>
      {formats.length > 0 && (
        <section>
          <div className="title"><h2 className="ct">Dove si può giocare</h2></div>
          <div className="chips wrap">{formats.map(({ f, n }) => <span key={f.s} className="tag" style={{ padding: '0.35rem 0.6rem', color: n === 0 ? 'var(--down)' : n === 3 ? 'var(--up)' : undefined }}>{f.n}: {f.n === 'Genesys' ? `${c.points ?? 0} punti` : LIMIT_LABEL[n].toLowerCase()}</span>)}</div>
        </section>
      )}
      <section className="section">
        <div className="title"><h2>{sorted.length} {sorted.length === 1 ? 'stampa' : 'stampe'}</h2></div>
        <div className="list">
          {sorted.map((p) => (
            <button key={p.id} className="item" onClick={() => open(p)}>
              <span className="grow"><span className="t">{p.setName}</span><span className="small muted" style={{ display: 'block' }}>{[p.num, p.released.slice(0, 4), p.variants.map((v) => v.label).join(', ')].filter(Boolean).join(' · ')}</span></span>
              <span style={{ textAlign: 'right' }}><b className="num">{priceText(bestPrice(p))}</b>{owned?.get(p.id) ? <><br /><span className="tag ok">Ne hai {owned.get(p.id)}</span></> : null}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
