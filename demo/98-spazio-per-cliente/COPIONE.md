# Demo 98 — Uno spazio per cliente

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.2 del piano «Brainy e Galley» (`docs/architettura-server.md` §18). Octo crea lo spazio del cliente in Brainy (solo per un gruppo che esiste) con la sua collection, e vi sposta dall’archivio le sole riunioni con l’opzione del progetto: prima una prova a vuoto, poi lo spostamento.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/98-spazio-per-cliente/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 98 riuscita.`
2. **L’archivio** — atteso: `nell’archivio «Logbook 2026»: 4 riunioni`. Che cosa prova: Aurora, Borea, un colloquio e una riunione senza progetto, insieme.
3. **Senza gruppo** — atteso: `OK  il gruppo «Aurora» non esiste: nessuno spazio creato`. Che cosa prova: Uno spazio senza gruppo non nasce, e il progetto non viene impostato a metà.
4. **Lo spazio** — atteso: `OK  lo spazio «Aurora» è del solo gruppo «Aurora»`, `OK  ha una collection sua, non l’archivio`.
5. **La prova a vuoto** — atteso: `da spostare: 2026-11-10 · Kickoff Aurora` e `OK  nulla è stato spostato`. Che cosa prova: Si vede che cosa partirebbe prima che parta.
6. **Lo smistamento** — atteso: `OK  Borea, il colloquio e la riunione senza progetto restano nell’archivio privato`, `OK  una sola chiamata «move_page»`. Che cosa prova: Esce dall’archivio solo ciò che è del progetto.
7. **Archivio non visibile** — atteso: `OK  archivio non visibile: niente spostato`. Che cosa prova: Chi non vede l’archivio non smista, e lo stato lo dice.

## Che cosa non prova
- `move_page` vero fra collection: proprietà, id e sottopagina «Transcript» (verifica A13.2, su `demo-integration`).
- I gruppi veri e che cosa vede un altro PM (A13.3).
- L’effetto dello smistamento sugli esempi che Logbook prende dall’archivio (A13.4).
