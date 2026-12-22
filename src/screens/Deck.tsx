import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Check, Copy, CopyPlus, LibraryBig, Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { addMany, appraiser, type BulkItem } from '../data/collection'
import { db } from '../data/db'
import { createDeck, editDeck, putLine } from '../data/decks'
import { loadPokemon } from '../data/pokemon'
import { search } from '../data/scryfall'
import { loadRules, loadYgo } from '../data/yugioh'
import { allowed, inPool, isExtra, LIMIT_LABEL, onePrint, pointsOf, toYdk, type YgoRules } from '../domain/ygo'
import { deckState, deckText, formatOf, GROUPS, groupOf, matchesPrint, qtyIn, setLine, type Deck, type DeckRow, type Zone } from '../domain/deck'
import { bestPrice, matchesText } from '../domain/filters'
import { eurRound, int, priceText } from '../domain/money'
import type { Card, Entry } from '../domain/types'
import { CardImage, useOpenCard } from '../ui/cards'
import { haptic, useAsync, useDebounced, useSession, useSettings } from '../ui/hooks'
import { Chip, Empty, Failed, Ring, SearchField, Segmented, Sheet, Stepper, useIncremental, useToast } from '../ui/kit'
import { defaultValuation, ValuationButton, ValuationSheet } from '../ui/valuation'
import { AddAll } from './AddAll'
import { DeckEditor } from './Decks'

const short = (n: string) => n.split(' // ')[0]
const itemOf = (r: DeckRow): BulkItem => {
  const v = [...r.line.snap.variants].sort((a, b) => (a.price.now || Infinity) - (b.price.now || Infinity))[0]
  return { card: r.line.snap, finish: v?.code ?? 'nonfoil', qty: r.missing }
}

export function DeckScreen({ id }: { id: string }) {
  const [, go] = useLocation()
  const deck = useLiveQuery(async () => (await db.decks.get(id)) ?? null, [id])
  const entries = useLiveQuery(async () => (deck ? db.entries.where('game').equals(deck.game).toArray() : undefined), [deck?.game])
  if (deck === null) return <Empty title="Questo mazzo non c'è più" action={<button className="btn" onClick={() => go('/raccolte')}>Torna alle raccolte</button>} />
  return deck && entries ? <Inside d={deck} entries={entries} /> : null
}

