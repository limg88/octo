# Demo 132 — Resto dell'incremento 2: «Leggi ora» dei collegamenti in coda, «Oggi» nel database

Durata: 1 minuto e mezzo. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126), Paola Verdi, il Galley finto della scena. Nessun modello è chiamato, nulla di vero è raggiunto.

## Perché
Due pezzi del resto dell'incremento 2 di `output/fonti-e-funzioni.md`. «Leggi ora» della sezione «Riunioni e documenti» leggeva ancora dentro la richiesta HTTP: ora va in coda e la fa il worker, come tutte le altre letture (decisione 103). Ciò che una persona decide in «Oggi», e lo stato delle letture del server, stavano in file JSON nella cartella dei dati del server: ora stanno in Postgres (decisione 107), e la cartella dei dati smette di servire per questo.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/132-resto-incremento-2/run.sh
   ```
2. **Galley collegato.** Paola collega il Galley finto da «Impostazioni» e sceglie la collection. Atteso: `OK  la collection «Aurora» è letta dal progetto`.
3. **Worker fermo, «Leggi ora» dei collegamenti.** Atteso: `worker stopped`, `OK  la pagina dice che la lettura è in coda, e di chi è`, `OK  il comando dice «Leggo…» mentre aspetta` (`1-collegamenti-in-coda.png`).
4. **Il worker riparte.** Atteso: `worker running`, `OK  «Letto ora. Documenti: 2 nuovi o cambiati…»`, `OK  la riga «in coda» non c’è più` (`2-collegamenti-letti.png`).
5. **«Oggi» dopo un riavvio del server.** Paola dice «Fatto» alla mail che aspetta risposta, la scena ferma e riavvia il server, la pagina si ricarica. Atteso: `OK  la mail non è più fra le cose da fare`, `server stopped`, `server running`, `OK  dopo il riavvio la scelta c’è ancora…` (`3-oggi-dopo-il-riavvio.png`: «Messe da parte: 1»).
6. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-132/`. La scena si ferma da sola.

## Che cosa prova
- Nessuna lettura chiesta da una pagina si fa più dentro la richiesta: anche Brainy e Galley dai collegamenti aspettano il worker.
- La scelta di una persona in «Oggi» sopravvive al riavvio del server; i test mostrano che è in Postgres (`kept_document`) e che la cartella dei dati non ha più la cartella delle persone.

## Non prova
- Il Brainy finto in questo giro (solo Galley); il Brainy vero è nella fase 6.
- Che cosa succede ai file JSON scritti da un server vecchio: non si portano (decisione 108).
