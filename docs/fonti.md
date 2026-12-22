# Fonti dei dati

| Cosa | Fonte | Come arriva | Aggiornamento |
| --- | --- | --- | --- |
| Prezzi in euro di carte, box e buste | Listini pubblici di [Cardmarket](https://www.cardmarket.com) | Pipeline notturna | Ogni giorno |
| Catalogo Pokémon, Pokémon sullo sfondo, versioni | [TCGdex](https://github.com/tcgdex/cards-database) (MIT) | Pipeline notturna | Ogni giorno |
| Carte Magic, ricerca, soggetti dei disegni | [Scryfall](https://scryfall.com/docs/api) | Dal dispositivo, con copia locale | Ogni giorno |
| Contenuto delle buste Magic | [magic-sealed-data](https://github.com/taw/magic-sealed-data) | Pipeline notturna | All'uscita dei set |
| Statistiche Commander e mazzi medi | [EDHREC](https://edhrec.com) | Dal dispositivo, copia di 24 ore | Ogni giorno |
| Mazzi vincenti | [TopDeck.gg](https://topdeck.gg) | Pipeline notturna, con chiave | Ogni giorno |
| Catalogo Yu-Gi-Oh!, nomi italiani, immagini, punti Genesys | [YGOPRODeck](https://ygoprodeck.com/api-guide/) | Pipeline notturna, immagini copiate una volta sola | Ogni giorno |
| Formati storici, banned list, archetipi e mazzi dei tornei Yu-Gi-Oh! | [Format Library](https://formatlibrary.com) | Pipeline notturna, una richiesta al secondo | A rotazione |
| Bandi di Magic | [Scryfall](https://scryfall.com/docs/api), confrontando le liste di due giorni | Pipeline notturna | Ogni giorno |

Nessuna di queste fonti offre prezzi al secondo: la tendenza Cardmarket viene ricalcolata una volta al giorno.

## Frequenze delle buste Pokémon

Pokémon non pubblica le probabilità. I valori in `src/domain/pullrates.ts` sono i campioni di TCGplayer, ripresi da:

- [TCGplayer, Ascended Heroes](https://www.tcgplayer.com/content/article/Pok%C3%A9mon-TCG-Ascended-Heroes-Pull-Rates/60143d94-88a7-42ce-8e73-babd7b3fabd6/) e [Perfect Order](https://www.tcgplayer.com/content/article/Pok%C3%A9mon-TCG-Perfect-Order-Pull-Rates/73148119-ebcb-40b7-84b6-52b3a6d0c631/)
- [pullrates.com](https://pullrates.com/sets) per Destined Rivals, Black Bolt, White Flare, Paldean Fates
- [PokéBeach](https://pokebeach.com/2025/01/prismatic-evolutions-pull-rates-revealed-special-illustration-rares-twice-as-easy-to-pull) per Prismatic Evolutions e i confronti fra set
- [tcgvault.io](https://tcgvault.io/blog/pokemon-card-pull-rates/) e [ripmaster.com](https://www.ripmaster.com/blog/pokemon-pull-rates-getting-worse) per la serie Megaevoluzione e la 2023-24

Dove una fonte riporta solo "1 ogni N" è stato usato quel valore; le rarità non riportate per un set prendono quello dei set vicini. Shrouded Fable e Delta Reign sono stime e l'app lo dice. Il 30° anniversario non è simulabile finché non se ne conosce la struttura della busta.

## Yu-Gi-Oh!

**Prezzi per rarità.** Cardmarket non pubblica né i nomi delle espansioni né la rarità dei prodotti. Le espansioni si riconoscono confrontando le carte che contengono con quelle dei set di YGOPRODeck. Quando una carta esce in più rarità nello stesso set, i prezzi si assegnano in ordine, dal più basso alla rarità più comune: l'app lo segnala nella scheda.

**Format Library.** La prima volta servono migliaia di pagine, quindi si procede a blocchi ogni notte partendo dai formati più giocati. Banned list storiche e mazzi già letti restano in cache e non si richiedono più. Si usano solo gli indirizzi pubblici, mai quelli riservati agli abbonati.

**Mazzo medio.** Prende le copie più probabili di ogni carta (la prima, la seconda, la terza) fino a 40 nel Main Deck e 15 in Extra e Side.

**Immagini.** YGOPRODeck chiede di non collegarle direttamente: la pipeline le scarica una volta e le ripubblica ridotte.

## Carte in rapida crescita

Confronta il prezzo di oggi con le medie Cardmarket a 1, 7 e 30 giorni. Conta da 1 € in su e da +20%. "Poche vendite" vuol dire che il prezzo di oggi si stacca dalle medie recenti. I motivi suggeriti (sbandi, nuove carte dell'archetipo) sono coincidenze, non cause verificate.

## Bracket dei mazzi vincenti

I tornei non dichiarano il bracket. I tornei `EDH` competitivi contano come bracket 5; gli altri sono stimati dal numero di Game Changer: nessuno 2, fino a tre 3, oltre 4.
