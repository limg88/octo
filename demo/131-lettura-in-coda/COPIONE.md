# Demo 131 — Una lettura chiesta dal web resta in coda finché un worker la prende

Durata: 1 minuto. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126), Paola Verdi e il Jira finto della scena (account e token finti, stampati dalla scena stessa). Nessun modello è chiamato, nulla di vero è raggiunto.

## Perché
Una lettura chiesta da una pagina («Leggi da Jira», «Leggi ora», la lettura di una fonte, le ore del tracker) girava dentro la richiesta HTTP del server: su un tracker grande la richiesta restava aperta a lungo e i turni stavano nella memoria del processo. Scelta dell'11/12/2026: la lettura va in coda e la fa il worker, come «Chiedi» e i deliverable; dove il worker è spento resta in coda e parte quando torna. È il secondo pezzo del resto dell'incremento 2 di `output/fonti-e-funzioni.md`.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/131-lettura-in-coda/run.sh
   ```
2. **Fonte collegata, worker fermo.** Atteso: `OK  la fonte è salvata con la credenziale di Paola`, poi `worker stopped`.
3. **«Leggi da Jira».** Atteso: `OK  la pagina dice che la lettura è in coda, e di chi è`, `OK  il server la tiene «queued»: non ha letto dentro la richiesta`, `OK  chi la chiede di nuovo riceve la stessa lettura` (`1-in-coda.png`).
4. **Il worker riparte.** Atteso: `worker running`, `OK  la pagina dice quante voci ha letto`, `OK  la riga «in coda» non c’è più`, `OK  il server ne tiene l’esito` (`2-letta.png`).
5. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-131/`. La scena si ferma da sola.

## Che cosa prova
- Il server risponde subito a chi chiede una lettura e non legge nulla dentro la richiesta.
- La lettura è una per tutti: chi la chiede mentre aspetta o gira riceve quella.
- Un worker che torna prende ciò che è in coda, senza che nessuno richieda.

## Che cosa non prova
- Un tracker vero e grande: la durata reale di una lettura non è stata misurata.
- «Leggi ora» di Brainy e Galley dalla sezione dei collegamenti: gira ancora dentro la richiesta.
- Un worker che cade a metà lettura: all'avvio la chiude come non riuscita (lo provano i test), non è stato provato sulla scena.
