# Esiti del piano A14 — il server senza claude CLI e senza cartella

Piano: `output/piano-a14-openai-senza-cartella.md`. Decisioni: `docs/architettura-server.md` §20.
Nessun modello reale è stato chiamato: ogni prova del motore nuovo è contro un server OpenAI finto.

## Fatto

- **A14.1** (4/12/2026): adattatore Chat Completions e ciclo degli strumenti, 23 test contro un server finto; suite completa 1.909 test, copertura 96,9% righe / 89,2% rami. Demo 109.

- **A14.2** (4/12/2026): livelli e pagina «Modello del server», provata a schermo in Chromium con il fornitore finto (demo 110). Scelta mia: chi può cambiare il modello lo dice la variabile `OCTO_ENGINE_ADMINS` con gli id immutabili delle persone (corretto dopo la revisione di sicurezza: un indirizzo può passare ad altri), perché il server non ha un ruolo di amministratore; la chiave del fornitore non si salva in tabella ma resta nella configurazione, quindi la cassaforte non serve.
- **A14.3** (4/12/2026): citazioni in due forme e registro della corsa, con test di dominio, interfaccia e lettura delle risposte salvate. Il desktop si è adattato solo dove leggeva `citation.path` (helper `citedPath`, `citedSource`). Demo 111.
- **A14.4** (4/12/2026): testi e regole in Postgres, specchio delle letture, import una tantum con prova a secco; test d'integrazione su Postgres vero. Scelta mia: la posta si indicizza senza l'intestazione YAML (i campi stanno nei metadati del testo); il comando di import è uno script del server (`node apps/server/src/import-folder.ts`), non una rotta. Demo 112.
- **A14.5** (4/12/2026): archivio degli originali su SeaweedFS, provato con test d'integrazione sul container vero (firma, revisioni, chiave sbagliata rifiutata). Licenza e immagine verificate dall'etichetta OCI `org.opencontainers.image.licenses=Apache-2.0` dell'immagine 4.56: Garage non è servito. Scelte mie: firma SigV4 scritta nel progetto invece dell'SDK AWS (una dipendenza in meno, tre richieste in tutto); un solo bucket di prova con un progetto a caso per test, perché SeaweedFS prepara circa sette volumi per ogni bucket; nel compose la chiave segreta è obbligatoria (`OCTO_S3_SECRET_KEY`), aggiunta anche alla demo 87. Demo 113.
- **A14.6** (4/12/2026): nove strumenti del banco in `desk-tools.ts`, un test per regola (ruolo, cliente, non inviabile, citazione di una fonte esclusa) e la demo 114 con una corsa sul fornitore finto. Scelte mie: un file nuovo invece di allungare `question-tools.ts` (che resta per Galley e Brainy dal vivo); «inviabile al fornitore» usa le cartelle non inviabili di `RunReach.unsendable` con nomi di cartella per le fonti che non sono testi.
- **A14.7, in parte** (4/12/2026): `AgentRunner` OpenAI con prompt per gli strumenti in file separato, registro restituito con la bozza e usato da `createAskQuestion`, `AskRequest.place` dal caso d'uso condiviso, worker con `OCTO_ENGINE=openai`, regole del progetto da Postgres nel prompt e modificabili dal web (rotte e riquadro). Demo 115.
- **A14.7, resto** (4/12/2026): `TodayJudge`, `MeetingReader`, `TrackerAdvisor`, `GlossaryAdvisor` e `DeliverableWriter` sul banco, con i prompt della CLI riscritti per gli strumenti e le citazioni riscontrate sul registro della corsa. Il worker le usa tutte con `OCTO_ENGINE=openai`. Valutazione A12.6 sul fornitore finto: una richiesta in coda (commento del cruscotto) arriva al worker e torna fatta; prova il cablaggio, non la qualità. Scelte mie: gli schemi di uscita della CLI sono esportati e riusati (in `src/claude` cambia solo la parola `export`); i prompt sul banco si ottengono da quelli della CLI con sostituzioni esplicite, controllate da un test. La demo 117 è di questo incremento, quindi quella di A14.9 diventa la 118. Demo 117.
- **A14.8, resto** (4/12/2026): `runsc` provato davvero. Il binario diretto del rilascio risponde 404; l'ho installato dal repository apt firmato di gVisor (versione 20261130.0) in un container `node:24-bookworm` privilegiato su Docker (OrbStack, aarch64), con un namespace di cgroup proprio e i processi spostati in un cgroup figlio. La prova ostile `runsc.recinto.ts` è verde: file del worker, altra corsa, scrittura fuori, rete, ambiente, processo lasciato vivo, tempo, memoria. La prova vera ha trovato tre difetti, corretti con il test prima:
  - un contenitore che non parte (codice 128) era preso per un calcolo finito, e restituiva perfino i file d'ingresso: ora Python stampa per prima una parola della corsa, e senza quella il calcolo è rifiutato;
  - `runsc` lascia montato `null-netns` nella sua cartella di stato e la pulizia falliva: ora l'adattatore lo smonta;
  - la cartella di lavoro era del worker e lo script, che gira come `nobody`, non poteva scriverci: ora passa all'utente del calcolo quando il worker è root.
  Fatti anche `run_python` nel ciclo delle domande «Con calcoli», `createSandboxScriptRunner` (script dei deliverable senza modello, correzione a parole che poi esegue una volta), l'immagine del worker con `runsc` e la radice Python, e `deploy/compose.sandbox.yml`. La demo 118 gira nell'immagine vera del worker. Scelte mie: i privilegi stanno in un file compose a parte, così senza di esso i calcoli restano rifiutati. openpyxl è fissato a 3.1.5 (giugno 2024). `runsc` non si può fissare a una versione di almeno 14 giorni, perché il repository apt offre solo l'ultima (20261130.0, del 30/11).
