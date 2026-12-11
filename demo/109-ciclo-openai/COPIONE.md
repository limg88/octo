# Demo 109 — Il ciclo degli strumenti su un'API OpenAI-compatibile

Durata: 1 minuto. Un server OpenAI finto su questo computer recita un copione di risposte. Nessun modello vero, nessun database, nessun Docker.

## Perché
Incremento A14.1 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server il modello non leggerà più la cartella con la CLI: parla con un'API Chat Completions e vede solo gli strumenti del banco, che chiama il worker.

## Prerequisiti
- `pnpm install` fatto.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/109-ciclo-openai/run.sh
   ```
   L'ultima riga attesa è `Demo 109 riuscita.`
2. **Il menu dei modelli** — atteso: `modelli: modello-standard, modello-forte` e `OK  GET /models dà il menu dei modelli`.
3. **La corsa** — attese due righe `avanzamento: searching «…»`, una per chiamata allo strumento, poi la riga `uso:` con token e costo calcolato dal listino.
4. **I controlli** — attesi cinque `OK`: lo strumento chiamato dal worker due volte; la risposta, prima fuori forma, riparata una volta; il livello `strong` che sceglie il modello forte; nessuna richiesta manda `tool_choice` (dopo una risposta in prosa `final_answer` è chiesta a parole); cinque richieste in tutto.

## Che cosa prova
Il ciclo funziona su qualunque server Chat Completions: gli strumenti sono funzioni, la risposta a schema arriva da `final_answer`, l'avanzamento viene dalle chiamate agli strumenti e il costo da un listino nostro.

## Che cosa non prova
- Un modello vero: se risponde con `final_answer` quando gli è chiesto a parole, il conteggio dei token di cache e la qualità delle risposte vanno provati sul provider scelto.
- Gli errori (401, 403, 429, 5xx, annullo, tempo massimo, tetto di giri, uscita tagliata): li prova `packages/infrastructure/test/openai/tool-loop.test.ts`.
