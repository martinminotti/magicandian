import { useMemo, useState } from 'react'
import { loadFormats } from '../data/yugioh'
import { banlistLabel, type YgoFormat } from '../domain/ygo'
import { useAsync } from './hooks'
import { Picker } from './kit'

const month = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
export const formatHint = (f: YgoFormat) => (f.n === 'Genesys' ? 'Nessuna carta vietata: ogni mazzo ha 100 punti' : f.n === 'Traditional' ? 'Le carte vietate diventano limitate' : f.d ? `Carte uscite entro ${month(f.d)}, banned list ${banlistLabel(f.b)}` : `Formato attuale, banned list ${banlistLabel(f.b)}`)

/** Scelta del formato di Yu-Gi-Oh!: prima i più giocati, poi tutti gli altri per data. */
export function FormatPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const data = useAsync(loadFormats, [])
  const f = data.data?.formats.find((x) => x.s === value)
  const options = useMemo(() => {
    const l = data.data?.formats ?? []
    return [...l.filter((x) => x.pop), ...l.filter((x) => !x.pop)].map((x) => ({ id: x.s, label: x.n, hint: formatHint(x), group: x.pop ? 'Più giocati' : 'Tutti gli altri' }))
  }, [data.data])
  return (
    <>
      <div className="list">
        <button type="button" className="item" onClick={() => setOpen(true)} disabled={!options.length}>
          <span className="grow">
            <span className="small muted" style={{ display: 'block' }}>Formato</span>
            <span className="t" style={{ fontSize: '1.0625rem' }}>{f?.n ?? (data.error ? 'Formati non disponibili ora' : value)}</span>
            {f && <span className="small muted" style={{ display: 'block' }}>{formatHint(f)}</span>}
          </span>
          <span className="muted" aria-hidden>›</span>
        </button>
      </div>
      <Picker open={open} onClose={() => setOpen(false)} title="Formato" single options={options} value={[value]} onChange={([id]) => onChange(id)} placeholder="Goat, Edison, 2012…" />
    </>
  )
}