- **A14.8, in parte** (4/12/2026): porta `Calculator`, adattatore `runsc` provato con un sostituto che esegue lo script senza isolamento (impianto, limiti di tempo, uscita e file, cartella buttata, contenitore rimosso), prova ostile scritta, punto 6 della richiesta all'IT. Il test ha trovato un difetto vero, corretto prima del commit: uccidere il solo processo `runsc` lasciava vivo il contenitore; ora l'adattatore chiama sempre `runsc delete --force`. Demo 116. Dopo la revisione di sicurezza del commit: l'adattatore non legge la cartella finché `runsc list --quiet` non dice che il contenitore non c'è più (altrimenti rifiuta il calcolo), e riporta solo file regolari aperti senza seguire i collegamenti, controllando la misura prima di leggerli; test scritti prima della correzione.
- **A14.9, in gran parte** (4/12/2026): il worker compone solo il motore OpenAI; via `OCTO_ENGINE` (worker e server), le porte della CLI, `locateClaude`, `runEnvironmentOf` e lo sportello MCP dal worker. Brainy e Galley sono strumenti del ciclo nello stesso processo (`openai/local-desk.ts`, banco locale), con quanto danno scritto nel registro della corsa e citabile. Cancellati dell'elenco chiuso: Claude Code e ripgrep dall'immagine del worker, `deploy/prove/claude-subscription.sh`, `deploy/prove/claude-subscription-worker.sh`, `recinto/s1-server-runner.recinto.ts`, `recinto/outside-view.recinto.ts`; tolti i passi `s1` e `vista` da `deploy/prove/run.sh` e il pagamento con l'abbonamento da `deploy/prove/brainy-galley.ts`, che ora chiede `OCTO_LLM_API_KEY` e `OCTO_LLM_BASE_URL`. Non cancellati, come dice il piano: `fenced-run.ts`, `wsl.ts`, `locate.ts`, `stream-events.ts`, `hostile.recinto.ts`. Lasciato anche `desk/desk-server.ts`, non più usato dal server ma fuori dall'elenco. Demo 119.

