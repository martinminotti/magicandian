import { motion } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Copy, ExternalLink, LibraryBig } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { db } from '../data/db'
import { createDeck } from '../data/decks'
import { qtyIn, setLine, type DeckLine } from '../domain/deck'
import { averageDeck, commanderPage, type RecCard } from '../data/edhrec'
import { loadMeta } from '../data/files'
import { loadWins, useTopdeck } from '../data/topdeck'
import type { TourneyDeck } from '../domain/tournaments'
import { byName, collection, type Identifier } from '../data/scryfall'
import { BRACKETS, edhrecSlug } from '../domain/bracket'
import { bestPrice } from '../domain/filters'
import { eur, eurRound, int, priceText } from '../domain/money'
import type { Card } from '../domain/types'
import { CardImage, useOpenCard } from '../ui/cards'
import { useAsync, useSession } from '../ui/hooks'
import { Chip, Empty, Failed, Segmented, Sheet, spring, useToast } from '../ui/kit'
import { stub } from './Commanders'

const useMine = () =>
  useLiveQuery(async () => {
    const s = new Set<string>()
    await db.entries.where('game').equals('mtg').each((e) => void s.add(e.snap.name.split(' // ')[0].toLowerCase()))
    return s
  }, [])
const has = (mine: Set<string> | undefined, name: string) => !!mine?.has(name.split(' // ')[0].toLowerCase())

export function Commander({ name }: { name: string }) {
  const [, go] = useLocation()
  const [bracket, setBracket] = useSession('m.bracket', 0)
  const [view, setView] = useSession<'cards' | 'deck' | 'wins'>('m.view', 'cards')
  const card = useAsync(async () => byName(await collection([{ name: name.split(' // ')[0] }]), name.split(' // ')[0]) ?? null, [name])
  const all = useAsync(() => commanderPage(name), [name])
  const page = useAsync(() => (bracket ? commanderPage(name, bracket) : commanderPage(name)), [name, bracket], true)
  const open = useOpenCard()
  const counts = all.data?.brackets ?? {}
  const decks = all.data?.decks || Object.values(counts).reduce((a, b) => a + b, 0)
  return (
    <>
      <header className="head" style={{ marginBottom: '0.75rem' }}>
        <button className="icon-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : go('/competitivo/commander'))}><ArrowLeft /></button>
      </header>
      <section className="felt cmd-hero">
        {card.data ? <button aria-label={`Apri ${name}`} onClick={() => open(card.data!)}><CardImage card={card.data} eager /></button> : <CardImage card={stub('00000000-0000-0000-0000-000000000000', name)} eager />}
        <div>
          <h1>{name.split(' // ')[0]}</h1>
          <p className="small muted" style={{ marginTop: '0.35rem' }}>{card.data?.kind}</p>
          <div className="facts" style={{ marginTop: '0.9rem', gridTemplateColumns: 'repeat(auto-fit, minmax(4.6rem, 1fr))', gap: '0.6rem 0.8rem' }}>
            {decks > 0 && <div className="fact"><div className="k">Mazzi</div><div className="v">{int(decks)}</div></div>}
            {all.data?.rank && <div className="fact"><div className="k">Posizione</div><div className="v">{int(all.data.rank)}ª</div></div>}
            {card.data && bestPrice(card.data) > 0 && <div className="fact"><div className="k">Prezzo</div><div className="v">{eur(bestPrice(card.data))}</div></div>}
          </div>
        </div>
      </section>

      <div className="stack" style={{ marginTop: '1.1rem' }}>
        <div className="brackets" role="group" aria-label="Bracket">
          {[{ n: 0, name: 'Tutti', hint: 'Tutti i livelli di gioco insieme' }, ...BRACKETS].map((b) => (
            <button key={b.n} aria-pressed={bracket === b.n} aria-label={b.n ? `Bracket ${b.n}, ${b.name}` : 'Tutti i bracket'} onClick={() => setBracket(b.n)}>
              {bracket === b.n && <motion.i layoutId="bracket" className="thumb" transition={spring} />}
              <b>{b.n || '∗'}</b>
              <span>{b.n ? (counts[b.n] ? int(counts[b.n]) : '–') : 'Tutti'}</span>
            </button>
          ))}
        </div>
        <p className="small muted">{bracket ? <><b>Bracket {bracket}, {BRACKETS[bracket - 1].name}.</b> {BRACKETS[bracket - 1].hint}.</> : 'Scegli un bracket per vedere solo i mazzi di quel livello. Il numero sotto è quanti ce ne sono.'}</p>
        <Segmented label="Vista" value={view} onChange={setView} options={[{ id: 'cards', label: 'Carte giocate' }, { id: 'deck', label: 'Mazzo medio' }, { id: 'wins', label: 'Mazzi vincenti' }]} />
      </div>

      <div style={{ marginTop: '1.25rem' }}>
        {view === 'cards' && (page.error ? <Failed error={page.error} retry={page.retry} /> : !page.data ? <div className="skeleton" style={{ height: '20rem' }} /> : (
          <div style={{ opacity: page.loading ? 0.6 : 1 }}>
            {page.data.lists.map((l) => <Row key={l.tag} title={l.title} cards={l.cards} />)}
            {!page.data.lists.length && <Empty title="Ancora nessun dato per questo bracket" />}
            {!!page.data.similar.length && (
              <section className="section">
                <div className="title"><h2>Commander simili</h2></div>
                <div className="chips wrap">{page.data.similar.map((s) => <Chip key={s} onClick={() => go(`/competitivo/commander/${encodeURIComponent(s)}`)}>{s}</Chip>)}</div>
              </section>
            )}
          </div>
        ))}
        {view === 'deck' && <AverageDeck name={name} bracket={bracket} />}
        {view === 'wins' && <Wins name={name} bracket={bracket} />}
      </div>
      <p className="small muted" style={{ textAlign: 'center', marginTop: '2rem' }}>Statistiche di <a href={`https://edhrec.com/commanders/${edhrecSlug(name)}`} target="_blank" rel="noreferrer">EDHREC</a></p>
    </>
  )
}

