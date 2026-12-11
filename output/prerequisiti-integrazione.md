# Prerequisiti dell'integrazione Octo ↔ Brainy, Galley, Logbook

Data: 3 dicembre 2026. Analisi in sola lettura: nessun codice, nessuna scrittura su Brainy o Galley. Ramo `feature/brainy-galley-mcp`.

**Marcatori.** **VERIFICATO**: letto nel codice (`file:riga`), in un documento o con una chiamata MCP di sola lettura fatta oggi o nella spike. **DEDOTTO**: inferenza da fatti verificati. **DA VERIFICARE**: non è stato possibile controllarlo (per Logbook vale per tutto ciò che non sta nella descrizione ricevuta: il codice non l'ho visto).

**Priorità.** **Bloccante**: senza questo non si comincia l'incremento 1-2 della spike (§14). **Prima del 1° incremento**: va fatto o deciso prima di consegnare il primo incremento con dati veri. **Dopo**: migliora, ma esiste un ripiego.

**Fatti nuovi di oggi** (3/12, `query_collection` sulla collection `01a23640-0861-794f-b842-7aa2f65e261b`), che cambiano la spike:

- la collection ha ora **180 righe** e l'opzione **`DEEM`** in `Project` (il 3/12 mattina non c'era);
- l'unica riga con `Project = DEEM` è «FINCANTIERI | Briefing» (3/12 11:04), che dal riepilogo parla di Fincantieri, per cui esiste già l'opzione `Fincantieri`;
- le tre righe con «[DEEM]» nel titolo hanno `Project` = `Logbook` («[DEEM] Daily Meeting – Accenture, Relatech, IROI», 3/12), `Viking` («[DEEM] Shore di Viking…», 19/11) e vuoto («[DEEM] - Data completeness», 12/11);
- l'opzione `Logbook` (il nome dell'app che registra) è data a riunioni di altro argomento: daily del team, «Aggiornamento navi e migrazione Postgres», «Supporto L2 e ingaggio su ServiceNow»;
- nella stessa collection ci sono riunioni personali e riservate senza progetto: 1:1 di performance, un colloquio di selezione e il debrief, un allineamento su retribuzione;
- `People` contiene anche nomi soli («Roberto, Marco, Giovanni, Giuseppe»), segnaposto («Speaker 1», «Microfono 1», «Interlocutore 1») o è vuoto.

---

## Sintesi: i bloccanti

1. **Logbook assegna il progetto in modo inaffidabile per DEEM**: 0 riunioni «[DEEM]» su 3 hanno `Project = DEEM`, e l'unica `DEEM` è di Fincantieri. Il filtro per progetto, che la spike dava come strada principale, oggi porterebbe in DEEM la riunione sbagliata e lascerebbe fuori quelle giuste (L1, L2).
2. **In Octo manca un filtro sicuro per le righe senza progetto**: con la collection di tutti i clienti, `placeMeeting` farebbe entrare per persona le riunioni senza progetto. Tra queste ci sono anche 1:1 e colloqui. Un progetto senza squadra le prenderebbe tutte (`place.ts:84`) (O4).
3. **Octo non ha client MCP né OAuth**, e la porta delle riunioni è legata alle cartelle di Verbale (`ports.ts:214-238`): servono `MeetingSource` e le voci `brainy`/`galley` in `SourcesConfig` (O1-O3).
4. **Non sappiamo se i server accettano un client desktop**: va controllato che la registrazione dinamica accetti un `redirect_uri` di loopback `http://127.0.0.1:<porta>` e quanto durano i token (B1, G1).
5. **Due decisioni tue**: Brainy è «fuori dal piano» in `architettura-server.md:33`, e c'è la regola che tutto il lavoro vada su `feat/server-architecture` (O15). Va poi chiarito che cosa è DEEM rispetto a Viking e Fincantieri (domanda 1).

---

## 1. Octo

