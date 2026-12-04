# Demo 97 — Collegare Brainy e Galley

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.1 del piano «Brainy e Galley» (`docs/architettura-server.md` §18). Ognuno entra in Brainy e in Galley con il proprio accesso (OAuth 2.1 con PKCE), il server custodisce il collegamento cifrato, ciò che un progetto legge si sceglie da elenchi e Octo chiama solo gli strumenti del suo elenco chiuso.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/97-brainy-galley-accesso/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 97 riuscita.`
2. **Nessuno è collegato** — atteso: `OK  Brainy e Galley sono collegabili…`. Che cosa prova: Lo stato di partenza: collegabile, non collegato.
3. **Paola entra in Brainy** — atteso: `OK  il login usa PKCE (S256)`, `OK  il ritorno è un indirizzo fisso del server`, `OK  un ritorno con uno stato che il server non ha dato è rifiutato`. Che cosa prova: Il login parte dal server e torna solo a chi l’ha avviato.
4. **Il collegamento custodito** — atteso: una riga `ciò che il server tiene: 1.…` e `OK  nel testo custodito non si legge alcun token`. Che cosa prova: Nel database c’è solo il sigillo.
5. **Ognuno il suo accesso** — atteso: `OK  Aurora si legge come Paola: Olga è entrata in Brainy ma non ha un ruolo nel progetto`. Che cosa prova: L’accesso di una persona non serve mai a un progetto in cui non ha un ruolo.
6. **Scelte da elenchi** — atteso: workspace, archivio e opzioni di «Project» elencati; `OK  un id che non è un id è rifiutato`; `OK  l’archivio privato non si può indicare come collection da leggere`. Che cosa prova: Nessun id digitato; chi imposta deve vedere ciò che indica.
7. **Elenco chiuso** — atteso: i due elenchi di strumenti; `OK  «trash_page» non è nell’elenco: la chiamata è fermata`, `OK  e a Brainy non è arrivato nulla`. Che cosa prova: Octo non può modificare né cancellare nulla in Brainy.
8. **Togliere l’accesso** — atteso: `OK  il collegamento non c’è più`.

## Che cosa non prova
- Il login vero a Brainy e a Galley e l’indirizzo pubblico del server (verifica A13.1).
- La pagina «Fonti» a schermo: è provata dai test dell’interfaccia (`packages/ui/test/linked-sources.test.tsx`), non da un browser.
- Le rotte e la tabella `service_link` su Postgres: `apps/server/test/linked.test.ts`, da lanciare con Docker acceso.
