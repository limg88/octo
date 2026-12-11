# Demo 134 — Incremento 4: codici di commessa, ultima pubblicazione e tariffe dal web

Durata: 1 minuto e mezzo. Dati sintetici: la scena di prova (demo 126) con il progetto «Aurora», Paola Verdi, il magazzino aziendale finto che il lettore remoto della scena pubblica. Nessun modello è chiamato, nulla di vero è raggiunto.

## Perché
Dell'incremento 4 di `output/fonti-e-funzioni.md` sul web mancavano:
- i codici di commessa, che si davano solo alla creazione del progetto;
- quando il lettore remoto aveva pubblicato l'ultima volta;
- una verifica a schermo delle tariffe del previsionale.

Decisioni 123–125. `hoursCandidates` e `readTimesheets` sono chiuse senza codice: sul server le ore le pubblica il lettore remoto, non sono file (decisioni 124 e 125).

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/134-commessa-dal-web/run.sh
   ```
2. **Codici prima della pubblicazione.** «Impostazioni» › «Fonti e deleghe» › «Codici di commessa». Atteso: `OK  il progetto ha il suo codice`, `OK  la pagina dice che il lettore remoto non ha ancora pubblicato`.
3. **Paola aggiunge un codice.** Scrive «PRJ000101, prj000999» e salva. Atteso: `OK  salvati come «PRJ000101, PRJ000999»` (`1-codici.png`).
4. **Il lettore remoto pubblica.** La scena pubblica un periodo del magazzino finto. Atteso: `aurora: published, 13 file(s)`, `OK  timesheet, ordini ed economia hanno una data` (`2-ultima-pubblicazione.png`).
5. **Tariffe.** «Commessa» › «Previsionale» › «Impostazioni del previsionale» › «Tariffe e costi che NetSuite non dice»: una tariffa di 450 al giorno. Atteso: `OK  il server accetta la tariffa`, `OK  rilette dal server: Anna Riva a 450 al giorno` (`3-tariffe.png`).
6. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-134/`. La scena si ferma da sola.

## Che cosa prova
- I codici si cambiano dal web e il server li scrive come NetSuite; il rifiuto di un codice di un altro progetto lo provano i test (`apps/server/test/company.test.ts`).
- La pagina dice quando sono arrivati i dati del sistema aziendale, così chi guarda «Commessa» sa quanto sono freschi.

## Non prova
- Il previsionale ricalcolato con la tariffa nuova: lo provano i test del previsionale.
- Un lettore remoto vero: dipende dall'installazione dell'IT (`docs/installazione-server.md` §17–18).
