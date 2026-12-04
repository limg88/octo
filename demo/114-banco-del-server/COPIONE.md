# Demo 114 — Il banco del server

Durata: 2 minuti. Nessun modello vero: un fornitore OpenAI finto. Serve Docker per il Postgres di prova.

## Perché
Incremento A14.6 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server il modello legge il progetto solo attraverso gli strumenti del banco, in sola lettura su Postgres e sui dati aziendali. Quali strumenti e quali righe si aprono a una corsa lo decidono il ruolo di chi chiede, ciò che il proprietario non manda al fornitore e, per un risultato per il cliente, la classe `cliente`.

## Prerequisiti
- `pnpm install` fatto, Docker avviato (la demo lancia `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/114-banco-del-server/run.sh
   ```
   L'ultima riga attesa è `Demo 114 riuscita.`
2. **Chi apre che cosa** — la corsa interna ha nove strumenti; quella per il cliente sei, senza `ticket_history`, `read_economics` e `read_hours`. Attesi `OK chi può solo vedere non ha strumenti` e la riga degli economici letta da Postgres (`ordinato 90000`).
3. **La corsa per il cliente** — il modello finto cerca nella posta e legge la pagina 4 del contratto. Atteso il registro `mail:posta/verbale.md, document:contratti/aurora.pdf p. 4`: la mail interna non c'è.
4. **Le citazioni** — attese `[1] … verified`, `[2] … verified`, `[3] mail:posta/interna.md → document_not_read`.

## Che cosa prova
Il modello non può leggere né citare ciò che la corsa non può raggiungere: la regola è la stessa dei file del desktop (`excludedFromRun`), applicata alle righe di Postgres.

## Che cosa non prova
- Il tetto delle consultazioni, le ore senza costo e il caso «non inviabile al fornitore»: li prova `packages/application/test/desk-tools.test.ts`.
- I casi d'uso del server che usano questi strumenti: arrivano con A14.7.