## Bloccato
- **A14.9, in parte: la cartella dei dati.** Togliere `OCTO_DATA_FOLDER` e `viewsFolderOf` dal server resta bloccato: «Oggi», punti, letture, evidenze, lo specchio dei testi e le viste delle corse leggono ancora la cartella (`apps/server/src/asking.ts`, `today.ts`, `readings.ts`). Spostarli su Postgres è un incremento nuovo, non un'eliminazione.
- **A14.9, in parte: l'immagine delle prove.** L'elenco chiuso chiede di togliere Claude Code e ripgrep anche da `deploy/prove/Dockerfile`, ma lì gira la prova ostile S2 (`recinto/hostile.recinto.ts`) del recinto del desktop, che il piano stesso dice di tenere, e la prova dello sportello (`recinto/desk.recinto.ts`). Toglierli spegnerebbe due prove esistenti (regola 8): li ho lasciati.
- **Revisione di sicurezza automatica dopo A14.8** (due rilievi, aperti): il worker intero è root e privilegiato in `deploy/compose.sandbox.yml`, non solo `runsc`; la cartella di lavoro di un calcolo limita la dimensione di ogni file ma non il totale. Le alternative sono in `architettura-server.md` §20 (sandbox dei calcoli); vanno decise con l'IT insieme al punto 6 della richiesta, prima di usare il compose dei calcoli fuori dalle prove.
- **Revisione di sicurezza automatica dopo A14.9: corretta** (4/12/2026, tre rilievi sul banco locale, ciascuno con il suo test che prima falliva). (1) Una sezione `## <percorso>` scritta dentro il testo di un documento o di una pagina poteva entrare nel registro e far passare per riscontrata una citazione inventata: ora il registro accetta solo i percorsi che gli strumenti scrivono (passaggi in `_octo/consultazioni/documenti-N-M.md`, report e trascrizioni delle riunioni), il testo di un passaggio è quello del file scritto dallo strumento nella vista, e dove ci sono passaggi un'intestazione di riunione non si prende. (2) Il percorso della trascrizione si legge solo dall'avviso dello strumento, all'inizio della sua risposta, e solo nella forma di una trascrizione; il file si legge dal suo posto reale (`realpath`, `O_NOFOLLOW`), mai sopra la vista, mai attraverso un collegamento, mai senza vista. (3) Uno strumento che fallisce dice solo «could not answer» con il codice, come faceva lo sportello MCP; il motivo va nel log del worker.
- **Revisione di sicurezza, rilievo residuo: corretto** (4/12/2026). Un titolo o un estratto di una riunione di Brainy con una riga `## <report di un'altra riunione>` apriva ancora una sezione falsa nella risposta di `search_meetings`. Ora lo strumento sposta di uno spazio ogni riga che comincia come un'intestazione (`inSection` in `question-tools.ts`), quindi nessun testo del servizio nomina un file. Vale anche sul desktop, che usa lo stesso strumento: lì cambia solo il testo di un estratto con una riga simile, e la sua suite resta verde.

## Verifica critica e prova su DEEM (5/12/2026)

Sessione di verifica dopo la chiusura del piano. DEEM è stato letto dalla sua cartella (`~/Documents/Projects/DEEM`, sola lettura) e importato in un Postgres di prova; l'istanza reale di Octo non è stata toccata.