| # | Cosa manca o cosa non va | Perché serve all'integrazione | Priorità | Fonte | Stato |
|---|---|---|---|---|---|
| O1 | **Client MCP e OAuth assenti.** Nessun pacchetto dipende da `@modelcontextprotocol/sdk` e non c'è codice OAuth (PKCE, registrazione dinamica, refresh, revoca, callback su loopback). Va scelto fra SDK con versione fissa e client minimo su `createSafeHttp` | Senza, Octo non legge nulla da Brainy e Galley | Bloccante | `grep modelcontextprotocol` su tutti i `package.json`: nessun risultato; spike §7 | VERIFICATO |
| O2 | **La porta delle riunioni è legata alle cartelle**: `MeetingExports` ha `defaultRoot`, `portable`, `readable(root)`, `list(root)`, `read(root, folder, file)`. `createMeetings` legge `notes.md` e i file di testo da lì (`meetings.ts:318`, `:368-372`) | Serve la porta astratta `MeetingSource` (`list(since)`, `read(id)`), implementata da Verbale e da Brainy | Bloccante | `packages/application/src/ports.ts:214-238`; `packages/application/src/meetings.ts:318`, `:368` | VERIFICATO |
| O3 | **`SourcesConfig` non ha `brainy` né `galley`**, e `mergeSources`/`splitSources` sanno dividere solo `meetings.root` e i feed | La configurazione per progetto (workspace, collection, vista o opzione `Project`, `since`, `released`, `kept`) non ha dove stare | Bloccante | `packages/domain/src/sources-config.ts:17-24`, `:57-67`, `:74-94` | VERIFICATO |
| O4 | **Le regole di assegnazione non reggono una collection di tutti i clienti.** (a) `placeMeeting` dà la riunione al progetto se partecipa **una** persona della squadra (`place.ts:70`): i colleghi su più progetti trascinano dentro anche riunioni di altri e quelle personali. (b) Un progetto senza persone prende **tutte** le riunioni (`no_people`, `place.ts:84`). (c) La lettura sceglie fra i progetti anche «per persone» (`certainProject`/`projectByPeople`, `meetings.ts:351-353`). (d) Octo non conosce un'etichetta di progetto data dalla fonte | Con Verbale i dati erano solo del PM; Logbook mette in una collection tutti i clienti e anche 1:1, colloqui e retribuzioni (dati di oggi). Serve una regola nuova: con Brainy entrano **solo** le righe con il progetto configurato (opzione o vista); quelle vuote vanno in «da assegnare» e **mai** dentro in automatico | Bloccante | `packages/domain/src/meetings/place.ts:62-87`; `packages/application/src/meetings.ts:276-356`; `query_collection` del 3/12 | VERIFICATO |
| O5 | **`_meta.md` dice «Verbale» e chiama il resoconto «non è una fonte»**: l'origine è fissa («Verbale · cartella», `model.ts:257`, `:272`), e `report.md` è descritto come «il riepilogo automatico di Verbale: non è una fonte» (`model.ts:236`) | Con Brainy il resoconto è l'**unica** fonte: l'agente di Chiedi leggerebbe che non va citato. La chiusura del giorno invece lo legge per primo (`day-closing.ts:69-73`): le due cose oggi si contraddicono | Prima del 1° incremento | `packages/domain/src/meetings/model.ts:233-273`; `packages/application/src/day-closing.ts:68-73` | VERIFICATO |
| O6 | **La mappa delle fonti per Claude parla solo di Verbale e della trascrizione** («Meetings recorded with Verbale … transcript.md (cite it by passage)») | Claude cercherebbe una trascrizione che con Brainy non c'è | Prima del 1° incremento | `packages/application/src/source-map.ts:51-58` | VERIFICATO |
| O7 | **La nota di lettura è solo per Verbale**: titolo «Riunioni di Verbale», cartella letta, motivi di scarto propri dell'export (`no_manifest`, `schema`…) | Servono motivi per Brainy: riga senza progetto, riga riservata, server irraggiungibile, accesso scaduto | Prima del 1° incremento | `packages/domain/src/meetings/model.ts:60-68`, `:316-345` | VERIFICATO |
| O8 | **L'alimentazione chiede «leggibile da qui» in termini di cartella**: `meetings.readableHere` decide se leggere | Per una fonte remota «leggibile» vuol dire avere un token valido. Servono stati distinti: irraggiungibile, accesso scaduto, niente di nuovo (spike §9) | Prima del 1° incremento | `packages/application/src/feeding.ts:53`, `:78-80` | VERIFICATO (struttura); stati da aggiungere DEDOTTO |
| O9 | **`attends` confronta i nomi parola per parola**: tutte le parole del nome in squadra devono stare in un partecipante. «Roberto» non corrisponde a «Roberto Lo Magro»; «Speaker 1», «Microfono 1» e «Unknown speaker» non corrispondono a nessuno. `People` è un testo unico da dividere sulle virgole | Le regole per persona funzionano peggio con i dati di Logbook: riunioni vere finiscono in «da assegnare», e un nome solo può corrispondere a più persone | Prima del 1° incremento | `packages/domain/src/attends.ts:1-16`; righe del 3/12 | VERIFICATO |
| O10 | **Inizio della riunione da `Date` + `Time` testo**: `recordedDuring` e l'aggancio all'invito vogliono un istante. Va letta come ora italiana (`PRODUCT_TIME_ZONE`). `Duration (min)` vale 0 per registrazioni vere («[SRtP] Daily Meeting») | Senza l'istante giusto la domanda «riunione tenuta e non registrata» compare a torto. La durata 0 è già gestita come 1 minuto (`open-points.ts:414`) | Prima del 1° incremento | `packages/domain/src/today/open-points.ts:409-416`; spike §3.2 | VERIFICATO (codice); conversione DEDOTTO |
| O11 | **Su Windows la posta non si legge**, quindi mancano gli inviti: senza UID nelle righe di Brainy l'aggancio riunione↔invito e «Oggi» non hanno dati | Sul PC Windows del pilota l'agenda e la domanda sulle riunioni non registrate restano vuote | Prima del 1° incremento (va detto nella demo) | `docs/verifiche-da-fare.md:112-114`; `docs/roadmap.md:195` | VERIFICATO |
| O12 | **Documenti: c'è solo la conversione locale.** `createDocuments.convert` legge i file della cartella con `TextExtractor`. Mancano `DocumentSource`, il campo `sha256` in `SourceFileStamp`, `extractor: "galley"` e la gestione di `list_changes` con `reset` | Necessario per l'incremento 4 (Galley) | Prima dell'incremento Galley | `packages/application/src/documents.ts:22-60`; `packages/domain/src/extracted-document.ts:26`; spike §4 | VERIFICATO |
| O13 | **La chiusura del giorno segna le riunioni lette per id**: un resoconto rigenerato da Logbook (nuova `revision`) non viene riletto | Le decisioni aggiunte dopo non entrano nei punti aperti | Dopo | `packages/application/src/day-closing.ts:84-91`; spike §12 rischio 3 | VERIFICATO (codice); effetto DEDOTTO |
| O14 | **Doppioni Verbale + Logbook**: la stessa riunione può essere registrata da tutti e due (la riga «Meeting 2026-12-02 11:22» è proprio una prova di registrazione in parallelo) | Riunioni e punti doppi in DEEM nel periodo di passaggio. Rimedio della spike: data di taglio | Dopo (messa in servizio, incremento 6) | riga Brainy `01a23646-…`; spike §10 | VERIFICATO (caso); rimedio DEDOTTO |
| O15 | **Conflitti col piano**: `architettura-server.md:33` dice «Brainy fuori dal piano», con un motivo (niente data né versione) che dal 3/12 non vale più. La regola dei rami del 21/11 vuole il lavoro su `feat/server-architecture`, mentre questo ramo parte da `main` | Decide dove e se si sviluppa | Bloccante (decisione) | `git show feat/server-architecture:docs/architettura-server.md` riga 33; spike §13.1-2 | VERIFICATO |
| O16 | **Le regole di assegnazione non sono mai state provate sui dati veri**: R2.7 «da fare», R6c.6 «da fare», R6d.1-R6d.2 «da verificare» | Le regole che la spike riusa per le righe senza progetto non hanno un esito misurato | Prima del 1° incremento (almeno R6d.1-2) | `docs/verifiche-da-fare.md:32`, `:127`, `:145-146` | VERIFICATO |
| O17 | **Nessuna issue aperta** su `limg88/octo` (`gh issue list --state all` senza righe): bug noti solo nei documenti | — | — | `gh issue list` del 3/12 | VERIFICATO |

