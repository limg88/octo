# Demo 123 — Che cosa legge una fonte del server si dice dal web

Durata: 3 minuti. Dati sintetici: il progetto condiviso «Boreale», vuoto, una persona finta (Paola Verdi, titolare) e un Jira finto su questo computer con due ticket. Nessun worker è avviato: nessun modello è chiamato e nulla è speso.

## Perché
È il primo incremento dell'inventario `output/fonti-e-funzioni.md`. Prima, che cosa leggono Jira, Confluence e Azure DevOps stava solo in `_octo/.impostazioni/sources.json` della cartella del progetto sul server, che nessuna rotta scriveva: su un progetto nato sul server la fonte non si poteva configurare, e «Dai la tua credenziale» era offerto lo stesso e rispondeva con un errore. Il criterio: dal web, su un progetto senza impostazioni, si collega la fonte con il modulo del desktop, si dà la credenziale e una lettura porta i testi nel progetto.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/123-fonti-dal-web/run.sh
   ```
2. **Progetto senza impostazioni** — atteso: `OK  nella cartella del server non c’è sources.json`.
3. **Nessuna credenziale senza la fonte** — in «Impostazioni» › «Fonti e deleghe» Jira è «non collegata». Atteso: `OK  Jira è «non collegata» e non offre «Dai la tua credenziale»` (`1-fonti-non-collegate.png`).
4. **«Collega»** — si apre il modulo del desktop. Atteso: `OK  l’account proposto è l’indirizzo di chi è entrato (pm@example.test)`; con un token sbagliato `OK  un token sbagliato è rifiutato dal sistema, e nulla è salvato`; con quello giusto «Cerca progetti e aree» elenca ciò che il token vede e `OK  il progetto scelto dall’elenco entra fra quelli letti (BOR)` (`2-modulo-jira.png`).
5. **«Prova e salva»** — atteso: `OK  il server ha scritto che cosa legge la fonte` e `OK  ora si può rinnovare o togliere la propria credenziale`.
6. **«Leggi con le impostazioni salvate»** — atteso: `OK  i due ticket sono nel registro delle evidenze (2)` (`3-jira-letta.png`).
7. **Dal telefono (375×812)** — atteso: `OK  nessuno scorrimento orizzontale a 375 px (0 px)` (`4-telefono.png`).
8. **«Oggi» › «Leggi ora»** — il server mette la lettura in coda e il worker legge tutto ciò che il progetto ha collegato (dall'11/12/2026 nessuna lettura gira dentro la richiesta: la demo avvia anche il worker). Atteso: `OK  «Leggi ora» è offerto e il server lo mette in coda (202)`, `OK  il worker ha letto, senza errori` e `OK  nessun errore a schermo`: la pagina non chiede una credenziale che il server custodisce già (`5-oggi-leggi-ora.png`). In alto resta l'avviso «Il modello del server non è ancora impostato»: in questa demo nessuno sceglie il modello, e la pagina lo dice (dal 11/12/2026); non è un errore della lettura.
9. **«Cruscotto» › «Leggi da Jira»** — la lettura del tracker chiesta dal web, con la propria credenziale. Atteso: `OK  il server ha letto il tracker (2)` e `OK  il cruscotto si calcola dalla lettura appena fatta (200)` (`6-cruscotto.png`).
10. **«Scollega»** — atteso: `OK  senza la fonte la credenziale non è più offerta`.
11. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-123/`.

## Che cosa prova
Che una fonte del server si configura, si cerca, si salva, si legge e si scollega dal web, con le stesse regole del desktop: nulla è salvato finché il sistema non accetta la credenziale; che cosa legge la fonte è del progetto, l'account e la credenziale sono di chi li dà.

## Che cosa non prova
- Un Jira, un Confluence o un Azure DevOps veri: serve una credenziale vera. Confluence e Azure DevOps passano dalle stesse rotte e dallo stesso modulo, ma qui a schermo si collega solo Jira.
- Una lettura lunga: «Leggi» risponde quando la lettura è finita; su un tracker con migliaia di voci la richiesta resta aperta a lungo.
- Due persone con due account sulla stessa fonte: lo prova il test `apps/server/test/feed-settings.test.ts`.
