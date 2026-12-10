# Prompt per la prossima sessione: sul server tutte le fonti e le funzioni del desktop, vere e complete

Lavora nel repo `~/dev/octo`, branch nuovo `feat/fonti-e-funzioni-vere` da `fix/usabilita-web` (già su origin, 32 commit sopra `feat/a14-openai-senza-cartella`).

## Obiettivo

Parità con la versione desktop. **Tutte** le fonti e **tutte** le funzioni che Octo ha sul computer devono esserci anche sulla web app servita dal server, vere e complete: si configurano dal web, leggono il sistema reale, fanno ciò che fanno sul desktop. Il metro è il desktop: se là una cosa c'è, qui manca finché non c'è.

- Niente comandi che portano a un vicolo cieco, niente dati seminati a mano per far sembrare piena una pagina, niente funzioni nascoste perché «il server non le serve».
- «Resta del computer» non è un esito che decidi tu. Dove una funzione del desktop poggia su qualcosa che un browser non ha (una cartella del disco, un file aperto nel Finder, Claude Code installato), proponi l'equivalente sul server (caricamento, archivio del server, scaricamento, il modello del server) e realizzalo. Se un equivalente proprio non esiste, non fermarti: scrivi la riga nell'inventario come «senza equivalente», con il motivo e ciò che hai provato, e vai avanti. Una voce esce dalla parità solo se lo dico io, dopo.

## Da dove parti (fatti letti nel codice il 5/12/2026)

1. **Jira, Confluence, Azure DevOps non si configurano dal web.** Che cosa leggono (sito, progetto, spazi, aree) sta in `_octo/.impostazioni/sources.json` nella cartella del progetto sul server (`packages/infrastructure/src/fs/project-files.ts`). Il server ha solo le rotte della credenziale (`apps/server/src/app.ts`, `FEEDS`), non una per scrivere quel file; `keepCredential` risponde `source_not_configured` se manca (`packages/application/src/server-readings.ts:185`). L'import di una cartella porta i testi, non le impostazioni (`apps/server/src/import-folder.ts`). Lo script di prova ora le copia dalla cartella importata (`deploy/prove/brainy-galley.ts`): è un ripiego, non la soluzione.
2. **«Dai la tua credenziale» è offerto anche a una fonte non configurata** (`packages/ui/src/ServerSourcesView.tsx`): la vista del server non dice se la fonte è configurata.
3. **Posta e DWSI/NetSuite**: sul server non risultano tra le fonti lette (`SERVER_FEEDS = jira, ado, confluence`, `packages/domain/src/server-readings.ts`). Va verificato come entrano oggi la posta, le ore e le commesse di un progetto condiviso, e che cosa manca perché siano vere.
4. **«Oggi» su un progetto importato è vuoto e il cruscotto vuole una lettura del tracker**: è l'incremento «la cartella dei dati sul server» già scritto in `docs/Prossima-sessione.md`, punto 3.
5. **Comandi che il server non serve**: l'elenco di quelli serviti è in testa a `packages/ui/src/http-api.ts`; tutti gli altri di `OctoApi` (`packages/ui/src/api.ts`, circa 175 comandi contro una sessantina serviti: conto provvisorio, da rifare) rispondono `not_served` e sul web sono nascosti. È il divario da chiudere: vanno elencati uno per uno e portati sul server.
6. **Fonti del desktop**: il `sources.json` di un progetto del computer nomina posta, riunioni, Azure DevOps, Jira, Confluence e DWSI, più Brainy e Galley (`sourcesSchema` in `project-files.ts`). Tutte vanno configurate e lette dal server.
7. **Parti delle impostazioni del desktop che sul web non ho visto** (da verificare nell'inventario): persone del progetto, glossario, modelli e carta intestata dei deliverable, tipi di deliverable propri e loro correzione, istruzioni del progetto per un tipo, impostazioni di «Oggi», tariffe del previsionale, allegati in «Chiedi».
8. **«Apri la fonte»** di un testo letto dagli strumenti senza indirizzo esterno: tolto perché sempre spento; il server ha già `readEvidence`. È una funzione da fare.
9. **Mai provato con il vero**: una risposta e un deliverable di un modello vero (`--worker`), il collegamento a Brainy e Galley, una credenziale vera di Jira, Confluence, Azure DevOps, i ruoli delegato e responsabile di BU.

Leggi prima `docs/Prossima-sessione.md`, `docs/architettura-server.md` e `output/usabilita-web.md`.

## Come lavorare

1. **Prima l'inventario, poi il piano.** Scrivi `output/fonti-e-funzioni.md` partendo dal desktop, non dal web: una riga per ogni fonte del desktop (posta, riunioni, documenti, Jira, Confluence, Azure DevOps, DWSI con ore e commesse, Brainy, Galley, tracker del cruscotto) e per ogni funzione di ogni sezione e di ogni parte delle impostazioni del desktop, comando per comando di `OctoApi`. Per ciascuna: c'è sul web sì/no, si configura dal web sì/no, legge il vero sì/no, che cosa manca, da che cosa dipende sul computer (cartella, file, Claude Code) e quale equivalente proponi sul server, riscontro (file e riga, o prova a schermo). Mandamelo e prosegui subito.
2. **Poi un incremento per volta, dal più bloccante, finché l'inventario non ha più righe aperte**: il primo è configurare dal web che cosa legge una fonte del server (rotta nuova, caso d'uso, modulo in «Impostazioni» › «Fonti e deleghe» nello stile di quello del desktop in `FeedSection.tsx`, scelte da elenco dove il sistema le elenca), e non offrire la credenziale finché la fonte non è configurata.
3. Regole del progetto: test che fallisce prima della correzione, un commit per correzione in inglese, architettura a strati, copertura ≥ 80%, testi a video in italiano, demo `demo/NN-<slug>/` per ogni incremento con `run.sh` e `COPIONE.md`, controllo a schermo sul server di prova.
4. Il server di prova lo avvii e lo fermi da solo: `node deploy/prove/brainy-galley.ts --import ~/Documents/Projects/DEEM DEEM`, http://localhost:8090, «Entra con l'utente aziendale».

