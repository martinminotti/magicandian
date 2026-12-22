import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { filterPokemon, filterYgo, isBlank } from '../data/binders'
import { db, uid } from '../data/db'
import { KINDS, loadDex, loadPokemon, sprite, TYPES, typeInfo } from '../data/pokemon'
import { loadMtgSets, search } from '../data/scryfall'
import { ATTRIBUTES, loadYgo, raceLabel, YGO_KINDS } from '../data/yugioh'
import { bestPrice, fold, mtgQuery } from '../domain/filters'
import { isBlankYgo } from '../domain/ygo'
import { eurRound, int } from '../domain/money'
import { EMPTY_MTG, EMPTY_PKM, EMPTY_YGO, GAMES, type Binder, type Game, type MtgFilter, type PkmFilter, type YgoFilter } from '../domain/types'
import { rarityLabel } from '../domain/variants'
import { CardImage } from '../ui/cards'
import { useAsync, useDebounced } from '../ui/hooks'
import { Chip, MoneyField, Picker, SearchField, Segmented, Sheet, Toggle, type Option } from '../ui/kit'

const blank = (game: Game): Binder => ({ id: uid(), game, name: '', include: [], exclude: [], goal: 'card', added: Date.now(), cover: '', ...(game === 'pkm' ? { pkm: EMPTY_PKM } : game === 'ygo' ? { ygo: EMPTY_YGO } : { mtg: EMPTY_MTG }) })

export function BinderEditor(p: { open: boolean; onClose: () => void; onSaved?: (id: string) => void; binder?: Binder }) {
  const [b, set] = useState<Binder>(() => p.binder ?? blank('pkm'))
  const [auto, setAuto] = useState('')
  useEffect(() => {
    if (p.open) set(p.binder ? structuredClone(p.binder) : blank('pkm'))
  }, [p.open, p.binder])
  const name = b.name.trim() || auto
  const ready = b.game === 'pkm' ? !isBlank(b.pkm!) || b.include.length > 0 : b.game === 'ygo' ? !isBlankYgo(b.ygo!) || b.include.length > 0 : !!mtgQuery(b.mtg!) || b.include.length > 0
  const save = async () => {
    await db.binders.put({ ...b, name: name || 'Raccolta' })
    p.onClose()
    p.onSaved?.(b.id)
  }
  return (
    <Sheet open={p.open} onClose={p.onClose} title={p.binder ? 'Modifica raccolta' : 'Nuova raccolta'} wide foot={<button className="btn primary" disabled={!ready} onClick={save}>{p.binder ? 'Salva' : 'Crea raccolta'}</button>}>
      <div className="stack" style={{ gap: '1.25rem' }}>
        {!p.binder && <Segmented label="Gioco" value={b.game} onChange={(g) => set(blank(g))} options={GAMES} />}
        {b.game === 'pkm' ? (
          <PokemonFilters f={b.pkm!} onChange={(pkm) => set({ ...b, pkm })} onName={setAuto} exclude={b.exclude} />
        ) : b.game === 'ygo' ? (
          <YgoFilters f={b.ygo!} onChange={(ygo) => set({ ...b, ygo })} onName={setAuto} exclude={b.exclude} />
        ) : (
          <MagicFilters f={b.mtg!} onChange={(mtg) => set({ ...b, mtg })} onName={setAuto} />
        )}
        <div className="stack">
          <label className="field">
            Nome
            <input value={b.name} placeholder={auto || 'Dai un nome alla raccolta'} onChange={(e) => set({ ...b, name: e.target.value })} />
          </label>
          {!(b.game === 'ygo' && !b.ygo!.prints) && <><Segmented label="Cosa conta come completa" value={b.goal} onChange={(goal) => set({ ...b, goal })} options={[{ id: 'card', label: 'Una copia per carta' }, { id: 'variant', label: 'Ogni versione' }]} />
          <p className="small muted">{b.goal === 'card' ? b.game === 'ygo' ? 'Va bene qualunque rarità.' : 'Va bene qualunque versione: normale, holo o reverse.' : b.game === 'ygo' ? 'Ogni rarità conta separatamente.' : 'Normale, holo, reverse e foil contano separatamente.'}</p></>}
        </div>
      </div>
    </Sheet>
  )
}

