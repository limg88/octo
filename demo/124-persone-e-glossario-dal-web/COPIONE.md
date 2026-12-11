# Demo 124 — Persone, calendario e glossario del progetto dal web

Durata: 2 minuti. Dati sintetici: il progetto condiviso «Boreale», vuoto, e una persona finta (Paola Verdi, titolare). Nessun worker è avviato: nessun modello è chiamato e nulla è speso.

## Perché
Nell'inventario `output/fonti-e-funzioni.md` le persone del progetto e il glossario erano parti delle impostazioni del desktop assenti sul web: il server li leggeva dalla cartella (per le riunioni e le ore) ma nessuno poteva scriverli da lì. Il criterio: dal web si impostano con le stesse sezioni del desktop, e il server li tiene per tutti quelli che lavorano sul progetto.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/124-persone-e-glossario-dal-web/run.sh
   ```
2. **La parte nuova** — un browser vero apre `/progetti/boreale/impostazioni/persone`. Atteso: `OK  la parte è aperta dal suo indirizzo` e `OK  non è offerto ciò che il server non fa ancora: chiedere le coppie al modello`.
3. **Una persona** — «Aggiungi una persona», nome e ruolo, «Salva persone e calendario». Atteso: `OK  il server tiene la persona` e `OK  ed è scritta nel testo che risposte e deliverable citano` (`1-persone.png`).
4. **Una coppia del glossario** — atteso: `OK  il server tiene la coppia`.
5. **Ricarica** — atteso: `OK  la persona è ancora nella pagina` (`2-dopo-la-ricarica.png`).
6. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-124/`.

## Che cosa prova
Che persone, calendario e glossario di un progetto condiviso si impostano dal web e restano sul server, uguali per chi lavora sul progetto; che le persone diventano un testo del progetto; che il glossario è dato alla lettura delle riunioni da Brainy.

## Che cosa non prova
- Il glossario applicato a una trascrizione vera: serve il collegamento a Brainy.
- «Chiedi al modello le coppie»: sul server non è ancora servito, e per questo non è offerto.
- Un server senza la chiave delle credenziali: lì questa parte risponde che non è servita.
