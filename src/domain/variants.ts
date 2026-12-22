const TYPE: Record<string, string> = { N: 'Normale', H: 'Holo', R: 'Reverse', M: 'Metallo', L: 'Lenticolare' }
const EXTRA: Record<string, string> = {
  pokeball: 'Poké Ball', greatball: 'Mega Ball', ultraball: 'Ultra Ball', masterball: 'Master Ball', loveball: 'Love Ball', friendball: 'Friend Ball',
  quickball: 'Velox Ball', duskball: 'Scuro Ball', energy: 'Energia', 'team-rocket': 'Team Rocket', cosmos: 'Cosmos', rainbow: 'Arcobaleno', gold: 'Oro',
  firework: "Fuochi d'artificio", 'cracked-ice': 'Ghiaccio', '1st-edition': 'Prima edizione', unlimited: 'Unlimited', shadowless: 'Shadowless',
  jumbo: 'Jumbo', 'pre-release': 'Prerelease', staff: 'Staff', 'set-logo': 'Logo del set', league: 'Lega', 'player-rewards-program': 'Play! Prize Pack',
  'pokemon-center': 'Pokémon Center', '30th-anniversary': '30° anniversario', '25th-celebration': '25° anniversario', snowflake: 'Fiocco di neve', mcdonalds: "McDonald's",
}

/** "R.pokeball" → "Reverse Poké Ball" */
export function variantLabel(code: string): string {
  const [type, ...rest] = code.split('.')
  return [TYPE[type] ?? type, ...rest.map((x) => EXTRA[x] ?? x.replace(/-/g, ' '))].join(' ')
}

export const FINISH_LABEL: Record<string, string> = { nonfoil: 'Normale', foil: 'Foil', etched: 'Etched' }
export const isShiny = (code: string) => code === 'foil' || code === 'etched' || /^[HRM](\.|$)/.test(code) || (/ (rare|parallel)$|rare\b.*\(/i.test(code) && !/^(short|super short|normal)/i.test(code))

export const RARITY_IT: Record<string, string> = {
  common: 'Comune', uncommon: 'Non comune', rare: 'Rara', mythic: 'Mitica', special: 'Speciale', bonus: 'Bonus',
  Common: 'Comune', Uncommon: 'Non comune', Rare: 'Rara', 'Double rare': 'Doppia rara', 'Ultra Rare': 'Ultra rara', 'Illustration rare': 'Rara illustrazione',
  'Special illustration rare': 'Rara illustrazione speciale', 'Hyper rare': 'Iper rara', 'Mega Hyper Rare': 'Mega iper rara', 'Mega Attack Rare': 'Mega attacco rara',
  'ACE SPEC Rare': 'ASSO TATTICO', 'Secret Rare': 'Segreta', 'Holo Rare': 'Rara holo', 'Rare Holo': 'Rara holo', 'Holo Rare V': 'Rara holo V',
  'Holo Rare VMAX': 'Rara holo VMAX', 'Holo Rare VSTAR': 'Rara holo V-ASTRO', 'Shiny rare': 'Rara cromatica', 'Shiny Ultra Rare': 'Ultra rara cromatica',
  'Black White Rare': 'Rara bianco nero', 'Futuristic Rare': 'Rara futuristica', 'Radiant Rare': 'Rara lucente', 'Amazing Rare': 'Rara fantastica',
  'Classic Collection': 'Collezione classica', 'Super Rare': 'Super rara', 'Ultimate Rare': 'Ultimate rara', 'Ghost Rare': 'Ghost rara', 'Starlight Rare': 'Starlight rara', 'Short Print': 'Comune short print',
  "Collector's Rare": "Collector's rara", 'Gold Rare': 'Gold rara', 'Prismatic Secret Rare': 'Segreta prismatica', 'Quarter Century Secret Rare': 'Segreta 25° anniversario', 'Platinum Secret Rare': 'Segreta platino',
  Promo: 'Promo', None: 'Senza rarità',
}
export const rarityLabel = (r: string) => RARITY_IT[r] ?? r