### Chiamate a un modello vero: non fatte
- La credenziale indicata, `OCTO_LLM_OAUTH_TOKEN` (il token dell'abbonamento Claude), è stata sondata su `https://api.anthropic.com/v1/chat/completions` così come la manda `createChatClient` (solo `Authorization: Bearer`). Esito misurato: un modello inesistente risponde 404 (`not_found_error`), i modelli veri rispondono sempre 429 `rate_limit_error` con messaggio «Error» e senza `retry-after`. Il token è riconosciuto ma non serve i modelli a questo endpoint. Non ho aggiunto intestazioni per farlo passare da Claude Code.
- `GET /v1/models` sullo stesso indirizzo risponde 400 «anthropic-version: header is required»: con Anthropic come fornitore la pagina «Modello del server» non avrebbe il menu dei modelli. Con altri fornitori OpenAI-compatibili non è provato.
- Restano quindi **non verificati**: qualità delle risposte, `tool_choice` forzato con `reasoning_effort`, citazioni su dati veri, «Oggi», consiglio del cruscotto e deliverable sul motore nuovo, Brainy e Galley veri sul banco locale. Serve una chiave API di un fornitore OpenAI-compatibile in `.env.local` (`OCTO_LLM_API_KEY`, `OCTO_LLM_BASE_URL`).

### Difetti trovati e corretti (ognuno con il suo test, scritto prima)
- **`read_document` si fermava alle prime dieci parti** di un testo senza pagine (trascrizioni, report, note): `from` e `to` erano ignorati. Ora contano le parti, e la risposta dice quante sono (`e7a0836`).
- **Costo `null` con un nome di modello diverso da quello scelto**: se il fornitore risponde con un nome datato, il listino non lo trovava e la corsa si contava a prenotazione. Ora si prezza il modello scelto (`050b531`).
- **Token persi quando la corsa fallisce** dopo una risposta del modello (uscita non valida, tetto di giri, `finish_reason`): ora l'uso arriva al registro anche in quel caso (`050b531`).
- **L'import lasciava fuori quasi tutto il tracker.** Su DEEM: 5.416 file `.md`, importati 1.457 (posta 1.214, trascrizioni 96, report 92, documenti 55); scartati come `not_known` 3.503 file di `_octo/fonti` (ticket di ADO e Jira, pagine di Confluence) e circa 270 note del PM (`Daily Standup Meeting`, `Meetings`). Il banco aveva solo `ticket_history`, cioè i cambi di stato confermati in Octo: nessuna domanda su un ticket poteva avere risposta. Ora un ticket o una pagina consegnati da una fonte sono testi di tipo `record`, cercati da `search_records` e letti da `read_document`; una nota fuori da `_octo` è un `document`. Lo specchio delle letture del server usa la stessa regola (`f6bc4b1`).
- **Un ticket non si trovava dal suo numero** (il numero stava solo nella scheda, tolta dal testo) e gli **export del tracker** (194 su DEEM, ognuno con i ticket com'erano quel giorno) coprivano i ticket nei risultati. Ora il numero apre il testo del ticket e gli export restano fuori (`tracker_export`); i dati del sistema aziendale restano fuori (`company_data`): le cifre arrivano solo da `read_economics` e `read_hours` (`2c1d12a`).
- Dopo le correzioni l'import di DEEM porta 4.943 testi: record 3.227, mail 1.214, documenti 314, trascrizioni 96, report 92.

### Ricerca su DEEM, senza modello (misurata con le stesse query di `createPgProjectTexts.search`)
- Mail per oggetto («chiarimenti sui requisiti per il test design»): le prime cinque sono il filo giusto.
- Riunioni e note («consuntivo giornate PI6 e riallocazioni», «rischi aperti sulla virtualizzazione di Assist Energy e del data grabber»): le note giuste sono in testa.
- Ticket per numero («45235») e per titolo («US 40130 conversione unità fisiche»): il ticket giusto è primo, dopo la correzione.
- **Non corretto:** una mail non si trova dal mittente («mail di Politi…»), perché mittente e destinatari stanno nei metadati e non nel testo cercato. Il rango non tiene conto della lunghezza del passaggio.

### App web sul server di prova con DEEM (pannello del browser, senza modello)
- Accesso, «Oggi», «Chiedi», «Impostazioni» si aprono senza errori; «Modello del server» dice correttamente che il fornitore non è configurato.
- «Oggi» è vuoto ed «Evidenze per il cliente» non elenca alcun file: leggono ancora la cartella dei dati, che dopo un import è vuota. È il blocco già scritto sopra (la cartella dei dati), ma ha una conseguenza da sapere: **su un progetto importato non si può segnare nulla «per il cliente»**, quindi un deliverable per il cliente non avrebbe fonti.
- Il testo de «Il punto» dice «Claude non ha ancora letto le riunioni» anche sul server, dove il motore non è Claude.

### Suite a chiusura
- `pnpm typecheck` e `pnpm arch` puliti; `pnpm test:coverage`: 2.052 test verdi al secondo giro, copertura 97,00% righe e 89,26% rami. Al primo era caduto `packages/ui/test/hours.test.tsx` («chooses codes and people…»), che da solo passa quattro volte su quattro: instabile sotto carico, causa non misurata, non toccato.
- `pnpm lint` segnala un solo errore, di formato, in `output/forget-recent-meetings.ts` (bozza non tracciata, non mia): non toccato. Il resto del repository è pulito.
- Demo 120 (`bash demo/120-ticket-e-note-sul-banco/run.sh`).
- Il server di prova: `node deploy/prove/brainy-galley.ts [--worker] --import <cartella> <nome>` importa una cartella vera nel suo database, con tetto di 20 $ e la persona di prova tra chi può scegliere il modello.

### Il fornitore come lo usa arvel (5/12/2026, letto e non provato)
Riferimento: `brainy-org/arvel` a `3cb7e58` (`crates/llm-api`, `docs/decisions/2026-10-31-same-request-on-the-last-round.md`) e il gateway che arvel usa, `brainy-org/llm-api` a `d101f3b` (Go). **Nessuna chiamata fatta:** l'adattatore è stato allineato leggendo i due sorgenti.

Che cosa fa arvel, e che cosa è cambiato in Octo (ogni punto con il test scritto prima):
- **La credenziale.** llm-api, avviato con `CREDENTIAL_PER_REQUEST=1`, prende il Bearer della richiesta come credenziale di chi chiama: un token `sk-ant-oat…` fatto con `claude setup-token`, oppure una chiave API; e lancia la CLI ufficiale con quella. Senza `-api-key` non chiede alcun Bearer. Arvel manda il Bearer solo se ha una chiave. In Octo: `OCTO_LLM_OAUTH_TOKEN` è ora letto da server e worker ed è mandato come Bearer quando `OCTO_LLM_API_KEY` manca; senza nessuno dei due non si manda alcun Bearer. Basta l'indirizzo (`OCTO_LLM_BASE_URL`) perché il motore sia configurato. Il token non si manda mai direttamente ad Anthropic: va solo all'indirizzo scritto in configurazione.
- **Mai `tool_choice`, e la stessa richiesta a ogni giro.** Arvel non lo manda: llm-api tiene pronto un processo per la stessa riga di comando, funzioni comprese, e con `tool_choice` lo perde; in più, senza funzioni il modello imitava le chiamate come testo. In Octo `tool_choice` non esiste più nel client: quando il modello scrive invece di rispondere, `final_answer` gli è chiesta a parole una volta (poi `agent_output_invalid`); all'ultimo giro l'ultima uscita di uno strumento porta, solo in ciò che si manda, una riga che dice che non si leggerà altro. La ripetizione su 400 scritta la mattina è stata tolta: non serve più.
- **Il controllo «il server serve questo modello».** Come `serves` di arvel: un modello vale se è nell'elenco o se lo è il nome prima della `/` (`claude/sonnet`), e un fornitore che non elenca nulla è creduto sulla parola.
- **Il compose.** Il server non riceveva né l'indirizzo del fornitore né `OCTO_ENGINE_ADMINS`: in un deploy vero «Modello del server» non si poteva salvare e il motore non avrebbe mai avuto un modello. Ora `deploy/compose.yml` li passa a server e worker, e `OCTO_LLM_BASE_URL` è obbligatorio.

Per la prova con l'abbonamento, da avviare a mano: `CREDENTIAL_PER_REQUEST=1 ./llm-api -addr 127.0.0.1:8080` (gateway `brainy-org/llm-api`), poi in `.env.local` `OCTO_LLM_BASE_URL=http://127.0.0.1:8080/v1`; `OCTO_LLM_OAUTH_TOKEN` c'è già. Modelli: `claude/sonnet`, `claude/haiku`, `claude/opus`.

Non allineato ad arvel, e perché:
- **Formato Responses e sonda del formato**: Octo parla solo Chat Completions, che llm-api serve.
- **Streaming**: arvel lo usa per la voce; Octo aspetta la risposta intera, con 3 minuti per richiesta. Una bozza lunga attraverso la CLI può superarli: da misurare.
- **Tetti di arvel sulla storia** (tre giri di strumenti tenuti, 32.000 caratteri): Octo tiene i suoi, calcolati dalla finestra.
- llm-api ignora `max_tokens` e non dà il costo: una corsa attraverso il gateway si conta a prenotazione, salvo mettere il modello nel listino.

Da decidere, non tecnico: `architettura-server.md` dice che l'abbonamento di una persona non è utilizzabile da un server. Per una prova in locale con il proprio abbonamento la scelta è di chi lo possiede; per il server condiviso resta da verificare sul contratto.

### Prova con un modello vero attraverso llm-api (5/12/2026, dal browser)

La sezione «Chiamate a un modello vero: non fatte» qui sopra è superata da questa. In `~/dev/llm-api` ora c'è il gateway di arvel (`brainy-org/llm-api`, Go, `d101f3b`), avviato con `CREDENTIAL_PER_REQUEST=1` su `127.0.0.1:8080`; Octo lo raggiunge con `OCTO_LLM_BASE_URL=http://127.0.0.1:8080/v1` e `OCTO_LLM_OAUTH_TOKEN` come Bearer. Server di prova: `node deploy/prove/brainy-galley.ts --worker --import ~/Documents/Projects/DEEM DEEM`. Modelli: `claude/sonnet` (standard), `claude/opus` (forte).

| Prova | Esito |
|---|---|
| «Modello del server» | il menu elenca i modelli del gateway; salvataggio riuscito |
| «Chiedi», documento a pagine (SoW PI7) | risposta con date, sprint e ambito; 6 citazioni riscontrate dall'app |
| «Chiedi», domanda di seguito (confronto con PI6) | usa la conversazione; 11 citazioni |
| «Chiedi», mail (Data Quality & Alerting) | mittente, data, richieste; 4 citazioni |
| «Chiedi», ultimi daily | prima della correzione si fermava al 25/11; dopo: 1/12, 30/11, 27/11 con 18 citazioni |
| «Chiedi», senza risposta nei dati (penale di PI7) | dice che non la trova, nessuna cifra inventata |
| Deliverable interno (verbale del daily del 30/11) | scritto da `claude/opus`, un giro, citazioni numerate |
| Deliverable per il cliente, nessuna fonte «cliente» | bozza vuota, nessuna fonte interna usata, rilettura critica «da correggere» |
| Deliverable per il cliente, SoW e Technical Proposal di PI7 segnati «cliente» | mail con 20 citazioni; nel record salvato compaiono solo quei due documenti; i blocchi dei daily, chiesti apposta, non sono entrati |
| Galley vero | 1 ricerca, 8 passaggi, risposta con fonti |
| Brainy vero | dopo «Leggi ora» (119 riunioni lette, nessuna spesa sul modello): 1 ricerca, 8 riunioni, 1 trascrizione letta, 22 citazioni |

Riscontri fatti a mano sui file di DEEM: SoW PI7 p. 3, la mail del 14/9, tre punti dei verbali del 27/11, 30/11 e 1/12. Le altre citazioni le ha riscontrate solo l'app. Ogni risposta di «Chiedi» è arrivata in meno di un minuto (stima dagli orari a schermo), un deliverable in due o tre minuti.

**Difetti trovati dalla prova e corretti** (ognuno con il suo test):
- I riquadri sotto «Deleghe» in «Impostazioni» di un progetto condiviso («Ticket», «Evidenze per il cliente», «Regole del progetto», «Modello del server») erano schiacciati a 2 px: non si vedevano. `a587447`.
- Una riunione entrava nei testi senza data: ora la prende dal nome della cartella. `9862df2`.
- Il banco non sapeva dire quali mail e riunioni sono le ultime (la ricerca ordina per parole): nuovo strumento `list_recent`. `d4adcff`.
- Un testo portato da una cartella non si poteva segnare «per il cliente»: il pannello elencava solo il registro delle acquisizioni e la classificazione rispondeva `evidence_not_found` pur aggiornando il testo. Ora il pannello legge `GET /evidence/classes` (registro più testi). `9b86a9b`.

**Non provabile su un progetto importato:** «Oggi» resta vuoto e «Leggi ora» risponde che si fa dall'app sul computer; il cruscotto chiede una lettura del tracker con la credenziale della persona.

**Aperto, non corretto:**
- Il gateway non riporta il costo, e i token solo ogni tanto (una corsa su cinque nel primo giro): ogni corsa è contata a prenotazione, 0,50 $. Somma delle prenotazioni della giornata, su più avvii: circa 6 $ su 20 (provvisorio, sommato a mano).
- La scheda di una fonte dice «data non nota» anche per una mail che la data ce l'ha.
- La risposta su Galley mostra «10 punti da controllare» su 14 fonti invece di «citazioni riscontrate»: non indagato.
- Non verificato se «Leggi ora» abbia avviato lo smistamento in Brainy, né se i rilievi della rilettura critica siano fondati.
- Il database della prova è nuovo a ogni avvio: modello, classi e collegamenti vanno rifatti.
- Suite completa a chiusura (su `4b79f25`): 2.060 test verdi in 177 file, 97,01% righe e 89,33% rami; `pnpm typecheck` e `pnpm arch` puliti; `pnpm lint` segnala solo il formato di `output/forget-recent-meetings.ts`, bozza non tracciata e non toccata.
