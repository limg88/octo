# Demo 119 — Il server senza Claude Code

Durata: 2 minuti. Nessun modello vero: un fornitore OpenAI finto e uno strumento Brainy finto. Serve Docker per il Postgres di prova.

## Perché
Incremento A14.9 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Il worker non installa più Claude Code né ripgrep e non sceglie più il motore (`OCTO_ENGINE` è tolta): risponde sempre con il modello dietro l'API OpenAI-compatibile. Brainy e Galley non passano più da uno sportello MCP su una porta del worker: sono strumenti del ciclo del modello, nello stesso processo (il «banco locale»).

## Prerequisiti
- `pnpm install` fatto, Docker avviato (la demo lancia `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/119-server-senza-cli/run.sh
   ```
   L'ultima riga attesa è `Demo 119 riuscita.`
2. **L'immagine del worker** — attesi due `OK`: lo stadio `worker` di `deploy/server/Dockerfile` non installa `@anthropic-ai/claude-code` né ripgrep.
3. **La configurazione** — attesa `provider: http://127.0.0.1:…/v1` e `OK non c’è più un motore da scegliere`.
4. **Il banco locale** — attesa `accesso della corsa: octo:local-desk, strumenti search_meetings`: la corsa non riceve un indirizzo da raggiungere, solo una credenziale che vale nel processo.
5. **La domanda** — attesi `avanzamento: searching «collaudo»`, `[1] → verified` e tre `OK`: la riunione di Brainy data dallo strumento è nel registro della corsa e la citazione è riscontrata; chiusa la corsa il banco non le dà più strumenti; la cartella dei dati resta vuota.

## Che cosa prova
Il worker gira senza la CLI: domanda, letture su Postgres e consultazione di Brainy stanno nello stesso ciclo del modello, e ciò che Brainy dà si cita come un testo del progetto.

## Che cosa non prova
- Brainy e Galley veri: lo strumento qui è finto (la prova con i servizi veri è `deploy/prove/brainy-galley.ts --worker`, che consuma quota).
- Che il server non legga più la cartella: «Oggi», punti, letture ed evidenze la leggono ancora (`OCTO_DATA_FOLDER`), vedi `docs/esiti-a14.md`.
- L'immagine costruita: si legge il Dockerfile, non si costruisce.
