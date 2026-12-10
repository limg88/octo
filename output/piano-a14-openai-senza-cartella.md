# A14 — Il server di Octo senza claude CLI e senza cartella

Piano da eseguire con **Opus 5.5 in modalità completamente autonoma**. Approvato dal PM il
4/12/2026. Il prompt di avvio è in fondo.

## Contesto

Base: `output/analisi-api-openai-compatibili.md` (4/12/2026, octo a `07e7ccb`). Oggi ogni corsa
del modello passa da `runStructured` (`packages/infrastructure/src/claude/structured-run.ts`),
che lancia la claude CLI nella cartella del progetto con `Read`/`Grep`/`Glob`. Sul server questo
vuol dire: CLI nel container, un volume con le cartelle di tutti i progetti, una «vista» su file
per ogni corsa, e niente calcoli (prova S2, `docs/prove-arresto.md`).

Obiettivo: **il server** parla con un modello via API OpenAI-compatibili, il modello vede solo
strumenti, i dati stanno in Postgres e in un object storage, i calcoli tornano sul server dentro
una sandbox di Octo. **Il desktop resta com'è**, sulla CLI.

## Decisioni prese (4/12/2026, dal PM)

| Tema | Decisione |
|---|---|
| Perimetro | Tutto: adattatore, banco, citazioni, regole, modelli, calcoli |
| Provider | Adattatore generico (indirizzo, chiave, modello), provato **solo su server finto**. Nessuna chiamata a modelli reali |
| Convivenza | Solo il server passa al nuovo. Il desktop resta sulla CLI: `packages/infrastructure/src/claude` non si tocca nel comportamento |
| Citazioni | Due forme nel dominio: percorso+frase (desktop) e documento+pagina/minuto (server), verificata sul testo che lo strumento ha restituito in quella corsa |
| Dati | Mail, tracker, economici, deliverable, riunioni, testo dei documenti in **Postgres**. Import una tantum dalla cartella; poi le letture del server scrivono in Postgres. `OCTO_DATA_FOLDER` e le viste spariscono da server e worker |
| Originali (xlsx…) | Object storage S3-compatibile, **open source e in container** nel compose |
| Regole del progetto | Un campo per progetto nel database, modificabile dall'interfaccia web |
| Modelli | Come arvel (sotto) |
| Calcoli | Sandbox di Octo, sull'esperienza di arvel-sandbox: **gVisor `runsc` nel worker**, una per corsa |
| Prova della sandbox | Opus può usare **Docker in locale** |
| Git | Branch nuovo da `feat/a13-brainy-galley`, un commit per passo, **nessun push** |

Scelte lasciate a me («carta bianca» e «capisci come fa arvel»):

- **Formato sul filo: solo Chat Completions**, senza streaming del testo. Uscita a schema con una
  funzione `final_answer` che ha lo schema come parametri, imposta con `tool_choice` quando il
  modello smette di chiamare strumenti. *Perché:* Octo non mostra testo in diretta ma passi
  («sto cercando…»), che vengono dalle chiamate agli strumenti; un formato solo dimezza codice e
  test; `final_answer` funziona anche dove `response_format` non è letto (llm-api, analisi §6.1).
  Il client sta dietro un'interfaccia: Responses si aggiunge dopo senza toccare il ciclo.
- **Modelli come arvel** (fatto, da `crates/llm-api/CLAUDE.md` e `crates/setup/src/llm.rs` a
  `3cb7e58`): due livelli, `standard` e `strong`, ciascuno **un modello e un effort**; `strong`
  vuoto = un modello per tutto; finestra di contesto dichiarata, da cui si calcolano i tetti di
  ciò che entra in una richiesta; menu dei modelli da `GET {base}/models`; prima di salvare si
  controlla che il server serva quel modello. In Octo: i tre compiti (`ask`, `write`, `review`)
  scelgono un livello, non un modello. Predefinito: `ask` standard, `write` e `review` strong.
- **MCP sul filo non serve** per il banco: gli strumenti sono già oggetti con `call`
  (`DeskTool`, `packages/application/src/ports.ts:116`); il ciclo li passa come function e li
  chiama direttamente. `desk-server.ts` resta solo per il desktop, se lo usa; altrimenti esce in
  A14.9.
