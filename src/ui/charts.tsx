import { useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { eur, eurRound } from '../domain/money'
import { useWidth } from './hooks'

const nice = (max: number, n = 3) => {
  const raw = max / n || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step)
}
const line = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')

function Frame(p: { height: number; count: number; label: string; tip: (i: number) => ReactNode; x: (i: number, w: number) => number; children: (w: number, active: number | null) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [i, set] = useState<number | null>(null)
  const move = (e: PointerEvent) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    let best = 0
    for (let k = 1; k < p.count; k++) if (Math.abs(p.x(k, w) - px) < Math.abs(p.x(best, w) - px)) best = k
    set(best)
  }
  const at = i !== null && w ? p.x(i, w) : 0
  return (
    <div ref={ref} className="chart" role="img" aria-label={p.label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => set(null)}>
      {w > 0 && (
        <svg height={p.height} viewBox={`0 0 ${w} ${p.height}`} aria-hidden>
          {p.children(w, i)}
        </svg>
      )}
      {i !== null && i < p.count && (
        <div className="tip" style={at > w / 2 ? { right: w - at + 10 } : { left: at + 10 }}>
          {p.tip(i)}
        </div>
      )}
    </div>
  )
}

/** Andamento nel tempo di un solo valore. */
export function Trend({ points, height = 150, inverse }: { points: { label: string; value: number }[]; height?: number; inverse?: boolean }) {
  const { lo, hi } = useMemo(() => {
    const v = points.map((p) => p.value)
    const a = Math.min(...v)
    const b = Math.max(...v)
    const pad = (b - a || b || 1) * 0.12
    return { lo: Math.max(0, a - pad), hi: b + pad }
  }, [points])
  const color = inverse ? '#9fe6c9' : 'var(--accent)'
  const ink = inverse ? { fill: 'rgb(233 247 240 / 0.8)' } : undefined
  const x = (i: number, w: number) => (points.length > 1 ? 5 + (i / (points.length - 1)) * (w - 10) : w / 2)
  const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (height - 34)
  return (
    <Frame height={height} count={points.length} x={x} label={`Valore da ${eur(points[0].value)} a ${eur(points[points.length - 1].value)}`} tip={(i) => (<><b>{eur(points[i].value)}</b>{points[i].label}</>)}>
      {(w, a) => {
        const pts = points.map((p, i): [number, number] => [x(i, w), y(p.value)])
        return (
          <>
            <path d={`${line(pts)}L${pts[pts.length - 1][0]} ${height - 26}L${pts[0][0]} ${height - 26}Z`} fill={color} opacity={0.12} />
            {a !== null && <line x1={pts[a][0]} x2={pts[a][0]} y1={0} y2={height - 26} stroke={color} opacity={0.5} />}
            <path d={line(pts)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {[a ?? points.length - 1].map((i) => <circle key={i} cx={pts[i][0]} cy={pts[i][1]} r={4.5} fill={color} stroke={inverse ? '#0a3c2d' : 'var(--surface)'} strokeWidth={2} />)}
            <text x={0} y={height - 6} style={ink}>{points[0].label}</text>
            {points.length > 1 && <text x={w} y={height - 6} textAnchor="end" style={ink}>{points[points.length - 1].label}</text>}
          </>
        )
      }}
    </Frame>
  )
}

/** Valore cumulato busta dopo busta: mediana e fascia in cui cadono 8 box su 10, contro il prezzo pagato. */
export function PackFan({ path, cost }: { path: { p10: number; p50: number; p90: number }[]; cost: number }) {
  const H = 230
  const L = 48
  const max = Math.max(path[path.length - 1].p90, cost) * 1.05 || 1
  const ticks = nice(max)
  const top = ticks[ticks.length - 1]
  const x = (i: number, w: number) => L + (i / path.length) * (w - L - 6)
  const y = (v: number) => 10 + (1 - v / top) * (H - 38)
  const at = (i: number) => (i ? path[i - 1] : { p10: 0, p50: 0, p90: 0 })
  return (
    <>
      <Frame height={H} count={path.length + 1} x={x} label={`Dopo ${path.length} buste il valore mediano è ${eur(path[path.length - 1].p50)}`} tip={(i) => (<><b>{eurRound(at(i).p50)}</b>dopo {i} {i === 1 ? 'busta' : 'buste'}<br />da {eurRound(at(i).p10)} a {eurRound(at(i).p90)}</>)}>
        {(w, a) => {
          const idx = Array.from({ length: path.length + 1 }, (_, i) => i)
          const up = idx.map((i): [number, number] => [x(i, w), y(at(i).p90)])
          const dn = idx.map((i): [number, number] => [x(i, w), y(at(i).p10)]).reverse()
          return (
            <>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                  <text x={L - 8} y={y(t) + 4} textAnchor="end">{eurRound(t).replace(',00', '')}</text>
                </g>
              ))}
              <path d={`${line(up)}${line(dn).replace('M', 'L')}Z`} fill="var(--accent)" opacity={0.18} />
              <path d={line(idx.map((i) => [x(i, w), y(at(i).p50)]))} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" />
              {cost > 0 && <line x1={L} x2={w} y1={y(cost)} y2={y(cost)} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="5 4" />}
              {a !== null && (
                <>
                  <line x1={x(a, w)} x2={x(a, w)} y1={8} y2={H - 28} stroke="var(--ink-3)" />
                  <circle cx={x(a, w)} cy={y(at(a).p50)} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
                </>
              )}
              <text x={L} y={H - 8}>0 buste</text>
              <text x={w} y={H - 8} textAnchor="end">{path.length} buste</text>
            </>
          )
        }}
      </Frame>
      <div className="legend">
        <span><i className="line" style={{ background: 'var(--accent)' }} />Valore tipico</span>
        <span><i style={{ background: 'color-mix(in srgb, var(--accent) 24%, transparent)' }} />8 volte su 10</span>
        {cost > 0 && <span><i className="line" style={{ background: 'repeating-linear-gradient(90deg, var(--ink) 0 4px, transparent 4px 6px)' }} />Prezzo pagato</span>}
      </div>
    </>
  )
}