---

## 2. Logbook

Logbook non l'ho letto: vale la descrizione ricevuta (`crates/client/src/meeting.rs:542` `fill_fields`, `crates/engine/src/fields.rs:27` prompt), più i dati della collection.

| # | Cosa manca o cosa non va | Perché serve all'integrazione | Priorità | Fonte | Stato |
|---|---|---|---|---|---|
| L1 | **Bug: progetto sbagliato o mancante per DEEM.** Le 3 riunioni «[DEEM]» hanno `Viking`, `Logbook` e vuoto; l'unica `DEEM` è «FINCANTIERI \| Briefing». Il prefisso del titolo, il segnale più chiaro, non viene usato | È il filtro su cui Octo si appoggia: oggi DEEM leggerebbe 1 riunione, e sbagliata. Rimedio proposto: regole fisse **prima** del modello (prefisso `[XXX]` del titolo, serie dell'invito, canale, dominio delle email) | Bloccante | `query_collection` 3/12, filtri `Project is DEEM` e `Name contains DEEM` | VERIFICATO (dati); causa DEDOTTO |
| L2 | **Bug: l'opzione `Logbook` fa da raccoglitore.** Il nome dell'app finisce su daily, riunioni sulle navi e su L2 di altri progetti | Una riunione di DEEM con `Logbook` non entra nel filtro. Probabile che il modello prenda il nome dell'app come progetto. Rimedio: togliere `Logbook` dalle opzioni offerte, o lista chiusa | Bloccante | righe del 3/12 («Daily Standup», «[DEEM] Daily Meeting…», «Aggiornamento navi…») | VERIFICATO (dati); causa DEDOTTO |
| L3 | **Opzioni create dal modello senza controllo**: il prompt permette di creare opzioni nuove (`add_options`), e `DEEM` è comparsa oggi | Un'opzione nuova o scritta in un altro modo («Deem», «DEEM ») non corrisponde alla configurazione di Octo. Serve una lista chiusa con sinonimi | Prima del 1° incremento | descrizione di `fields.rs:27`; opzioni del 3/12 | VERIFICATO (descrizione e dati); chi ha creato `DEEM` DA VERIFICARE |
| L4 | **Non si capisce se `Project` è vuoto per scelta, per errore o perché non è ancora scritto.** `fill_fields` gira dopo la pubblicazione, e un errore è solo un avviso (riga pubblicata senza campi) | Octo che legge in quel momento vede «senza progetto», e non distingue «il modello non sa» da «il modello è fallito». Serve uno stato dei campi o un «assegnato da» | Prima del 1° incremento | descrizione di `meeting.rs:542` | DEDOTTO; tempi reali DA VERIFICARE |
| L5 | **Manca il perché del progetto** (proprietà «assegnato da»: regola, serie, modello, manuale) | Per spiegare e correggere un'assegnazione, e perché Octo si fidi solo di quelle deterministiche | Prima del 1° incremento | recap Brainy punto 4 (destinatario giusto: Logbook) | VERIFICATO (assente nelle proprietà) |
| L6 | **Mancano UID dell'invito e link della riunione Teams** | Senza, l'aggancio alla riunione del calendario resta per ora e titolo, e le ricorrenti sono ambigue. Serve anche una «serie» che si ricordi il progetto | Prima del 1° incremento | proprietà della collection; spike §3.2; `docs/verbale-richieste.md:42-50` | VERIFICATO (assente) |
| L7 | **Partecipanti senza email; segnaposto e nomi soli**: «Speaker N», «Unknown speaker», «Microfono N», «Interlocutore N», nomi soli, `People` vuoto mentre il riepilogo nomina persone | Le regole per persona di Octo (O9) e la regola «dominio email» falliscono | Prima del 1° incremento | righe del 3/12; esempi della spike | VERIFICATO |
| L8 | **Ora senza fuso**: `Time` è testo «HH:MM». Brainy ha date con ora e offset (descrizione di `query_collection`), che Logbook non usa | Octo deve indovinare il fuso (si assume Europe/Rome) | Prima del 1° incremento (ripiego possibile) | schema della collection; descrizione del tool `query_collection` | VERIFICATO |
| L9 | **Riunioni riservate nella stessa collection senza marcatura** (1:1 di performance, colloqui, retribuzioni) | Rischio di riservatezza: per persona potrebbero entrare in un progetto (O4). Serve una proprietà «riservata», una collection a parte o la non pubblicazione | Prima del 1° incremento | righe del 1-2/12 («CM - 1to1 …», «Colloquio Interno …», «Allineamento con Giovanna» 16:25) | VERIFICATO (dati) |
| L10 | **Trascrizione solo per le registrazioni nuove** (aggiornato il 4/12): Logbook la scrive come sottopagina «Transcript: <titolo>», ma ce n'è una sola in tutto il workspace (una prova di 0 s); lo storico ne è senza | Per lo storico la chiusura del giorno e le citazioni lavorano sul resoconto, non sul parlato. Va chiesto se lo storico sarà recuperato | Dopo | `list_pages`/`fetch_page` del 4/12; spike §3.1 | VERIFICATO |
| L14 | **Bug: testo di autocorrezione del modello nei resoconti**, per esempio «Correction: the names block above is not supported by the transcript, so it should be disregarded» (almeno in «Daily Standup Interna», «AI Adoption», «Sync Viking con Cetena», «PI6 Closing») | Finirebbe nel `report.md` e nelle citazioni di Octo come se fosse parte del resoconto | Prima del 1° incremento | `search` del 4/12 | VERIFICATO |
| L11 | **Registrazioni parziali o vuote senza stato**: durata 0 o pochi minuti, «(Parziale)» solo nel titolo | Octo dovrebbe saltarle o dire che sono incomplete; oggi lo capisce solo dal testo | Dopo | righe «[SRtP] Daily Meeting» (0 min), «[DEEM] Shore di Viking … (Parziale)» | VERIFICATO (dati) |
| L12 | **Nessun segno nel tempo** (marker) e nessuna sezione stabile per citare | Equivalente di `markers.json` di Verbale | Dopo | spike §3.2 | VERIFICATO (assente) |
| L13 | **Che cosa riceve davvero il modello** (campi, opzioni, invito) e **se ci sono regole prima del modello** | Per proporre correzioni precise a L1-L3 | Prima del 1° incremento | solo descrizione ricevuta | DA VERIFICARE |

