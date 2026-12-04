# Demo 94 — Il desktop come client: un progetto del computer, condiviso

Durata: 4 minuti. Dati sintetici: il progetto «Aurora» in una cartella che fa da computer di Paola Verdi, una riunione già nella cartella del progetto, come la lascia una lettura da Brainy, due mail scritte come le scrive la lettura della posta. Server e worker veri, Claude finto, un browser vero a misura di telefono.

## Perché
È il nono pezzo del server condiviso (`docs/architettura-server.md`, A9): ciò che solo il computer sa leggere (la posta, i documenti) sale sul server dal computer, con lo stesso contratto di ingestione. Il criterio: una riunione esportata da Verbale si legge dal telefono; una mail personale non sale.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/94-desktop-client/run.sh
   ```
2. **La cartella ha una riunione** — letta da Brainy, sta in `_octo/riunioni/2026-11-19_aurora-punto-settimanale_…/report.md`. Le riunioni non si leggono più dal computer: le legge il server (demo 99).
3. **Paola condivide il progetto** — indica la commessa `PRJ000101`: sul server nasce il progetto condiviso, di cui è la prima titolare, e sale ciò che è del progetto. Atteso: `OK  sul server ci sono lo stato, la riunione e la mail del cliente` e `OK  non la mail personale, né la cronologia di questo computer`. La mail del cliente sale da sola perché il dominio del cliente è un canale dedicato del progetto; quella trovata solo per la parola «Aurora» è proposta: `proposta, non salita: «Cena sabato all'Aurora»`.
4. **Dal telefono (390×844)** — entrata con l'accesso finto, «Chiedi» risponde citando la riunione; «Apri la fonte» apre il passaggio («Il collaudo resta il 17 dicembre…»). Schermata in `$TMPDIR/octo-demo-94/riunione-telefono.png`.
5. **La mail personale** — dal server non si legge, e una nuova lettura non la pubblica. Quando Paola sceglie «Condividi», sale quella mail e solo quella.

## Nell'app desktop
- In «Fonti» c'è il pannello «Condivisione»: le commesse da indicare e «Condividi il progetto»; poi l'elenco delle mail proposte, ciascuna con «Condividi». Dopo ogni lettura un progetto condiviso pubblica da solo ciò che è cambiato.
- Dove l'organizzazione ha un server (`serverUrl` e `apiScope` in `accesso.json`), i progetti condivisi compaiono nell'elenco accanto a quelli del computer, segnati «condiviso», con le sole sezioni che il server serve. Il token per il server resta nel processo principale: la finestra non lo vede.
- Lo provano i test (`packages/ui/test/combined-api.test.tsx`, `apps/desktop/test/server-bridge.test.ts`, `apps/server/test/sharing.test.ts`).

## Che cosa non prova
- La finestra dell'app desktop contro un server vero, con l'accesso vero: voce A9.1 di `docs/verifiche-da-fare.md`.
- La lettura della posta dal vivo: le due mail sono scritte nel formato della lettura (la lettura vera è delle demo della posta).
