# Demo 122 — La web app si usa come un sito: indirizzi, ritorno dall'accesso, telefono

Durata: 3 minuti. Dati sintetici: il progetto «Aurora» e una persona finta, Paola Verdi, titolare. Nessun worker è avviato: nessun modello è chiamato e nulla è speso.

## Perché
È la revisione di usabilità della web app servita dal server (`output/usabilita-web.md`). Prima ogni cosa stava all'indirizzo `/`: una ricarica riportava a «Oggi», «indietro» usciva da Octo, un link non si poteva mandare, una sessione finita lasciava la pagina aperta con spiegazioni sbagliate, dal telefono due sezioni erano fuori vista e «Impostazioni» era una pagina di sette riquadri. Il criterio: ogni posto ha un indirizzo che ricarica, indietro, avanti e un link riaprono; dopo l'accesso si è dove si era; dal telefono tutto è a vista.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/122-usabilita-web/run.sh
   ```
2. **Un link incollato** — un browser vero apre `/progetti/aurora/impostazioni/regole` senza essere entrato: passa dall'accesso finto e arriva lì. Atteso: `OK  dopo l’accesso l’indirizzo è quello del link`, `OK  la parte «Regole» di «Impostazioni» è aperta`, `OK  il titolo della scheda dice dove sei (Impostazioni · Aurora · Octo)`. Schermata in `$TMPDIR/octo-demo-122/impostazioni-regole.png`.
3. **Indietro, avanti e ricarica** — si va a «Chiedi», si scrive una domanda senza inviarla, poi indietro, avanti e ricarica. Atteso: gli indirizzi `/progetti/aurora/chiedi` e `/progetti/aurora/impostazioni/regole` si alternano, e `OK  e la domanda che si stava scrivendo è ancora lì`.
4. **La sessione finisce** — il token viene reso non valido e la pagina ricaricata. Atteso: `OK  la pagina di accesso dice che la sessione è finita`, e dopo l'accesso `OK  dopo l’accesso si è di nuovo su «Chiedi»` con la domanda che si stava scrivendo (`sessione-finita.png`).
5. **Niente comandi del computer** — atteso: `OK  «Oggi» non offre «Leggi ora», che il server non serve` e `OK  e non nomina Claude: chi valuta è il modello del server`.
6. **«Impostazioni» a parti** — atteso: `OK  le parti sono in una riga di schede (Fonti e deleghe · Ticket · Evidenze · Regole · Server)`, `OK  quanti file ci sono è detto prima dell’elenco (22 file)`, `OK  «Modello del server» sta nella parte «Server», detta di tutti i progetti`.
7. **Dal telefono (375×812)** — atteso: `OK  tutte le sezioni sono a vista, nessuna tagliata`, `OK  nessuno scorrimento orizzontale (0 punti fuori)` (`chiedi-telefono.png`).
8. **Tastiera e bozza** — in «Deliverable»: atteso `OK  un link porta oltre il menu, al contenuto`, `OK  la pagina è il pannello della sezione in uso`, e aperta «Email al cliente» `OK  il modulo dice quali risposte mancano (Per scrivere manca: …)`.
9. **Il ritorno da un servizio collegato** — la pagina di `/links/brainy/callback` offre «Torna a Octo».
10. L'ultima riga è `Tutto come atteso.`

## Che cosa prova
Che la web app regge l'uso di un browser: indirizzi, cronologia, ricarica, sessione finita, schermo stretto. Il desktop non cambia: lì gli indirizzi restano in memoria.

## Che cosa non prova
- Una risposta con le sue fonti: senza worker non c'è. La scheda della fonte (tipo, titolo e data del testo citato) e la fonte portata in vista dal telefono le provano i test (`packages/ui/test/document-citation.test.tsx`, `packages/domain/test/document-citations.test.ts`).
- Il collegamento vero a Brainy e Galley e il loro ritorno riuscito: serve l'accesso di una persona.
- La rete assente e l'app installata sul telefono.
