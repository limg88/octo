# Demo 91 — Il motore sul server: una domanda dal telefono

Durata: 4 minuti. Dati sintetici: il progetto «Aurora» e una persona finta, Paola Verdi, titolare. Il modello è il Claude finto delle demo: nessun provider è chiamato e nulla è speso.

## Perché
È il sesto pezzo del server condiviso (`docs/architettura-server.md`, A6): «Chiedi» su un progetto condiviso. Il server prende la domanda, riserva la quota di chi chiede e la mette in coda; il worker, l'unico processo che esegue il modello, risponde su una vista della cartella senza ciò che non va al provider; il codice verifica le citazioni e annota la revisione su cui le ha verificate. Il criterio: una domanda dal telefono con citazione verificata e passaggio apribile; oltre il tetto la richiesta è rifiutata; dopo una revoca cronologia e citazioni non si aprono.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/91-motore-server/run.sh
   ```
2. **«Aurora» entra nel server** dal contratto di ingestione (A4): ogni file è nel registro alla revisione 1.
3. **Una domanda dal telefono (390×844)** — un browser vero entra con l'accesso finto, apre «Chiedi» e chiede quando è la consegna. Atteso: `OK  la risposta arriva con la citazione verificata (wiki/stato.md)`, `OK  la citazione porta la revisione su cui è stata verificata (revisione 1)`, `OK  la vista della corsa è stata tolta a corsa finita`. Schermata in `$TMPDIR/octo-demo-91/chiedi-telefono.png`.
4. **Il passaggio si apre** — «Apri la fonte» apre il lettore sulla frase citata (`passaggio-telefono.png`).
5. **Il file cambia** — un secondo import porta la revisione 2 di `wiki/stato.md`, senza più quella frase. La citazione di prima apre ancora il testo di allora, e il lettore lo dice: «Stai leggendo la revisione 1… ora è alla revisione 2» (`revisione-superata.png`).
6. **Il registro d'uso e il tetto** — atteso due righe, con persona, progetto, scopo, modello, token e costo:
   ```
   demo-paola  aurora  ask  claude-fake-default  1200 in  85 out  $0.0123
   demo-paola  aurora  ask  claude-fake-default  0 in  0 out  $0.02
   ```
   La seconda corsa non dichiara i consumi: è contata per la quota riservata, mai per zero. Con il tetto del mese a 0,04 dollari la terza domanda è rifiutata («Hai raggiunto il limite d'uso di questo mese…») e non lascia nulla nel registro.
7. **La revoca** — tolta la titolarità di Paola, cronologia, passaggio citato e file rispondono 403, e la pagina ricaricata non mostra più il progetto.

## Che cosa non prova
- Il modello vero: la corsa con Claude Code e la credenziale a consumo nel container del worker è la voce A6.1 di `docs/verifiche-da-fare.md`.
- La cartella riservata e le altre che non sono mai fonte, fuori dalla vista della corsa e non apribili per revisione: lo provano i test (`apps/server/test/asking.test.ts`, `packages/application/test/shared-ask.test.ts`).
- I container: `bash demo/87-scheletro-server/run.sh --compose` costruisce server e worker, e mostra che il worker è pronto e ha Claude Code, da utente ordinario.
- «Con calcoli»: sul server non è offerto (`docs/prove-arresto.md`, S2, quarto esito).
