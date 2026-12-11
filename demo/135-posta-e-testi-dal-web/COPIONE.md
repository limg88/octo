# Demo 135 — Incremento 5: posta, documenti e riunioni caricati dal web

Durata: 1 minuto e mezzo. Dati sintetici: la scena di prova (demo 126) con il progetto «Aurora» e Paola Verdi; mail, documento e trascrizione sono scritti dalla demo. Nessun modello è chiamato, nulla di vero è raggiunto.

## Perché
Il server non ha l'archivio di posta né la cartella del computer del PM. Dell'incremento 5 di `output/fonti-e-funzioni.md` qui ci sono:
- le regole della posta del progetto;
- il caricamento dal web di mail `.eml`, di documenti Office e PDF, e di una riunione per chi non usa Brainy.

Da una pagina si aggiunge soltanto. Decisioni 127–129. La lettura della casella con l'accesso aziendale dipende dall'IT e resta fuori.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`); il comando `zip` (c'è su macOS).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/135-posta-e-testi-dal-web/run.sh
   ```
2. **Regole della posta.** «Impostazioni» › «Fonti e deleghe» › «Posta»: Paola lascia fuori un mittente promozionale. Atteso: `OK  regole salvate`.
3. **Due mail .eml.** Atteso: `OK  collaudo.eml è presa`, `OK  pubblicita.eml è lasciata fuori dalle regole` (`1-posta.png`).
4. **La stessa mail di nuovo.** Atteso: `OK  rifiutata: il progetto la ha già`.
5. **Documento e riunione.** Un file Word e la trascrizione di una riunione di oggi. Atteso: `OK  il documento è preso, con il suo testo`, `OK  la riunione è fra quelle del progetto` (`2-documenti-e-riunioni.png`).
6. **«Oggi».** Atteso: `OK  la mail caricata è nella pagina del giorno`, `OK  la mail lasciata fuori non c’è` (`3-oggi.png`).
7. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-135/`. La scena si ferma da sola.

## Che cosa prova
- Una mail, un documento e una riunione mandati da una pagina diventano testi del progetto come quelli che il desktop legge dalla sua cartella: si vedono in «Oggi», si cercano in «Chiedi», si citano.
- Da una pagina non si sostituisce un testo del progetto.

## Non prova
- Il formato `.msg` di Outlook: non è letto (decisione 127).
- La lettura della casella di posta con l'accesso aziendale (Microsoft Graph): dipende dall'IT.
- Che «Apri la fonte» dia l'originale del documento caricato: sulla scena non c'è l'archivio degli originali.
