# Prossima sessione

Aggiornato il 5/12/2026 (sera), dopo la prima sessione di «fonti e funzioni vere».
Branch `feat/fonti-e-funzioni-vere` (da `fix/usabilita-web`), su origin, nessuna pull request. Obiettivo: parità della web app del server con il desktop. **Inventario, comando per comando, con l'ordine degli incrementi: `output/fonti-e-funzioni.md`**; scelte fatte in autonomia: `output/decisioni.md`. Esiti di A14: `docs/esiti-a14.md`. Usabilità: `output/usabilita-web.md`.

## Stato

- **Fonti e funzioni vere (5/12 sera, `feat/fonti-e-funzioni-vere`):** `OctoApi` ha 168 comandi; il server ne serve 96 (erano 84), 72 no, 5 sono finti. Fatto: (1) Jira, Confluence e Azure DevOps si configurano dal web con il modulo del desktop (`GET`/`PUT …/feeds/:feed`, `…/choices`, `…/readings`); il server scrive `sources.json` nella cartella del progetto, tiene l'account di ciascuno con la sua credenziale, e la credenziale è offerta solo a fonte collegata; cambiare che cosa legge una fonte toglie le credenziali degli altri. (2) «Leggi ora» di «Oggi» sul web (`…/feeding`). (3) «Oggi» non dice più «manca la credenziale» per una fonte che il server custodisce. (4) Parte «Persone e glossario» in «Impostazioni» (`…/team`, `…/glossary`). (5) «Leggi da <tracker>» nel «Cruscotto» e la lettura delle ore del tracker in «Ore» si chiedono dal web (`POST …/dashboard/readings`, `…/dashboard/refresh`, `…/hours/readings`), con la propria credenziale. (6) Corretto un difetto precedente: il «Cruscotto» di un progetto condiviso dal web rispondeva sempre 400, perché la pagina manda la fine del periodo come istante. Demo 123 e 124.
- **Usabilità della web app (5/12, `fix/usabilita-web`):** ogni posto ha un indirizzo (`/progetti/<id>/<sezione>/<cosa aperta>`, `packages/ui/src/place.ts`; il server serve la pagina su `/progetti/*`), con titolo della scheda, indietro e avanti, ritorno dall'accesso; una sessione finita riporta alla pagina di accesso; dal telefono tutte le sezioni sono a vista e la fonte di un richiamo viene portata in vista; i comandi che il server non serve non si mostrano; sul web i testi dicono «il modello» dove dicevano «Claude» (`sayServerWords`); la scheda di una fonte dice tipo, titolo e data; «Impostazioni» di un progetto condiviso è a parti (`ServerSettings.tsx`), «Evidenze» mostra titoli e conteggio; la bozza di «Chiedi» resta al ricaricamento. Secondo giro, stesso giorno: le sezioni hanno il loro pannello e c'è «Salta al contenuto»; in «Deliverable» il modulo dice che cosa manca e avvisa se nessuna evidenza è «per il cliente»; guida al token in «Fonti»; «mai letta» è un'etichetta di stato; richiami verdi se riscontrati, viola solo quello scelto; «modello Sonnet» invece di «claude/sonnet»; con il dito i comandi sono alti 44 px. Demo 122. Suite a chiusura: 2.103 test verdi in 184 file, copertura 96,98% righe e 89,4% rami; `pnpm typecheck` e `pnpm arch` puliti; `pnpm lint` segnala solo il formato di `output/forget-recent-meetings.ts`.

- Il motore nuovo risponde con un modello vero attraverso il gateway `brainy-org/llm-api` (`~/dev/llm-api`, `CREDENTIAL_PER_REQUEST=1`, porta 8080) e il token dell'abbonamento: «Chiedi», deliverable interno e per il cliente, Galley e Brainy veri provati dal browser su DEEM.
- Quattro difetti trovati dalla prova e corretti: riquadri di «Impostazioni» invisibili, riunioni senza data, nessun modo di chiedere le ultime riunioni (`list_recent`), testi importati non segnabili «per il cliente».
- Suite completa a chiusura del 5/12 (su `4b79f25`): 2.060 test verdi in 177 file, copertura 97,01% righe e 89,33% rami; `pnpm typecheck` e `pnpm arch` puliti; `pnpm lint` segnala solo il formato di `output/forget-recent-meetings.ts` (bozza non tracciata).

