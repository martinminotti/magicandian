import { useEffect, useState } from 'react'
import { addMany, snapshot, type BulkItem } from '../data/collection'
import { adjust, type Valuation } from '../domain/value'
import { priceOf } from '../domain/filters'
import { eurRound, int } from '../domain/money'
import type { Condition } from '../domain/types'
import { haptic, useSettings } from '../ui/hooks'
import { Sheet, useToast } from '../ui/kit'
import { CopyChoice, defaultValuation } from '../ui/valuation'

/** Segna come possedute molte carte insieme. */
export function AddAll({ open, onClose, items, value, note }: { open: boolean; onClose: () => void; items: BulkItem[]; value?: Valuation; note?: string }) {
  const { coef } = useSettings()
  const toast = useToast()
  const [how, setHow] = useState<{ cond: Condition; lang: string }>(value ?? defaultValuation())
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) (setHow(value ?? defaultValuation()), setBusy(false))
  }, [open, value])
  const count = items.reduce((s, x) => s + x.qty, 0)
  const total = items.reduce((s, x) => s + x.qty * adjust(priceOf(x.card, x.finish), how, coef, x.card.lang), 0)
  const add = async () => {
    setBusy(true)
    try {
      const undo = await addMany(items, how)
      await snapshot()
      haptic(16)
      onClose()
      toast(count === 1 ? 'Una carta aggiunta' : `${int(count)} carte aggiunte`, () => void undo().then(snapshot))
    } catch {
      setBusy(false)
      toast('Non sono riuscito ad aggiungerle: forse lo spazio sul dispositivo è finito')
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Aggiungi tutte alla collezione" foot={<button className="btn primary" disabled={busy || !count} onClick={add}>{busy ? 'Aggiungo…' : count === 1 ? 'Aggiungi la carta' : `Aggiungi ${int(count)} carte`}</button>}>
      <div className="stack" style={{ gap: '1.25rem' }}>
        <div className="felt" style={{ padding: '1.1rem' }}>
          <div className="num" style={{ fontSize: '1.375rem', fontWeight: 700, letterSpacing: '-0.02em' }}>{int(count)} {count === 1 ? 'carta' : 'carte'}, {eurRound(total)}</div>
          <div className="muted small">{note ?? 'Solo quelle che ti mancano. Le carte che hai già restano come sono.'}</div>
        </div>
        <CopyChoice value={how} onChange={setHow} />
      </div>
    </Sheet>
  )
}
