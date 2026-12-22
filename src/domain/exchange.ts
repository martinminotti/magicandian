import type { Entry } from './types'

/** CSV tollerante: separatore , o ; o tab, virgolette, a capo nei campi. */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^\uFEFF/, '')
  const head = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'))
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') (cell += '"'), i++
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && !cell) quoted = true
    else if (ch === sep) row.push(cell), (cell = '')
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim())) rows.push(row)
  const keys = (rows.shift() ?? []).map((k) => k.trim().toLowerCase())
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])))
}

export interface ImportRow {
  name: string
  set: string
  num: string
  scryfall: string
  qty: number
  finish: 'nonfoil' | 'foil' | 'etched'
  lang: string
  cond: Entry['cond']
  paid: number
}

const COND: [RegExp, Entry['cond']][] = [
  [/near|^nm/i, 'NM'], [/mint|^m$/i, 'M'], [/excellent|^ex/i, 'EX'], [/light|^lp/i, 'LP'], [/good|^gd|moderate|^mp/i, 'GD'], [/poor|^po|damaged|^dmg/i, 'PO'], [/play|^pl|^hp/i, 'PL'],
]
export const parseCond = (s: string): Entry['cond'] => COND.find(([re]) => re.test(s.trim().replace(/_/g, ' ')))?.[1] ?? 'NM'

/** Riconosce gli export di ManaBox, Moxfield, Archidekt, Dragon Shield e affini, oppure una lista "2 Sol Ring (CMM) 396". */
export function parseMagicImport(text: string): ImportRow[] {
  const first = text.trim().split('\n')[0] ?? ''
  if (/name/i.test(first) && /[,;\t]/.test(first)) {
    return parseCsv(text)
      .map((r) => {
        const get = (...ks: string[]) => ks.map((k) => r[k]).find((v) => v) ?? ''
        const foil = get('foil', 'finish', 'printing').toLowerCase()
        return {
          name: get('name', 'card name'),
          set: get('set code', 'edition code', 'set', 'edition').toLowerCase(),
          num: get('collector number', 'card number', 'number'),
          scryfall: get('scryfall id'),
          qty: Number(get('quantity', 'count', 'qty', 'tradelist count')) || 1,
          finish: /etched/.test(foil) ? 'etched' : /^(foil|true|yes|1)$/.test(foil) ? 'foil' : 'nonfoil',
          lang: (get('language') || 'en').slice(0, 2).toLowerCase(),
          cond: parseCond(get('condition') || 'NM'),
          paid: Math.round((Number(get('purchase price', 'price bought').replace(',', '.')) || 0) * 100),
        } satisfies ImportRow
      })
      .filter((r) => r.name || r.scryfall)
  }
  const out: ImportRow[] = []
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^(?:(\d+)x?\s+)?(.+?)(?:\s+[([]([A-Za-z0-9]{2,6})[)\]](?:\s+([\w★-]+))?)?(\s+\*[FE]\*)?$/)
    if (!m || !m[2] || /^(deck|commander|sideboard|mazzo|\/\/.*)$/i.test(m[2])) continue
    out.push({
      name: m[2], set: (m[3] ?? '').toLowerCase(), num: m[4] ?? '', scryfall: '', qty: Number(m[1] ?? 1),
      finish: m[5]?.includes('E') ? 'etched' : m[5] ? 'foil' : 'nonfoil', lang: 'en', cond: 'NM', paid: 0,
    })
  }
  return out
}

const cell = (v: string | number) => (/[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))

export function toCsv(entries: Entry[], valueOf: (e: Entry) => number): string {
  const head = ['Game', 'Name', 'Set code', 'Set name', 'Collector number', 'Foil', 'Quantity', 'Language', 'Condition', 'Grade', 'Purchase price', 'Market price', 'Scryfall ID', 'Card ID', 'Notes']
  const lines = entries.map((e) =>
    [
      e.game === 'mtg' ? 'Magic' : 'Pokémon', e.snap.name, e.snap.set, e.snap.setName, e.snap.num, e.finish === 'nonfoil' ? 'normal' : e.finish, e.qty, e.lang,
      e.cond, e.grade, (e.paid / 100).toFixed(2), (valueOf(e) / 100).toFixed(2), e.game === 'mtg' ? e.card.slice(4) : '', e.card, e.note,
    ]
      .map(cell)
      .join(','),
  )
  return [head.join(','), ...lines].join('\n')
}
