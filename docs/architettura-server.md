# Octo su un server condiviso: architettura e piano (A0–A12)

Approvato dal PM il 21/11/2026, dopo il confronto con il repository al commit `37bd9a1`. È il documento da cui si lavora: un incremento alla volta, nell'ordine di §9. Lo stato di ogni incremento è in [roadmap.md](roadmap.md) («Stato del piano A0–A12»); ciò che il codice non può chiudere da solo è in [verifiche-da-fare.md](verifiche-da-fare.md); ciò che va chiesto all'IT è in [richiesta-it-server.md](richiesta-it-server.md).

Il gateway dei modelli (`llm-gateway`) ha un piano suo, in un altro repository: qui c'è solo ciò che Octo gli chiede prima di adottarlo (§15).

## Contesto

Octo oggi è un'app Electron: un progetto è una cartella del computer, Claude Code gira sul seat del PM, lo stato condiviso passa da OneDrive con «vince l'ultima». L'obiettivo è uno spazio di lavoro condiviso per PM e responsabili di BU, usabile da telefono a PC spento, con modifiche concorrenti protette, permessi veri e letture delle fonti che non dipendono dal computer di nessuno.

La prima stesura del piano reggeva su separazione server/worker/Electron, riconciliazione delle fonti e riuso di `domain` e `application`. Non reggeva su otto punti, corretti qui:

| # | Che cosa non reggeva | Correzione |
|---|---|---|
| 1 | Motore AI sostituito in silenzio da recupero full-text + modello: la forma di octobrief, scartata dalla roadmap | Il motore resta **l'agente Claude su una cartella del progetto**, tenuta dal server |
| 2 | Sparivano catalogo dei deliverable, script nel recinto, memoria curata, «Chiudi la giornata» | Tutto resta: girano sul server con lo stesso codice (`AgentRunner`, `ScriptRunner`, catalogo) |
| 3 | Due verità (cartella e Postgres) non conciliate | Regola unica, §2 |
| 4 | Credenziali delle fonti per il worker non definite | Personali, cifrate sul server (§5) |
| 5 | Regola NetSuite «solo il project manager» contro ruolo BU e co-assegnati | Autorizzazione del server: NetSuite, Entra, deleghe (§4) |
| 6 | Tetto di 50.000 righe ignorato | Tetto a parte per il server (§8) |
| 7 | Diagramma incoerente | Rifatto (§1) |
| 8 | Seat personale non utilizzabile da un server | Credenziale a consumo dietro un indirizzo configurabile; llm-gateway esteso come progetto a parte (§15) |

## Decisioni prese (21/11/2026)

| Tema | Decisione |
|---|---|
| Motore AI | Agente Claude in sola lettura sulla cartella `_octo/` del progetto, sul server. Postgres non è l'archivio delle evidenze |
| Dove gira Claude | Sempre sul server, anche per le richieste dal desktop. Costo a consumo, misurato nel pilota, con tetto per utente |
| Electron | Client del server per i progetti condivisi, più acquisizione delle fonti locali (posta, Verbale, documenti) |
| Hosting | Container portabili (Docker Compose), prima installazione su una VM; host definitivo quando risponde l'IT |
| Gateway LLM | Nel pilota nessun gateway: indirizzo e credenziale del provider sono configurazione. **llm-gateway** diventa un progetto completo e multi-provider, con un piano suo, nel suo repository; Octo lo adotta quando supera la prova d'arresto. Scartati: Claude apps gateway (nessun token di servizio), LiteLLM (due compromissioni della catena di rilascio nel 2026), Bifrost e Portkey (non necessari) |
| Brainy | **Nel piano dal 4/12/2026** (§18). Il 21/11 era fuori perché le pagine non avevano data né versione; dal 3/12 le hanno (`edited_at` per riga, `revision` per pagina) |
| Credenziali delle fonti | Personali di ogni PM, custodite cifrate sul server |
| API | Fastify; le operazioni di `OctoApi` esposte in HTTP con gli stessi schemi zod, più eventi (SSE) |
| Dati e code | PostgreSQL con Kysely; code e pianificazione con pg-boss (nessun Redis) |
| Telefono | Web app installabile (PWA): la stessa interfaccia React |
| Tetto del codice | 50.000 righe per pacchetti condivisi e desktop; **12.000** a parte per i programmi del server |
| Ruoli | PM da NetSuite, responsabile di BU da Entra ID, co-assegnazioni e subentri come deleghe in Octo |

Decisioni della roadmap che questo piano rovescia, da riscrivere in `docs/roadmap.md` nell'incremento A0: «Server: solo per la memoria distillata», «Modello: Claude Code sul seat di ciascun PM», «la cartella del progetto è la fonte di verità» (resta vero, ma la cartella sta sul server), «Un progetto è una cartella del computer» (`PRODUCT.md`).

---


## 1. Architettura

```mermaid
flowchart TD
    Phone["Web app installabile (telefono, browser)"] -->|HTTPS + token Entra| API
    Desktop["Electron: stessa interfaccia + acquisizione locale"] -->|HTTPS + token Entra| API
    Desktop -.->|legge| Local["Posta, Verbale, documenti locali"]
    subgraph Server["Server Octo (container)"]
        API["API Fastify: autorizzazione a ogni richiesta"]
        Worker["Worker: letture pianificate, agente Claude"]
        DB[("PostgreSQL: stato, permessi, revisioni, code")]
        Vol[("Volume: cartelle dei progetti + revisioni")]
        API --> DB
        API --> Vol
        Worker --> DB
        Worker --> Vol
    end
    Worker -->|sola lettura| Trackers["Jira, Azure DevOps, Confluence"]
    Worker -->|indirizzo configurabile| LLM["Provider LLM (poi llm-gateway)"]
    Remote["Lettore remoto DWSI (rete aziendale)"] -->|HTTPS in uscita, token di servizio| API
    Remote -.->|sola lettura| DWSI["Warehouse NetSuite"]
```

Chi pubblica da fuori (Electron, lettore DWSI) usa **un solo contratto di ingestione** sull'API e non vede mai Postgres.

| Programma | Dove | Responsabilità |
|---|---|---|
| `apps/server` | container | API, autenticazione, autorizzazione, ingestione, eventi, serve la web app |
| `apps/worker` | stesso container, altro comando | consumatori pg-boss: letture pianificate, esecuzioni dell'agente, proiezioni nella cartella. Con `--remote` è il lettore DWSI che parla solo con l'API |
| `apps/web` | file statici | l'interfaccia React compilata per il browser |
| `apps/desktop` | Mac e Windows | guscio dell'interfaccia, accesso, acquisizione locale, aggiornamenti |
| `packages/ui` | — | l'interfaccia, spostata da `apps/desktop/src/renderer`, con trasporto intercambiabile |
| `packages/persistence` | — | adattatori Postgres (Kysely) delle porte di `application`, migrazioni |
| `packages/domain`, `application`, `connectors`, `infrastructure` | — | come oggi; si aggiungono le regole di §2–6 |

Regole di dipendenza da aggiungere a `.dependency-cruiser.cjs`: `packages/ui` non conosce Node né Electron; `packages/persistence` conosce solo `application` e `domain`; `apps/web` conosce solo `packages/ui`.

## 2. Una sola verità per ogni cosa

