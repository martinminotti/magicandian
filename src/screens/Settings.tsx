import { ArrowLeft, Download, FileUp, Upload } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { addCard, refreshPrices, valueOf } from '../data/collection'
import { db, exportBackup, importBackup, today } from '../data/db'
import { loadPokemon } from '../data/pokemon'
import { collection, type Identifier } from '../data/scryfall'
import { parseCond, parseCsv, parseMagicImport, toCsv } from '../domain/exchange'
import { int } from '../domain/money'
import { LANGUAGE_LABEL, LANGUAGES } from '../domain/types'
import { setSettings, useSettings } from '../ui/hooks'
import { Segmented, Sheet, useToast } from '../ui/kit'
import { CoefficientFields } from '../ui/valuation'
import { loadYgo } from '../data/yugioh'
import { ApiKeys } from './ApiKeys'

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Legge un export di Magicandian (tutti i giochi) o una lista Magic di un'altra app. */
async function importText(text: string, onProgress: (s: number) => void) {
  const undo: (() => Promise<void>)[] = []
  const failed: string[] = []
  const own = /(^|,)Card ID(,|$)/m.test(text.split('\n')[0] ?? '')
  let count = 0
  if (own) {
    const rows = parseCsv(text)
    const pkm = rows.filter((r) => /^pk/.test(r['card id']))
    const cat = pkm.length ? await loadPokemon(pkm.some((r) => r['card id'].startsWith('pkj:'))) : null
    const ygo = rows.some((r) => r['card id'].startsWith('ygo:')) ? await loadYgo() : null
    const mtg = rows.filter((r) => r['card id'].startsWith('mtg:'))
    const found = await collection(mtg.map((r): Identifier => ({ id: r['card id'].slice(4) })), onProgress)
    for (const r of rows) {
      const id = r['card id']
      const card = id.startsWith('mtg:') ? found.get(id.slice(4)) : id.startsWith('ygo:') ? ygo?.byId.get(id) : cat?.byId.get(id)
      if (!card) {
        failed.push(r.name)
        continue
      }
      const qty = Number(r.quantity) || 1
      undo.push(await addCard(card, { finish: r.foil === 'normal' ? 'nonfoil' : r.foil, qty, lang: r.language, cond: CODES.has(r.condition) ? (r.condition as never) : parseCond(r.condition), paid: Math.round(Number(r['purchase price']) * 100) || 0, grade: r.grade, note: r.notes }))
      count += qty
    }
    return { count, failed, undo }
  }
  const rows = parseMagicImport(text)
  const id = (r: (typeof rows)[number]): Identifier => (r.scryfall ? { id: r.scryfall } : r.set && r.num ? { set: r.set, collector_number: r.num } : r.set ? { name: r.name.split(' // ')[0], set: r.set } : { name: r.name.split(' // ')[0] })
  const found = await collection(rows.map(id), onProgress)
  for (const r of rows) {
    const i = id(r)
    const key = 'id' in i ? i.id : 'collector_number' in i ? `${i.set}:${i.collector_number}` : `n:${i.name.toLowerCase()}${'set' in i ? `|${i.set}` : ''}`
    const card = found.get(key)
    if (!card) {
      failed.push(r.name)
      continue
    }
    const finish = card.variants.some((v) => v.code === r.finish) ? r.finish : card.variants[0].code
    undo.push(await addCard(card, { finish, qty: r.qty, lang: r.lang, cond: r.cond, paid: r.paid }))
    count += r.qty
  }
  return { count, failed, undo }
}
const CODES = new Set(['M', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'])

export function SettingsScreen() {
  const [, go] = useLocation()
  const s = useSettings()
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const count = useLiveQuery(() => db.entries.count(), []) ?? 0

  const run = async (raw: string) => {
    setBusy(0)
    setFailed([])
    try {
      if (raw.trimStart().startsWith('{')) {
        const n = await importBackup(JSON.parse(raw))
        toast(`Backup ripristinato: ${int(n)} voci`)
        void refreshPrices(true).catch(() => {})
      } else {
        const r = await importText(raw, setBusy)
        setFailed(r.failed)
        if (r.count) toast(`${int(r.count)} carte importate`, async () => { for (const u of r.undo) await u() })
        else toast('Non ho riconosciuto nessuna carta')
      }
      setPaste(false)
      setText('')
    } catch (e) {
      toast(e instanceof SyntaxError ? 'Il file è danneggiato o incompleto' : (e as Error).message)
    }
    setBusy(null)
  }
  return (
    <>
      <header className="head">
        <button className="icon-btn" aria-label="Indietro" onClick={() => go('/')}><ArrowLeft /></button>
        <h1>Impostazioni</h1>
      </header>
      <div className="stack" style={{ gap: '1.75rem', maxWidth: '40rem' }}>
        <section className="stack">
          <h2 className="ct" style={{ margin: 0 }}>Aspetto</h2>
          <Segmented label="Tema" value={s.theme} onChange={(theme) => setSettings({ theme })} options={[{ id: 'auto', label: 'Automatico' }, { id: 'light', label: 'Chiaro' }, { id: 'dark', label: 'Scuro' }]} />
          <label className="field">Lingua delle carte che aggiungi con un tocco
            <select value={s.lang} onChange={(e) => setSettings({ lang: e.target.value })}>{LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}</select>
          </label>
        </section>
        <section className="stack">
          <h2 className="ct" style={{ margin: 0 }}>Valore per condizione e lingua</h2>
          <p className="muted small">Quanto vale una copia rispetto al prezzo Cardmarket, in percentuale. Conta per la collezione, le raccolte e i mazzi. I valori iniziali sono una stima.</p>
          <CoefficientFields />
        </section>
        <ApiKeys />
        <section className="stack">
          <h2 className="ct" style={{ margin: 0 }}>Importa</h2>
          <p className="muted small">CSV Magic di ManaBox, Moxfield, Archidekt o Dragon Shield, un elenco come “2 Sol Ring (CMM) 396”, oppure un backup di Magicandian. Le carte si sommano a quelle che hai.</p>
          <div className="list">
            <button className="item" disabled={busy !== null} onClick={() => file.current?.click()}><FileUp size={20} /><span className="grow t">Scegli un file</span></button>
            <button className="item" disabled={busy !== null} onClick={() => setPaste(true)}><Upload size={20} /><span className="grow t">Incolla un elenco</span></button>
          </div>
          <input ref={file} type="file" accept=".csv,.txt,.json,text/*,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) await run(await f.text())
          }} />
          {busy !== null && <div className="stack"><span className="small muted">Importo le carte…</span><span className="progress"><i style={{ width: `${Math.max(5, busy * 100)}%` }} /></span></div>}
          {failed.length > 0 && <div className="note"><b>Non trovate: {failed.length}</b><br />{failed.slice(0, 30).join(', ')}{failed.length > 30 && '…'}</div>}
        </section>
        <section className="stack">
          <h2 className="ct" style={{ margin: 0 }}>I tuoi dati</h2>
          <p className="muted small">La collezione vive solo su questo dispositivo. Salva un backup ogni tanto, o per passarla a un altro telefono.</p>
          <div className="list">
            <button className="item" onClick={async () => save(`magicandian-${today()}.json`, JSON.stringify(await exportBackup()), 'application/json')}><Download size={20} /><span className="grow t">Salva backup completo</span></button>
            <button className="item" disabled={!count} onClick={async () => save(`collezione-${today()}.csv`, toCsv(await db.entries.toArray(), valueOf), 'text/csv')}><Download size={20} /><span className="grow t">Esporta per Excel (CSV)</span></button>
          </div>
        </section>
        <section className="stack small muted">
          <h2 className="ct" style={{ margin: 0, color: 'var(--ink)' }}>Da dove vengono i dati</h2>
          <p>Prezzi: Cardmarket e Scryfall. Catalogo Pokémon: TCGdex. Buste Magic: magic-sealed-data. Frequenze Pokémon: campioni TCGplayer. Commander: EDHREC e TopDeck.gg. Catalogo e immagini Yu-Gi-Oh!: <a href="https://ygoprodeck.com" target="_blank" rel="noreferrer">YGOPRODeck</a>. Formati, banned list e mazzi dei tornei Yu-Gi-Oh!: <a href="https://formatlibrary.com" target="_blank" rel="noreferrer">Format Library</a>.</p>
          <p>Magicandian è un progetto amatoriale, non affiliato né approvato da Wizards of the Coast, The Pokémon Company, Nintendo, Konami o dai servizi citati. Le immagini delle carte appartengono ai rispettivi proprietari.</p>
        </section>
      </div>
      <Sheet open={paste} onClose={() => setPaste(false)} title="Incolla un elenco Magic" foot={<button className="btn primary" disabled={!text.trim() || busy !== null} onClick={() => run(text)}>{busy !== null ? 'Importo…' : 'Importa'}</button>}>
        <label className="field">Una carta per riga<textarea style={{ minHeight: '14rem' }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1 Sol Ring\n2 Arcane Signet (CMM) 379\n1 Rhystic Study (WOT) 25 *F*'} /></label>
      </Sheet>
    </>
  )
}