function Inside({ d, entries }: { d: Deck; entries: Entry[] }) {
  const [, go] = useLocation()
  const toast = useToast()
  const { coef } = useSettings()
  const ygo = d.game === 'ygo'
  const rules = useAsync(async () => (ygo ? loadRules(d.format) : undefined), [ygo, d.format]).data
  const s = useMemo(() => deckState(d, entries, appraiser(d.value, coef), rules), [d, entries, coef, rules])
  const f = formatOf(d)
  const [only, setOnly] = useState(false)
  const [view, setView] = useSession<'list' | 'cards'>('d.view', 'list')
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState(false)
  const [valuing, setValuing] = useState(false)
  const [owning, setOwning] = useState(false)
  const [line, setLineOpen] = useState<{ card: string; zone: Zone } | null>(null)
  const [shown, setShown] = useState(false)
  const total = s.have + s.missing
  const need = s.rows.filter((r) => r.missing > 0 && r.line.zone !== 'maybe')
  const groups = useMemo(() => {
    const m = new Map<string, DeckRow[]>()
    for (const r of s.rows) if (!only || r.missing) m.set(groupOf(r.line), [...(m.get(groupOf(r.line)) ?? []), r])
    return GROUPS.flatMap((g) => (m.has(g) ? [[g, m.get(g)!.sort((a, b) => (a.line.snap.cmc ?? 0) - (b.line.snap.cmc ?? 0) || a.line.snap.name.localeCompare(b.line.snap.name))] as const] : []))
  }, [s, only])
  const active = line && s.rows.find((r) => r.line.card === line.card && r.line.zone === line.zone)

  const copy = async (missing: boolean) => {
    const cat = d.game === 'pkm' ? await loadPokemon().catch(() => null) : null
    const rows = missing ? need.map((r) => ({ line: { ...r.line, zone: 'main' as const }, qty: r.missing })) : s.rows.map((r) => ({ line: r.line, qty: r.line.qty }))
    await navigator.clipboard.writeText(deckText(rows, (set) => cat?.bySet.get(set)?.abbr ?? set))
    toast(missing ? `${int(s.missing)} carte da comprare copiate` : 'Lista del mazzo copiata')
  }
  const own = async (r: DeckRow) => {
    haptic()
    const undo = await addMany([itemOf(r)], d.value ?? defaultValuation())
    toast(`${short(r.line.snap.name)} aggiunta alla collezione`, () => void undo())
  }
  const remove = async () => {
    await db.decks.delete(d.id)
    go('/raccolte')
    toast('Mazzo eliminato', () => void db.decks.put(d))
  }
  const openLine = (r: DeckRow) => (setLineOpen({ card: r.line.card, zone: r.line.zone }), setShown(true))

  return (
    <>
      <header className="head">
        <button className="icon-btn" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : go('/raccolte'))}><ArrowLeft /></button>
        <div className="grow"><h1 style={{ fontSize: '1.625rem' }}>{d.name}</h1><p className="sub">{f.name}{rules?.banlist ? `, banned list ${rules.banlist}` : ''}</p></div>
        <button className="icon-btn" aria-label="Modifica mazzo" onClick={() => setEdit(true)}><Pencil /></button>
      </header>
      <section className="felt summary">
        <Ring share={total ? s.have / total : 0}>{total ? Math.floor((s.have / total) * 100) : 0}%<small>{s.have} di {total}</small></Ring>
        <div className="facts">
          <div className="fact"><div className="k">{s.missing ? 'Per finirlo' : 'Ti mancano'}</div><div className="v">{s.missing ? eurRound(s.cost) : 'Nessuna'}</div></div>
          <div className="fact"><div className="k">Possiedi</div><div className="v">{eurRound(s.value)}</div></div>
          {s.unpriced > 0 && <div className="small muted" style={{ gridColumn: '1 / -1' }}>{s.unpriced} mancanti senza prezzo, non contate</div>}
        </div>
        <ValuationButton value={d.value} onClick={() => setValuing(true)} />
      </section>

      <div className="stack" style={{ margin: '1.1rem 0' }}>
        <button className="btn primary full" onClick={() => setAdding(true)}><Plus /> Aggiungi carte</button>
        {d.lines.length > 0 && (
          <>
            {s.issues.length > 0 ? (
              <ul className="note" style={{ margin: 0, paddingLeft: '2rem' }}>{s.issues.map((i) => <li key={i}>{i}</li>)}</ul>
            ) : (
              <p className="note">{ygo ? rules ? <><b>Mazzo valido in {rules.name}.</b> {rules.points ? `${pointsOf(d.lines)} punti su ${rules.points}.` : 'Copie, banned list e date di uscita sono a posto.'}</> : 'Copie a posto. La banned list di questo formato non è disponibile ora.' : <><b>Il numero di carte e di copie è a posto.</b> Non controllo le carte bandite.</>}</p>
            )}
            <Segmented label="Vista" value={view} onChange={setView} options={[{ id: 'list', label: 'Elenco' }, { id: 'cards', label: 'Carte' }]} />
            <div className="chips">
              <Chip on={only} onClick={() => setOnly(!only)}>Solo mancanti</Chip>
              {need.length > 0 && <Chip onClick={() => setOwning(true)}><LibraryBig /> Le ho tutte</Chip>}
              {need.length > 0 && <Chip onClick={() => copy(true)}><Copy /> Copia da comprare</Chip>}
              <Chip onClick={() => copy(false)}><Copy /> Copia mazzo</Chip>
              {ygo && <Chip onClick={async () => (await navigator.clipboard.writeText(toYdk(s.rows.map((r) => ({ line: r.line, qty: r.line.qty })))), toast('Mazzo copiato in formato YDK'))}><Copy /> Copia YDK</Chip>}
              <Chip onClick={async () => { const n = await createDeck(d.game, `${d.name} copia`, d.format, d.lines); await editDeck(n, () => ({ anyPrint: d.anyPrint, value: d.value })); go(`/mazzi/${n}`); toast('Mazzo duplicato') }}><CopyPlus /> Duplica</Chip>
            </div>
          </>
        )}
      </div>

      {!d.lines.length && <Empty title="Il mazzo è vuoto">{d.format === 'commander' ? 'Inizia dal Commander: le ricerche dopo si limitano da sole ai suoi colori.' : ygo ? 'Cerca le carte: vedi solo quelle ammesse nel formato, con le copie permesse.' : 'Cerca le carte e tocca più per metterle nel mazzo.'}</Empty>}
      {only && d.lines.length > 0 && !groups.length && <Empty title="Non ti manca niente" />}

      <div className={view === 'list' ? 'deck-sections' : 'stack'} style={view === 'cards' ? { gap: '1.75rem' } : undefined}>
        {groups.map(([g, rows]) => (
          <section key={g} className="deck-section">
            <div className="title"><h2>{g}</h2><span className="small muted num">{rows.reduce((n, r) => n + r.line.qty, 0)}</span></div>
            {view === 'list' ? (
              <div className="list">{rows.map((r) => <Row key={r.line.card + r.line.zone} r={r} onOpen={() => openLine(r)} onOwn={() => own(r)} limit={ygo ? allowed(rules, r.line.snap) : 3} />)}</div>
            ) : (
              <div className="grid dense">
                {rows.map((r) => (
                  <button key={r.line.card + r.line.zone} className={`tile ${!r.basic && r.owned === 0 ? 'ghost' : ''}`} aria-label={`${r.line.qty} ${r.line.snap.name}, ${status(r)}`} onClick={() => openLine(r)}>
                    <span className="pic hit"><CardImage card={r.line.snap} /><span className="badge">{r.missing && r.owned ? `${r.owned}/${r.line.qty}` : `×${r.line.qty}`}</span></span>
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      {d.game === 'mtg' && s.size > 0 && <Curve curve={s.curve} />}

      <AddCards open={adding} onClose={() => setAdding(false)} d={d} entries={entries} rules={rules} />
      <DeckEditor open={edit} onClose={() => setEdit(false)} deck={d} onRemove={remove} />
      <ValuationSheet open={valuing} onClose={() => setValuing(false)} value={d.value} onChange={(value) => editDeck(d.id, () => ({ value }))} />
      <AddAll open={owning} onClose={() => setOwning(false)} items={need.map(itemOf)} value={d.value} note="Le copie che mancano al mazzo, nella stampa scelta." />
      <Sheet open={shown && !!active} onClose={() => setShown(false)} title={active ? short(active.line.snap.name) : ''}>
        {active && <LineDetail key={active.line.card + active.line.zone} d={d} r={active} onOwn={() => own(active)} onMove={(card, zone) => setLineOpen({ card, zone })} />}
      </Sheet>
    </>
  )
}

const status = (r: DeckRow) => (r.basic ? 'terra o energia base' : r.missing ? (r.owned ? `ne hai ${r.owned}, ne mancano ${r.missing}` : 'non ce l’hai') : 'ce l’hai')

function Row({ r, onOpen, onOwn, limit = 3 }: { r: DeckRow; onOpen: () => void; onOwn: () => void; limit?: number }) {
  const c = r.line.snap
  return (
    <div className="item" style={{ padding: 0 }}>
      <button className="row grow" style={{ padding: '0.55rem 0 0.55rem 1rem', gap: '0.8rem' }} onClick={onOpen}>
        <b className="num" style={{ width: '1.4rem', textAlign: 'right' }}>{r.line.qty}</b>
        <span className="thumb-img" style={{ width: '1.9rem' }}><CardImage card={c} /></span>
        <span className="grow">
          <span className="t ellipsis" style={{ display: 'block' }}>{short(c.name)}</span>
          <span className="small muted ellipsis" style={{ display: 'block' }}>{limit < 3 && <b style={{ color: limit ? 'var(--ink-2, inherit)' : 'var(--down)' }}>{LIMIT_LABEL[limit]} · </b>}{r.missing && r.owned ? `Ne hai ${r.owned} di ${r.line.qty}` : c.game === 'ygo' ? `${c.num} · ${c.setName}` : `${c.setName} ${c.num}`}</span>
        </span>
        <span className="small num" style={{ textAlign: 'right', color: r.missing ? 'var(--ink)' : 'var(--ink-3)' }}>{r.basic ? '' : priceText(r.price * (r.missing || r.line.qty))}</span>
      </button>
      {r.basic || !r.missing ? (
        <span style={{ width: '3.5rem', display: 'grid', placeItems: 'center', color: 'var(--up)' }}><Check size={20} strokeWidth={2.75} aria-label="Ce l'hai" /></span>
      ) : (
        <button style={{ width: '3.5rem', height: '3.25rem', display: 'grid', placeItems: 'center' }} aria-label={`Segna ${c.name} come posseduta`} onClick={onOwn}>
          <span style={{ width: '1.75rem', height: '1.75rem', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--sunk)' }}><Plus size={16} strokeWidth={2.75} /></span>
        </button>
      )}
    </div>
  )
}

const ZONES: Record<Zone, string> = { commander: 'Commander', main: 'Mazzo', extra: 'Extra', side: 'Side', maybe: 'Forse' }
const zonesOf = (d: Deck): Zone[] => (d.game === 'pkm' ? ['main', 'maybe'] : d.game === 'ygo' ? ['main', 'extra', 'side', 'maybe'] : d.format === 'commander' ? ['commander', 'main', 'maybe'] : ['main', 'side', 'maybe'])

function LineDetail({ d, r, onOwn, onMove }: { d: Deck; r: DeckRow; onOwn: () => void; onMove: (card: string, zone: Zone) => void }) {
  const open = useOpenCard()
  const c = r.line.snap
  const [prints, setPrints] = useState(false)
  const swap = async (next: Card, zone: Zone) => {
    await editDeck(d.id, (x) => {
      const rest = setLine(x.lines, c, r.line.zone, 0)
      return { lines: setLine(rest, next, zone, qtyIn(rest, next.id, zone) + r.line.qty) }
    })
    onMove(next.id, zone)
  }
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <div className="row" style={{ gap: '1.1rem', alignItems: 'flex-start' }}>
        <button style={{ width: '7.5rem', flex: 'none' }} aria-label="Apri la scheda della carta" onClick={() => open(c)}><CardImage card={c} eager /></button>
        <div className="grow stack">
          <div><div className="small muted">{c.setName} {c.num}</div><div className="num" style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.025em' }}>{priceText(r.price)}</div></div>
          <span className={`tag ${r.missing ? '' : 'ok'}`} style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{r.basic ? 'Sempre disponibile' : r.missing ? (r.owned ? `Ne hai ${r.owned} di ${r.line.qty}` : 'Non ce l’hai') : 'Ce l’hai'}</span>
          <Stepper label="Copie nel mazzo" value={r.line.qty} min={0} max={99} onChange={(n) => putLine(d.id, c, r.line.zone, n)} />
        </div>
      </div>
      {r.missing > 0 && <button className="btn primary" onClick={onOwn}><Plus /> {r.missing > 1 ? `Ho le ${r.missing} che mancano` : 'Ce l’ho'}</button>}
      <Segmented label="Dove sta" value={r.line.zone} onChange={(z) => z !== r.line.zone && swap(c, z)} options={zonesOf(d).filter((z) => d.game !== 'ygo' || z !== (isExtra(c) ? 'main' : 'extra')).map((z) => ({ id: z, label: ZONES[z] }))} />
      {!r.basic && !matchesPrint(d, c) && <p className="small muted">Conta anche se la possiedi in un'altra stampa.</p>}
      {prints ? <Prints c={c} onPick={(x) => swap(x, r.line.zone)} /> : <button className="btn" onClick={() => setPrints(true)}>Cambia stampa</button>}
    </div>
  )
}

function Prints({ c, onPick }: { c: Card; onPick: (c: Card) => void }) {
  const r = useAsync(async () => (c.game === 'mtg' ? (await search(`!"${c.name}" game:paper`, 1, { unique: 'prints', order: 'released' })).cards : c.game === 'ygo' ? ((await loadYgo()).byKid.get(c.kid!) ?? []) : (await loadPokemon()).cards.filter((x) => x.name === c.name)), [c.name], true)
  if (r.error) return <Failed error={r.error} retry={r.retry} />
  if (!r.data) return <div className="skeleton" style={{ height: '9rem' }} />
  return (
    <div className="stack">
      {c.game === 'pkm' && c.kind === 'Pokémon' && <p className="small muted">Stesso nome, ma può cambiare il testo: controlla attacchi e PS.</p>}
      <div className="grid dense">
        {[...r.data].sort((a, b) => (bestPrice(a) || Infinity) - (bestPrice(b) || Infinity)).slice(0, 90).map((x) => (
          <button key={x.id} className="stack" style={{ gap: '0.3rem' }} aria-pressed={x.id === c.id} onClick={() => x.id !== c.id && onPick(x)}>
            <CardImage card={x} />
            <span className="small ellipsis">{x.game === 'ygo' ? `${x.num} ${x.setName}` : x.setName}</span>
            <span className={`tag num ${x.id === c.id ? 'ok' : ''}`} style={{ justifySelf: 'start' }}>{x.id === c.id ? 'Scelta' : priceText(bestPrice(x))}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function AddCards({ open, onClose, d, entries, rules }: { open: boolean; onClose: () => void; d: Deck; entries: Entry[]; rules?: YgoRules }) {
  const [text, setText] = useState('')
  const [mine, setMine] = useState(false)
  const [free, setFree] = useState(false)
  const lead = d.lines.filter((l) => l.zone === 'commander')
  const wantsLead = d.format === 'commander' && d.game === 'mtg' && !lead.length
  const colors = [...new Set(lead.flatMap((l) => l.snap.colors))].join('') || 'c'
  const ygo = d.game === 'ygo'
  const [side, setSide] = useState(false)
  const zoneOf = (c: Card): Zone => (wantsLead ? 'commander' : ygo && side ? 'side' : isExtra(c) ? 'extra' : 'main')
  const fits = (c: Card) => !ygo || free || (inPool(rules, c) && allowed(rules, c) > 0 && !(rules?.points && /Link|Pendulum/.test(c.kind)))
  const q = useDebounced(text.trim(), d.game === 'mtg' ? 420 : 120)
  const owned = useMemo(() => [...new Map(entries.map((e) => [e.card, e.snap])).values()], [entries])
  const r = useAsync(async (): Promise<Card[]> => {
    if (mine) return owned.filter((c) => fits(c) && (!q || matchesText(`${c.name} ${c.alt} ${c.setName} ${c.kind} ${c.num}`, q)) && (!lead.length || free || c.colors.every((x) => colors.includes(x))))
    if (q.length < 2) return []
    if (ygo) {
      const ids = new Set(owned.map((c) => c.id))
      const found = (await loadYgo()).cards.filter((c) => fits(c) && matchesText(`${c.name} ${c.alt} ${c.archetype ?? ''} ${c.num}`, q))
      const have = new Map(found.filter((c) => ids.has(c.id)).map((c) => [c.kid, c]))
      const w = q.toLowerCase()
      const rank = (c: Card) => Number(!c.name.toLowerCase().startsWith(w) && !c.alt.toLowerCase().startsWith(w))
      return onePrint(found).map((c) => have.get(c.kid) ?? c).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    }
    if (d.game === 'pkm') return (await loadPokemon()).cards.filter((c) => matchesText(`${c.name} ${c.alt} ${c.setName} ${c.num}`, q))
    return (await search(`${q} game:paper${wantsLead ? ' is:commander' : lead.length && !free ? ` id<=${colors}` : ''}`, 1, { unique: 'cards', order: 'edhrec' })).cards
  }, [q, mine, free, wantsLead, colors, d.game, rules, mine ? owned : null], true)
  const list = r.data ?? []
  const { n, sentinel } = useIncremental(list.length, `${q}${mine}`)
  const have = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries) for (const k of [e.card, short(e.snap.name)]) m.set(k, (m.get(k) ?? 0) + e.qty)
    return m
  }, [entries])
  return (
    <Sheet open={open} onClose={onClose} title={wantsLead ? 'Scegli il Commander' : 'Aggiungi carte'} wide foot={<button className="btn primary" onClick={onClose}>Fatto, {d.lines.filter((l) => l.zone !== 'maybe').reduce((s, l) => s + l.qty, 0)} nel mazzo</button>}>
      <div className="stack">
        <SearchField value={text} onChange={setText} placeholder={ygo ? 'Nome italiano o inglese, archetipo, codice' : d.game === 'pkm' ? 'Nome, set o numero' : wantsLead ? 'Atraxa, Krenko, dragon…' : 'Nome, tipo o testo della carta'} />
        <div className="chips wrap">
          <Chip on={mine} onClick={() => setMine(!mine)}>Solo quelle che ho</Chip>
          {ygo && <Chip on={side} onClick={() => setSide(!side)}>Metti nel Side</Chip>}
          {ygo && rules && <Chip on={!free} onClick={() => setFree(!free)}>Solo ammesse in {rules.name}</Chip>}
          {lead.length > 0 && <Chip on={!free} onClick={() => setFree(!free)}>Nei colori del Commander</Chip>}
        </div>
        {r.error && <Failed error={r.error} retry={r.retry} />}
        <div className="grid dense" style={{ opacity: r.loading ? 0.6 : 1 }}>
          {list.slice(0, n).map((c) => {
            const zone = zoneOf(c)
            const qty = qtyIn(d.lines, c.id, zone)
            const cap = ygo ? allowed(rules, c) : 3
            const got = have.get(matchesPrint(d, c) ? c.id : short(c.name)) ?? 0
            return (
              <div key={c.id} className="tile">
                <button className="pic hit" aria-label={`Metti ${c.name} nel mazzo`} onClick={() => (haptic(), void putLine(d.id, c, zone, qty + 1))}>
                  <CardImage card={c} />
                  {got > 0 && <span className="badge">Ne hai {got}</span>}
                  {cap < 3 && <span className={`limit l${cap}`} aria-label={LIMIT_LABEL[cap]}>{cap || '✕'}</span>}
                </button>
                <span className="small ellipsis" style={{ fontWeight: 560 }}>{short(c.name)}</span>
                {qty > 0 ? <Stepper label={`Copie di ${c.name}`} value={qty} min={0} max={99} onChange={(x) => putLine(d.id, c, zone, x)} /> : <button className="btn" style={{ padding: 0 }} aria-label={`Aggiungi ${c.name}`} onClick={() => (haptic(), void putLine(d.id, c, zone, 1))}><Plus /></button>}
              </div>
            )
          })}
        </div>
        {sentinel}
        {!list.length && !r.loading && !r.error && <Empty title={q.length > 1 || mine ? 'Nessuna carta trovata' : 'Cosa ci metti?'}>{q.length > 1 || mine ? undefined : ygo ? 'Scrivi il nome di una carta o di un archetipo.' : d.game === 'mtg' ? 'Puoi cercare anche per testo, per esempio “t:goblin” o “draw a card”.' : 'Scrivi il nome di un Pokémon, di un Allenatore o di un’Energia.'}</Empty>}
      </div>
    </Sheet>
  )
}

function Curve({ curve }: { curve: number[] }) {
  const max = Math.max(...curve, 1)
  return (
    <section className="panel" style={{ marginTop: '1.75rem' }}>
      <h2 className="ct">Curva di mana</h2>
      <div role="img" aria-label={`Carte per costo: ${curve.map((n, i) => `${i}${i === 7 ? ' o più' : ''}: ${n}`).join(', ')}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '0.4rem', maxWidth: '34rem' }}>
        {curve.map((n, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateRows: '1.2rem 6rem 1.4rem', textAlign: 'center' }} className="small num">
            <span>{n || ''}</span>
            <span style={{ display: 'flex', alignItems: 'flex-end', borderBottom: '1px solid var(--line)' }}><i style={{ width: '100%', height: `${(n / max) * 100}%`, minHeight: n ? 3 : 0, background: 'var(--accent)', borderRadius: '4px 4px 0 0' }} /></span>
            <span className="muted" style={{ paddingTop: '0.25rem' }}>{i === 7 ? '7+' : i}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
