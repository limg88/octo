# Demo 106 — Le riunioni durante una domanda

Durata: 3 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi che ha collegato Brainy e Lucia Bruno che non l'ha collegato, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.11 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). Prima ogni domanda riceveva le trascrizioni delle 10 riunioni più recenti, qualunque fosse la domanda. Ora l'agente chiede allo sportello quali riunioni parlano di un argomento (`search_meetings`) e la trascrizione di quella che gli serve (`read_transcript`). Le legge il worker da Brainy, con l'accesso di chi ha fatto la domanda e solo per ciò che è del progetto.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/106-riunioni-durante-una-domanda/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 106 riuscita.`
2. **Le riunioni lette** — atteso: due cartelle sotto `_octo/riunioni/`, ognuna con `_meta.md` e `report.md`, nessun `transcript.md`.
3. **Lo sportello per Paola** — atteso: `strumenti: search_meetings, read_transcript`.
4. **La ricerca** — atteso: il percorso `…kickoff-aurora…/report.md` con titolo, giorno e qualche parola; `OK  la riunione dell’altro cliente non arriva all’agente`, `OK  né quella di Aurora che non ne parla`. Che cosa prova: la ricerca dà solo riunioni del progetto, e indica il resoconto da leggere e citare.
5. **La trascrizione su richiesta** — atteso: `The transcript of «Kickoff Aurora» is in the file …/transcript.md`, `OK  letta da Brainy adesso: una sola, quella chiesta`, `OK  chi la cita manderà alla pagina in Brainy`, `OK  nella cartella del progetto non è stata scritta`, `OK  che la riunione sia del progetto lo ha detto Brainy`.
6. **Chi non ha collegato Brainy** — atteso: `OK  nessuno legge Brainy con l’accesso di una collega`.

## Che cosa non prova
- Una domanda vera con il modello: se sceglie di cercare, e quando chiede la trascrizione, si vede solo sui dati veri (A13.14).
- La ricerca per significato: il Brainy finto cerca per parole.
- Le parole dette solo in trascrizione: la ricerca trova una riunione dal titolo e dal resoconto. Una pagina di trascrizione trovata da Brainy viene scartata, perché la ricerca non dice di quale riunione è.
- Traccia e tetto delle consultazioni (A13.12), deliverable (A13.13).
