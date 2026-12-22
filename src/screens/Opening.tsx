import { ChevronRight, PackageOpen } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { loadPack, packProducts, sealedFor, type PackProduct } from '../data/packs'
import { eurRound, int, odds, parseEur, pct, priceText } from '../domain/money'
import { chanceIn, expectedPerPack, net, type SimResult } from '../domain/simulator'
import type { Game } from '../domain/types'
import { rarityLabel } from '../domain/variants'
import { CardImage, useOpenCard } from '../ui/cards'
import { Histogram, PackFan } from '../ui/charts'
import { setSettings, useAsync, useSession, useSettings } from '../ui/hooks'
import { Chip, Empty, Failed, MoneyField, Picker, Segmented, Stepper } from '../ui/kit'
import { SetMark } from './Binders'
import { PackOpener } from './PackOpener'

export function Opening() {
  const [game, setGame] = useSession<Game>('o.game', 'pkm')
  const [chosen, setChosen] = useSession<Record<string, string>>('o.product', {})
  const [pick, setPick] = useState(false)
  const [want, setWant] = useState<number | null>(null)
  const products = useAsync(() => packProducts(game), [game])
  useEffect(() => {
    const take = () => {
      const raw = sessionStorage.getItem('mc:open')
      if (!raw) return
      sessionStorage.removeItem('mc:open')
      const o = JSON.parse(raw) as { game: Game; set: string; id: number }
      setGame(o.game)
      setChosen((c) => ({ ...c, [o.game]: `set:${o.set}` }))
      setWant(o.id)
    }
    take()
    addEventListener('mc:open', take)
    return () => removeEventListener('mc:open', take)
  }, [setGame, setChosen])
  const id = chosen[game]
  const p = products.data?.find((x) => x.id === id || `set:${x.set}` === id) ?? products.data?.[0]
  return (
    <>
      <header className="head"><div className="grow"><h1>Apertura</h1><p className="sub">Quanto vale quello che c'è dentro, prima di aprirlo</p></div></header>
      <div className="stack">
        <Segmented label="Gioco" value={game} onChange={(g) => (setGame(g), setWant(null))} options={[{ id: 'pkm', label: 'Pokémon' }, { id: 'mtg', label: 'Magic' }]} />
        {products.error && <Failed error={products.error} retry={products.retry} />}
        {!products.data && !products.error && <div className="skeleton" style={{ height: '4.5rem' }} />}
        {p && (
          <button className="panel row" style={{ gap: '0.9rem', padding: '0.9rem 1rem' }} onClick={() => setPick(true)}>
            <SetMark src={p.icon} name={p.name} mono={game === 'mtg'} size="3.8rem" />
            <span className="grow"><b style={{ fontSize: '1.0625rem' }}>{p.name}</b><span className="small muted" style={{ display: 'block' }}>{p.kind}{p.date && `, ${p.date.slice(0, 4)}`}</span></span>
            <span className="row" style={{ color: 'var(--accent)', fontWeight: 600, gap: '0.1rem' }}>Cambia<ChevronRight size={18} /></span>
          </button>
        )}
      </div>
      {p && <Simulation key={p.id} p={p} want={want} />}
      <Picker
        open={pick}
        onClose={() => setPick(false)}
        title="Cosa vuoi aprire?"
        single
        placeholder="Nome del set"
        value={p ? [p.id] : []}
        options={(products.data ?? []).map((x) => ({ id: x.id, label: x.name, hint: `${x.kind}${x.date ? `, ${x.date.slice(0, 4)}` : ''}`, icon: <SetMark src={x.icon} name={x.name} mono={game === 'mtg'} /> }))}
        onChange={([v]) => (setChosen((c) => ({ ...c, [game]: v })), setWant(null))}
      />
    </>
  )
}

