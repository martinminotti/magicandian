// Legge il database TCGdex (MIT) dai sorgenti TypeScript, senza mai eseguirli:
// ogni file viene analizzato e l'oggetto letterale convertito in dati.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { parseSync } from 'oxc-parser'

const SKIP = Symbol('skip')

function literal(node) {
  switch (node?.type) {
    case 'Literal':
      return node.value
    case 'TemplateLiteral':
      return node.expressions.length ? SKIP : node.quasis[0].value.cooked
    case 'UnaryExpression':
      return node.operator === '-' ? -literal(node.argument) : SKIP
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return literal(node.expression)
    case 'ArrayExpression':
      return node.elements.map(literal).filter((v) => v !== SKIP)
    case 'ObjectExpression': {
      const out = {}
      for (const p of node.properties) {
        if (p.type !== 'Property' || p.computed) continue
        const v = literal(p.value)
        if (v !== SKIP) out[p.key.name ?? p.key.value] = v
      }
      return out
    }
    default:
      return SKIP
  }
}

export function parseObject(file) {
  const { program } = parseSync(file, readFileSync(file, 'utf8'))
  for (const st of program.body) {
    if (st.type !== 'VariableDeclaration') continue
    const init = st.declarations[0]?.init
    if (init?.type === 'ObjectExpression') return literal(init)
  }
  return null
}

const VARIANT = { normal: 'N', holo: 'H', reverse: 'R', metal: 'M', lenticular: 'L' }

/** Etichetta breve e stabile della variante: tipo + foil + timbro + sottotipo. */
function variantCode(v) {
  return [VARIANT[v.type] ?? 'N', v.foil, v.subtype, ...(v.stamp ?? []), v.size === 'jumbo' ? 'jumbo' : null].filter(Boolean).join('.')
}

function variantsOf(card) {
  const third = card.thirdParty?.cardmarket ?? 0
  const v = card.variants
  if (Array.isArray(v) && v.length) {
    const out = new Map()
    for (const x of v) {
      const code = variantCode(x)
      // L'id può stare sulla singola versione o sull'intera carta; quello generale vale solo per le versioni comuni.
      const id = x.thirdParty?.cardmarket ?? (/^[NHR]$/.test(code) ? third : 0)
      if (!out.get(code)) out.set(code, id)
    }
    return [...out]
  }
  if (v && typeof v === 'object') {
    const out = []
    if (v.normal) out.push(['N', third])
    if (v.holo) out.push(['H', third])
    if (v.reverse) out.push(['R', third])
    if (v.firstEdition) out.push(['N.1st-edition', 0])
    if (out.length) return out
  }
  return [[/holo|ultra|secret|double|illustration|hyper|shiny/i.test(card.rarity ?? '') ? 'H' : 'N', third]]
}

const DIGITAL = new Set(['Pokémon TCG Pocket'])
const CATEGORY = { Pokemon: 0, Trainer: 1, Energy: 2 }

export function readCatalog(root, folder, langs) {
  const base = join(root, folder)
  const sets = []
  const rarities = []
  const artists = []
  const cards = []
  const idx = (list, value) => {
    let i = list.indexOf(value)
    if (i < 0) i = list.push(value) - 1
    return i
  }
  const pick = (names) => langs.map((l) => names?.[l]).find(Boolean) ?? Object.values(names ?? {})[0] ?? ''

  for (const file of readdirSync(base).filter((f) => f.endsWith('.ts'))) {
    const serieName = file.slice(0, -3)
    if (DIGITAL.has(serieName)) continue
    const serie = parseObject(join(base, file))
    const dir = join(base, serieName)
    if (!serie?.id || !existsSync(dir)) continue
    for (const setFile of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
      const setDir = join(dir, setFile.slice(0, -3))
      const set = parseObject(join(dir, setFile))
      if (!set?.id || !existsSync(setDir) || !statSync(setDir).isDirectory()) continue
      const date = typeof set.releaseDate === 'string' ? set.releaseDate : (Object.values(set.releaseDate ?? {})[0] ?? '')
      const setIndex = sets.push({
        id: set.id,
        n: pick(set.name),
        ...(set.name?.it && set.name.it !== pick(set.name) ? { it: set.name.it } : {}),
        s: serie.id,
        sn: pick(serie.name),
        d: date,
        o: set.cardCount?.official ?? 0,
        ...(set.abbreviations?.official ? { a: set.abbreviations.official } : {}),
        ...(set.thirdParty?.cardmarket ? { cm: set.thirdParty.cardmarket } : {}),
        l: folder === 'data' ? 'en' : (Object.keys(set.name ?? {}).find((k) => k === 'ja') ?? Object.keys(set.name ?? {})[0] ?? 'ja'),
      }) - 1
      for (const cf of readdirSync(setDir).filter((f) => f.endsWith('.ts'))) {
        const c = parseObject(join(setDir, cf))
        if (!c?.name) continue
        const name = pick(c.name)
        cards.push([
          setIndex,
          basename(cf, '.ts'),
          name,
          c.name.it && c.name.it !== name ? c.name.it : 0,
          c.dexId ?? [],
          c.cameoDexIds ?? [],
          CATEGORY[c.category] ?? 0,
          (c.types ?? []).map((t) => (t === 'Fighting' ? 'Fg' : t.slice(0, 2))).join(''),
          idx(rarities, c.rarity ?? 'None'),
          c.illustrator ? idx(artists, c.illustrator) : -1,
          variantsOf(c),
        ])
      }
    }
  }
  return { sets, rarities, artists, cards }
}

/** Nome "di specie" per ogni numero di Pokédex, ricavato dalle carte stesse. */
export function dexNames(catalog) {
  const votes = new Map()
  for (const c of catalog.cards) {
    if (c[4].length !== 1) continue
    const clean = (s) => s.replace(/\s+(ex|EX|GX|V|VMAX|VSTAR|LV\.X|BREAK|δ|◇|★|\u2606|☆|G|GL|4|C|FB|E4|M|SP|Prime|LEGEND)$/u, '').trim()
    const en = clean(c[2])
    const it = clean(c[3] || c[2])
    if (/['’]s |^(Dark|Light|Shining|Mega|M|Radiant|Alolan|Galarian|Hisuian|Paldean|Team|Special|Detective)\s/.test(en)) continue
    const m = votes.get(c[4][0]) ?? new Map()
    m.set(`${en}|${it}`, (m.get(`${en}|${it}`) ?? 0) + 1)
    votes.set(c[4][0], m)
  }
  return Object.fromEntries(
    [...votes].sort((a, b) => a[0] - b[0]).map(([dex, m]) => {
      const [best] = [...m].sort((a, b) => b[1] - a[1])[0]
      const [en, it] = best.split('|')
      return [dex, en === it ? en : [en, it]]
    }),
  )
}
