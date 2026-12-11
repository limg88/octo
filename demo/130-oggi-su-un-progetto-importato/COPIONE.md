# Demo 130 — «Oggi» pieno su un progetto importato

Durata: 1 minuto. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126) e Paola Verdi, titolare finta. Nessun modello è chiamato, nessuna credenziale vera.

## Perché
Un progetto portato sul server con l'import ha posta e riunioni in Postgres, non nella cartella del server; «Oggi» le cercava nei file della cartella e restava vuoto (misurato l'11/12/2026 sulla scena: `GET …/today` senza una voce). Ora, sul server, «Oggi» prende le mail e le riunioni registrate dai testi che il database tiene, e le citazioni si riscontrano su quei testi quando il file non c'è. È il primo pezzo del resto dell'incremento 2 di `output/fonti-e-funzioni.md`.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/130-oggi-su-un-progetto-importato/run.sh
   ```
   La scena importa Aurora in Postgres e parte su porte libere; un browser vero entra come Paola Verdi.
2. **«Oggi».** Atteso: `OK  la pagina dice a chi rispondere` e `OK  e non dice più che non c’è nulla da fare` (`1-oggi.png`): la mail di Marco Neri del 3/12 aspetta una risposta.
3. **«Apri la mail».** Atteso: `OK  la mail si legge in Octo` e `OK  nessun avviso «non riesco a leggere»` (`2-la-mail.png`).
4. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-130/`. La scena si ferma da sola.

## Che cosa prova
- Su un progetto importato «Oggi» non è più vuoto: la posta che aspetta viene dai testi del database.
- La mail segnalata si apre dal web anche se sul server non c'è il suo file.

## Che cosa non prova
- Gli inviti e l'agenda: la scena non ha mail d'invito (lo provano i test di dominio e del caso d'uso).
- La chiusura della giornata sulle riunioni importate: le riunioni della scena sono più vecchie della finestra della chiusura (lo prova `apps/server/test/today.test.ts`); con il modello vero non è stata provata.
- Un progetto importato **prima** di questo commit: le sue mail non hanno i campi che servono a «Oggi» e vanno importate di nuovo (l'import è idempotente).
- Il resto dell'incremento 2: lettura in coda con avanzamento, `dashboardCandidates`, stato personale di «Oggi» su Postgres.
