/**
 * Modello unico di busta per i due giochi.
 * Una busta sceglie una composizione (layout) in base al peso, poi pesca da ogni foglio
 * le carte indicate, senza ripetere la stessa carta nello stesso foglio.
 */
export interface PackCard {
  ref: string
  name: string
  value: number // centesimi
  rarity: string
}
export interface PackSheet {
  name: string
  dup: boolean
  cards: number[] // indici in PackModel.cards
  weights: number[]
}
export interface PackModel {
  cards: PackCard[]
  sheets: PackSheet[]
  layouts: { weight: number; picks: [sheet: number, count: number][] }[]
}

export type Rng = () => number

/** Generatore riproducibile (mulberry32), per i test e per rivedere la stessa apertura. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cumulative = (weights: number[]) => {
  const out = new Float64Array(weights.length)
  let sum = 0
  weights.forEach((w, i) => (out[i] = sum += w))
  return out
}

function draw(cum: Float64Array, rng: Rng) {
  const x = rng() * cum[cum.length - 1]
  let lo = 0
  let hi = cum.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cum[mid] > x) hi = mid
    else lo = mid + 1
  }
  return lo
}

export function opener(model: PackModel, rng: Rng = Math.random) {
  const layouts = cumulative(model.layouts.map((l) => l.weight))
  const sheets = model.sheets.map((s) => cumulative(s.weights))
  return function openPack(): number[] {
    const out: number[] = []
    for (const [si, count] of model.layouts[draw(layouts, rng)].picks) {
      const sheet = model.sheets[si]
      if (!sheet.cards.length) continue
      const start = out.length
      for (let k = 0; k < count; k++) {
        let card = sheet.cards[draw(sheets[si], rng)]
        for (let t = 0; t < 60 && !sheet.dup && hasName(model, out, start, card); t++) card = sheet.cards[draw(sheets[si], rng)]
        out.push(card)
      }
    }
    return out
  }
}

function hasName(model: PackModel, out: number[], start: number, card: number) {
  for (let i = start; i < out.length; i++) if (out[i] === card || model.cards[out[i]].name === model.cards[card].name) return true
  return false
}

/** Copie attese per busta di ogni carta (esatte per una pescata, ottime per pescate multiple). */
export function expectedPerPack(model: PackModel): Float64Array {
  const out = new Float64Array(model.cards.length)
  const total = model.layouts.reduce((s, l) => s + l.weight, 0)
  const picks = new Float64Array(model.sheets.length)
  for (const l of model.layouts) for (const [s, n] of l.picks) picks[s] += (n * l.weight) / total
  model.sheets.forEach((sheet, si) => {
    const sum = sheet.weights.reduce((a, b) => a + b, 0)
    if (sum) sheet.cards.forEach((c, i) => (out[c] += (picks[si] * sheet.weights[i]) / sum))
  })
  return out
}

export interface SimOptions {
  packs: number
  runs: number
  floor: number // le carte sotto questo valore non si contano
  fee: number // 0..1, commissioni di vendita
  cost: number // centesimi spesi per la box
  seed?: number
}

export interface SimResult {
  mean: number
  median: number
  p10: number
  p90: number
  best: number
  worst: number
  breakEven: number // quota di box che ripagano il costo
  /** Valore cumulato busta dopo busta: quantili 10/50/90. */
  path: { p10: number; p50: number; p90: number }[]
  bins: { from: number; to: number; share: number }[]
  expected: number
}

export const quantile = (sorted: ArrayLike<number>, q: number) => {
  const pos = (sorted.length - 1) * q
  const i = Math.floor(pos)
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (pos - i)
}

export function net(value: number, o: Pick<SimOptions, 'floor' | 'fee'>) {
  return value >= o.floor ? value * (1 - o.fee) : 0
}

export function simulate(model: PackModel, o: SimOptions, onProgress?: (share: number) => void): SimResult {
  const open = opener(model, o.seed === undefined ? Math.random : seeded(o.seed))
  const values = model.cards.map((c) => net(c.value, o))
  const steps = Array.from({ length: o.packs }, () => new Float64Array(o.runs))
  for (let r = 0; r < o.runs; r++) {
    let sum = 0
    for (let p = 0; p < o.packs; p++) {
      for (const c of open()) sum += values[c]
      steps[p][r] = sum
    }
    if (onProgress && r % 200 === 0) onProgress(r / o.runs)
  }
  const path = steps.map((s) => {
    s.sort()
    return { p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9) }
  })
  const totals = steps[o.packs - 1]
  const mean = totals.reduce((a, b) => a + b, 0) / o.runs
  const wins = totals.reduce((n, v) => n + (v >= o.cost ? 1 : 0), 0)
  const exp = expectedPerPack(model).reduce((s, n, i) => s + n * values[i], 0) * o.packs
  return {
    mean,
    median: quantile(totals, 0.5),
    p10: quantile(totals, 0.1),
    p90: quantile(totals, 0.9),
    worst: totals[0],
    best: totals[o.runs - 1],
    breakEven: wins / o.runs,
    path,
    bins: histogram(totals),
    expected: exp,
  }
}

/** Istogramma leggibile: la coda oltre il 99° percentile finisce nell'ultima barra. */
export function histogram(sorted: ArrayLike<number>, count = 24) {
  const lo = sorted[0]
  const hi = Math.max(quantile(sorted, 0.99), lo + 1)
  const raw = (hi - lo) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw)
  const start = Math.floor(lo / step) * step
  const n = Math.max(1, Math.ceil((hi - start) / step))
  const bins = Array.from({ length: n }, (_, i) => ({ from: start + i * step, to: start + (i + 1) * step, share: 0 }))
  for (let i = 0; i < sorted.length; i++) bins[Math.min(n - 1, Math.floor((sorted[i] - start) / step))].share += 1 / sorted.length
  return bins
}

/** Probabilità di trovare almeno una copia aprendo n buste. */
export const chanceIn = (perPack: number, packs: number) => 1 - Math.exp(-perPack * packs)
