# Demo 105 — La ricerca nei documenti durante una domanda

Durata: 3 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi che ha collegato Galley e Lucia Bruno che non l'ha collegato, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.10 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). Mentre risponde, l'agente può chiedere allo sportello del worker di cercare nei documenti del progetto con la ricerca di Galley. La ricerca la fa il worker, con l'accesso di chi ha fatto la domanda e chiusa sulla collection del progetto; ciò che trova diventa un file della vista, citato e controllato come ogni altro.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/105-ricerca-nei-documenti/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 105 riuscita.`
2. **Lo sportello per Paola** — atteso: `strumenti: search_documents`, `OK  lo sportello le offre la ricerca nei documenti`.
3. **La ricerca** — atteso: il percorso `_octo/consultazioni/documenti-1-1.md`, `From: Contratto quadro.pdf, p. 7` e la frase sulle penali; `OK  a Galley la ricerca è arrivata chiusa sulla collection del progetto`, `OK  il passaggio dell’altra collection non arriva all’agente`, `OK  nella cartella del progetto non è stato scritto nulla`. Che cosa prova: la segregazione la fa il worker, anche se Galley restituisse di più.
4. **La citazione** — atteso: `[1] verified · Galley: https://galley.example/documents/…`, `OK  la citazione manda al documento in Galley`, `OK  finita la domanda, la sua credenziale non vale più`.
5. **Chi non ha collegato Galley** — atteso: `OK  nessuno legge Galley con l’accesso di una collega`, `OK  e a Galley non è arrivata nessun’altra ricerca`.

## Che cosa non prova
- Una domanda vera con il modello: qui lo sportello è interrogato come lo interroga Claude Code, ma senza Claude. Che il modello scelga di usare lo strumento e citi il file giusto si vede solo sui dati veri (A13.14).
- La ricerca per significato: il Galley finto cerca per parole.
- Le domande con calcoli: per ora non ricevono lo sportello.
- Traccia e tetto delle consultazioni (A13.12), deliverable (A13.13).
