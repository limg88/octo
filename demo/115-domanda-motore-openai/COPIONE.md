# Demo 115 — Una domanda al motore OpenAI del server

Durata: 2 minuti. Nessun modello vero: un fornitore OpenAI finto. Serve Docker per il Postgres di prova.

## Perché
Incremento A14.7 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Con `OCTO_ENGINE=openai` il worker risponde alle domande con un modello dietro un'API OpenAI-compatibile, che legge il progetto solo con gli strumenti del banco su Postgres. Modello e livello vengono dalla pagina «Modello del server», le regole del progetto dal suo campo in Postgres.

## Prerequisiti
- `pnpm install` fatto, Docker avviato (la demo lancia `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/115-domanda-motore-openai/run.sh
   ```
   L'ultima riga attesa è `Demo 115 riuscita.`
2. **Il worker** — attesa `motore: openai, cartella dei dati: 0 file`: la cartella dei dati è vuota.
3. **Postgres** — attesa la riga dello stato `{"available":true,"version":"openai-compatible","computes":false}`: senza modello salvato o senza indirizzo del fornitore il motore non è disponibile.
4. **La domanda** — atteso `avanzamento: searching «collaudo»`, poi `[1] → verified` e quattro `OK`: citazione riscontrata sul registro della corsa, livello standard per «Chiedi», regole nel prompt, cartella dei dati ancora vuota.

## Che cosa prova
Una domanda si risponde senza leggere file: progetto, regole e modello stanno in Postgres, e una citazione vale solo se uno strumento ha dato quel testo nella corsa.

## Che cosa non prova
- Il percorso dal web alla coda e al worker: qui il motore del worker è chiamato direttamente.
- Il riquadro «Regole del progetto» nel browser: lo provano `packages/ui/test/project-rules.test.tsx` e le rotte in `apps/server/test/engine.test.ts`.
- La qualità delle risposte con un modello vero.