type Which = 'sets' | 'series' | 'rarities' | 'artists' | null
const Row = (p: { label: string; value: string; onClick: () => void }) => (
  <button type="button" className="item" onClick={p.onClick}>
    <span className="t">{p.label}</span>
    <span className="grow muted ellipsis" style={{ textAlign: 'right' }}>{p.value}</span>
    <span className="muted" aria-hidden>›</span>
  </button>
)

function PokemonFilters({ f, onChange, onName, exclude }: { f: PkmFilter; onChange: (f: PkmFilter) => void; onName: (s: string) => void; exclude: string[] }) {
  const cat = useAsync(() => loadPokemon(f.japanese), [f.japanese], true)
  const dex = useAsync(loadDex, [])
  const [q, setQ] = useState('')
  const [which, setWhich] = useState<Which>(null)
  const owned = useLiveQuery(async () => new Set(await db.entries.where('game').equals('pkm').toArray().then((l) => l.map((e) => e.card))), [])
  const patch = (x: Partial<PkmFilter>) => onChange({ ...f, ...x })
  const flip = <K extends 'types' | 'kinds'>(k: K, v: string) => patch({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] } as Partial<PkmFilter>)

  const debounced = useDebounced(f, 120)
  const hits = useMemo(() => (cat.data && !isBlank(debounced) ? filterPokemon(cat.data, debounced).filter((c) => !exclude.includes(c.id)) : []), [cat.data, debounced, exclude])
  const cost = hits.reduce((s, c) => s + (owned?.has(c.id) ? 0 : bestPrice(c)), 0)
  const chosen = f.dex.flatMap((n) => dex.data?.get(n) ?? [])
  const species = useMemo(() => {
    const w = fold(q)
    if (!dex.data || !w) return []
    const l = [...dex.data.values()].filter((s) => s.key.includes(w))
    return l.sort((a, b) => Number(!fold(a.en).startsWith(w)) - Number(!fold(b.en).startsWith(w)) || a.n - b.n).slice(0, 12)
  }, [q, dex.data])

  const auto = [chosen.map((s) => s.it).join(', '), f.types.map((t) => typeInfo(t)?.it).join(', '), f.artists.join(', '), f.rarities.map(rarityLabel).join(', '), f.sets.map((s) => cat.data?.bySet.get(s)?.name).join(', ')].filter(Boolean).slice(0, 2).join(' · ')
  useEffect(() => onName(auto), [auto, onName])

  const options: Record<Exclude<Which, null>, Option[]> = useMemo(() => {
    const c = cat.data
    if (!c) return { sets: [], series: [], rarities: [], artists: [] }
    return {
      sets: c.sets.map((s) => ({ id: s.id, label: s.name, hint: `${s.count} carte, ${s.date.slice(0, 4)}${s.lang === 'ja' ? ', giapponese' : ''}`, group: s.serieName })),
      series: [...new Map(c.sets.map((s) => [s.serie, s.serieName]))].map(([id, label]) => ({ id, label })),
      rarities: c.rarities.map((id) => ({ id, label: rarityLabel(id), hint: rarityLabel(id) === id ? undefined : id })),
      artists: c.artists.map((id) => ({ id, label: id })),
    }
  }, [cat.data])
  const text = (k: Exclude<Which, null>, all: string) => (f[k].length === 0 ? all : f[k].length <= 2 ? f[k].map((v) => options[k].find((o) => o.id === v)?.label ?? v).join(', ') : `${f[k].length} scelti`)

  return (
    <>
      <div className="stack">
        <h3 style={{ fontSize: '1.0625rem', fontWeight: 660 }}>Quale Pokémon raffigurano?</h3>
        <SearchField value={q} onChange={setQ} placeholder="Charizard, Eevee, 151…" />
        {(chosen.length > 0 || species.length > 0) && (
          <div className="species">
            {[...chosen, ...species.filter((s) => !f.dex.includes(s.n))].map((s) => (
              <button key={s.n} type="button" aria-pressed={f.dex.includes(s.n)} onClick={() => (patch({ dex: f.dex.includes(s.n) ? f.dex.filter((x) => x !== s.n) : [...f.dex, s.n] }), setQ(''))}>
                <img src={sprite(s.n)} alt="" loading="lazy" width={64} height={64} />
                {s.it}
              </button>
            ))}
          </div>
        )}
        {q && dex.data && !species.length && <p className="small muted">Nessun Pokémon con questo nome.</p>}
        {f.dex.length > 0 && <Toggle on={f.cameo} onChange={(cameo) => patch({ cameo })} label="Anche quando compare sullo sfondo" hint="Include le carte di altri Pokémon o Allenatori in cui si vede nel disegno" />}
      </div>

      <div className="stack">
        <h3 style={{ fontSize: '1.0625rem', fontWeight: 660 }}>Altri filtri</h3>
        <div className="chips wrap">
          {Object.values(TYPES).map((t) => (
            <Chip key={t.name} on={f.types.includes(t.name)} onClick={() => flip('types', t.name)}><i className="dot" style={{ background: t.color }} />{t.it}</Chip>
          ))}
        </div>
        <div className="chips wrap">{KINDS.map((k) => <Chip key={k} on={f.kinds.includes(k)} onClick={() => flip('kinds', k)}>{k}</Chip>)}</div>
        <div className="list">
          <Row label="Set" value={text('sets', 'Tutti')} onClick={() => setWhich('sets')} />
          <Row label="Serie" value={text('series', 'Tutte')} onClick={() => setWhich('series')} />
          <Row label="Rarità" value={text('rarities', 'Tutte')} onClick={() => setWhich('rarities')} />
          <Row label="Illustratore" value={text('artists', 'Tutti')} onClick={() => setWhich('artists')} />
        </div>
        <div className="two">
          <label className="field">Dall'anno<input inputMode="numeric" maxLength={4} placeholder="1999" value={f.from} onChange={(e) => patch({ from: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">All'anno<input inputMode="numeric" maxLength={4} placeholder="Oggi" value={f.to} onChange={(e) => patch({ to: e.target.value.replace(/\D/g, '') })} /></label>
          <MoneyField label="Prezzo minimo" value={f.min} onChange={(min) => patch({ min })} />
          <MoneyField label="Prezzo massimo" value={f.max} onChange={(max) => patch({ max })} />
        </div>
        <label className="field">Parole nel nome<input value={f.text} placeholder="es. ex, VMAX, di Erika" onChange={(e) => patch({ text: e.target.value })} /></label>
        <Toggle on={f.japanese} onChange={(japanese) => patch({ japanese })} label="Includi le stampe giapponesi" />
      </div>

      <div className="felt" style={{ padding: '1.1rem' }} aria-live="polite">
        {cat.error ? cat.error : !cat.data ? 'Carico il catalogo…' : !hits.length ? (
          <span className="muted">{isBlank(f) ? 'Scegli un Pokémon o un filtro: qui vedi subito quante carte sono.' : 'Nessuna carta con questi filtri.'}</span>
        ) : (
          <>
            <div style={{ fontSize: '1.375rem', fontWeight: 700, letterSpacing: '-0.02em' }} className="num">{int(hits.length)} {hits.length === 1 ? 'carta' : 'carte'}</div>
            <div className="muted small">{cost ? `Per averle tutte servono circa ${eurRound(cost)}` : 'Prezzi non ancora disponibili'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.5rem', marginTop: '0.9rem' }}>{hits.slice(0, 6).map((c) => <CardImage key={c.id} card={c} />)}</div>
          </>
        )}
      </div>
      {(['sets', 'series', 'rarities', 'artists'] as const).map((k) => (
        <Picker key={k} open={which === k} onClose={() => setWhich(null)} title={{ sets: 'Set', series: 'Serie', rarities: 'Rarità', artists: 'Illustratore' }[k]} options={options[k]} value={f[k]} onChange={(v) => patch({ [k]: v })} />
      ))}
    </>
  )
}

