# Demo 117 — «Oggi», chiusura del giorno e deliverable sul motore del server

Durata: 2 minuti. Nessun modello vero: un fornitore OpenAI finto. Serve Docker per il Postgres di prova.

## Perché
Incremento A14.7 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Con `OCTO_ENGINE=openai` il worker usa il motore OpenAI anche per «Oggi», la chiusura del giorno, i commenti del tracker e i deliverable. Il progetto si legge con gli strumenti del banco su Postgres. Ogni citazione si controlla su ciò che gli strumenti hanno dato nella corsa.

## Prerequisiti
- `pnpm install` fatto, Docker avviato (la demo lancia `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/117-oggi-sul-banco/run.sh
   ```
   L'ultima riga attesa è `Demo 117 riuscita.`
2. **Il progetto** — un solo verbale di riunione salvato in Postgres, nessuna cartella.
3. **«Oggi»** — atteso un solo rischio, `Piano dei test in ritardo — _octo/riunioni/2026-12-03_sal/report.md`: il rischio con una frase mai letta nella corsa è scartato.
4. **Chiusura del giorno** — atteso `Piano dei test (Bianchi, 2026-12-10)` e l'`OK` che il modello riceve il verbale per id (`meeting:…`), non per percorso.
5. **Deliverable** — attesa la bozza con la citazione riscontrata e il red team con `deliverable`.

## Che cosa prova
Le porte di «Oggi», delle riunioni e dei deliverable funzionano sul banco senza cartella. Un'affermazione passa solo se la sua frase è stata data da uno strumento nella corsa.

## Che cosa non prova
- Il percorso dal web alla coda e al worker: qui le porte sono chiamate direttamente.
- La qualità con un modello vero.
- I casi d'uso del server leggono ancora la cartella per i numeri di «Oggi» e per il controllo finale dei file citati (A14.9, bloccato).
