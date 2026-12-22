import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { langFactor, DEFAULT_COEF, type Coefficients, type Valuation } from '../domain/value'
import { CONDITIONS, LANGUAGE_LABEL, LANGUAGES, type Condition } from '../domain/types'
import { getSettings, setSettings, useSettings } from './hooks'
import { Chip, Sheet, Toggle } from './kit'

const condLabel = (c: Condition) => CONDITIONS.find((x) => x.id === c)!.label
export const defaultValuation = (): Valuation => ({ cond: 'NM', lang: getSettings().lang, all: true })
export const valuationLabel = (v?: Valuation) => (v ? `${condLabel(v.cond)}, ${LANGUAGE_LABEL[v.lang] ?? v.lang}` : 'Scegli condizione e lingua')

const setCoef = (patch: (c: Coefficients) => Coefficients) => setSettings({ coef: patch(getSettings().coef) })
const setCond = (id: Condition, n: number) => setCoef((c) => ({ ...c, cond: { ...c.cond, [id]: n } }))
const setLang = (id: string, n: number) => setCoef((c) => ({ ...c, lang: { ...c.lang, [id]: n } }))

function Percent({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, set] = useState(String(value))
  useEffect(() => set(String(value)), [value])
  return (
    <label className="field">
      <span>{label} <span className="muted">%</span></span>
      <input
        inputMode="numeric" value={text} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={() => (text === '' ? set(String(value)) : onChange(Math.min(1000, Number(text))))}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  )
}

/** Scelta di condizione e lingua, riutilizzata anche per aggiungere molte carte insieme. */
export function CopyChoice({ value, onChange }: { value: { cond: Condition; lang: string }; onChange: (v: { cond: Condition; lang: string }) => void }) {
  return (
    <>
      <div className="stack" style={{ gap: '0.5rem' }}>
        <span className="small muted" id="cc-c">Condizione</span>
        <div className="chips wrap" role="group" aria-labelledby="cc-c">{CONDITIONS.map((c) => <Chip key={c.id} on={value.cond === c.id} onClick={() => onChange({ ...value, cond: c.id })}>{c.label}</Chip>)}</div>
      </div>
      <div className="stack" style={{ gap: '0.5rem' }}>
        <span className="small muted" id="cc-l">Lingua</span>
        <div className="chips wrap" role="group" aria-labelledby="cc-l">{LANGUAGES.map((l) => <Chip key={l} on={value.lang === l} onClick={() => onChange({ ...value, lang: l })}>{LANGUAGE_LABEL[l]}</Chip>)}</div>
      </div>
    </>
  )
}

export function ValuationButton({ value, onClick }: { value?: Valuation; onClick: () => void }) {
  return (
    <button className="btn" style={{ background: 'rgb(255 255 255 / 0.14)', minHeight: '2.4rem', gridColumn: '1 / -1', justifyContent: 'space-between' }} onClick={onClick} aria-label={`Valore per condizione e lingua: ${value ? valuationLabel(value) : 'non scelte'}`}>
      <span className="ellipsis">{value ? `Valore ${valuationLabel(value)}` : valuationLabel()}</span><ChevronRight />
    </button>
  )
}

export function ValuationSheet({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value?: Valuation; onChange: (v: Valuation | undefined) => void }) {
  const { coef } = useSettings()
  const v = value ?? defaultValuation()
  return (
    <Sheet open={open} onClose={onClose} title="Come valutare le carte" foot={<>{value && <button className="btn" onClick={() => onChange(undefined)}>Azzera</button>}<button className="btn primary" onClick={() => (!value && onChange(v), onClose())}>Fatto</button></>}>
      <div className="stack" style={{ gap: '1.25rem' }}>
        <CopyChoice value={v} onChange={(x) => onChange({ ...v, ...x })} />
        <div className="panel stack">
          <div className="two">
            <Percent key={v.cond} label={condLabel(v.cond)} value={coef.cond[v.cond]} onChange={(n) => setCond(v.cond, n)} />
            <Percent key={v.lang} label={LANGUAGE_LABEL[v.lang]} value={langFactor(coef, v.lang)} onChange={(n) => setLang(v.lang, n)} />
          </div>
          <p className="small muted">Cardmarket pubblica un solo prezzo per carta, senza distinguere condizione e lingua. Queste percentuali lo correggono: sono una stima, cambiale secondo il tuo mercato. Valgono in tutta l'app.</p>
        </div>
        <Toggle on={v.all} onChange={(all) => onChange({ ...v, all })} label="Anche per le carte che ho" hint={v.all ? 'Tutta la raccolta valutata allo stesso modo' : 'Le tue copie contano come le hai segnate, la scelta vale per le mancanti'} />
      </div>
    </Sheet>
  )
}

/** Tutte le percentuali insieme, per le impostazioni. */
export function CoefficientFields() {
  const { coef } = useSettings()
  return (
    <div className="panel stack">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(7rem, 1fr))', gap: '0.75rem' }}>
        {CONDITIONS.map((c) => <Percent key={c.id} label={c.label} value={coef.cond[c.id]} onChange={(n) => setCond(c.id, n)} />)}
        {LANGUAGES.map((l) => <Percent key={l} label={LANGUAGE_LABEL[l]} value={langFactor(coef, l)} onChange={(n) => setLang(l, n)} />)}
      </div>
      <button className="btn" onClick={() => setSettings({ coef: DEFAULT_COEF })}>Torna ai valori iniziali</button>
    </div>
  )
}