function useSimulation(model: import('../domain/simulator').PackModel | undefined, o: { packs: number; floor: number; fee: number; cost: number }) {
  const [state, set] = useState<{ result?: SimResult; busy: boolean }>({ busy: true })
  const worker = useRef<Worker>(undefined)
  const id = useRef(0)
  useEffect(() => {
    const w = new Worker(new URL('../data/sim.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e) => e.data.id === id.current && set({ result: e.data.result, busy: false })
    worker.current = w
    return () => w.terminate()
  }, [])
  useEffect(() => {
    if (!model) return
    set((s) => ({ ...s, busy: true }))
    const t = setTimeout(() => worker.current?.postMessage({ id: ++id.current, model, options: { ...o, runs: Math.min(6000, Math.round(180_000 / o.packs)) } }), 180)
    return () => clearTimeout(t)
    // eslint-disable-next-line
  }, [model, o.packs, o.floor, o.fee, o.cost])
  return state
}

function Simulation({ p, want }: { p: PackProduct; want: number | null }) {
  const [share, setShare] = useState(0)
  const pack = useAsync(() => loadPack(p, setShare), [p.id])
  const offers = useAsync(() => sealedFor(p).catch(() => []), [p.id])
  const { floor, fee } = useSettings()
  const [product, setProduct] = useState<number | null>(want)
  const [packs, setPacks] = useState(p.packs)
  const [cost, setCost] = useState(0)
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    const list = offers.data ?? []
    const o = list.find((x) => x.item.id === want) ?? list[0]
    if (o) (setProduct(o.item.id), setPacks(o.packs), setCost(o.item.price.now))
  }, [offers.data, want])
  const sim = useSimulation(pack.data?.model, { packs, floor, fee: fee / 100, cost })
  const r = sim.result

  if (pack.error) return <Failed error={pack.error} retry={pack.retry} />
  return (
    <div className="section cols">
      <div className="side stack">
        <div className="panel stack" style={{ gap: '1rem' }}>
          {offers.data && offers.data.length > 0 && (
            <div className="chips wrap">
              {offers.data.slice(0, 6).map((o) => (
                <Chip key={o.item.id} on={product === o.item.id} onClick={() => (setProduct(o.item.id), setPacks(o.packs), setCost(o.item.price.now))}>
                  {o.item.kind === 'booster' ? 'Una busta' : o.item.kind === 'etb' ? (o.packs === 11 ? 'ETB Pokémon Center' : 'ETB') : o.item.kind === 'bundle' ? 'Bundle' : `Box da ${o.packs}`}
                  <span className="num" style={{ opacity: 0.75 }}>{eurRound(o.item.price.now)}</span>
                </Chip>
              ))}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="t">Buste da aprire</span><Stepper label="Buste" value={packs} min={1} max={360} onChange={(v) => (setPacks(v), setProduct(null))} /></div>
          <MoneyField label="Prezzo pagato in tutto" value={cost} onChange={(v) => (setCost(v), setProduct(null))} placeholder="Scrivi il prezzo" />
          <div className="two">
            <MoneyField label="Ignora carte sotto" value={floor} onChange={(v) => setSettings({ floor: v })} placeholder="0 €" />
            <label className="field">Commissioni %<input inputMode="decimal" value={fee} onChange={(e) => setSettings({ fee: Math.min(100, parseEur(e.target.value) / 100) })} /></label>
          </div>
        </div>
        <button className="btn primary full" disabled={!pack.data} onClick={() => setOpening(true)}><PackageOpen /> {packs === 1 ? 'Apri la busta' : `Apri ${packs} buste`}</button>
      </div>
      <div className="stack" style={{ gap: '1.1rem' }}>
        {!pack.data ? (
          <div className="panel stack">
            <span className="muted">{share > 0 ? 'Scarico i prezzi di ogni carta…' : 'Preparo le buste…'}</span>
            <span className="progress"><i style={{ width: `${Math.max(4, share * 100)}%` }} /></span>
          </div>
        ) : r ? (
          <div className="stack" style={{ gap: '1.1rem', opacity: sim.busy ? 0.65 : 1, transition: 'opacity 0.2s' }}>
            <Verdict r={r} cost={cost} packs={packs} />
            <section className="panel"><h2 className="ct">Valore busta dopo busta</h2><PackFan path={r.path} cost={cost} /></section>
            {packs > 1 && <section className="panel"><h2 className="ct">Come finisce, su {int(Math.min(6000, Math.round(180_000 / packs)))} aperture</h2><Histogram bins={r.bins} cost={cost} /></section>}
            <Chances pack={pack.data} packs={packs} />
          </div>
        ) : (
          <div className="skeleton" style={{ height: '24rem' }} />
        )}
      </div>
      {opening && pack.data && <PackOpener product={p} pack={pack.data} packs={packs} cost={cost} onClose={() => setOpening(false)} />}
    </div>
  )
}

function Verdict({ r, cost, packs }: { r: SimResult; cost: number; packs: number }) {
  const back = cost ? r.mean / cost - 1 : null
  const what = packs === 1 ? 'una busta' : `${packs} buste`
  return (
    <section className="felt verdict">
      <p className="big">
        {back === null ? <>Da {what} escono in media {eurRound(r.mean)}.</> : back < 0 ? <>Spendi {eurRound(cost)}, in media ne tornano {eurRound(r.mean)}.</> : <>In media {what} rendono {eurRound(r.mean)}, più dei {eurRound(cost)} spesi.</>}
      </p>
      <div className="facts">
        {back !== null && <div className="fact"><div className="k">Rientri della spesa</div><div className="v">{Math.round(r.breakEven * 100)} su 100</div></div>}
        {back !== null && <div className="fact"><div className="k">Resa media</div><div className="v">{pct(back)}</div></div>}
        <div className="fact"><div className="k">Esito tipico</div><div className="v">{eurRound(r.median)}</div></div>
        <div className="fact"><div className="k">8 volte su 10 tra</div><div className="v">{eurRound(r.p10)} e {eurRound(r.p90)}</div></div>
      </div>
    </section>
  )
}

function Chances({ pack, packs }: { pack: import('../data/packs').LoadedPack; packs: number }) {
  const open = useOpenCard()
  const { floor, fee } = useSettings()
  const [mode, setMode] = useState<'value' | 'weight'>('value')
  const [n, setN] = useState(12)
  const exp = useMemo(() => expectedPerPack(pack.model), [pack])
  const rows = useMemo(() => {
    const l = pack.model.cards.map((c, i) => ({ c, per: exp[i], ev: exp[i] * net(c.value, { floor, fee: fee / 100 }) })).filter((x) => x.per > 0)
    return l.sort((a, b) => (mode === 'value' ? b.c.value - a.c.value : b.ev - a.ev))
  }, [pack, exp, mode, floor, fee])
  const rarities = useMemo(() => {
    const m = new Map<string, { per: number; n: Set<string>; ev: number }>()
    pack.model.cards.forEach((c, i) => {
      const r = m.get(c.rarity) ?? { per: 0, n: new Set(), ev: 0 }
      r.per += exp[i]
      r.ev += exp[i] * net(c.value, { floor, fee: fee / 100 })
      r.n.add(pack.cards.get(c.ref)!.card.id)
      m.set(c.rarity, r)
    })
    return [...m].filter(([, r]) => r.per > 0).sort((a, b) => a[1].per - b[1].per)
  }, [pack, exp, floor, fee])
  return (
    <>
      <section className="panel">
        <h2 className="ct">Frequenza di ogni rarità</h2>
        <table className="table">
          <thead><tr><th>Rarità</th><th className="n">Buste</th><th className="n">{packs === 1 ? 'Valore' : `Valore in ${packs}`}</th></tr></thead>
          <tbody>
            {rarities.map(([r, x]) => (
              <tr key={r}><td><span style={{ fontWeight: 560 }}>{rarityLabel(r)}</span><br /><span className="small muted">{x.n.size} {x.n.size === 1 ? 'carta' : 'carte'}</span></td><td className="n">{odds(x.per)}{x.per >= 0.98 ? ' busta' : x.per > 0.6 ? ' buste' : ''}</td><td className="n">{eurRound(x.ev * packs)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel">
        <div className="row wrap" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
          <h2 className="ct" style={{ margin: 0 }}>Le carte da cercare</h2>
          <Segmented label="Ordina" value={mode} onChange={setMode} options={[{ id: 'value', label: 'Più care' }, { id: 'weight', label: 'Che pesano di più' }]} />
        </div>
        {rows.length ? rows.slice(0, n).map(({ c, per }) => {
          const { card, finish } = pack.cards.get(c.ref)!
          const v = card.variants.find((x) => x.code === finish)
          return (
            <button key={c.ref} className="item" style={{ padding: '0.55rem 0' }} onClick={() => open(card, finish)}>
              <span className="thumb-img"><CardImage card={card} /></span>
              <span className="grow"><span className="t ellipsis" style={{ display: 'block' }}>{card.name.split(' // ')[0]}</span><span className="small muted">{v && card.variants.length > 1 ? `${v.label}, ` : ''}{odds(per)}{per >= 0.98 ? ' busta' : ' buste'}</span></span>
              <span style={{ textAlign: 'right' }}><b className="num">{priceText(c.value)}</b><span className="small muted num" style={{ display: 'block' }}>{(chanceIn(per, packs) * 100).toLocaleString('it-IT', { maximumFractionDigits: chanceIn(per, packs) < 0.1 ? 1 : 0 })}% in {packs}</span></span>
            </button>
          )
        }) : <Empty title="Nessuna carta" />}
        {rows.length > n && <button className="btn full" style={{ marginTop: '0.6rem' }} onClick={() => setN(n + 40)}>Mostra altre</button>}
      </section>
      <p className="note">
        {pack.source === 'fogli di stampa'
          ? 'Le probabilità vengono dai fogli di stampa ricostruiti dalla comunità di Magic: molto vicine al vero, ma alcune foil speciali sono stimate.'
          : pack.estimated
            ? `Per questo set non c'è ancora un campione affidabile: le frequenze sono stimate (${pack.source}).`
            : `Pokémon non pubblica le frequenze: queste sono misurate da TCGplayer aprendo buste vere${pack.source === 'TCGplayer' ? '' : ` (${pack.source})`}. Le rarità più alte hanno un margine d'errore ampio.`}
        {pack.missing > 0 && ` ${int(pack.missing)} versioni senza prezzo valgono zero nel conto.`} Valori alla tendenza di Cardmarket.
      </p>
    </>
  )
}
