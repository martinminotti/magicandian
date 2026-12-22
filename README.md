# Magicandian

Prezzi, collezione, aperture simulate e mazzi Commander, per Magic e Pokémon. Un'app sola, installabile sul telefono, che funziona anche senza rete.

## Cosa fa

- **Collezione.** Ogni carta con lingua, condizione, gradazione, prezzo pagato e note. Filtri, ordinamenti, valore totale e andamento nel tempo.
- **Raccolte.** Il tuo set, fatto di filtri: tutte le carte che raffigurano un Pokémon (anche sullo sfondo), un artista, un tipo, una fascia di prezzo. Dice cosa hai, cosa manca e quanto costa finirla. Ci sono anche i set ufficiali.
- **Prezzi.** Carte singole, box, buste, bundle e mazzi in euro, con minimo, medie e variazione. Si possono seguire con un prezzo obiettivo.
- **Apertura.** Migliaia di aperture simulate con le frequenze reali: valore atteso, quante volte si rientra della spesa, probabilità di ogni carta. E le buste si possono aprire a mano.
- **Commander.** Le carte più giocate con ogni comandante, per bracket, il mazzo medio con il costo di ciò che manca, i mazzi piazzati ai tornei.

## Metterla online

1. **Settings → Pages → Source: GitHub Actions.**
2. **Actions → Dati e pubblicazione → Run workflow.** Da lì in poi si aggiorna da sola ogni notte.
3. Facoltativo, per i mazzi vincenti: crea una chiave gratuita su [topdeck.gg/developers](https://topdeck.gg/developers) e salvala in **Settings → Secrets and variables → Actions** come `TOPDECK_API_KEY`.

L'indirizzo sarà `https://martinminotti.github.io/magicandian/`. Su iPhone: Condividi → Aggiungi alla schermata Home.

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

Progetto amatoriale, non affiliato né approvato da Wizards of the Coast, The Pokémon Company, Nintendo o dai servizi citati.