- **Object storage:** SeaweedFS (suggerimento: licenza Apache-2.0, API S3, un container). **Da
  verificare in A14.5** licenza e immagine; se non regge, Garage. Dietro una porta, così cambiare
  è un adattatore.

## Regole per la corsa autonoma

1. Vale `CLAUDE.md` del progetto: livelli, inglese nel codice e italiano nei documenti, test con
   ogni funzione, ≥ 80% di copertura, una demo per incremento (`demo/NN-<slug>/` da 109 in poi,
   `run.sh`, `COPIONE.md`, riga in `demo/README.md`).
2. **Mai un modello reale**, mai consumo di quota. I test usano un server OpenAI finto
   (`node:http`) che recita un copione di risposte.
3. **Git:** branch `feat/a14-openai-senza-cartella` da `feat/a13-brainy-galley`; un commit per
   passo, messaggio in inglese nello stile del log; nessun push, nessun `reset --hard`, nessun
   merge.
4. **Test:** a ogni passo solo i file di test toccati; a chiusura di ogni incremento
   `pnpm typecheck && pnpm lint && pnpm test:coverage`. Un bug: prima il test che fallisce.
5. **Docker in locale** è permesso solo per: Postgres di prova, object storage, container Linux
   della sandbox. Non avviare né fermare altro; non toccare l'istanza reale di Octo né i suoi
   dati (memoria `octo-real-instance-layout`).
6. **Il desktop non cambia comportamento.** Se un tipo del dominio cambia, il desktop si adatta
   nel modo più piccolo e la sua suite resta verde.
7. **Si cancella solo ciò che è elencato in A14.9.** Il resto si lascia e si segnala.
8. **Quando qualcosa blocca:** scrivere fatto, causa misurata e che cosa manca in
   `docs/esiti-a14.md`, poi proseguire con il passo successivo che non ne dipende. Ci si ferma
   del tutto solo se: la suite non torna verde dopo una diagnosi; serve un segreto o un servizio
   vero; un passo chiederebbe di indebolire un controllo di sicurezza o un test esistente.
9. Ogni numero o esito non provato va scritto come **non verificato** in `docs/esiti-a14.md`.
10. Il tetto delle righe è sospeso (`architettura-server.md` §8): `bash scripts/measure-lines.sh`
    si lancia a chiusura e si riporta il conto, senza tetto.

## Incrementi

L'ordine tiene la suite verde: fino ad A14.9 il server sceglie il motore da configurazione
(`OCTO_ENGINE=cli|openai`, predefinito `cli`).

### A14.0 — Apertura
- Branch. Righe A14.x in `docs/roadmap.md`; §20 in `docs/architettura-server.md` con le decisioni
  qui sopra; `docs/esiti-a14.md` vuoto con le sezioni Fatto / Bloccato / Non verificato.

### A14.1 — Adattatore OpenAI e ciclo degli strumenti
Nuova cartella `packages/infrastructure/src/openai/`:
- `chat-client.ts`: `POST {base}/chat/completions`, `GET {base}/models`; `fetch` con
  `AbortSignal`, tempo massimo per richiesta.
- `tool-loop.ts`: `runTools<Output>(config, run)` con la stessa forma di `StructuredRun`
  (`structured-run.ts:46`) meno `projectFolder`, più `tools: DeskTool[]` e `tier`. Tetto di giri
  (costante con nome; arvel usa 8, qui parte da 24 perché una domanda legge più fonti), tetti
  sull'uscita di uno strumento e sulla storia calcolati dalla finestra di contesto (regola di
  `limits.rs` di arvel: uscita ≤ 30% della finestra), `final_answer` con lo schema Zod
  (`zodToJsonSchema`, già usato), **un solo** giro di riparazione se l'uscita non rispetta lo
  schema, poi `agent_output_invalid`.
- `errors.ts`: 401/403 → `agent_not_signed_in`; 429 → `agent_limit_reached`; annullo →
  `agent_cancelled`; `finish_reason` `length`/`content_filter` o 5xx → `agent_failed`.