function Row({ title, cards }: { title: string; cards: RecCard[] }) {
  const [full, setFull] = useState(false)
  const [n, setN] = useState(24)
  const show = useShowCard()
  const mine = useMine()
  const tile = (c: RecCard) => (
    <button key={c.id} className="tile" onClick={() => show(c.name)}>
      <span className="pic hit">
        <CardImage card={stub(c.id, c.name)} />
        {has(mine, c.name) && <span className="badge">Ce l'hai</span>}
      </span>
      <span>
        <span className="name ellipsis" style={{ display: 'block' }}>{c.name.split(' // ')[0]}</span>
        <span className="small muted num" style={{ display: 'block' }}>{Math.round(c.share * 100)}% dei mazzi</span>
        {c.synergy !== null && Math.abs(c.synergy) >= 0.05 && <span className="small num" style={{ color: c.synergy > 0 ? 'var(--up)' : 'var(--ink-3)' }}>Sinergia {c.synergy > 0 ? '+' : ''}{Math.round(c.synergy * 100)}%</span>}
      </span>
    </button>
  )
  return (
    <section className="section">
      <div className="title"><h2>{title}</h2>{cards.length > 6 && <button className="small" style={{ color: 'var(--accent)', fontWeight: 600, minHeight: '2rem' }} onClick={() => setFull(!full)}>{full ? 'Riduci' : `Tutte ${cards.length}`}</button>}</div>
      {full ? <div className="grid dense">{cards.map(tile)}</div> : <div className="hscroll" onScroll={(e) => e.currentTarget.scrollLeft > 400 && n < cards.length && setN(cards.length)}>{cards.slice(0, n).map(tile)}</div>}
    </section>
  )
}

/** Apre la scheda completa a partire dal solo nome. */
function useShowCard() {
  const open = useOpenCard()
  const toast = useToast()
  return async (name: string) => {
    try {
      const c = byName(await collection([{ name: name.split(' // ')[0] }]), name.split(' // ')[0])
      if (c) open(c)
      else toast('Carta non trovata su Scryfall')
    } catch {
      toast('Non riesco a caricare la carta')
    }
  }
}

interface Line {
  name: string
  qty: number
  type?: string
}
const TYPE_IT: Record<string, string> = { Creature: 'Creature', Instant: 'Istantanei', Sorcery: 'Stregonerie', Artifact: 'Artefatti', Enchantment: 'Incantesimi', Planeswalker: 'Planeswalker', Battle: 'Battaglie', Land: 'Terre' }
const typeOf = (kind: string) => ['Land', 'Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment'].find((t) => kind.split(' // ')[0].includes(t)) ?? 'Artifact'
const BASIC = /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/

function DeckList({ commander, lines }: { commander: string[]; lines: Line[] }) {
  const toast = useToast()
  const open = useOpenCard()
  const mine = useMine()
  const [, go] = useLocation()
  const [only, setOnly] = useState(false)
  const [share, setShare] = useState(0)
  const key = lines.map((l) => l.name).join('|')
  const prices = useAsync(() => collection([...commander, ...lines.map((l) => l.name)].map((n): Identifier => ({ name: n.split(' // ')[0] })), setShare), [key])
  const meta = useAsync(loadMeta, [])
  const at = (n: string): Card | undefined => prices.data && byName(prices.data, n.split(' // ')[0])
  const cost = (l: Line) => (BASIC.test(l.name) ? 0 : bestPrice(at(l.name) ?? stub('', '')) * l.qty)
  const total = lines.reduce((s, l) => s + cost(l), 0) + commander.reduce((s, n) => s + cost({ name: n, qty: 1 }), 0)
  const need = [...commander.map((name) => ({ name, qty: 1 })), ...lines].filter((l) => !has(mine, l.name) && !BASIC.test(l.name))
  const missing = need.reduce((s, l) => s + cost(l), 0)
  const gc = new Set(meta.data?.gameChangers ?? [])
  const changers = lines.filter((l) => gc.has(l.name)).length
  const groups = useMemo(() => {
    const m = new Map<string, Line[]>()
    for (const l of lines) {
      const t = l.type ?? typeOf(at(l.name)?.kind ?? '')
      m.set(t, [...(m.get(t) ?? []), l])
    }
    return Object.keys(TYPE_IT).flatMap((t) => (m.has(t) ? [[t, m.get(t)!] as const] : []))
    // eslint-disable-next-line
  }, [key, prices.data])
  const copy = async (list: Line[], text: string) => {
    await navigator.clipboard.writeText(list.map((l) => `${l.qty} ${l.name}`).join('\n'))
    toast(text)
  }
  const save = async () => {
    let list: DeckLine[] = []
    for (const [l, zone] of [...commander.map((name) => [{ name, qty: 1 }, 'commander'] as const), ...lines.map((l) => [l, 'main'] as const)]) {
      const c = at(l.name)
      if (c) list = setLine(list, c, zone, qtyIn(list, c.id, zone) + l.qty)
    }
    const id = await createDeck('mtg', commander.map((n) => n.split(' // ')[0]).join(' e '), 'commander', list)
    go(`/mazzi/${id}`)
    toast('Salvato in Raccolte, Mazzi')
  }
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="panel">
        <div className="facts">
          <div className="fact"><div className="k">Mazzo intero</div><div className="v">{prices.data ? eurRound(total) : `${Math.round(share * 100)}%`}</div></div>
          <div className="fact"><div className="k">Ti mancano</div><div className="v">{prices.data ? eurRound(missing) : '…'}</div></div>
          <div className="fact"><div className="k">Carte che hai</div><div className="v">{lines.length + commander.length - need.length - lines.filter((l) => BASIC.test(l.name)).length}</div></div>
          {gc.size > 0 && <div className="fact"><div className="k">Game Changer</div><div className="v">{changers}</div></div>}
        </div>
        {prices.error && <p className="small muted" style={{ marginTop: '0.8rem' }}>Prezzi non disponibili ora. {prices.error}</p>}
      </div>
      <div className="chips">
        <Chip on={only} onClick={() => setOnly(!only)}>Solo mancanti</Chip>
        <Chip onClick={() => copy([...commander.map((name) => ({ name, qty: 1 })), ...lines], 'Lista del mazzo copiata')}><Copy /> Copia mazzo</Chip>
        <Chip onClick={() => copy(need, `${need.length} carte da comprare copiate`)}><Copy /> Copia da comprare</Chip>
        {prices.data && <Chip onClick={save}><LibraryBig /> Salva nei miei mazzi</Chip>}
      </div>
      <div className="panel deck-cols">
        {groups.map(([t, l]) => {
          const shown = only ? l.filter((x) => need.includes(x)) : l
          return shown.length ? (
            <div key={t} className="deck-group">
              <h3>{TYPE_IT[t]} <span className="num">{shown.reduce((s, x) => s + x.qty, 0)}</span></h3>
              {shown.map((x) => {
                const c = at(x.name)
                return (
                  <button key={x.name} className="deck-line" disabled={!c} onClick={() => c && open(c)}>
                    <span className="q">{x.qty}</span>
                    <span className="grow ellipsis" style={{ color: has(mine, x.name) ? 'var(--up)' : undefined }}>{x.name.split(' // ')[0]}{gc.has(x.name) && <span className="tag" style={{ marginLeft: '0.4rem' }}>GC</span>}</span>
                    <span className="small muted num">{BASIC.test(x.name) ? '' : c ? priceText(bestPrice(c)) : ''}</span>
                  </button>
                )
              })}
            </div>
          ) : null
        })}
      </div>
      <p className="small muted">In verde le carte che possiedi. Prezzi della stampa di riferimento, le terre base non si contano.</p>
    </div>
  )
}