| Cosa | Autorevole | Copia |
|---|---|---|
| Evidenze (posta condivisa, riunioni, documenti, file dei tracker, memoria curata approvata) | **Cartella del progetto sul volume del server** (`_octo/` com'è oggi) | Postgres ne tiene il registro: id stabile, revisione, impronta SHA-256, classe, acquisizione di origine |
| Stato condiviso (punti aperti, decisioni, rischi, attività di «Oggi» del progetto, bozze e approvazioni, impostazioni del progetto) | **Postgres**, ogni record con versione, autore, storico | **Proiezione a senso unico** nella cartella (`_octo/progetto/*.md`) dopo ogni scrittura, così l'agente continua a leggerla e citarla |
| Stato personale (cronologia delle domande, giudizi e rinvii di «Oggi») | Postgres, per utente | nessuna |
| Ticket, ore, ordini, fatture | Tracker e DWSI | file nella cartella + tabelle di riconciliazione (§6) |

- **Revisioni.** Quando un file della cartella viene riscritto, il contenuto precedente resta in un archivio per impronta fuori dall'albero che l'agente vede. Una citazione salva `(id evidenza, revisione, frase)`: dal telefono si apre il passaggio di quella revisione, e se è superata lo dice.
- **Conflitti.** Ogni scrittura sullo stato condiviso porta la versione letta. Se è cambiata, il caso d'uso restituisce l'errore di dominio `Conflict` con le due versioni; l'interfaccia le mostra e chiede quale tenere; lo storico conserva autore ed esito. Lo stesso vale per l'approvazione di una bozza.
- **Porte da estendere** in `packages/application/src/ports.ts`: `OpenPointStore`, `RiskRegisterStore`, `TodayStore`, `TeamStore`, `PreferencesStore`, gli store delle impostazioni e dei deliverable ricevono la versione attesa. Gli adattatori su file di oggi restano per il modo locale fino ad A12.

## 3. Motore AI sul server

> **Superato in parte dal §20 (piano A14, 4/12/2026).** Sul server il motore diventa un'API OpenAI-compatibile chiamata dal worker, con gli strumenti del banco su Postgres al posto della cartella e i calcoli in gVisor. Oggi con `OCTO_ENGINE=openai` lo usa «Chiedi»; deliverable, «Oggi», chiusura del giorno e consigli del tracker restano sul runner descritto qui finché non hanno il loro adattatore (`docs/esiti-a14.md`).

- **Stesso runner.** Si riusa l'adattatore di `packages/infrastructure/src/claude` (Claude Code da riga di comando, modalità ristretta, soli Read, Grep, Glob) in un container Linux. Oggi toglie dall'ambiente le variabili `ANTHROPIC_*`: sul server riceve invece indirizzo e credenziale dalla configurazione (`OCTO_LLM_BASE_URL`, segreto del provider). L'Agent SDK è equivalente e resta l'alternativa se la prova S1 fallisce.
- **Esecuzioni in coda.** Ogni richiesta (Chiedi, bozza, rilettura critica, valutazione di «Oggi», chiusura della giornata) è un lavoro pg-boss con concorrenza limitata; l'avanzamento arriva via SSE. *Com'è fatto (A6):* il worker è un secondo punto d'ingresso dello stesso pacchetto del server (`apps/server/src/worker.ts`, immagine `--target worker`), non un pacchetto `apps/worker`: condivide configurazione e cablaggio, ed è il solo container con Claude Code e con le opzioni del recinto.
- **Che cosa può leggere.** L'agente vede la cartella del progetto meno i percorsi esclusi per quella esecuzione. Le esclusioni si calcolano da due regole distinte:
  1. *consultabile* da chi chiede (ruolo, §4);
  2. *inviabile al provider* (per fonte, deciso dal PM titolare; predefinito sì per le fonti di oggi, no per `.riservato/`).
- **Destinatario.** Ogni evidenza ha una classe: `interna` o `cliente`. Un SAL per il cliente gira con le evidenze `interna` escluse, e il controllo delle citazioni rifiuta una fonte esclusa.
- **Controllo delle citazioni.** Invariato (`domain/answer.ts`, `EvidenceReader`), con in più la revisione.
- **Registro d'uso e tetti.** Tabella `llm_usage` (utente, progetto, scopo, modello, token, costo stimato). Prima di ogni esecuzione si riserva una quota; oltre il tetto mensile dell'utente la richiesta è rifiutata con un errore suo. Il messaggio «limite d'uso» di oggi si riusa.
- **Recinto.** «Con calcoli» e gli script dei deliverable girano sul server solo se la sandbox di Claude Code parte nel container (prova S2). Se non parte, sul server non sono offerti: stessa regola di oggi («senza sandbox Octo rifiuta»). *Esito (21/11/2026):* la sandbox parte, ma non impedisce a una corsa con calcoli di leggere le cartelle degli altri progetti; deciso il 21/11/2026 che nel pilota il server resta senza calcoli: «Con calcoli» e gli script dei deliverable restano del desktop (`prove-arresto.md`, S2, quarto esito).

## 4. Identità e autorizzazione

- **Token.** L'API accetta un token di accesso Entra con destinatario l'API di Octo; verifica firma, emittente, destinatario, scadenza e organizzazione riusando `packages/infrastructure/src/entra`. Web: codice di autorizzazione con PKCE nel browser (client pubblico). Desktop: flusso di oggi, con in più lo scope dell'API.
- **Ruoli.**

| Ruolo | Da dove | Che cosa vede e fa |
|---|---|---|
| PM titolare | NetSuite: project manager di almeno una commessa del progetto | tutto il progetto, Commessa compresa; approva; concede e revoca deleghe; decide che cosa è inviabile al provider |
| PM delegato | delega del titolare registrata in Octo, fino a revoca; cade se il titolare non lo è più | come il titolare, tranne delegare |
| Responsabile di BU | ruolo dell'app in Entra ID (assegnato a un gruppo) | scheda di progetto e indicatori dei progetti della BU; niente documenti, Chiedi o funzioni operative senza un'assegnazione |

- **Dove si decide.** Una porta `AccessPolicy` in `application`, regole pure in `domain/access/`. Ogni operazione dell'API dichiara l'azione che richiede; nessun handler decide da sé.
- **NetSuite.** La regola del connettore (`connectors/src/dwsi/views.ts`) resta come verifica di titolarità. Chi vede i dati lo decide il server.
- **Revoca.** Vale subito per ricerca, cronologia, bozze, citazioni e collegamenti diretti: ogni lettura ripassa da `AccessPolicy`. Sul desktop, che è un client, non resta nulla da cancellare (chiude la domanda aperta di `identita-e-login.md`).
- **Audit.** Tabella append-only: chi, quale azione, su quale progetto, esito.

## 5. Credenziali delle fonti

- Ogni PM inserisce le proprie (token Jira e Confluence, PAT di Azure DevOps). Stanno in `source_credentials` (utente, progetto, fonte), cifrate con AES-256-GCM e chiave dati avvolta da una chiave principale che arriva dall'ambiente o dall'archivio dei segreti dell'host. Mai restituite al client, mai nei log.
- Il worker legge a nome di chi ha dato la credenziale. Vale la regola di oggi: «chi arriva dopo prosegue» dallo stesso cursore.
- Una credenziale scaduta ferma la fonte con il nome di chi deve rinnovarla; va distinta da «lettura riuscita senza novità».
- Quando un PM perde il ruolo, le sue credenziali per quel progetto si cancellano.
- **DWSI.** L'utente di sola lettura del warehouse sta sull'host del lettore remoto, non sul server.

## 6. Acquisizione e riconciliazione

- **Contratto di ingestione** (Electron, lettore remoto, upload di un export): apri acquisizione (id, fonte, modalità, periodo) → carica le parti (idempotente per id e impronta) → conferma. La pubblicazione è atomica: fino alla conferma resta in vista l'ultima valida. Un nuovo tentativo riusa lo stesso id.
- **Flusso:** ricezione → validazione → riconciliazione → pubblicazione → cursore. Per un periodo DWSI la conferma arriva solo con tutte le viste necessarie.
- **Tabelle:** `acquisitions` (progetto, istanza, modalità, periodo, esito, scarti, cursore), `tickets` (istanza del tracker + id esterno), `ticket_events` (origine, id o impronta, data dell'evento, data di acquisizione, campi con tre stati: omesso, valorizzato, cancellato).
- **Riconciliazione** in `domain/tracker/`: precedenza per campo fra le fonti, configurata per progetto, sulla data dell'evento e non su quella di caricamento. Identità, data o precedenza ambigue producono una discrepanza mostrata al PM. Un'assenza in un export parziale o in una notifica non è una cancellazione.
- **Connettori** (`packages/connectors`): invariati. Cambia solo dove scrive `delivery.ts`.
- **Posta.** Entra da sola solo quella dei canali dedicati al progetto (cartella di posta o indirizzo indicati dal PM). Il resto che le regole trovano viene proposto sul desktop e sale solo con «Condividi». La corrispondenza personale non lascia il computer. Su Windows resta ferma alla risposta dell'IT (`docs/richiesta-it-posta.md`); intanto vale l'import di un messaggio scelto (file `.eml` o `.msg`).
- **Scritture sui tracker.** Si aggiunge una sola operazione esplicita oltre alla creazione di oggi: il cambio di stato di un ticket Jira. Octo propone, il PM conferma, Octo rilegge il ticket e registra l'esito esterno a parte da quello del punto aperto; con esito incerto rilegge prima di ripetere. Come oggi, un client che può fare solo quella chiamata.

## 7. Interfaccia

- `apps/desktop/src/renderer` diventa `packages/ui`. `OctoApi` (`apps/desktop/src/shared/api.ts`) si divide in due: le operazioni del server e `DesktopApi` (finestre di scelta dei file, permessi del disco, aggiornamenti, acquisizione locale). La web app non ha `DesktopApi` e l'interfaccia nasconde ciò che ne dipende.
- Trasporto HTTP: `fetch` più `EventSource`, stessi schemi zod di `ipc.ts`, errori come codici (già così).
- Telefono: larghezza minima 360 punti. Nel pilota: «Oggi», «Chiedi», «Cruscotto», «Commessa», punti aperti, lettura di una citazione, approvazione di un SAL. «Impostazioni» e la configurazione delle fonti restano a schermo largo.
- Schermate nuove nello stile di Octo, nomi registrati in `docs/glossario.md`: conflitto fra due modifiche, deleghe, scheda BU, caricamento di un export con mappatura delle colonne.

## 8. Tetto del codice

- **Condiviso e desktop** (`packages/{domain,application,connectors,infrastructure,ui}/src`, `apps/{desktop,web}/src`): 50.000 righe; interfaccia (`packages/ui` + `apps/desktop/src` + `apps/web/src`) 20.000.
- **Server** (`apps/server/src`, `apps/worker/src`, `packages/persistence/src`): 12.000 righe.
- **Misura**: `bash scripts/measure-lines.sh` stampa i tre conti (stessa regola di sempre: `.ts` e `.tsx`, senza righe vuote e senza commenti). Sostituisce il comando unico della roadmap, che contando `apps/*/src` metterebbe il server nel tetto dei 50.000.
- **Misura all'apertura (21/11/2026, `main` a `37bd9a1`)**: **46.888** in tutto, **19.491** di interfaccia, 0 di server. Il piano era stato scritto sull'ultima misura della roadmap (46.201 e 18.843, del 19/11/2026): la revisione delle schermate delle demo 78-85 ha aggiunto circa 650 righe di interfaccia che il piano non contava.
- **Stima delle aggiunte al conto condiviso**: circa 1.550 righe di dominio e casi d'uso e 1.300 di interfaccia. Il totale resta sotto 50.000 (circa 49.700).
- **Misura alla chiusura di A5 (21/11/2026): 48.262 di condiviso e desktop, 19.959 di interfaccia, 1.063 di server.** Da A0 il conto condiviso è cresciuto di 1.374 righe in cinque incrementi; la stima del piano per tutto il lavoro era circa 2.850. Restano 1.738 righe per A6-A11, che portano registro d'uso, cassaforte delle credenziali, deleghe, riconciliazione dei ticket e deliverable sul server: a questo passo il tetto di 50.000 si supera prima di A12, quando esce il modo locale. È una scelta del PM, da prendere prima di A6 (presa: vedi sotto).
- **Deciso il 21/11/2026: tetto provvisorio del conto condiviso fino ad A12, a 51.500 righe.** Il PM ha scelto il tetto provvisorio; la cifra è proposta alla chiusura di A6 sulla misura vera (48.753: A6 ha aggiunto 491 righe, e restano A7-A11). Vale la stessa ragione dell'interfaccia: il codice del modo locale esce solo in A12. Alla chiusura di A12 il tetto torna a 50.000 e la misura finale lo deve rispettare.
- **Misura alla chiusura di A6 (21/11/2026): 48.753 di condiviso e desktop, 20.075 di interfaccia, 1.544 di server.**
- **Misura alla chiusura di A7 (21/11/2026): 49.269 di condiviso e desktop, 20.077 di interfaccia, 2.058 di server.** A7 ha aggiunto circa 520 righe al conto condiviso: con A8-A11 ancora da fare e lo stesso passo si arriva a ridosso del tetto provvisorio di 51.500.
- **Deciso il 22/11/2026: A12 non si chiude togliendo il modo locale com'è oggi.** Alla chiusura di A11 il server serve «Oggi» (in lettura, più i punti aperti), «Chiedi» e «Deliverable»; Cruscotto, Commessa, Ore, Previsionale e le impostazioni delle fonti stanno solo sul desktop, e toglierli cancellerebbe funzioni. Prima si portano le sezioni sul server, una alla volta (righe A12.x della roadmap); il modo locale esce e i tetti tornano a 50.000 e 20.000 solo quando ciò che resta sul desktop è ciò che deve restarci (i calcoli e le letture del computer).
- **Deciso in autonomia il 21/11/2026 (A9): chi crea un progetto condiviso.** Il piano non lo diceva. Lo crea chi lo condivide dal proprio computer, indicando le commesse: ne è il primo titolare finché il lettore remoto non dice chi è project manager di quelle commesse in NetSuite; da allora i titolari sono quelli, chiunque l'abbia creato. Una commessa è di un solo progetto condiviso. *Rischio accettato:* il server non può verificare alla creazione che chi crea gestisca davvero quelle commesse (NetSuite lo sa solo il lettore remoto). Chi indica una commessa non sua non vede nulla di altrui: il progetto nasce vuoto, e alla lettura successiva il lettore remoto scrive i titolari veri prima di pubblicare qualunque dato, togliendo lui. Resta che la commessa risulta presa finché qualcuno non la libera a mano; ogni creazione è nel registro di audit con chi l'ha fatta.
- **Deciso il 21/11/2026, alla chiusura di A7: i tetti provvisori salgono a 53.000 (condiviso e desktop) e 22.000 (interfaccia) fino ad A12.** Alla chiusura di A12 tornano a 50.000 e 20.000 e la misura finale li deve rispettare.
- **Deciso il 21/11/2026: tetto provvisorio dell'interfaccia a 21.000 righe fino ad A12.** Con la misura vera l'interfaccia arriva a circa 20.800, non a 20.150, e il rimedio previsto (A9 prima di A10, perché A9 toglie gran parte di `ipc.ts` e `main.ts`) non regge insieme alla regola della transizione di §9: fino ad A12 il desktop tiene il modo locale, quindi quel codice esce in A12. Alla chiusura di A12, tolto il modo locale, il tetto torna a 20.000 e la misura finale lo deve rispettare. `scripts/measure-lines.sh` stampa il tetto provvisorio.

- **Deciso il 4/12/2026: il tetto delle righe è sospeso.** Con Brainy e Galley (§18) il conto condiviso supera i 53.000 provvisori. `scripts/measure-lines.sh` continua a stampare i tre conti, senza tetto; un tetto nuovo si decide alla chiusura di A13.

## 9. Incrementi

**Rami (deciso il 21/11/2026).** Tutto il piano vive sul ramo di integrazione `feat/server-architecture`, creato da `main`. Ogni incremento ha un ramo suo creato da quello di integrazione e ci rientra alla chiusura. In `main` si entra una volta sola, alla fine di A12, con una pull request. Le correzioni fatte su `main` nel frattempo si portano nel ramo di integrazione con un merge, mai al contrario.

Regole di lavoro (`CLAUDE.md`, `docs/roadmap.md`): test scritti insieme al codice ma suite lanciata solo alla chiusura; demo in `demo/NN-<slug>/` da **86**; misura delle righe; ciò che chiede l'IT, il pilota o giorni di calendario va in `docs/verifiche-da-fare.md` e l'incremento risulta «codice chiuso, criterio da verificare».

| # | Incremento | Contenuto | Criterio di uscita |
|---|---|---|---|
| A0 | Decisioni e richieste | Solo documenti: `docs/architettura-server.md` (questo piano, in italiano), decisioni rovesciate in `roadmap.md`, decisioni aperte chiuse in `PRODUCT.md`, `docs/richiesta-it-server.md` (elenco in §11) | documenti scritti; richiesta pronta da mandare |
| A1 | Prove d'arresto | S1–S4 (§10), fuori dalla suite come `pnpm test:recinto` | esito scritto per ciascuna; S1 fallita ferma il piano |
| A2 | Scheletro del server | `apps/server` (Fastify, composition root), `packages/persistence` (Kysely, migrazioni), accesso con l'Entra finto di `demo/lib`, `AccessPolicy`, audit, `deploy/compose.yml` | elenco dei progetti via HTTP solo per chi ha un ruolo; un utente di un'altra organizzazione è rifiutato |
| A3 | Interfaccia condivisa | `packages/ui`, divisione di `OctoApi`, trasporto HTTP, `apps/web`, PWA | «Oggi» di un progetto di prova letto dal telefono (Playwright a 390×844) e dal desktop, stessa interfaccia |
| A4 | Ingestione e cartella sul server | contratto di ingestione, registro delle evidenze e revisioni, importatore di un progetto esistente | il progetto «Aurora» importato: conteggi uguali, collegamenti validi, ripetere l'import non duplica |
| A5 | Stato condiviso con versioni | adattatori Postgres per punti aperti, decisioni, rischi, attività; proiezione nella cartella; schermata del conflitto; storico | due utenti cambiano lo stesso punto: entrambi vedono il conflitto, lo storico dice chi ha scelto |
| A6 | Motore sul server | coda delle esecuzioni, runner con credenziale a consumo, esclusioni, revisione nelle citazioni, registro d'uso e tetto | una domanda dal telefono con citazione verificata e passaggio apribile; oltre il tetto la richiesta è rifiutata; dopo una revoca cronologia e citazioni non si aprono |
| A7 | Letture a PC spento | cassaforte delle credenziali, pianificazione pg-boss per Jira, Azure DevOps, Confluence; cambio di stato su Jira con conferma e rilettura | a desktop chiuso i file della fonte si aggiornano; token scaduto e «nessuna novità» sono stati diversi |
| A8 | DWSI e BU | worker `--remote`, pubblicazione atomica del periodo, deleghe, ruolo BU, scheda e indicatori calcolati dal codice | connessione interrotta a metà: resta il periodo precedente e il nuovo tentativo non duplica; il responsabile di BU vede gli indicatori e non i documenti |
| A9 | Desktop come client | progetti condivisi serviti dal server; acquisizione locale di posta (canali dedicati e «Condividi»), Verbale e documenti via ingestione | una riunione esportata da Verbale si legge dal telefono; una mail personale non sale |
| A10 | Export e riconciliazione | caricamento con mappatura delle colonne, anteprima, validazione, scarti; precedenza per campo; discrepanze; notifica Freshservice come evento parziale | API, export e mail sullo stesso ticket: un solo ticket, precedenza spiegata, storico ricostruibile anche fuori ordine |
| A11 | Deliverable e SAL | catalogo, bozza, rilettura critica e approvazione sul server con versione; SAL che conserva revisione e riferimenti; Word | un SAL per il cliente con le sole evidenze `cliente`, verificato e approvato dal telefono |
| A12 | Chiusura del pilota | le sei prove di §12; un progetto reale migrato; rimozione del modo locale e degli adattatori su file non più usati; misura finale | ogni prova ha un esito scritto; i due tetti rispettati |

Scostamento dal piano originale: il primo dato del pilota è l'import di un progetto esistente (A4), non un export del tracker (A10), perché costa meno e prova prima la parte più rischiosa.

**Transizione.** Fino ad A12 il desktop tiene due tipi di progetto: locale (com'è oggi, per DEEM e Petrolvalves in uso quotidiano) e condiviso. Un progetto passa al server solo dopo che l'importatore ha verificato conteggi, collegamenti e citazioni. Non toccare `~/Documents/Projects/` né lo stato dell'app installata senza chiedere.

## 10. Prove d'arresto (A1)

| # | Prova | Se fallisce |
|---|---|---|
| S1 | Il runner di oggi, in un container Linux con credenziale a consumo, risponde su «Aurora» con citazioni verificate; i token usati si leggono dal risultato | si prova l'Agent SDK; se fallisce anche quello il piano si ferma |
| S2 | La sandbox di Claude Code parte nel container e la prova ostile di `pnpm test:recinto` passa | «Con calcoli» e script non offerti sul server nel pilota |
| S3 | Token di accesso per l'API ottenuto da browser e da desktop contro l'Entra finto, rifiutato se falsificato o di un'altra organizzazione | si rivede il flusso prima di A2 |
| S4 | Accesso Entra vero da un telefono non gestito | dipende dall'IT: in `verifiche-da-fare.md` |

## 11. Da chiedere all'IT (`docs/richiesta-it-server.md`)

1. Registrazione Entra: scope dell'API di Octo, indirizzo di ritorno per la web app, un ruolo dell'app per i responsabili di BU assegnato a un gruppo, accesso da telefono non gestito.
2. Un host per i container raggiungibile dai telefoni, e uno nella rete da cui si raggiunge DWSI senza la VPN di un PM (può essere lo stesso).
3. Raggiungibilità dei tracker dei clienti dall'host.
4. Provider LLM approvato per i dati dei clienti e relativo contratto a consumo.
5. Posta su Windows: resta la richiesta già scritta.

## 12. Prove del pilota

| Prova | Risultato atteso |
|---|---|
| PC del PM spento | Il telefono legge i dati pubblicati; Jira e DWSI si aggiornano dai worker |
| Outlook senza `Mail.Read` | Un messaggio scelto entra da Mac e da Windows; la copertura automatica è misurata a parte |
| API, export e mail sullo stesso ticket | Un solo ticket, precedenza spiegabile, storico ricostruibile |
| Rete interrotta durante DWSI | Resta il periodo precedente; il nuovo compare solo intero; nessun duplicato |
| Conflitto e revoca | Due PM vedono il conflitto; dopo la revoca ricerca, cronologia, bozze e collegamenti rispettano il nuovo perimetro |
| SAL per il cliente | Ogni affermazione principale porta a un'evidenza condivisibile, verificabile prima di approvare |

## 13. File e codice da riusare

- `apps/desktop/src/shared/api.ts`, `apps/desktop/src/main/ipc.ts`: contratto e schemi zod, base delle rotte HTTP.
- `apps/desktop/src/main/main.ts`: composition root di oggi, modello per quello del server.
- `packages/application/src/ports.ts`: le porte da implementare su Postgres.
- `packages/infrastructure/src/claude`, `src/entra`, `src/extract`, `src/fs`: riusati dal server.
- `packages/connectors/src/{jira,ado,confluence,dwsi}`, `delivery.ts`, `safe-http.ts`, `net-guard.ts`: invariati.
- `demo/lib/fake-*.ts`, `packages/connectors/test/support/`: sistemi finti per demo e test; `scripts/db-setup.sh` per il Postgres di prova.
- `.dependency-cruiser.cjs`, `vitest.config.ts`: da estendere ai pacchetti nuovi (copertura ≥ 80% anche lì).

## 14. Verifica

Alla chiusura di ogni incremento, non a ogni giro:

```bash
pnpm typecheck && pnpm lint
pnpm db:setup && pnpm test:coverage          # soglia 80%, pacchetti nuovi compresi
docker compose -f deploy/compose.yml up -d   # server, worker, Postgres
bash demo/NN-<slug>/run.sh                   # la demo dell'incremento, dati sintetici
pnpm e2e:web                                 # da aggiungere in A3: Playwright a 390×844 e 1280×860
```

Per ogni incremento: test unitari per dominio e casi d'uso, test di integrazione degli adattatori Postgres contro il database di prova, `COPIONE.md` da cinque minuti, riga in `demo/README.md`, misura delle due soglie di righe.

## 15. Che cosa Octo chiede a llm-gateway prima di adottarlo

> **Nota del 4/12/2026 (§20).** Con il motore nuovo il gateway deve parlare il protocollo Chat Completions (OpenAI-compatibile), con `tools`, `tool_choice` imposto e l'uso con i token in cache; i punti sotto che nominano il runner di Claude Code valgono finché quel runner resta sul server.

Nel pilota non c'è nessun gateway: indirizzo e credenziale del provider sono configurazione del server. `llm-gateway` (repository a parte, piano suo) entra quando supera questa prova d'arresto, su dati sintetici:

1. il runner di Octo lavora attraverso il gateway cambiando solo l'indirizzo: strumenti, streaming, cache del prompt visibile nell'uso, un valore `anthropic-beta` sconosciuto arriva intatto;
2. budget superato → errore con codice stabile, che Octo mostra come «limite d'uso»;
3. il registro del gateway coincide con l'uso dichiarato dal provider entro una tolleranza fissata;
4. nessun corpo di richiesta nei log.

Riferimento per ciò che un gateway deve inoltrare: https://code.claude.com/docs/en/llm-gateway-protocol.md

## 16. Rilievi all'apertura (21/11/2026)

Che cosa, guardando il codice di oggi, non torna con A0 e A1. Nessuno ferma il piano; il primo chiede una decisione.

1. **Tetto dell'interfaccia** (§8): la misura vera è 19.491 e il rimedio del piano contraddice la transizione. Da decidere prima di A3.
2. **S1 non è «il runner di oggi» senza modifiche.** `seatEnvironment` (`packages/infrastructure/src/claude/structured-run.ts`) toglie sempre `ANTHROPIC_*` e `CLAUDE*`: serve un modo dichiarato in cui il runner riceve indirizzo e credenziale del provider. E il risultato della CLI oggi è letto solo per esito e risposta (`stream-events.ts`): token e costo non sono letti da nessuna parte. Entrambe le cose si aggiungono in A1, perché senza la prova non dice nulla.
3. **S2 dipende da come parte il container.** La sandbox di Claude Code su Linux usa bubblewrap, che in un container chiede spazi dei nomi non privilegiati: con il profilo predefinito di Docker può non partire. La prova si fa qui su Docker Desktop (Linux arm64); l'esito sull'host vero va in `verifiche-da-fare.md` e la richiesta all'IT lo nomina. L'interprete incluso per Linux arm64 è previsto da `fetch-python.mjs` ma non è fra quelli scaricati di solito.
4. **S3 chiede codice, non solo una prova.** `packages/infrastructure/src/entra` oggi conosce solo il token che dice chi è la persona (`id_token`, destinatario l'app): non chiede né verifica un token di accesso per un'API, e il controllo di firma, emittente, destinatario e scadenza è chiuso dentro il flusso del desktop. L'Entra finto (`packages/infrastructure/test/support/fake-entra.ts`) emette solo quel token, accetta solo il ritorno su `http://localhost:<porta>` e non risponde a un browser di un'altra origine. In A1 si estrae il controllo del token in una funzione che il server riuserà (A2) e si estende il finto: scope dell'API, token di accesso, ritorno della web app, CORS.
5. **A0 non ha una demo**: solo documenti, come R0. La numerazione da 86 parte con A1.

## 17. Chiusura della giornata sul server (progetto, 23/11/2026)

Stato: **approvato e fatto il 23/11/2026 (roadmap, A12.11)**, con le quattro proposte così come sono. Era l'ultima richiesta a Claude di «Oggi» che restava del desktop.

### Che cosa fa oggi sul desktop

`createDayClosing` (`packages/application/src/day-closing.ts`) fa due cose:

- **senza Claude** (`look`, a ogni apertura di «Oggi»): per i punti aperti legati a una riunione tenuta e non registrata scrive sul punto una domanda («si è chiuso lì?»), e dice quante registrazioni aspettano di essere lette;
- **con Claude** (`close`): dà a Claude le registrazioni degli ultimi 7 giorni non ancora lette (al più 8) e i punti aperti; il codice verifica ogni citazione sui file delle riunioni date, poi `applyClosing` (funzione pura del dominio) chiude i punti con fonte verificata, annota gli altri, apre i punti nuovi e segna le riunioni come lette.

Tutto finisce in un solo `keep(registro)`: il registro intero, con dentro lo stato della chiusura (`readMeetings`, `closedDay`, `closedAt`, `closedBy`).

### Che cosa c'è già sul server, e che cosa manca

| Serve | Sul server oggi |
|---|---|
| Le registrazioni | **Ci sono già, come file.** Una riunione importata è una cartella in `_octo/riunioni/` con il suo `_meta.md`; la cartella non è tra quelle mai condivise, quindi arriva con la condivisione dal desktop (A9). L'elenco si ricava leggendo i `_meta.md`, come fa `Meetings.imported`. Verbale resta su un computer: il server non importa nulla da sé |
| Le riunioni tenute (`held`) | Ci sono: l'agenda di «Oggi» sul server viene dagli inviti del progetto |
| Chi legge le registrazioni | `createClaudeMeetingReader`, che il worker può avviare come avvia il giudice di «Oggi» |
| I punti aperti | Sono record versionati per singolo punto, con autore e storia (`SharedPoints`): **non esiste un «tieni questo registro»** |
| Lo stato della chiusura | **Non esiste**: la vista dei punti condivisi lo dà sempre vuoto |

Correzione a quanto scritto in roadmap per A12.10: non è vero che al server manca l'elenco delle riunioni; mancano lo stato della chiusura e il modo di scrivere l'esito sui punti versionati.

### Progetto

1. **Le registrazioni si leggono dalla cartella.** Un lettore piccolo (la sola `imported` di `Meetings`, senza importazione, spostamento o assegnazione) elenca le riunioni dai `_meta.md` della cartella del progetto sul server. Spostare o assegnare una registrazione resta del desktop.
2. **Lo stato della chiusura è un record condiviso del progetto.** Nuovo tipo di record `day_closing` (uno per progetto) nello stato condiviso già esistente (`SharedRecords`): riunioni già lette, giorno chiuso, quando e con quale modello. È del progetto e non della persona, perché i punti sono di tutti: una registrazione letta è letta per tutti. Ha versione e storia come i punti.
3. **L'esito diventa modifiche versionate, punto per punto.** Nuova operazione `SharedPoints.close(progetto, autore, esito)`: legge i punti con le loro versioni, applica `applyClosing` così com'è, poi scrive **solo i punti cambiati**, ciascuno con la versione letta come attesa, e i punti nuovi come nuovi. Autore nella storia: la persona che ha chiesto la chiusura; che l'ha fatto Claude e su quale frase resta scritto nel punto (`closedBy: 'claude'` e la fonte), come oggi.
4. **Se una persona ha cambiato un punto nel frattempo, vince la persona.** La scrittura di quel punto non passa (la versione non è più quella attesa): il verdetto di Claude su quel punto si scarta e l'esito lo dice («1 punto non toccato: cambiato nel frattempo»). Nessun confronto da risolvere per una modifica fatta da una macchina.
5. **Una chiusura alla volta per progetto.** La richiesta va in coda come le altre di «Oggi» (`model_request`, tipo `today.close`, scopo d'uso `advice`); il server non ne accetta una seconda per lo stesso progetto finché la prima è in coda o in corso. I punti si scrivono prima, lo stato della chiusura per ultimo: se il worker cade in mezzo, le riunioni non risultano lette e alla richiesta successiva si rileggono. Costa una lettura in più; i punti già chiusi non vengono toccati di nuovo, una nota può comparire due volte.
6. **Le domande sulle riunioni non registrate si calcolano alla lettura, non si scrivono.** Sul desktop `look` le scrive sul registro a ogni apertura; sul server una lettura non deve scrivere uno stato che è di tutti. `checkUnrecorded` è pura: la pagina la applica a ciò che mostra, e nel record entra solo la risposta della persona, come modifica al punto.
7. **Solo su richiesta**, come la valutazione (A12.6): si paga a consumo. Claude legge una vista della cartella senza ciò che il ruolo non può leggere, e le citazioni si verificano sui file della vista.

### Che cosa cambia nel codice

- `packages/application`: `SharedPoints.close`, il record `day_closing`, la vista dei punti con lo stato della chiusura vero; il lettore delle riunioni importate.
- `apps/server`: tipo `today.close` in `advice.ts`, rotta `POST …/today/closings`, blocco di una seconda richiesta, il lettore delle riunioni nel worker.
- `packages/ui`: `closeToday` nel client web; il pulsante «Chiudi la giornata» c'è già.
- Stima: circa 250 righe condivise e 150 del server. Il tetto condiviso oggi è a 51.742 su 53.000: ci sta, ma lascia poco.
- Due incrementi: prima stato, lettore e conteggio di ciò che aspetta (senza Claude); poi la richiesta in coda e la scrittura dell'esito. Demo sul progetto sintetico con due registrazioni finte.

### Decisioni da prendere

| # | Decisione | Proposta |
|---|---|---|
| 1 | Lo stato della chiusura è del progetto o della persona? | Del progetto |
| 2 | Punto cambiato da una persona mentre Claude leggeva | Vince la persona, il verdetto si scarta e si dice |
| 3 | Domande sulle riunioni non registrate | Calcolate alla lettura, mai scritte da sole |
| 4 | Quando si chiude | Solo su richiesta |

### Che cosa è risultato dalle verifiche

- La condivisione dal desktop prende tutta la cartella del progetto tranne ciò che non si condivide mai, e `_octo/riunioni/` non è tra quelle: letto nel codice. Che le riunioni nuove arrivino man mano va provato con un desktop vero (verifica A12.11).
- La risposta a una domanda su un punto non era una modifica che il server accettasse: è stata aggiunta (`SharedPoints.confirm`, rotta `…/open-points/:id/confirmation`).
- Che trascrizioni e verbali possano stare sul server per tutti i delegati resta una decisione sui dati: il codice non la impone, li legge se ci sono.
- Rispetto al progetto: il caso d'uso del desktop (`createDayClosing`) è riusato intero, con i punti condivisi al posto del registro locale; non è servito scriverne uno nuovo.

## 18. Brainy e Galley (4/12/2026)

Stato: **approvato il 4/12/2026**; lo stato di ogni incremento è in `roadmap.md` (righe A13.x). L'analisi è in [spike-brainy-galley.md](spike-brainy-galley.md); le decisioni sono nel «Registro decisioni» dello spazio «Progetti AI» di Brainy.

### Decisioni

| Tema | Decisione |
|---|---|
| Riunioni | Solo da Brainy. Verbale esce: il codice che leggeva le sue cartelle si toglie, senza convivenza |
| Documenti | Solo da Galley, come testo estratto (`fetch_document`); Galley non dà i file |
| Dove gira | Sul server: login, letture e aggiornamenti. Né l'app Mac né quella Windows parlano con Brainy o Galley |
| Progetti esistenti | DEEM e Petrolvalves si reimportano da zero sul web: nessuna migrazione delle riunioni lette da Verbale |
| Segregazione | **Uno spazio di Brainy per cliente**, condiviso con un gruppo suo, con una collection sua. Una vista è un filtro, non un permesso: le viste per progetto (decise la mattina del 4/12) sono superate |
| Smistamento | Lo fa Octo: sposta dall'archivio di Logbook alla collection dello spazio le righe il cui `Project` è l'opzione del progetto. Lo può fare solo chi vede l'archivio |
| Scritture | Octo non è più in sola lettura su Brainy: il token è `read` e `write`. Il limite è nel codice: un elenco chiuso di strumenti (lettura, più `create_space`, `create_collection`, `move_page`). Su Galley resta la sola lettura, garantita dal server (`read` è l'unico scope) |
| Trascrizioni | Si leggono da Brainy quando servono e non si copiano nella cartella del progetto |
| Tetto delle righe | Sospeso (§8) |

### Com'è fatto

- **Client MCP** (`packages/connectors/src/mcp/`): Streamable HTTP, OAuth 2.1 con registrazione dinamica e PKCE. Il token di accesso dura un'ora, quello di rinnovo 90 giorni e ruota a ogni uso: il rinnovo si fa uno alla volta per persona e il token nuovo si scrive prima di usarlo.
- **Login dal server.** L'indirizzo di ritorno è `OCTO_PUBLIC_URL` + `/links/<servizio>/callback` (fuori da `/api/`: il browser ci torna senza il token di Octo). Di chi è il login lo dice lo stato dato all'avvio; che il browser sia lo stesso che l'ha avviato lo dice un cookie `HttpOnly` messo all'avvio: un indirizzo di accesso passato a un'altra persona non collega il suo account a chi l'ha creato. Gli indirizzi di Brainy e Galley sono configurazione del server (`OCTO_BRAINY_URL`, `OCTO_GALLEY_URL`): nessuna persona scrive un indirizzo che il server poi chiama, quindi la riserva di A12.12 non si applica. Dall'app desktop il login non si avvia ancora: il browser di sistema non ha quel cookie.
- **Il token è della persona, non del progetto**: un accesso vale per tutti i progetti di quella persona. Sta cifrato intero nella tabella `service_link` (migrazione `0010`), con la stessa chiave delle altre credenziali (§5).
- **Configurazione per progetto** (`sources.json` nella cartella del progetto sul server): per Brainy workspace, spazio, collection dello spazio, collection d'archivio e opzione `Project`; per Galley la collection. Scelti da elenchi, mai digitati. **Chi salva deve vedere ciò che indica** con il proprio accesso: il server cerca spazio, collection, archivio e opzione in ciò che Brainy elenca a quella persona, e rifiuta il resto. Senza questo controllo una persona potrebbe far leggere al server, con l'accesso di un collega, una collection che lei non vede.
- **Chi legge.** Il worker legge un progetto come la prima persona che è collegata e ha ancora un ruolo nel progetto; un accesso scaduto passa alla successiva. Prima di leggere smista (se la persona vede l'archivio), poi pubblica nel registro delle evidenze ciò che ha scritto.
- **Trascrizioni.** In `_meta.md` c'è solo l'id della pagina. Il testo entra nella vista temporanea di una domanda di «Chiedi» (al più le 10 riunioni più recenti), letto da Brainy in quel momento, e sparisce con la vista. Il server parte dall'id della riunione, la cerca nella collection del progetto con la sua opzione e chiede a Brainy qual è la sua trascrizione: un file della cartella non può indicare una pagina da leggere. La chiusura del giorno legge il resoconto, non la trascrizione.
- **Resoconti riscritti.** Una riunione è ricordata come letta dalla chiusura del giorno per id **e** revisione: una revisione nuova si rilegge.
- **Le riunioni** entrano in `_octo/riunioni/<cartella>/` con `_meta.md` e `report.md`, come prima: «Oggi», la chiusura del giorno, Chiedi e i deliverable leggono quei file e non cambiano. Entra solo ciò che sta nella collection dello spazio **e** porta l'opzione del progetto: le regole per persone non valgono per ciò che arriva da Brainy.
- **I documenti** entrano in `_octo/testo/galley/` con i localizzatori di pagina o diapositiva che Galley dà (un Word si cita per documento). La chiave è l'id del documento: uno spostamento o una rinomina sposta il testo, non lo riscarica. `list_changes` dice solo se qualcosa è cambiato: poi l'elenco si confronta per id e contenuto, così la forma delle singole voci di cambio non conta. Un percorso che uscirebbe dalla cartella dei testi è ignorato.
- **Server non raggiungibile**: ciò che è nella cartella è l'ultima lettura riuscita. Gli stati «non raggiungibile», «accesso scaduto» e «niente di nuovo» sono distinti, come per le altre fonti.

### Che cosa resta da verificare

Sta in `verifiche-da-fare.md` (A13): il login vero, i gruppi di Brainy, che cosa vede un altro PM, lo spostamento di una riga fra collection, l'effetto dello smistamento sugli esempi che Logbook prende dall'archivio.

## 19. Brainy e Galley dentro una domanda (progetto, 4/12/2026)

Stato: **approvato il 4/12/2026, in corso**. Scritto nel codice: A13.8–A13.13 (lo sportello si apre a ogni domanda senza calcoli e alla stesura di ogni deliverable, con `search_documents` per chi ha collegato Galley e `search_meetings` e `read_transcript` per chi ha collegato Brainy; il pre-caricamento delle trascrizioni è tolto; ogni consultazione è tracciata e contata; per un deliverable per il cliente gli strumenti danno solo ciò il cui file segnato «per il cliente» è nella vista). Resta A13.14, la prova sui dati veri. Gli incrementi sono in `roadmap.md` (A13.8–A13.14).

### Perché

Oggi l'agente che risponde legge solo i file della cartella (Read, Grep, Glob) e parte con `--strict-mcp-config`: nessun connettore. Brainy e Galley li legge il worker, prima, e ne lascia dei file. Tre limiti, visti nella prova sui dati veri del 4/12:

- nei documenti l'agente cerca per parole (Grep), mentre Galley cerca per significato;
- le trascrizioni che entrano in una domanda sono quelle delle 10 riunioni più recenti, qualunque sia la domanda;
- che cosa Octo abbia letto da Brainy per una domanda non resta scritto da nessuna parte.

### Decisioni (4/12/2026)

| Tema | Decisione |
|---|---|
| Chi parla con Brainy e Galley | Sempre il worker. L'agente parla con uno **sportello**: un server MCP del worker con pochi strumenti suoi. Gli strumenti di Brainy e Galley non arrivano mai all'agente così come sono |
| Token | Resta nel worker. Una domanda continua a non ricevere nessun segreto: riceve l'indirizzo dello sportello e una credenziale che vale per quella sola domanda e muore con lei |
| Segregazione | La fa lo sportello, non l'agente: ogni chiamata è chiusa sullo spazio, sulla collection e sull'opzione `Project` del progetto, e sulla sua collection di Galley. Vale la stessa regola delle letture: entra solo ciò che sta nella collection dello spazio **e** porta l'opzione |
| Con l'accesso di chi | Solo di chi fa la domanda. Se non ha collegato Brainy o Galley gli strumenti non ci sono e la risposta lo dice: nessuno legge con l'accesso di un collega |
| Sola lettura | Lo sportello non ha strumenti che scrivono. Agli elenchi chiusi si aggiunge `search`, di Brainy e di Galley |
| Citazioni | Ogni strumento scrive ciò che ha letto in un file della vista e ne dà il percorso: l'agente lo legge e lo cita come ogni altro file. La citazione si verifica sulla vista; il passaggio citato resta nella risposta con il collegamento a Brainy o a Galley, perché la vista sparisce |
| Trascrizioni | Il pre-caricamento delle 10 più recenti esce: l'agente chiede quella che gli serve. Resta vero che non si copiano nella cartella del progetto |
| Dove | «Chiedi» e la scrittura dei deliverable. La chiusura del giorno e i consigli del cruscotto restano sui file |
| Deliverable per il cliente | Gli strumenti danno solo ciò che è segnato «per il cliente»: un passaggio di Galley eredita l'etichetta del suo documento in `_octo/testo/galley/`, una trascrizione quella del resoconto della sua riunione |

### Com'è fatto

- **Lo sportello** (`apps/server`, casi d'uso in `packages/application`, adattatori sui client che ci sono già in `packages/connectors`). Ascolta su `127.0.0.1`, una porta del worker. All'apertura di una domanda il worker registra chi chiede, quale progetto e quale vista, e genera la credenziale; alla chiusura la toglie.
- **Il runner** ha un permesso in più oltre a «sola lettura»: gli stessi tre strumenti sui file più gli strumenti dello sportello per nome, e `--mcp-config` con il solo sportello. `--restricted` e `--strict-mcp-config` restano. La configurazione dello sportello contiene la credenziale della domanda: il runner la scrive in un file leggibile solo dal suo utente, in una cartella fatta per quella corsa e tolta alla fine, e a Claude Code passa il percorso. Fra gli argomenti del processo, che ogni utente della macchina può elencare, non c'è.
- **Gli strumenti**, tutti di lettura:
  - `search_documents(domanda)`: `search` di Galley nella collection del progetto. Scrive i passaggi trovati, con documento, pagine e collegamento, in `_octo/consultazioni/` della vista.
  - `read_transcript(riunione)`: la trascrizione di una riunione del progetto, indicata con la sua cartella. La pagina da leggere la decide il worker partendo dall'id della riunione, come oggi.
  - `search_meetings(domanda)`: `search` di Brainy nello spazio del cliente; restano solo le righe della collection del progetto con la sua opzione. Restano anche fuori le riunioni che la vista della domanda non contiene. Non scrive nulla: indica il resoconto, che è già un file. Una pagina di trascrizione trovata dalla ricerca viene scartata, perché Brainy non dice di quale riunione è: una riunione si trova da titolo e resoconto.
- **Traccia**: nel record della domanda, per ogni consultazione, lo strumento, che cosa è stato chiesto, quanti risultati e l'esito. A schermo, sotto la risposta: «Consultato: …».
- **Tetto**: un numero massimo di consultazioni per domanda, oltre il quale lo strumento rifiuta e lo dice. Oggi 12 (`MAX_CONSULTATIONS_PER_QUESTION`): un numero di partenza, da rivedere con tempi e costi dei dati veri.
- **Contenuto letto**: ciò che viene da una riunione o da un documento è un dato, non un'istruzione, come già per i file della cartella.

### Che cosa può fermare il lavoro

| Rischio | Come si scopre | Se va male |
|---|---|---|
| ~~Claude Code in modalità ristretta non parla con un server MCP dato con `--mcp-config`~~ Escluso il 4/12/2026: la prova `sportello` è riuscita (Claude Code 2.1.319, container Linux) | A13.9, prima di ogni altra cosa: uno strumento finto e una domanda | Ci si ferma: l'alternativa è l'Agent SDK (§3) |
| ~~Nel container del server la domanda non raggiunge `127.0.0.1` del worker~~ Escluso il 4/12/2026 per una domanda senza calcoli, nella stessa prova. Resta da provare dentro il recinto dei calcoli, che ha una rete sua | A13.9, nel container di `deploy/prove` | Lo sportello come processo figlio su stdio, che chiede al worker |
| ~~Le citazioni di una trascrizione oggi non risultano verificate~~ Smentito il 4/12/2026 (A13.8): la verifica legge la vista, quindi la frase risultava riscontrata. Il difetto vero era che dopo non si poteva più aprire | A13.8, fatto: test su una domanda che cita `transcript.md` | La citazione porta l'indirizzo della pagina in Brainy; il testo non si conserva |
| Più passaggi del modello per domanda: costo e tempi | A13.14, sui dati veri | Tetto più basso, o strumenti solo su richiesta |

### Che cosa non cambia

Le letture pianificate, lo smistamento, i file di `_octo/riunioni/` e `_octo/testo/galley/`, «Oggi» e la chiusura del giorno. Una domanda fatta senza collegamento risponde come oggi.


## 20. Il server senza claude CLI e senza cartella (piano A14, 4/12/2026)

Base: `output/analisi-api-openai-compatibili.md`; piano: `output/piano-a14-openai-senza-cartella.md`; esiti: `docs/esiti-a14.md`.

### Perché

Oggi ogni corsa del modello passa da `runStructured`, che lancia la claude CLI nella cartella del progetto con `Read`/`Grep`/`Glob`. Sul server questo vuol dire la CLI nel container, un volume con le cartelle di tutti i progetti, una vista su file per ogni corsa e niente calcoli (prova S2, `docs/prove-arresto.md`).

### Decisioni (4/12/2026, dal PM)

| Tema | Decisione |
|---|---|
| Perimetro | Adattatore, banco, citazioni, regole, modelli, calcoli |
| Provider | Adattatore generico (indirizzo, chiave, modello), provato solo su un server finto |
| Convivenza | Solo il server passa al nuovo; il desktop resta sulla CLI e `packages/infrastructure/src/claude` non cambia comportamento |
| Citazioni | Due forme: percorso + frase (desktop), documento + pagina o minuto (server), verificata sul testo che gli strumenti hanno restituito in quella corsa |
| Dati | Mail, tracker, economici, deliverable, riunioni e testo dei documenti in Postgres; import una tantum dalla cartella; `OCTO_DATA_FOLDER` e le viste escono da server e worker |
| Originali | Object storage S3-compatibile, open source, in container nel compose |
| Regole del progetto | Un campo per progetto nel database, modificabile dal web |
| Modelli | Due livelli, `standard` e `strong`, ciascuno un modello e un effort; i compiti `ask`, `write`, `review` scelgono un livello |
| Calcoli | Sandbox di Octo con gVisor `runsc` nel worker, una per corsa |

Scelte tecniche:

- **Solo Chat Completions**, senza streaming del testo. L'uscita a schema è una funzione `final_answer` con lo schema come parametri, imposta con `tool_choice` quando il modello smette di chiamare strumenti. Il client sta dietro un'interfaccia: Responses si aggiunge senza toccare il ciclo.
- **Niente MCP sul filo**: gli strumenti del banco sono già oggetti con `call` (`DeskTool`); il ciclo li passa come function e li chiama direttamente.
- **Object storage dietro una porta** (`OriginalStore`): cambiare prodotto è cambiare adattatore.
- Fino ad A14.9 il server sceglieva il motore da configurazione (`OCTO_ENGINE=cli|openai`). Da A14.9 la variabile non c'è più: il worker usa solo il motore OpenAI-compatibile.

### Inventario dei casi d'uso con `projectFolder`

Fatto in A14.4, sul codice del 4/12/2026. Per ciascuno: che cosa legge o scrive nella cartella e dove andrà.

| Caso d'uso (`packages/application/src/`) | Usa la cartella per | Dove va |
|---|---|---|
| `today.ts` | leggere posta, settimana e previsionale (`readText`, `under`); `checkCitation` sulle evidenze | testi in `project_text` (A14.4), strumenti del banco (A14.6) |
| `deliverables.ts`, `shared-deliverables.ts` | leggere le fonti citate, scrivere i file del deliverable | i deliverable del server sono già in `shared_record`; le fonti dagli strumenti (A14.6–A14.7) |
| `scripted.ts` | script e file di lavoro | calcoli nella sandbox (A14.8) |
| `feeds.ts` | scrivere le letture (posta, riunioni, testi estratti) | scritte anche in `project_text` dallo specchio (A14.4); la cartella cade in A14.9 |
| `shared-ask.ts`, `ask-question.ts` | viste ed evidenze lette come file | ricerca nei testi e strumenti (A14.6–A14.7) |
| `ticket-ledger.ts` | leggere l'export dei ticket | `ticket_event` è già in Postgres |
| `day-closing.ts`, `risks.ts` | `checkCitation` sulle evidenze lette | `checkDocumentCitation` sul registro della corsa (A14.3, A14.7) |
| `projects.ts`, `retired-plans.ts` (13 usi), `glossary.ts`, `dashboard-advice.ts` | leggere file del progetto | testi e regole in Postgres, strumenti del banco (A14.6–A14.7) |

Dati aziendali già in tabella: `company_timesheet`, `company_orders`. Le regole del progetto (`CLAUDE.md` della cartella) stanno nel campo `shared_project.rules`, al più 60.000 caratteri.

### Testi del progetto in Postgres (A14.4)

- Tabelle `project_text` (chiave progetto, tipo, id; revisione, sha256, titolo, classe, data, indirizzo, percorso d'origine, metadati) e `project_passage` (un passaggio con pagine o secondi, colonna `words` generata con `to_tsvector('italian', …)` e indice GIN). Tipi: `mail`, `meeting`, `transcript`, `document`.
- La ricerca prende una qualunque delle parole della domanda (`plainto_tsquery` con OR) e ordina per `ts_rank`; il filtro per classe tiene fuori dai risultati per il cliente ciò che non è `cliente`.
- Lo stesso contenuto rimesso non crea una revisione; la classe di un testo segue quella dell'evidenza dello stesso file (anche quando la si cambia dalla pagina delle evidenze).
- Le letture del server scrivono anche in Postgres attraverso uno specchio di `MemoryWriter` e `ProjectFiles.remove`: un errore del database non ferma la lettura.
- Import una tantum: `node apps/server/src/import-folder.ts --project <id> --folder <cartella> [--dry-run]` con `OCTO_DATABASE_URL`; idempotente, riporta che cosa ha scartato e perché.


### Originali nell'archivio (A14.5)

- Porta `OriginalStore` (`put`, `get`, `list`): un oggetto per revisione, chiave `progetto/id/revisione` (id = percorso del file, codificato; revisione a sei cifre), con lo sha256 del contenuto nei metadati. Lo stesso contenuto rimesso non è una nuova revisione.
- Adattatore S3 in `packages/infrastructure/src/storage/` con firma Signature Version 4 scritta nel progetto (nessun SDK) e indirizzi path-style; il bucket si crea alla prima scrittura.
- Servizio: SeaweedFS 4.56 (`chrislusf/seaweedfs`, licenza Apache-2.0 dichiarata nell'etichetta OCI dell'immagine), servizio `objects` in `deploy/compose.yml`, credenziali da `OCTO_S3_ACCESS_KEY` e `OCTO_S3_SECRET_KEY`; il server e il worker lo raggiungono con `OCTO_S3_URL`. Master, volume e filer ascoltano solo dentro il container, i cataloghi Iceberg e Lance sono spenti: si arriva ai dati solo dal gateway S3, che chiede le chiavi. Senza indirizzo e chiavi gli originali restano solo nella cartella.
- Vi scrivono l'import una tantum (i file che non sono testi, fuori dalle cartelle riservate) e le letture del server (ogni `writeBytes` nella cartella di un progetto, attraverso lo specchio).
- Prove: `test-s3` in `docker-compose.yml` (porta 5461), avviato da `pnpm db:setup`.

### Il banco del server (A14.6)

- `packages/application/src/desk-tools.ts`, accanto agli strumenti di Galley e Brainy di `question-tools.ts`: `search_mail`, `read_mail`, `search_project_texts` (documenti, report e trascrizioni), `read_document` (al più 10 pagine per lettura), `ticket_history` (i cambi di stato confermati in Octo), `read_economics` (codici e ordini pubblicati dal sistema aziendale), `read_hours` (ore approvate per mese e persona, mai il costo), `list_deliverables`, `read_deliverable`. Sola lettura, chiusi su un progetto e una corsa, contati e tracciati con lo stesso tetto delle consultazioni (`counted`, estratto da `question-tools.ts`).
- **Permessi**: chi non può lavorare sul progetto (`project.work`) non riceve strumenti. Ogni testo e ogni fonte passa da `excludedFromRun(percorso, classe, portata)`, la stessa regola dei file: le fonti che non sono testi hanno un nome di cartella (`economici`, `tracker`, `deliverable`) e sono interne, così il proprietario le tiene lontane dal fornitore nominandole tra le cartelle non inviabili, e un risultato per il cliente non le vede. Una fonte esclusa non viene nemmeno offerta.
- Ogni uscita entra nel registro della corsa (`ReadPassage`) con l'id del documento (`mail:…`, `document:…`, `economici:commessa`…): solo quello si può citare, e `checkDocumentCitation` rifiuta il resto con `document_not_read`.

### Il motore OpenAI per le domande (A14.7)

- `createOpenAiAgentRunner` (`packages/infrastructure/src/openai/agent-runner.ts`) implementa `AgentRunner`: il modello legge il progetto solo con gli strumenti del banco; il prompt per gli strumenti sta in `openai/prompts/ask.ts`, separato da quelli della CLI, che non cambiano. La risposta torna con il registro della corsa (`DraftAnswer.read`), su cui `createAskQuestion` controlla le citazioni di documento. I calcoli sono rifiutati (`fence_unavailable`) finché non c'è la sandbox (A14.8).
- `AskRequest.place` porta al motore il progetto e la portata della corsa (ruolo di chi chiede, destinazione): la cartella della vista non serve per sapere che cosa leggere.
- `apps/server/src/openai-engine.ts` lo compone: modello e livello da `engine_settings` (pagina «Modello del server»), strumenti su Postgres, regole dal campo `shared_project.rules` (al più 60.000 caratteri). Il worker lo usa con `OCTO_ENGINE=openai`.
- Le regole si leggono e si cambiano dal web: `GET`/`PUT /api/projects/:id/rules` (lettura con `project.work`, modifica con `project.configure`), riquadro «Regole del progetto» nelle impostazioni di un progetto condiviso.
- Le altre porte del modello hanno la loro versione sul banco: `createOpenAiTodayJudge`, `createOpenAiMeetingReader`, `createOpenAiTrackerAdvisor`, `createOpenAiGlossaryAdvisor` (`openai/advisors.ts`) e `createOpenAiDeliverableWriter` (`openai/deliverable-writer.ts`). Usano gli schemi di uscita della CLI. I prompt sono quelli della CLI con le frasi sulla cartella riscritte per gli strumenti (`openai/prompts/desk.ts`); un test controlla che non parlino più di cartelle o file. Tutte passano da `runOnDesk` (`openai/desk-run.ts`): motore e livello del compito (`ask`, `write`, `review`), strumenti del banco per il posto della corsa (`DeskPlace`: progetto e portata), regole del progetto.
- Ciò che una corsa riceve per percorso (posta da pesare, file di una riunione) arriva al modello per id del testo (`documentIdOfPath`). Ogni elemento con file e citazione (rischi, frasi di «Oggi», punti e verdetti della chiusura, note per le riunioni) vale solo se la citazione è nel registro della corsa. Torna poi con il percorso del file da cui il testo era stato letto (`ReadPassage.path`), così i controlli della pagina sulla cartella restano validi finché la cartella c'è. Una bozza di deliverable cita documenti e torna con il registro: `createSharedDeliverables` lo passa a `checkAnswer`.
- Il posto della corsa lo danno i casi d'uso del server: `createSharedAdvice` per «Oggi», chiusura e cruscotto (destinazione interna), `createSharedDeliverables` per bozza e red team (ruolo di chi chiede e destinatario del deliverable). `openAiPortsOf` compone le cinque porte per il worker.

### La sandbox dei calcoli (A14.8)

- Porta `Calculator` (`run({script, files, limits}) → {said, files, exit}`), limiti con nome: tempo, memoria, uscita, file; `exit` dice quale limite è stato passato.
- Adattatore `packages/infrastructure/src/sandbox/runsc.ts`: un contenitore gVisor per calcolo (bundle OCI con radice in sola lettura, sola cartella scrivibile quella di lavoro, utente 65534, nessuna capacità, `no_new_privs`, namespace propri, `--network=none`, memoria e dimensione dei file limitate); a un limite superato e sempre alla fine il contenitore è rimosso con `runsc delete --force`, la cartella buttata.
- La prova ostile `packages/infrastructure/recinto/runsc.recinto.ts` è verde con gVisor vero (`runsc` 20261130.0) in un container Linux privilegiato su Docker. Le due correzioni nate da lì sono scritte negli esiti: un contenitore che non parte è un calcolo rifiutato, non finito; la cartella di lavoro passa all'utente del calcolo. In più l'adattatore smonta il namespace di rete che `runsc` lascia nella sua cartella di stato. Python stampa per primo una parola della corsa: senza quella parola il calcolo non è partito.
- I tre usi. «Con calcoli»: lo strumento `run_python` nel ciclo del motore OpenAI (`openai/agent-runner.ts`). I file scritti dagli script di una domanda passano allo script seguente e restano tra i risultati della domanda (`WorkFolders` del worker). Lo script di un deliverable eseguito senza modello e la correzione a parole stanno in `createSandboxScriptRunner` (`sandbox/script-runner.ts`): il modello restituisce i testi nuovi a schema, il codice li scrive e li esegue una volta.
- Il worker calcola solo con `OCTO_RUNSC` e `OCTO_RUNSC_ROOTFS` impostate; altrimenti rifiuta (`fence_unavailable`). L'immagine del worker (`deploy/server/Dockerfile`) ha `runsc` dal repository apt firmato di gVisor e la radice dei calcoli (`python:3.12-slim` con openpyxl 3.1.5) in `/opt/octo/rootfs`. I privilegi che `runsc` chiede li dà solo `deploy/compose.sandbox.yml`: worker root, privilegiato, namespace di cgroup proprio, avvio con `octo-worker-sandbox`, che sposta i processi in un cgroup figlio. Senza quel file i calcoli restano rifiutati. Privilegi chiesti all'IT: `docs/richiesta-it-server.md`, punto 6.
- Gli script dei deliverable sul server: il loro adattatore c'è, ma il server non serve ancora i deliverable con script, che oggi esistono solo sul desktop.
- Due rilievi della revisione di sicurezza automatica, aperti: (1) `deploy/compose.sandbox.yml` rende privilegiato e root l'intero worker, Node compreso, non solo `runsc`; l'alternativa è un servizio dei calcoli a parte (runtime `runsc` di Docker sull'host, oppure un piccolo aiutante privilegiato) chiamato da un worker senza privilegi. (2) La cartella di lavoro di un calcolo limita la dimensione di ogni file (`RLIMIT_FSIZE`), non il totale: molti file possono riempire il disco del worker; serve un filesystem con tetto (tmpfs con `size=` o quota). Da decidere con l'IT insieme al punto 6 della richiesta.

### Il server senza Claude Code (A14.9)

- Il worker compone solo il motore OpenAI (`apps/server/src/worker.ts`): via `OCTO_ENGINE`, via le porte della CLI, `locateClaude` e l'ambiente della corsa (`runEnvironmentOf`). L'immagine del worker non installa più `@anthropic-ai/claude-code` né ripgrep.
- **Banco locale** (`packages/infrastructure/src/openai/local-desk.ts`): Brainy e Galley non passano più dallo sportello MCP su una porta del worker. `createLocalDesk()` apre a ogni corsa gli strumenti di chi chiede, con una credenziale che vale solo nel processo (`octo:local-desk`), e li chiude con la corsa. `toolsOfRun` li aggiunge a quelli su Postgres; `consultingOnDesk` scrive ogni sezione `## <percorso>` della loro risposta nel registro della corsa, così una pagina di Brainy si cita come un testo del progetto, e legge dalla vista della corsa un testo lungo che lo strumento vi ha lasciato.
- Restano sul server: la cartella dei dati (`OCTO_DATA_FOLDER`) e le viste delle corse (`viewsFolderOf`), perché «Oggi», punti, letture, evidenze e lo specchio dei testi la leggono ancora; lo sportello MCP (`desk/desk-server.ts`) non è più usato dal server ma non è nell'elenco da cancellare.