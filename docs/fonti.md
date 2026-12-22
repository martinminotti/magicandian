# Fonti dei dati

| Cosa | Fonte | Come arriva | Aggiornamento |
| --- | --- | --- | --- |
| Prezzi in euro di carte, box e buste | Listini pubblici di [Cardmarket](https://www.cardmarket.com) | Pipeline notturna | Ogni giorno |
| Catalogo Pokémon, Pokémon sullo sfondo, versioni | [TCGdex](https://github.com/tcgdex/cards-database) (MIT) | Pipeline notturna | Ogni giorno |
| Carte Magic, ricerca, soggetti dei disegni | [Scryfall](https://scryfall.com/docs/api) | Dal dispositivo, con copia locale | Ogni giorno |
| Contenuto delle buste Magic | [magic-sealed-data](https://github.com/taw/magic-sealed-data) | Pipeline notturna | All'uscita dei set |
| Statistiche Commander e mazzi medi | [EDHREC](https://edhrec.com) | Dal dispositivo, copia di 24 ore | Ogni giorno |
| Mazzi vincenti | [TopDeck.gg](https://topdeck.gg) | Pipeline notturna, con chiave | Ogni giorno |

Nessuna di queste fonti offre prezzi al secondo: la tendenza Cardmarket viene ricalcolata una volta al giorno.

## Frequenze delle buste Pokémon

Pokémon non pubblica le probabilità. I valori in `src/domain/pullrates.ts` sono i campioni di TCGplayer, ripresi da:

- [TCGplayer, Ascended Heroes](https://www.tcgplayer.com/content/article/Pok%C3%A9mon-TCG-Ascended-Heroes-Pull-Rates/60143d94-88a7-42ce-8e73-babd7b3fabd6/) e [Perfect Order](https://www.tcgplayer.com/content/article/Pok%C3%A9mon-TCG-Perfect-Order-Pull-Rates/73148119-ebcb-40b7-84b6-52b3a6d0c631/)
- [pullrates.com](https://pullrates.com/sets) per Destined Rivals, Black Bolt, White Flare, Paldean Fates
- [PokéBeach](https://pokebeach.com/2025/01/prismatic-evolutions-pull-rates-revealed-special-illustration-rares-twice-as-easy-to-pull) per Prismatic Evolutions e i confronti fra set
- [tcgvault.io](https://tcgvault.io/blog/pokemon-card-pull-rates/) e [ripmaster.com](https://www.ripmaster.com/blog/pokemon-pull-rates-getting-worse) per la serie Megaevoluzione e la 2023-24

Dove una fonte riporta solo "1 ogni N" è stato usato quel valore; le rarità non riportate per un set prendono quello dei set vicini. Shrouded Fable e Delta Reign sono stime e l'app lo dice. Il 30° anniversario non è simulabile finché non se ne conosce la struttura della busta.

## Bracket dei mazzi vincenti

I tornei non dichiarano il bracket. I tornei `EDH` competitivi contano come bracket 5; gli altri sono stimati dal numero di Game Changer: nessuno 2, fino a tre 3, oltre 4.