function AverageDeck({ name, bracket }: { name: string; bracket: number }) {
  const d = useAsync(() => averageDeck(name, bracket), [name, bracket], true)
  if (d.error) return <Failed error={d.error} retry={d.retry} />
  if (!d.data) return <div className="skeleton" style={{ height: '20rem' }} />
  return (
    <div style={{ opacity: d.loading ? 0.6 : 1 }} className="stack">
      <p className="muted" style={{ textWrap: 'pretty' }}>La lista che riassume {bracket ? `i mazzi di bracket ${bracket}` : 'tutti i mazzi'} con questo Commander: un buon punto di partenza.</p>
      <DeckList commander={d.data.commander} lines={d.data.cards} />
    </div>
  )
}

const face = (n: string) => n.split(' // ')[0]
const place = (n: number) => (n === 1 ? 'Vincitore' : `${n}° posto`)

function Wins({ name, bracket }: { name: string; bracket: number }) {
  const config = useTopdeck()
  const [, go] = useLocation()
  const [share, setShare] = useState(0)
  const wins = useAsync(() => loadWins(setShare), [config])
  const data = wins.data?.data
  const [open, setOpen] = useState<TourneyDeck | null>(null)
  const [shown, setShown] = useState(false)
  const list = useMemo(() => {
    const all = Object.entries(data?.decks ?? {}).filter(([k]) => k.split(' / ').some((n) => face(n) === face(name)))
    return all.flatMap(([k, l]) => l.map((d) => ({ d, k }))).sort((a, b) => b.d.b - a.d.b || a.d.p - b.d.p || b.d.n - a.d.n)
  }, [data, name])
  if (wins.error) return <Failed error={wins.error} retry={wins.retry} />
  if (!wins.data || !data)
    return (
      <div className="panel stack">
        <span className="muted">{config.key ? 'Scarico gli ultimi tornei. Solo la prima volta del giorno può volerci un po’.' : 'Cerco i tornei…'}</span>
        <span className="progress"><i style={{ width: `${Math.max(5, share * 100)}%` }} /></span>
      </div>
    )
  const shownList = bracket ? list.filter((x) => x.d.b === bracket) : list
  const link = <a className="btn" href={`https://edhtop16.com/commander/${encodeURIComponent(name)}`} target="_blank" rel="noreferrer"><ExternalLink /> Tornei su EDHTop16</a>
  if (wins.data.source === 'none')
    return (
      <Empty title="Accendi i mazzi vincenti" action={<><button className="btn primary" onClick={() => go('/impostazioni')}>Aggiungi la chiave</button>{link}</>}>
        I risultati arrivano da TopDeck.gg con una chiave gratuita, da incollare nelle impostazioni. Nel frattempo trovi i piazzamenti su EDHTop16.
      </Empty>
    )
  if (!shownList.length) return <Empty title={bracket && list.length ? `Nessun piazzamento in bracket ${bracket}` : wins.data.source === 'nightly' ? 'Nessun piazzamento negli ultimi sei mesi' : 'Nessun piazzamento nei tornei recenti'} action={link}>{bracket && list.length ? `Ce ne sono ${list.length} in altri bracket.` : 'Questo Commander non è arrivato in fondo a un torneo registrato.'}</Empty>
  let group = -1
  const names = data.names
  return (
    <>
      <div className="list">
        {shownList.map(({ d, k }, i) => {
          const head = d.b !== group ? (group = d.b) : 0
          return (
            <div key={i}>
              {head > 0 && <div style={{ padding: '1rem 1rem 0.3rem' }}><b>Bracket {head}, {BRACKETS[head - 1].name}</b>{head < 5 && <span className="small muted"> stimato dai Game Changer</span>}</div>}
              <button className="item" disabled={!d.c.length} onClick={() => (setOpen(d), setShown(true))}>
                <span className="grow">
                  <span className="t">{place(d.p)}</span> <span className="muted">su {d.n}</span>
                  <span className="small muted" style={{ display: 'block' }}>{d.t}, {new Date(d.d * 1000).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' })}{k.includes(' / ') ? ` · con ${k.split(' / ').filter((n) => face(n) !== face(name)).join(', ')}` : ''}</span>
                </span>
                <span className="small muted num" style={{ textAlign: 'right' }}>{d.r[0]}V {d.r[1]}S {d.r[2]}P</span>
              </button>
            </div>
          )
        })}
      </div>
      <p className="small muted" style={{ textAlign: 'center', marginTop: '1rem' }}>Dati forniti da <a href="https://topdeck.gg" target="_blank" rel="noreferrer">TopDeck.gg</a></p>
      <Sheet open={shown} onClose={() => setShown(false)} title={open ? `${place(open.p)}, ${open.t}` : ''} wide>
        {open && <DeckList commander={[name]} lines={open.c.map((x) => (Array.isArray(x) ? { name: names[x[0]], qty: x[1] } : { name: names[x], qty: 1 }))} />}
      </Sheet>
    </>
  )
}