- `usage.ts`: `AgentUsage` da `usage` della risposta (`prompt_tokens_details.cached_tokens` se
  c'è); `costUsd` da un listino in configurazione (prezzo per milione, per modello), `null` se il
  modello non è in listino.
- Avanzamento: ogni chiamata a uno strumento diventa un `AgentProgress` (lo strumento dichiara
  il suo `kind`).
- Test: server finto in `packages/infrastructure/test/openai/` (copione di risposte, registra le
  richieste). Casi: risposta senza strumenti, più giri, argomenti non JSON, riparazione, ogni
  errore, annullo, tetto di giri, uscita di strumento tagliata.
- Demo 109: il ciclo contro il server finto, da riga di comando.

### A14.2 — Livelli e Impostazioni del modello (come arvel)
- Dominio: `MODEL_TIERS = ['standard','strong']`, `TierSettings` per compito accanto a
  `ModelSettings` (`packages/domain/src/models.ts`), che resta per il desktop.
- Server: configurazione del motore in Postgres (indirizzo, modello ed effort per livello,
  finestra, listino) più `OCTO_LLM_BASE_URL`/`OCTO_LLM_API_KEY` come oggi
  (`apps/server/src/config.ts`); la chiave resta segreto, mai in tabella in chiaro (riusare la
  cassaforte: `packages/infrastructure/src/vault`).
- Web: pagina «Modello» nelle impostazioni, nello stile delle schermate esistenti (memoria
  `ux-coherence-and-refactor-licence`): menu da `/models`, controllo «il server serve questo
  modello» prima di salvare. Controllo a schermo con il server finto.
- Demo 110.

### A14.3 — Fonti in due forme
- `packages/domain/src/answer.ts`: `Citation` diventa unione
  `{kind:'file', path, quote}` | `{kind:'document', document, page?|minute?, quote}`;
  `checkCitation` per la seconda verifica la frase sul **registro della corsa** (testo restituito
  dagli strumenti, per documento e pagina/minuto); nuovi esiti `document_not_read`,
  `passage_not_read`. `PassageOrigin` (già c'è) dà nome e indirizzo da aprire.
- Stesso lavoro per `packages/domain/src/today/risks.ts:64` e dove una fonte è un percorso.
- Persistenza delle risposte: le citazioni già salvate restano leggibili (senza `kind` = file).
- UI: una citazione a documento apre l'indirizzo di Galley/Brainy.
- Demo 111.

### A14.4 — Ciò che era nella cartella, in Postgres
- Inventario prima di scrivere: che cosa legge ciascuno dei 15 casi d'uso con `projectFolder`
  (`packages/application/src`: `today.ts`, `deliverables.ts`, `shared-deliverables.ts`,
  `scripted.ts`, `feeds.ts`, `shared-ask.ts`, `ticket-ledger.ts`, `day-closing.ts`,
  `dashboard-advice.ts`, `risks.ts`, `glossary.ts`, `projects.ts`, `retired-plans.ts`,
  `ask-question.ts`, `ports.ts`). L'inventario va in §20 dell'architettura.
- Persistenza: riusare `shared_records` (`packages/persistence/src/shared-records.ts`:
  progetto, `kind`, id, versione, storia) per tracker, economici, deliverable; tabelle nuove con
  ricerca a testo pieno (`tsvector`) per mail, riunioni e testo dei documenti, con classe
  `interna`/`cliente` e revisione; campo `rules` sul progetto. Migrazioni in
  `packages/persistence/src/migrations.ts`.
- Porte in `application/ports.ts` per leggere e scrivere queste cose; le implementazioni su file
  del desktop restano, quelle su Postgres sono nuove.
- Letture del server (`apps/server/src/readings.ts`, `remote-reading.ts`, `server-readings.ts`,
  lettura riunioni Brainy e documenti Galley di A13) scrivono in Postgres.
- **Import una tantum**: comando `apps/server/src/import-folder.ts` (idempotente, a secco con
  `--dry-run`, resoconto di ciò che ha portato e di ciò che ha scartato).
- Demo 112: import di un progetto sintetico e rilettura da Postgres.

### A14.5 — Originali nell'object storage
- Porta `OriginalStore` (`put`, `get`, `list` per progetto, chiave = progetto/id/revisione,
  hash); adattatore S3 in `packages/infrastructure/src/storage/`; servizio nel
  `deploy/compose.yml`; credenziali da configurazione.
- Import e letture vi salvano gli originali (xlsx e gli altri allegati).
- Test: finto in memoria per l'unità; integrazione contro il container via Docker.
- Demo 113.

### A14.6 — Il banco copre tutto
- In `packages/application/src/question-tools.ts`, accanto a `search_documents`,
  `search_meetings`, `read_transcript`: strumenti per mail (cerca, leggi), tracker (ticket,
  storia), economici (ore, ordini, previsionale), deliverable (elenco, testo), documento per
  pagine. Ognuno chiuso su un progetto e una persona, sola lettura, con traccia e tetto come
  oggi (A13.12).
- **Permessi = quali strumenti e quali righe si aprono alla corsa**: ruolo di chi chiede,
  «inviabile al provider», e per un risultato per il cliente solo la classe `cliente`
  (`RunPlace.forClient`, oggi sulla vista). Un test per ogni regola, compreso «la fonte esclusa
  non si può citare».
- Ogni uscita di strumento entra nel registro della corsa di A14.3.
- Demo 114.

### A14.7 — Casi d'uso del server senza cartella, prompt per gli strumenti
- Implementazioni OpenAI delle porte, in `infrastructure/src/openai/`, una per quelle di
  `claude/`: `AgentRunner`, `DeliverableWriter`, `TodayJudge`, `MeetingReader`,
  `TrackerAdvisor`, `GlossaryAdvisor`. Gli schemi di uscita si riusano; i prompt sono varianti
  per gli strumenti («cerca con…, cita documento e pagina»), in file separati da quelli della
  CLI, che non cambiano.
- I casi d'uso del server ricevono le porte di A14.4 al posto di `projectFolder`; dove un caso
  d'uso serve entrambi, la cartella diventa un dettaglio dell'adattatore del desktop.
- Regole del progetto: dal campo `rules`, nel prompt di sistema (stesso tetto di 60.000
  caratteri di `structured-run.ts:73`); campo modificabile dal web.
- La valutazione A12.6 gira sul server finto: prova il cablaggio, **non la qualità** (non
  verificata, da rifare con un modello vero).
- Demo 115: una domanda dal web con `OCTO_ENGINE=openai`, senza volume montato.

### A14.8 — Sandbox di Octo e calcoli sul server
- Porta `Calculator`: `run({script, files, limits}) → {said, files, exit}`; mai rete.
- Adattatore `packages/infrastructure/src/sandbox/runsc.ts`, sul modello di arvel-sandbox:
  un contenitore `runsc` per corsa, rootfs in sola lettura con Python e openpyxl, una cartella di
  lavoro nuova buttata alla fine, utente non root, nessuna rete, limiti con nome per tempo,
  memoria, dimensione dell'uscita e dei file; i file in ingresso li consegna il worker
  dall'`OriginalStore`, quelli prodotti vi tornano. Nessun segreto dentro.
- I tre usi (analisi §4.2): eseguire lo script di un deliverable **senza modello**; correggerlo
  a parole = il modello restituisce i nuovi testi a schema e il codice li esegue una volta;
  «Con calcoli» = strumento `run_python` nel ciclo. Script, configurazione e risultato dei
  deliverable in Postgres/object storage.
- `deploy/server/Dockerfile` (target worker): `runsc` e l'immagine Python; il compose dà al
  worker i privilegi che `runsc` chiede, scritti e motivati in `docs/richiesta-it-server.md`.
- **Prova ostile** nuova in `packages/infrastructure/recinto/` (lo script prova a: leggere fuori
  dalla sua cartella, vedere un'altra corsa, uscire in rete, superare tempo/memoria/uscita,
  restare vivo dopo la fine), lanciata **davvero** in un container Linux con Docker. Se `runsc`
  non parte dentro Docker sul Mac: esito scritto in `docs/esiti-a14.md`, comando esatto per
  Linux, calcoli segnati non verificati; il server li rifiuta finché la prova non è verde
  (stessa regola di oggi: senza sandbox Octo rifiuta).
- Demo 116.

### A14.9 — Il server lascia la CLI e la cartella
- `apps/server/src/worker.ts` e `asking.ts`: solo motore OpenAI; via `OCTO_ENGINE`,
  `OCTO_DATA_FOLDER`, `viewsFolderOf`, lo sportello MCP se nessuno lo usa più.
- **Da cancellare (elenco chiuso):** l'installazione di `@anthropic-ai/claude-code` e di ripgrep
  in `deploy/server/Dockerfile` e `deploy/prove/Dockerfile`;
  `deploy/prove/claude-subscription.sh`, `deploy/prove/claude-subscription-worker.sh`;
  `packages/infrastructure/recinto/s1-server-runner.recinto.ts` e `outside-view.recinto.ts`
  (provano il runner di ieri). **Non** si cancellano `fenced-run.ts`, `wsl.ts`, `locate.ts`,
  `stream-events.ts`, `hostile.recinto.ts`: servono al desktop.
- Documenti: `docs/prove-arresto.md` (S1 e S2 da ripetere sul motore nuovo, decisione del
  21/11 sui calcoli riaperta), `architettura-server.md` §3 e §15, `richiesta-it-server.md`
  (object storage, privilegi del worker, provider da approvare per i dati dei clienti).
- Demo 117: giro completo sul server senza CLI e senza volume.

### A14.10 — Chiusura
- Suite completa e copertura, `pnpm arch`, misura delle righe.
- `docs/esiti-a14.md` completo; `demo/README.md`; file di ripresa del repo aggiornato.
- Risposta finale: demo e comando di ognuna, comando di test e copertura, elenco del non
  verificato, modifiche non pushate.

## File e codice da riusare

- Forma di una corsa, schema Zod → JSON Schema, tetto delle regole:
  `packages/infrastructure/src/claude/structured-run.ts`.
- Schemi di uscita e prompt da cui derivare le varianti: `claude/ask-prompt.ts`,
  `deliverable-writer.ts`, `today-judge.ts`, `meeting-reader.ts`, `tracker-advisor.ts`,
  `glossary-advisor.ts`.
- Strumenti, traccia e tetto delle consultazioni: `packages/application/src/question-tools.ts`.
- Verifica delle citazioni: `packages/domain/src/answer.ts`.
- Registro d'uso e tetti: `packages/persistence/src/usage.ts`, `model-requests.ts`.
- Record condivisi con versione e storia: `packages/persistence/src/shared-records.ts`.
- Client di Brainy e Galley: `packages/connectors/src/{brainy,galley,mcp}`.
- HTTP verso l'esterno con le guardie: `packages/connectors/src/safe-http.ts`, `net-guard.ts`.

## Verifica

- A ogni incremento: `pnpm typecheck && pnpm lint && pnpm test:coverage` e `bash demo/NN-*/run.sh`.
- Sandbox: `pnpm test:recinto` dentro il container Linux (comando esatto nel `COPIONE.md` della
  demo 116).
- A chiusura: demo 117 da zero (`docker compose -f deploy/compose.yml up` con il server finto al
  posto del provider), una domanda con citazione a documento verificata, un deliverable per il
  cliente con le sole fonti `cliente`, uno script di deliverable eseguito nella sandbox.

## Che cosa resta non verificato dopo la corsa (atteso)

- Qualità delle risposte con un modello vero e con la sola ricerca (analisi §3.3): serve la
  valutazione A12.6 su un provider approvato. È tua.
- `tool_choice` e conteggio dei token di cache sul provider che sceglierai.
- `runsc` su un host Linux vero e l'accettazione dei privilegi del worker da parte dell'IT.
- Import di un progetto reale: la corsa lo prova solo su dati sintetici.
- Prove d'arresto S1 e S2 sul motore nuovo.

## Prompt di avvio per Opus 5.5

> Esegui in autonomia il piano `output/piano-a14-openai-senza-cartella.md`, dall'incremento
> A14.0 all'A14.10, nell'ordine. Leggi prima `CLAUDE.md`, il piano e
> `output/analisi-api-openai-compatibili.md`. Rispetta le «Regole per la corsa autonoma»: nessun
> modello reale, nessun push, un commit per passo, Docker solo per Postgres, object storage e
> sandbox. Non fermarti a chiedere: quando qualcosa blocca, scrivilo in `docs/esiti-a14.md` e
> prosegui con ciò che non ne dipende. Chiudi con l'elenco di demo, comandi e non verificato.
