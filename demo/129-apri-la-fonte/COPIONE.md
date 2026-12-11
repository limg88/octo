# Demo 129 — «Apri la fonte» dal server

Durata: 1 minuto. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126) e Paola Verdi, titolare finta. Risponde il fornitore finto: nessun modello è chiamato, nessuna credenziale vera.

## Perché
Sul server le risposte citano i testi letti dagli strumenti (riunioni, posta, documenti), non un file per percorso: il pannello della fonte mostrava la frase riscontrata ma non offriva di aprirla (decisione D10 della prova dell'11/12/2026, incremento 6 di `output/fonti-e-funzioni.md`). Ora una citazione riscontrata su un testo del progetto si apre dentro Octo, sulla frase citata; dal lettore si scarica l'originale, quando il server ne tiene uno.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/129-apri-la-fonte/run.sh
   ```
   La scena parte su porte libere; un browser vero entra come Paola Verdi, salva il modello finto e fa una domanda in «Chiedi».
2. **Il pannello della fonte.** La demo stampa la frase citata. Atteso: `OK  il pannello invita a leggere il contesto` e `OK  e offre «Apri la fonte»` (`1-pannello-della-fonte.png`).
3. **«Apri la fonte».** Atteso: `OK  la frase citata è nel testo, evidenziata` e `OK  nessun avviso «non riesco a leggere»` (`2-testo-della-fonte.png`).
4. **L'originale.** Atteso: `OK  il comando è «Scarica l’originale», non «Apri con il sistema»` e `OK  il comando ha un esito a video (solo il testo)`: il verbale della scena è un testo che il server tiene senza un file accanto, e la pagina lo dice (`3-originale.png`).
5. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-129/`. La scena si ferma da sola.

## Che cosa prova
- Una citazione riscontrata su un testo del progetto si apre dal web, sul passo citato.
- Il testo viene da ciò che il server tiene in Postgres quando accanto non c'è un file.
- Il comando dell'originale ha sempre un esito a video: o il file, o la frase che dice perché non c'è.

## Che cosa non prova
- Lo scaricamento di un originale vero (PDF, Word): la scena non ne ha fra le fonti citate. Lo provano i test (`apps/server/test/asking.test.ts`, `packages/application/test/shared-ask.test.ts`).
- Il desktop: il suo «Apri con il sistema» non è cambiato e non è stato rivisto a schermo.
- Un testo letto fuori dal progetto per la risposta (Galley, Brainy): resta «Apri in …», come prima.