## Come riavviare la prova

1. Gateway (lo avvia l'utente): `cd ~/dev/llm-api && CREDENTIAL_PER_REQUEST=1 ./llm-api -addr 127.0.0.1:8080`.
2. Server di prova: `node deploy/prove/brainy-galley.ts --worker --import ~/Documents/Projects/DEEM DEEM`, poi `http://localhost:8090`.
3. A ogni avvio il database è nuovo: risalvare il modello in «Impostazioni» (`claude/sonnet`, `claude/opus`), le classi «per il cliente» e i collegamenti a Brainy e Galley.

## Da fare, in ordine

**Prima di tutto il resto: `output/fonti-e-funzioni.md` §4**, nell'ordine: resto dell'incremento 2 (dati di «Oggi» su Postgres: è il punto 3 qui sotto; `nextReading` vero; lettura in coda con avanzamento al posto della lettura dentro la richiesta), resto del 3 (creare, importare, archiviare un progetto dal web; modello per progetto; preferenze; «Tutti i progetti»; `proposeGlossary`), poi 4 (DWSI), 5 (posta, riunioni e documenti caricati), 6 (allegati e «Apri la fonte»), 7 (eventi), 8 (deliverable completi), 9 (previsionale compilato, copia dei dati).

0. **Usabilità, rimasto aperto** (`output/usabilita-web.md`): aprire dal server il testo di una fonte letta dagli strumenti (funzione nuova); «Technical proposal» resta il nome del tipo nel catalogo; il punteggio delle euristiche non è stato ricalcolato. Decisioni dell'utente: «il modello» al posto di «Claude» sul web; se «Modello del server» deve uscire dalle impostazioni del progetto; «Registro dei tempi» come nome del registro dei deliverable; le sezioni rimaste schede (con pannello) e non link.
1. Demo 87 mai rilanciata dopo il cambio della configurazione del fornitore.
2. **Uso e costo attraverso il gateway:** llm-api non riporta il costo e i token solo ogni tanto; oggi ogni corsa è contata a prenotazione. Decidere se chiedere i token al gateway o tenere la prenotazione.
3. **La cartella dei dati sul server** (incremento nuovo): «Oggi», punti, letture e viste delle corse su Postgres. Finché manca, su un progetto importato «Oggi» è vuoto e il cruscotto vuole una lettura del tracker.
4. Minori trovati dalla prova: «10 punti da controllare» sulle fonti di Galley; il database della prova che riparte da zero a ogni avvio.
5. Ricerca: mittente e destinatari di una mail nel testo cercato; rango che tenga conto della lunghezza del passaggio.
6. **Sandbox con l'IT:** gVisor su Linux vero e privilegi del worker; due rilievi di sicurezza aperti (`architettura-server.md` §20). L'abbonamento personale dietro un server condiviso resta una scelta da prendere con l'IT.
7. Decidere se cancellare lo sportello MCP (`desk/desk-server.ts`, `recinto/desk.recinto.ts`) e Claude Code nell'immagine delle prove.

## Non verificato

Di «fonti e funzioni vere»: la lettura delle ore del tracker dal web a schermo (solo nei test); il commento del cruscotto dal web dopo la correzione del periodo; nessuna credenziale vera (Jira, Confluence, Azure DevOps provati solo con il Jira finto; Confluence e Azure DevOps non a schermo); una lettura lunga dal web (risponde a lettura finita); due persone a schermo sulla stessa fonte (solo nei test); il glossario applicato a una trascrizione vera di Brainy; persone e glossario su un server senza chiave delle credenziali; nessuna corsa con un modello vero in questa sessione; il desktop a schermo (solo i suoi test).

Della revisione di usabilità: la scheda della fonte e «Chiedi» con una risposta di un modello vero (viste solo con una risposta seminata nel database di prova); il ritorno riuscito da Brainy e Galley; i ruoli delegato e responsabile di BU; l'app installata sul telefono; il desktop a schermo (solo i suoi test). «Oggi» e consiglio del cruscotto sul motore nuovo; `reasoning_effort` diverso da «non indicato»; se «Leggi ora» avvia lo smistamento in Brainy; la fondatezza dei rilievi della rilettura critica; le citazioni oltre quelle riscontrate a mano; gVisor su Linux vero.
