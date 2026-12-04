# Demo 101 — Il resoconto riscritto

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.5 del piano «Brainy e Galley» (`docs/architettura-server.md` §18). Un resoconto riscritto in Brainy viene riletto: la lettura ne porta testo e revisione nuovi, e la chiusura del giorno, che l’aveva già letto, lo rilegge.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/101-resoconto-riscritto/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 101 riuscita.`
2. **La riunione** — atteso: `revisione del resoconto: 0000000000000001`.
3. **Prima chiusura** — atteso: `riunioni lette: <id>@0000000000000001`, `OK  «Ambiente di collaudo» resta aperto`. Che cosa prova: La riunione è ricordata con la sua revisione.
4. **Rifatta subito** — atteso: `OK  nessuna seconda lettura`. Che cosa prova: Ciò che non è cambiato non si rilegge (e non si paga due volte).
5. **Il resoconto cambia** — atteso: `revisione del resoconto: 0000000000000002`, `OK  il testo è quello nuovo`.
6. **Seconda chiusura** — atteso: `OK  la riunione è di nuovo da leggere`, `OK  riletta`, `OK  «Ambiente di collaudo» è risolto`, `OK  sulle parole verificate nel resoconto nuovo`.

## Che cosa non prova
- Claude vero: chi legge la riunione qui è un copione.
- La chiusura lanciata dal worker con Postgres (`apps/server/test/closing.test.ts`, con Docker acceso).
