export const BRACKETS = [
  { n: 1, slug: 'exhibition', name: 'Exhibition', hint: 'Mazzi a tema, si gioca per il racconto' },
  { n: 2, slug: 'core', name: 'Core', hint: 'Livello di un precostruito attuale' },
  { n: 3, slug: 'upgraded', name: 'Upgraded', hint: 'Potenziato, fino a 3 Game Changer' },
  { n: 4, slug: 'optimized', name: 'Optimized', hint: 'Senza limiti, il più forte possibile' },
  { n: 5, slug: 'cedh', name: 'cEDH', hint: 'Competitivo da torneo' },
] as const

/** Slug EDHREC: la prima faccia, senza accenti né punteggiatura. */
export function edhrecSlug(name: string): string {
  return name
    .split(' // ')[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
}

/** Stima dal numero di Game Changer secondo le regole Wizards: 0 → 1-2, fino a 3 → 3, oltre → 4. */
export function estimateBracket(deck: string[], gameChangers: Set<string>) {
  const found = deck.filter((n) => gameChangers.has(n))
  return { bracket: found.length > 3 ? 4 : found.length > 0 ? 3 : 2, found }
}
