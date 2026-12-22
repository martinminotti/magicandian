import { useLiveQuery } from 'dexie-react-hooks'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { appraiser } from '../data/collection'
import { db } from '../data/db'
import { createDeck, editDeck, resolveList, ygoFormatName } from '../data/decks'
import { defaultFormat, deckState, FORMATS, formatOf, parseDeckList, type Deck } from '../domain/deck'
import { parseYgoList } from '../domain/ygo'
import { eurRound } from '../domain/money'
import { GAMES, type Entry, type Game } from '../domain/types'
import { CardImage } from '../ui/cards'
import { useSettings } from '../ui/hooks'
import { FormatPicker } from '../ui/formats'
import { Chip, Empty, Segmented, Sheet, Toggle, useToast } from '../ui/kit'

export function Decks({ onNew }: { onNew: () => void }) {
  const decks = useLiveQuery(() => db.decks.orderBy('added').reverse().toArray(), [])
  const entries = useLiveQuery(() => db.entries.toArray(), [])
  if (!decks || !entries) return null
  if (!decks.length)
    return (
      <Empty title="Costruisci un mazzo" action={<button className="btn primary" onClick={onNew}><Plus /> Nuovo mazzo</button>}>
        Cerca le carte una a una o incolla una lista. L'app la confronta con la tua collezione e ti dice cosa hai, cosa manca e quanto costa finirlo.
      </Empty>
    )
  return <div className="binders">{decks.map((d) => <DeckCard key={d.id} d={d} entries={entries} />)}</div>
}

function DeckCard({ d, entries }: { d: Deck; entries: Entry[] }) {
  const { coef } = useSettings()
  const s = useMemo(() => deckState(d, entries.filter((e) => e.game === d.game), appraiser(d.value, coef)), [d, entries, coef])
  const total = s.have + s.missing
  const cover = (d.lines.find((l) => l.zone === 'commander') ?? d.lines[0])?.snap
  return (
    <Link href={`/mazzi/${d.id}`} className="binder">
      <span style={{ width: '4.1rem', justifySelf: 'center' }}>{cover ? <CardImage card={cover} /> : <span className="card-img" style={{ background: 'radial-gradient(circle at 30% 20%, var(--felt-a), var(--felt-b))' }} />}</span>
      <span style={{ display: 'grid', gap: '0.45rem', minWidth: 0 }}>
        <h3 className="ellipsis">{d.name}</h3>
        <span className="small muted">{formatOf(d).name}</span>
        <span className="small muted num">{total ? `${s.have} di ${total}${s.cost ? `, mancano ${eurRound(s.cost)}` : ''}` : 'Ancora vuoto'}</span>
        <span className="progress"><i style={{ width: total ? `${(s.have / total) * 100}%` : 0 }} /></span>
      </span>
    </Link>
  )
}

/** Crea un mazzo (anche da una lista incollata) oppure ne cambia nome e regole. */
export function DeckEditor({ open, onClose, deck, onRemove, start = 'mtg' }: { open: boolean; onClose: () => void; deck?: Deck; onRemove?: () => void; start?: Game }) {
  const [, go] = useLocation()
  const toast = useToast()
  const [game, setGame] = useState<Game>('mtg')
  const [format, setFormat] = useState('commander')
  const [name, setName] = useState('')
  const [any, setAny] = useState(true)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  useEffect(() => {
    if (!open) return
    setGame(deck?.game ?? start)
    setFormat(deck?.format ?? defaultFormat(start))
    setName(deck?.name ?? '')
    setAny(deck?.anyPrint ?? true)
    setText('')
    setBusy(null)
  }, [open]) // eslint-disable-line
  const pick = (g: Game) => (setGame(g), setFormat(defaultFormat(g)))
  const save = async () => {
    if (deck) {
      const formatName = game === 'ygo' ? await ygoFormatName(format) : undefined
      await editDeck(deck.id, () => ({ name: name.trim() || deck.name, format, formatName, anyPrint: any }))
      return onClose()
    }
    setBusy(0)
    try {
      const rows = game === 'ygo' ? parseYgoList(text) : parseDeckList(text, game)
      const r = rows.length ? await resolveList(rows, game, setBusy) : { lines: [], failed: [], similar: [] }
      if (rows.length && !r.lines.length) throw new Error('Non ho riconosciuto nessuna carta in questa lista.')
      const id = await createDeck(game, name || r.lines.find((l) => l.zone === 'commander')?.snap.name.split(' // ')[0] || '', format, r.lines)
      onClose()
      go(`/mazzi/${id}`)
      if (r.failed.length) toast(`Non trovate: ${r.failed.slice(0, 3).join(', ')}${r.failed.length > 3 ? ` e altre ${r.failed.length - 3}` : ''}`)
      else if (r.similar.length) toast(`${r.similar.length} prese in un'altra stampa`)
    } catch (e) {
      toast(e instanceof TypeError ? 'Il servizio non risponde. Riprova tra poco.' : (e as Error).message)
    }
    setBusy(null)
  }
  const formats = FORMATS.filter((f) => f.game === game)
  return (
    <Sheet open={open} onClose={onClose} title={deck ? 'Modifica mazzo' : 'Nuovo mazzo'} foot={<button className="btn primary" disabled={busy !== null} onClick={save}>{busy !== null ? 'Cerco le carte…' : deck ? 'Salva' : 'Crea mazzo'}</button>}>
      <div className="stack" style={{ gap: '1.25rem' }}>
        {!deck && <Segmented label="Gioco" value={game} onChange={pick} options={GAMES} />}
        <label className="field">Nome<input value={name} placeholder="Come si chiama?" onChange={(e) => setName(e.target.value)} /></label>
        {game === 'ygo' && <FormatPicker value={format} onChange={setFormat} />}
        {formats.length > 1 && <div className="chips wrap" role="group" aria-label="Formato">{formats.map((f) => <Chip key={f.id} on={format === f.id} onClick={() => setFormat(f.id)}>{f.name}</Chip>)}</div>}
        {deck ? (
          <>
            <Toggle on={any} onChange={setAny} label="Va bene qualunque stampa" hint={game === 'pkm' ? 'Per Allenatori ed Energie. I Pokémon con lo stesso nome sono carte diverse e si contano sempre a parte' : game === 'ygo' ? 'Un Mago Nero di un altro set conta come posseduto' : 'Un Sol Ring di un altro set conta come posseduto'} />
            <button className="btn danger" style={{ background: 'none' }} onClick={onRemove}>Elimina mazzo</button>
          </>
        ) : (
          <label className="field">
            Lista (facoltativa)
            <textarea style={{ minHeight: '10rem' }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={game === 'ygo' ? '3 Ash Blossom & Joyous Spring\n1 Pot of Desires\n\noppure un file .ydk o un link ydke://' : game === 'mtg' ? 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring (CMM) 396\n30 Mountain' : '4 Charizard ex OBF 125\n4 Rare Candy SVI 191\n10 Basic Fire Energy SVE 2'} />
            <span className="muted" style={{ fontWeight: 450 }}>{game === 'ygo' ? 'Da EDOPro, YGOPRODeck, DuelingBook o Format Library.' : game === 'mtg' ? 'Da Moxfield, Archidekt o Arena.' : 'Esportata da Pokémon TCG Live.'}</span>
          </label>
        )}
        {busy !== null && <span className="progress"><i style={{ width: `${Math.max(6, busy * 100)}%` }} /></span>}
      </div>
    </Sheet>
  )
}