---

## 3. Brainy

| # | Cosa manca o cosa non va | Perché serve all'integrazione | Priorità | Fonte | Stato |
|---|---|---|---|---|---|
| B1 | **Client OAuth desktop**: va provato che `register` accetti un `redirect_uri` di loopback `http://127.0.0.1:<porta>/callback` e lo scope `read` soltanto; vanno sapute la durata dei token e la rotazione del refresh | Senza, l'accesso dalla pagina Fonti (incremento 1) non si fa | Bloccante | metadati OAuth (`esempi/auth-discovery.txt`); niente registrazione fatta | DA VERIFICARE |
| B2 | **Lo scope `read` rifiuta davvero le scritture?** | È la garanzia di sola lettura promessa dalla spike | Prima del 1° incremento | spike §2.1 | DA VERIFICARE (provarlo vuol dire tentare una scrittura: solo con un token `read` in un workspace di prova) |
| B3 | ~~`last_edited_at`/`revision` mancano nelle righe e come filtro~~ **Risolto il 4/12**: ogni riga ha `edited_at` e `query_collection` accetta `edited_after` (provato: 171 righe dopo il 3/12 12:00) | Lettura incrementale senza una `fetch_page` per riga | — | `query_collection` del 4/12 | VERIFICATO |
| B4 | **Nessuna vista per progetto**: c'è solo «Table». Se si sceglie la vista (spike §5 opzione 1), la deve creare il PM, perché Octo non scrive | Il filtro per progetto visibile in Brainy | Prima del 1° incremento (se scelta) | `query_collection` 3/12: `views` = solo «Table» | VERIFICATO |
| B5 | **Paginazione a `offset` su una collection che cresce**: con righe aggiunte durante la lettura una riga può saltare o ripetersi | Lettura completa e stabile. Ripiego: filtro `Date on_or_after` e ordine crescente, con id già visti | Prima del 1° incremento (lato Octo) | descrizione di `query_collection` (`offset`, `total_rows` 176→180 in un giorno) | DEDOTTO |
| B6 | **Persone come testo**: esiste un tipo «person» solo per i membri del workspace; i partecipanti esterni restano testo | Vedi L7: serve una proprietà con le email | Dopo | descrizione di `query_collection` (filtro «person») | VERIFICATO (schema); uso DEDOTTO |
| B7 | **Avvisi di cambiamento** (sottoscrizione MCP o webhook): oggi solo lettura periodica | Letture più rare e più fresche. Nella riunione del 3/12 10:06 si dice che Marco preferisce la subscription sugli MCP ai webhook | Dopo | riepilogo della riga `01a23b38-…` | VERIFICATO (intenzione detta); disponibilità DA VERIFICARE |
| B8 | **Limiti di frequenza e tempi** non misurati | Lettura iniziale di 180 righe più `fetch_page` | Prima del 1° incremento | spike §2.1 | DA VERIFICARE |
| B9 | **Il destinatario dei punti 3-4 del recap è sbagliato**: «come si assegna il progetto» e «perché è stato scelto» sono di Logbook (L4, L5, L13), non di Brainy | Le richieste vanno a chi può risolverle | Prima del 1° incremento | `output/recap-brainy.md` punti 3-4 e sezione sull'assegnazione; Background | VERIFICATO |

