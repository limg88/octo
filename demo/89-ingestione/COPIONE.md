# Demo 89 — Ingestione e cartella sul server

Durata: 3 minuti. Dati sintetici: il progetto «Aurora» in una cartella, com'è oggi un progetto sul computer; l'accesso finto dell'organizzazione. Nessuna finestra di Octo.

## Perché
È il quarto pezzo del server condiviso (`docs/architettura-server.md`, A4): c'è un solo modo in cui un'evidenza entra in un progetto condiviso, chiunque la mandi. Si apre un'acquisizione, si caricano le parti, si conferma; fino alla conferma la cartella mostra ciò che mostrava. Il primo a usarlo è l'importatore di un progetto esistente. Il criterio: «Aurora» importato con conteggi uguali e collegamenti validi, e ripetere l'import non duplica.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/89-ingestione/run.sh
   ```
2. **Import** — atteso quattro `OK`: i file mandati sono quanti ce ne sono sul computer e quanti ne ha la cartella sul server (`22 mandati, 22 sul server; 22 nuovi, 0 cambiati, 0 uguali`); ogni file ha sul server lo stesso contenuto (impronta SHA-256 confrontata col registro); i collegamenti fra i file Markdown portano a qualcosa; nulla è rimasto sul computer senza dirlo.
3. **Lo stesso import, ripetuto** — atteso due `OK`: è la stessa acquisizione (il suo nome viene da ciò che la cartella contiene), e il registro ha ancora 22 revisioni.
4. **«Oggi» dal server** — atteso `OK … (2 cose da fare il …)`: la pagina del giorno è composta dal server sui file appena arrivati, con lo stesso codice del desktop.
5. **Un file cambia** — atteso tre `OK`: il nuovo import dà `0 nuovi, 1 cambiati, 21 uguali`; il file ha lo stesso identificativo e la revisione 2; il contenuto di prima resta conservato, sotto la sua impronta, in una cartella che l'agente non legge. È ciò che in A6 permette a una citazione di aprire il passaggio della revisione citata.

## Che cosa prova
- Il contratto: ciò che arriva diverso da come è stato annunciato è rifiutato; una conferma che nomina una parte mai arrivata non pubblica nulla (lo provano i test di `packages/application` e `apps/server`).
- L'importatore legge la cartella e non ci scrive.

## Che cosa non c'è ancora
- Chi crea un progetto condiviso: qui lo semina la demo. È una scelta da prendere prima di A9 (`docs/roadmap.md`, «Da decidere»).
- Un file tolto dal computer non è tolto dal server: un'assenza non è una cancellazione finché non c'è una regola che lo dica.
- La classe di un'evidenza (`interna` o `cliente`) è registrata come `interna` per tutte: le regole arrivano con il SAL (A11).
- File oltre 50 MB restano sul computer, e il rapporto li nomina.