/** Distribuzione del valore: ogni barra è la quota di aperture finite in quella fascia. */
export function Histogram({ bins, cost }: { bins: { from: number; to: number; share: number }[]; cost: number }) {
  const H = 190
  const max = Math.max(...bins.map((b) => b.share))
  const lo = bins[0].from
  const hi = bins[bins.length - 1].to
  const x = (i: number, w: number) => ((i + 0.5) / bins.length) * w
  const costX = (w: number) => ((cost - lo) / (hi - lo)) * w
  const profit = bins.some((b) => b.from >= cost)
  return (
    <>
      <Frame height={H} count={bins.length} x={x} label="Distribuzione del valore" tip={(i) => (<><b>{(bins[i].share * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%</b>{i === bins.length - 1 ? `oltre ${eurRound(bins[i].from)}` : `${eurRound(bins[i].from)} – ${eurRound(bins[i].to)}`}</>)}>
        {(w, a) => {
          const bw = w / bins.length
          return (
            <>
              {bins.map((b, i) => {
                const h = Math.max(b.share ? 2 : 0, (b.share / max) * (H - 40))
                const r = Math.min(4, h, (bw - 2) / 2)
                const x0 = i * bw + 1
                const x1 = (i + 1) * bw - 1
                const y0 = H - 26
                return (
                  <path key={i} fill={b.from >= cost ? 'var(--accent)' : 'color-mix(in srgb, var(--ink) 32%, var(--surface))'} opacity={a === null || a === i ? 1 : 0.55} d={`M${x0} ${y0}V${y0 - h + r}Q${x0} ${y0 - h} ${x0 + r} ${y0 - h}H${x1 - r}Q${x1} ${y0 - h} ${x1} ${y0 - h + r}V${y0}Z`} />
                )
              })}
              <line x1={0} x2={w} y1={H - 26} y2={H - 26} stroke="var(--line)" />
              {cost > lo && cost < hi && <line x1={costX(w)} x2={costX(w)} y1={0} y2={H - 26} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="5 4" />}
              <text x={0} y={H - 8}>{eurRound(lo)}</text>
              <text x={w} y={H - 8} textAnchor="end">oltre {eurRound(bins[bins.length - 1].from)}</text>
            </>
          )
        }}
      </Frame>
      {cost > 0 && (
        <div className="legend">
          <span><i style={{ background: 'color-mix(in srgb, var(--ink) 32%, var(--surface))' }} />Sotto il prezzo pagato</span>
          {profit && <span><i style={{ background: 'var(--accent)' }} />In guadagno</span>}
        </div>
      )}
    </>
  )
}