function YgoFilters({ f, onChange, onName, exclude }: { f: YgoFilter; onChange: (f: YgoFilter) => void; onName: (s: string) => void; exclude: string[] }) {
  const cat = useAsync(loadYgo, [])
  const [q, setQ] = useState('')
  const [which, setWhich] = useState<'sets' | 'rarities' | 'races' | null>(null)
  const owned = useLiveQuery(async () => new Set((await db.entries.where('game').equals('ygo').toArray()).map((e) => (f.prints ? e.card : e.snap.name))), [f.prints])
  const patch = (x: Partial<YgoFilter>) => onChange({ ...f, ...x })
  const flip = (k: 'kinds' | 'attributes' | 'archetypes', v: string) => patch({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  const debounced = useDebounced(f, 120)
  const hits = useMemo(() => (cat.data ? filterYgo(cat.data, debounced).filter((c) => !exclude.includes(c.id)) : []), [cat.data, debounced, exclude])
  const cost = hits.reduce((s, c) => s + (owned?.has(f.prints ? c.id : c.name) ? 0 : bestPrice(c)), 0)
  const found = useMemo(() => {
    const w = fold(q)
    return w && cat.data ? cat.data.archetypes.filter((a) => fold(a).includes(w) && !f.archetypes.includes(a)).sort((a, b) => Number(!fold(a).startsWith(w)) - Number(!fold(b).startsWith(w))).slice(0, 12) : []
  }, [q, cat.data, f.archetypes])
  const auto = [f.archetypes.join(', '), f.text, f.sets.join(', '), f.races.map(raceLabel).join(', '), f.rarities.map(rarityLabel).join(', ')].filter(Boolean).slice(0, 2).join(' · ')
  useEffect(() => onName(auto), [auto, onName])
  const options = useMemo(
    () => ({
      sets: (cat.data?.sets ?? []).map((s) => ({ id: s.id, label: s.name, hint: `${s.code}${s.date ? `, ${s.date.slice(0, 4)}` : ''}, ${s.count} carte` })),
      rarities: (cat.data?.rarities ?? []).map((id) => ({ id, label: rarityLabel(id), hint: rarityLabel(id) === id ? undefined : id })),
      races: (cat.data?.races ?? []).map((id) => ({ id, label: raceLabel(id) })),
    }),
    [cat.data],
  )
  const text = (k: 'sets' | 'rarities' | 'races', all: string) => (!f[k].length ? all : f[k].length <= 2 ? f[k].map((v) => options[k].find((o) => o.id === v)?.label ?? v).join(', ') : `${f[k].length} scelti`)
  return (
    <>
      <div className="stack">
        <h3 style={{ fontSize: '1.0625rem', fontWeight: 660 }}>Quale archetipo?</h3>
        <SearchField value={q} onChange={setQ} placeholder="Dark Magician, Blackwing, HERO…" />
        {(f.archetypes.length > 0 || found.length > 0) && <div className="chips wrap">{[...f.archetypes, ...found].map((a) => <Chip key={a} on={f.archetypes.includes(a)} onClick={() => (flip('archetypes', a), setQ(''))}>{a}</Chip>)}</div>}
        {q && cat.data && !found.length && <p className="small muted">Nessun archetipo con questo nome. Sono in inglese.</p>}
      </div>
      <div className="stack">
        <h3 style={{ fontSize: '1.0625rem', fontWeight: 660 }}>Altri filtri</h3>
        <div className="chips wrap">{ATTRIBUTES.map((t) => <Chip key={t.id} on={f.attributes.includes(t.id)} onClick={() => flip('attributes', t.id)}><i className="dot" style={{ background: t.color }} />{t.it}</Chip>)}</div>
        <div className="chips wrap">{YGO_KINDS.map((k) => <Chip key={k} on={f.kinds.includes(k)} onClick={() => flip('kinds', k)}>{k}</Chip>)}</div>
        <div className="list">
          <Row label="Set" value={text('sets', 'Tutti')} onClick={() => setWhich('sets')} />
          <Row label="Rarità" value={text('rarities', 'Tutte')} onClick={() => setWhich('rarities')} />
          <Row label="Tipo di mostro" value={text('races', 'Tutti')} onClick={() => setWhich('races')} />
        </div>
        <div className="two">
          <label className="field">Dall'anno<input inputMode="numeric" maxLength={4} placeholder="2002" value={f.from} onChange={(e) => patch({ from: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">All'anno<input inputMode="numeric" maxLength={4} placeholder="Oggi" value={f.to} onChange={(e) => patch({ to: e.target.value.replace(/\D/g, '') })} /></label>
          <MoneyField label="Prezzo minimo" value={f.min} onChange={(min) => patch({ min })} />
          <MoneyField label="Prezzo massimo" value={f.max} onChange={(max) => patch({ max })} />
        </div>
        <label className="field">Parole nel nome<input value={f.text} placeholder="in italiano o in inglese" onChange={(e) => patch({ text: e.target.value })} /></label>
        <Toggle on={f.prints} onChange={(prints) => patch({ prints })} label="Conta ogni ristampa" hint="Spento: basta una stampa qualsiasi di ogni carta" />
      </div>
      <div className="felt" style={{ padding: '1.1rem' }} aria-live="polite">
        {cat.error ? cat.error : !cat.data ? 'Carico il catalogo…' : !hits.length ? (
          <span className="muted">{isBlankYgo(f) ? 'Scegli un archetipo o un filtro: qui vedi subito quante carte sono.' : 'Nessuna carta con questi filtri.'}</span>
        ) : (
          <>
            <div style={{ fontSize: '1.375rem', fontWeight: 700, letterSpacing: '-0.02em' }} className="num">{int(hits.length)} {hits.length === 1 ? 'carta' : 'carte'}</div>
            <div className="muted small">{cost ? `Per averle tutte servono circa ${eurRound(cost)}` : 'Nessuna spesa prevista'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.5rem', marginTop: '0.9rem' }}>{hits.slice(0, 6).map((c) => <CardImage key={c.id} card={c} />)}</div>
          </>
        )}
      </div>
      {(['sets', 'rarities', 'races'] as const).map((k) => <Picker key={k} open={which === k} onClose={() => setWhich(null)} title={{ sets: 'Set', rarities: 'Rarità', races: 'Tipo di mostro' }[k]} options={options[k]} value={f[k]} onChange={(v) => patch({ [k]: v })} />)}
    </>
  )
}

const COLORS = [['W', 'Bianco', '#e9dfb8'], ['U', 'Blu', '#3f7fb5'], ['B', 'Nero', '#3d3a42'], ['R', 'Rosso', '#c25136'], ['G', 'Verde', '#3f8455'], ['C', 'Incolore', '#a3a09a']] as const
const RAR = ['common', 'uncommon', 'rare', 'mythic']

function MagicFilters({ f, onChange, onName }: { f: MtgFilter; onChange: (f: MtgFilter) => void; onName: (s: string) => void }) {
  const [sets, setSets] = useState(false)
  const list = useAsync(loadMtgSets, [])
  const patch = (x: Partial<MtgFilter>) => onChange({ ...f, ...x })
  const flip = (k: 'colors' | 'rarities', v: string) => patch({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : v === 'C' ? ['C'] : [...f[k].filter((x) => x !== 'C'), v] })
  const q = useDebounced(mtgQuery(f), 600)
  const found = useAsync(async () => (q ? search(q, 1, { unique: f.prints ? 'prints' : 'cards', order: 'released' }) : null), [q, f.prints], true)
  const names = f.sets.map((s) => list.data?.find((x) => x.code === s)?.name ?? s)
  const auto = [f.art, f.text, f.artist, f.type, names.join(', ')].filter(Boolean).slice(0, 2).join(' · ')
  useEffect(() => onName(auto && auto[0].toUpperCase() + auto.slice(1)), [auto, onName])
  return (
    <>
      <div className="stack">
        <label className="field">
          Cosa raffigura il disegno (in inglese)
          <input value={f.art} placeholder="squirrel, moon, sword, chandra…" autoCapitalize="none" onChange={(e) => patch({ art: e.target.value })} />
        </label>
        <div className="two">
          <label className="field">Nome<input value={f.text} placeholder="es. Sol Ring" onChange={(e) => patch({ text: e.target.value })} /></label>
          <label className="field">Artista<input value={f.artist} placeholder="es. Rebecca Guay" onChange={(e) => patch({ artist: e.target.value })} /></label>
          <label className="field">Tipo<input value={f.type} placeholder="es. dragon" autoCapitalize="none" onChange={(e) => patch({ type: e.target.value })} /></label>
          <MoneyField label="Prezzo massimo" value={f.max} onChange={(max) => patch({ max })} />
          <label className="field">Dall'anno<input inputMode="numeric" maxLength={4} placeholder="1993" value={f.from} onChange={(e) => patch({ from: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">All'anno<input inputMode="numeric" maxLength={4} placeholder="Oggi" value={f.to} onChange={(e) => patch({ to: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <div className="chips wrap">{COLORS.map(([id, l, c]) => <Chip key={id} on={f.colors.includes(id)} onClick={() => flip('colors', id)}><i className="dot" style={{ background: c }} />{l}</Chip>)}</div>
        <div className="chips wrap">{RAR.map((r) => <Chip key={r} on={f.rarities.includes(r)} onClick={() => flip('rarities', r)}>{rarityLabel(r)}</Chip>)}</div>
        <div className="list"><Row label="Set" value={names.length ? names.join(', ') : 'Tutti'} onClick={() => setSets(true)} /></div>
        <Toggle on={f.prints} onChange={(prints) => patch({ prints })} label="Conta ogni ristampa" hint="Spento: basta una stampa qualsiasi di ogni carta" />
        <label className="field">Ricerca avanzata (sintassi Scryfall)<input value={f.raw} placeholder="is:showcase frame:2015" autoCapitalize="none" autoCorrect="off" onChange={(e) => patch({ raw: e.target.value })} /></label>
      </div>
      <div className="felt" style={{ padding: '1.1rem' }} aria-live="polite">
        {!q ? <span className="muted">Scegli almeno un filtro: qui vedi subito quante carte sono.</span> : found.error ? found.error : !found.data ? 'Cerco…' : found.data.total ? (
          <>
            <div style={{ fontSize: '1.375rem', fontWeight: 700 }} className="num">{int(found.data.total)} {found.data.total === 1 ? 'carta' : 'carte'}</div>
            {found.data.total > 3500 && <div className="muted small">Sono tante: la raccolta mostrerà le prime 3.500. Aggiungi un filtro per restringere.</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.5rem', marginTop: '0.9rem' }}>{found.data.cards.slice(0, 6).map((c) => <CardImage key={c.id} card={c} />)}</div>
          </>
        ) : <span className="muted">Nessuna carta con questi filtri.</span>}
      </div>
      <Picker open={sets} onClose={() => setSets(false)} title="Set" options={(list.data ?? []).map((s) => ({ id: s.code, label: s.name, hint: `${s.code.toUpperCase()}, ${s.released_at.slice(0, 4)}` }))} value={f.sets} onChange={(v) => patch({ sets: v })} />
    </>
  )
}
