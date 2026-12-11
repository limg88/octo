# Demo 104 — Lo sportello del worker

Durata: 2 minuti. Dati sintetici: due domande, una del progetto «Aurora» e una di «Borea», con strumenti finti. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.9 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). L'agente che risponde non parla mai con Brainy o Galley: parla con uno sportello del worker, un server MCP che ascolta solo su questo computer. Ogni domanda ha i suoi strumenti e una credenziale sua, che muore con lei.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/104-sportello-del-worker/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 104 riuscita.`
2. **Due domande aperte** — atteso: `indirizzo: http://127.0.0.1:…/mcp`, `OK  ascolta solo su questo computer`, `OK  le due credenziali sono diverse`.
3. **Ognuna vede il suo** — atteso: `strumenti: search_documents`, `OK  lo strumento risponde`, `OK  lo strumento di Borea le viene rifiutato`, `OK  e nulla di Borea le arriva`. Che cosa prova: la separazione fra le domande la fa lo sportello, non l'agente.
4. **Senza credenziale viva** — atteso: `OK  una credenziale inventata è rifiutata (401)`, `OK  chiusa la domanda, la sua credenziale non vale più (401)`, `OK  la domanda di Borea continua a lavorare`.
5. **Che cosa riceve Claude Code** — atteso: `strumenti permessi: Read, Grep, Glob, mcp__octo__read_transcript`, `OK  lo sportello come unico connettore (--mcp-config)`, `OK  la credenziale non sta fra gli argomenti del processo: viaggia in un file solo suo`, `OK  nessun indirizzo e nessun token di Brainy o Galley arriva alla domanda`, `OK  senza sportello il lancio è quello di prima`.

## Che cosa non prova
- Che Claude Code vero, ristretto, raggiunga lo sportello e chiami lo strumento: lo prova `bash deploy/prove/run.sh sportello` nel container Linux (riuscita il 4/12/2026; è una chiamata al modello, a pagamento).
- Strumenti veri: qui sono finti. `search_documents`, `read_transcript` e `search_meetings` arrivano con A13.10 e A13.11, e solo allora il worker apre lo sportello a una domanda.
- Traccia e tetto delle consultazioni: A13.12.
