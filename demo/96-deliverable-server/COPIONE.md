# Demo 96 — Un SAL per il cliente, dal telefono

Durata: 4 minuti. Dati sintetici: il progetto «Aurora» e una persona finta, Paola Verdi, titolare. Server e worker veri, Claude finto, un browser vero a misura di telefono.

## Perché
È l'undicesimo pezzo del server condiviso (`docs/architettura-server.md`, A11): i deliverable sul server. Una scrittura va in coda come una domanda; il worker scrive la bozza su una vista della cartella fatta per il destinatario, il codice verifica le citazioni, la rilettura critica la rilegge; la persona approva la versione che ha letto. Il criterio: un SAL per il cliente con le sole evidenze `cliente`, verificato e approvato dal telefono.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/96-deliverable-server/run.sh
   ```
2. **«Aurora» entra nel server** dal contratto di ingestione: ogni file è un'evidenza interna, finché qualcuno non dice altro.
3. **Un SAL chiesto dal telefono (390×844)** — «Deliverable» → «Nuovo deliverable» → «Stato di avanzamento» → periodo → «Scrivi la bozza». Atteso: `OK  il SAL è per il cliente` e `OK  nessuna evidenza è ancora «per il cliente»: la bozza non ha potuto verificare nulla`. La vista della scrittura non conteneva alcun file, e la citazione risulta «file non trovato» (`sal-senza-evidenze.png`).
4. **La classe dell'evidenza** — Paola, che può configurare il progetto, dice che `wiki/stato.md` è per il cliente.
5. **Un nuovo SAL** — ora la citazione è verificata, e porta la revisione del file su cui è stata verificata; c'è la rilettura critica (`sal-da-approvare.png`).
6. **Approvato dal telefono** — «Approva»: il SAL è approvato, e il server registra da chi e a quale versione (`sal-approvato.png`).
7. **Il Word** — il testo approvato, senza i richiami alle fonti, è un file Word in `$TMPDIR/octo-demo-96/SAL dicembre 2026.docx`. Una bozza non approvata non lo dà.

## Che cosa non prova
- Il modello vero: la scrittura con Claude Code e la credenziale a consumo è la voce A11.1 di `docs/verifiche-da-fare.md`.
- Il conflitto fra due persone sullo stesso SAL, il tetto d'uso e le altre regole: li provano i test (`apps/server/test/deliverables.test.ts`).
- La carta intestata, i modelli Word del progetto, le slide e i tipi con calcolo (la stima): sul server non ci sono; restano dell'app sul computer.
- La scelta di quali evidenze sono «per il cliente» da una schermata: oggi si dice con l'API.
