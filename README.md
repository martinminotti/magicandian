# Magicandian

Prezzi, collezione, aperture simulate e mazzi competitivi, per Magic, Pokémon e Yu-Gi-Oh! Un'app sola, installabile sul telefono, che funziona anche senza rete.

## Cosa fa

- **Collezione.** Ogni carta con lingua, condizione, gradazione, prezzo pagato e note. Segnala le carte che stanno salendo in fretta. Filtri, ordinamenti, valore totale e andamento nel tempo.
- **Raccolte.** Il tuo set, fatto di filtri: tutte le carte che raffigurano un Pokémon (anche sullo sfondo), un artista, un tipo, una fascia di prezzo. Dice cosa hai, cosa manca e quanto costa finirla. Ci sono anche i set ufficiali. Un tasto aggiunge tutte le mancanti, e il valore si può stimare per condizione e lingua.
- **Mazzi.** Si costruiscono carta per carta o da una lista incollata (Moxfield, Arena, Pokémon TCG Live, YDK), con copie possedute, mancanti e costo per finirli.
- **Prezzi.** Carte singole, box, buste, bundle e mazzi in euro, con minimo, medie e variazione. Si possono seguire con un prezzo obiettivo.
- **Apertura.** Migliaia di aperture simulate con le frequenze reali: valore atteso, quante volte si rientra della spesa, probabilità di ogni carta. E le buste si possono aprire a mano.
- **Competitivo.** Si sceglie il gioco e poi cosa fare. Yu-Gi-Oh!: archetipi per formato (Goat, Edison e tutti gli altri), mazzi arrivati in fondo ai tornei, banned list di ogni formato. Magic: le carte più giocate con ogni comandante, per bracket, il mazzo medio con il costo di ciò che manca, i mazzi piazzati ai tornei.

## Online

**https://martinminotti.github.io/magicandian/** Si aggiorna da sola ogni notte e a ogni modifica su `main`. Su iPhone: Condividi → Aggiungi alla schermata Home.

### Mazzi vincenti

Servono i dati di [TopDeck.gg](https://topdeck.gg), con una chiave gratuita da [topdeck.gg/developers](https://topdeck.gg/developers). Due modi:

- **Nel repository** (consigliato): Settings → Secrets and variables → Actions, nome `TOPDECK_API_KEY`. Sei mesi di tornei, pronti per ogni dispositivo.
- **Nell'app**: Impostazioni → Chiavi API. La chiave resta sul dispositivo e scarica i tornei più recenti. TopDeck non accetta richieste dirette dai browser, quindi serve il ponte in [`relay/`](relay), un Cloudflare Worker che inoltra la sola chiamata necessaria:

  [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/martinminotti/magicandian/tree/main/relay)

## Sviluppo

```sh
npm install
npm run data   # scarica cataloghi e prezzi in public/data
npm run dev
npm test
npm run build && node tests/live.mjs   # prova completa con i servizi veri
```

React, TypeScript, Vite, Motion e Dexie (IndexedDB). Nessun server: i dati pesanti li prepara GitHub Actions, la collezione resta sul dispositivo.

| Cartella | Contenuto |
| --- | --- |
| `scripts/data` | Pipeline notturna |
| `src/domain` | Regole pure e testate: filtri, simulatore, frequenze, import/export |
| `src/data` | Fonti esterne e database locale |
| `src/ui`, `src/screens` | Interfaccia |

Fonti e limiti dei dati: [docs/fonti.md](docs/fonti.md).

Progetto amatoriale, non affiliato né approvato da Wizards of the Coast, The Pokémon Company, Nintendo, Konami o dai servizi citati.