---

## 4. Galley

Fatti della spike (§2.2, §4) e del recap; oggi nessuna chiamata nuova a Galley.

| # | Cosa manca o cosa non va | Perché serve all'integrazione | Priorità | Fonte | Stato |
|---|---|---|---|---|---|
| G1 | **Client OAuth desktop**: come B1 (loopback, durata dei token, rotazione) | Accesso dalla pagina Fonti | Bloccante (per l'incremento Galley) | `esempi/auth-discovery.txt` | DA VERIFICARE |
| G2 | **Ruolo di un utente normale**: la spike ha usato una chiave admin con ruolo `manager`; un PM può vedere meno collection | La scelta della collection nella pagina Fonti | Prima del 1° incremento | spike, «Limite principale» | DA VERIFICARE |
| G3 | **Percorsi non stabili**: oggi tutto sta in `.uploads/`. Con `galley sync` i percorsi cambiano, e Octo li usa come chiave del testo estratto | Testi doppi o orfani in `_octo/testo/galley/`. Ripiego: chiave = `id`, percorso solo per mostrare | Prima del 1° incremento | spike §4; recap Galley, domande | VERIFICATO (stato di oggi); evoluzione DA VERIFICARE |
| G4 | **Durata del registro dei cambi** (`AUDIT_RETENTION_DAYS`): un cursore troppo vecchio porta a `reset: true` | Octo deve saper ripartire da un elenco completo | Prima del 1° incremento | spike §2.2 | DA VERIFICARE (la durata); `reset` VERIFICATO |
| G5 | **Valori di `warnings` sconosciuti** (in DEEM tutti vuoti) | Vanno mappati su `ExtractionWarning` e mostrati | Prima del 1° incremento | recap Galley punto 5 | VERIFICATO (vuoti) |
| G6 | **pptx: il testo di immagini e grafici manca senza avviso** | Chiedi risponde «non c'è» su un deck che lo contiene. Minimo: un avviso | Dopo (avviso: prima del 1° incremento Galley) | spike §4; recap punto 2 | VERIFICATO |
| G7 | **Segni di pagina per passaggio, non per pagina** (pdf e pptx) | La citazione «p. N» è la pagina d'inizio del passaggio. Ripiego: «da pagina N» | Dopo (bloccante solo se la pagina esatta è un requisito, domanda 4) | spike §4; recap punto 1 | VERIFICATO |
| G8 | **docx senza localizzatore** (`pageCount`, `pageFrom`, `section` = null) | Citazione solo del documento intero | Dopo | spike §4; recap punto 3 | VERIFICATO |
| G9 | **Titolo dei pptx = titolo del master** | Si mostra il nome del file | Dopo | spike §2.2; recap punto 4 | VERIFICATO |
| G10 | **xlsx letti per intero e registrazioni** mai provati | Formato del testo dei fogli per Chiedi | Dopo | spike §4 | DA VERIFICARE |
| G11 | **Sottoscrizione `galley://…`** e limiti di frequenza non provati | Lettura incrementale senza polling | Dopo | spike, «Limite principale» | DA VERIFICARE |

---

## Domande aperte per te

1. **Che cos'è DEEM rispetto a Viking e Fincantieri?** Una riunione «[DEEM] Shore di Viking» ha `Project = Viking`, e l'unica `DEEM` è un briefing Fincantieri. Il progetto Octo DEEM deve leggere una sola opzione, più opzioni (DEEM + Viking?), o il prefisso del titolo?
2. **Filtro per progetto**: vista Brainy creata da te (visibile, ma dipende dall'assegnazione di Logbook) oppure opzione salvata in Octo con regole proprie (prefisso del titolo) sopra quella di Logbook?
3. **Righe senza progetto**: Octo le ignora del tutto (più sicuro, viste le 1:1 e i colloqui) o le propone in «da assegnare» senza mai importarle da sole?
4. **Citazioni dei documenti**: «da pagina N» va bene, o la pagina esatta dei pdf è un requisito (G7)?
5. **Piano e rami** (O15): rivedere la riga 33 di `architettura-server.md` e lavorare su `feat/server-architecture`, o un'eccezione da `main`?
6. **Logbook**: chi apre le richieste L1-L9 al manutentore, e il recap Brainy va corretto spostando i punti 3-4 su Logbook (B9)?