## Autonomia totale

Procedi da solo dall'inizio alla fine, senza chiedermi conferme e senza aspettarmi. Non terminare il turno per fare una domanda.

- **Decidi tu** ogni scelta di progetto, di nome, di interfaccia e di ordine dei lavori. Scegli l'opzione più prudente e reversibile e annotala in `output/decisioni.md`: che cosa hai scelto, perché, come si torna indietro.
- **Commit e push** sul tuo branch li fai da solo, uno per correzione. Niente pull request, niente merge, niente `push --force`.
- **Modello vero**: puoi avviare il server di prova con `--worker` quando serve a provare una funzione, restando dentro il tetto di spesa della prova (`TRIAL_CAP_USD` in `deploy/prove/brainy-galley.ts`). Annota ogni corsa e quanto è costata.
- **Rotte nuove e migrazioni del database** le fai da solo, purché ogni migrazione abbia il suo ritorno indietro.
- **Ciò che richiede me non ti ferma.** Le credenziali di Jira, Confluence, Azure DevOps, Brainy, Galley, posta e NetSuite sono mie: non le scrivi, non le leggi, non le cerchi sul disco. Costruisci e prova la funzione fino al punto in cui serve la credenziale (con i finti e i test già presenti nel repo), segnala la riga come «da provare con la credenziale di Giovanni» e passa alla successiva.
- **Un ostacolo non è una fermata**: un test rosso, un errore, uno strumento che non risponde li diagnostichi e li superi. Se una strada è chiusa, prendine un'altra e annotalo.

Questi restano divieti, non domande: non li fai e non li chiedi.

- Togliere una schermata o una funzione esistente, o cambiare una rotta dell'API usata anche dal desktop.
- Una migrazione che non si può disfare, `git reset --hard`, `push --force`.
- Inviare email, messaggi o inviti, e scrivere sui sistemi veri (tracker, Brainy, Galley): solo lettura.

## Non toccare

`~/Documents/Projects/DEEM` (solo lettura), `~/Library/Application Support/Octo`, i file già presenti in `output/` (aggiungi solo i tuoi), il gateway llm-api e i container di test.

## Come ti seguo

Dal telefono, quando posso: non contare su una mia risposta. Tutto ciò che devo vedere arriva come file inviato. Un avviso di una riga a ogni traguardo, e a fine sessione l'inventario aggiornato, `output/decisioni.md` e l'elenco di ciò che aspetta una mia credenziale.

## Fatto vuol dire

- Dal web, su un progetto senza `sources.json`, configuro Jira, Confluence e Azure DevOps, do la credenziale e una lettura porta testi veri nel progetto.
- Ogni riga dell'inventario è «c'è sul web, vera e completa», provata a schermo. Le sole eccezioni sono le righe «da provare con la credenziale di Giovanni» e «senza equivalente», ciascuna con il motivo.
- Nessun comando di `OctoApi` risponde più `not_served`, salvo le righe «senza equivalente».
- Suite verde, copertura ≥ 80%, una demo per incremento, `docs/Prossima-sessione.md` aggiornato con ciò che non è stato verificato.
- Il lavoro è lungo: non si chiude in una sessione. A ogni fine sessione l'inventario dice che cosa è chiuso, che cosa resta e in che ordine.
