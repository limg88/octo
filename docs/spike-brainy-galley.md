# Spike — Octo legge riunioni e documenti da Brainy e Galley

Data: 2 dicembre 2026. Ramo: `feature/brainy-galley-mcp` (da `main` a `9efb510`). Solo lettura: nessuna scrittura su Brainy o Galley, nessun codice di produzione.

**Come leggere questo documento.** Ogni risultato porta uno di questi marcatori:

- **[REALE]**: verificato con una chiamata reale di sola lettura; la risposta, anonimizzata, è in [`spike-brainy-galley/esempi/`](spike-brainy-galley/esempi/).
- **[CODICE]**: letto nel codice di `main`, con `file:riga`.
- **[DEDOTTO]**: inferenza o proposta, da verificare.

**Limite principale della spike.** Galley è stato verificato in un secondo momento (2 dicembre 2026, stesso giorno), con chiamate reali di sola lettura sulla collection DEEM (§2.2, §4) [REALE]. La chiave usata ha ruolo admin e `manager` sulla collection: con un utente normale l'elenco delle collection può essere più corto [DEDOTTO]. Restano non verificati: le risorse `galley://…` con sottoscrizione, la durata del registro dei cambi (`AUDIT_RETENTION_DAYS`), i limiti di frequenza, gli xlsx letti per intero e le registrazioni (DEEM non ne ha).

---

## Sintesi

1. **La strada consigliata**: due adattatori nuovi che leggono dagli MCP e **scrivono la memoria del progetto nello stesso formato di oggi**: `_octo/riunioni/<cartella>/` con `_meta.md` per le riunioni, `_octo/testo/…md` per i documenti. Dominio, «Oggi», chiusura del giorno, Chiedi e deliverable non cambiano, perché leggono già quei file. Cambiano la configurazione delle fonti, il cablaggio e la pagina Fonti.
2. **Il workspace Brainy non è un progetto, ma ora la riga dice il progetto** [REALE, 3/12]. Il workspace «DEEM» è l'archivio di tutte le riunioni di Logbook (176 righe). La proprietà `Project` ha ora i progetti veri (Petrolvalves 8 righe, SRtP 31…), ma non un'opzione «DEEM», e 77 righe sono senza progetto. Proposta: una **vista Brainy per progetto**, letta con `query_collection(view_id)`; `placeMeeting` (`packages/domain/src/meetings/place.ts:62`) solo per le righe senza progetto.
3. **La trascrizione arriva, ma solo per le registrazioni nuove** [REALE, 4/12]: Logbook la scrive come sottopagina «Transcript: <titolo>» della riga, a turni con chi parla e il minuto. Il 4/12 ce n'è una sola in tutto il workspace (una prova di 0 s); le righe precedenti, anche di oggi, non l'hanno. Per lo storico si cita il resoconto, non il parlato.
4. **Autenticazione**: entrambi i server usano OAuth 2.1 con registrazione dinamica del client, PKCE e token di aggiornamento; Galley offre solo lo scope `read`, Brainy `read` e `write` [REALE]. Octo può chiedere solo `read` a tutti e due, e la sola lettura diventa una garanzia del server, non solo una promessa del codice.
5. **Galley dà il testo, non il file** [REALE]: `fetch_document` restituisce Markdown con segni `<!-- page N -->` (pagina per i pdf, diapositiva per i pptx), e non c'è un tool che dia i byte. L'adattatore Galley scrive `_octo/testo/galley/…md` con `extractedDocument`, senza `TextExtractor`; l'aggiornamento incrementale usa `contentAt`/`sha256` e il registro dei cambi `list_changes`. I segni di pagina però sono per passaggio, non per pagina, e i docx non ne hanno (§4).
6. **Conflitto col piano server**: `docs/architettura-server.md` (ramo `feat/server-architecture`, riga 33) dice «Brainy fuori dal piano», perché le pagine non avevano data né versione. Dal 3/12 entrambe le cose ci sono [REALE]: `Date` per riga, e `created_at`, `last_edited_at` e `revision` nell'intestazione di `fetch_page`. La ragione dell'esclusione è quindi caduta; resta solo che la revisione non si vede nell'elenco delle righe (§2.1). Va deciso da te (domande aperte §13).

---

## 1. Mappa attuale: chi legge riunioni e documenti

### 1.1 Riunioni (oggi: export di Verbale) [CODICE]

| Strato | Elemento | Dove |
|---|---|---|
| Dominio | `MeetingsSourceConfig` (cartella di Verbale, `since`, `released`, `kept`) | `packages/domain/src/meetings/model.ts:8` |
| Dominio | `RecordedMeeting`, `MEETINGS_FOLDER = _octo/riunioni`, `MEETING_TEXT_FILES` (`transcript.md`, `notes.md`, `report.md`, `markers.json`) | `model.ts:26-60` |
| Dominio | `meetingMeta` (scrive `_meta.md`), `parseMeetingMeta`, `StoredMeeting` | `model.ts:244`, `:281`, `:292` |
| Dominio | `placeMeeting`: la riunione è del progetto, di un altro o incerta (persone, parole, scelta del PM o di Claude) | `packages/domain/src/meetings/place.ts:62` |
| Dominio | `SourcesConfig.meetings`, `PersonalSources.meetings.root`, `mergeSources`/`splitSources` | `packages/domain/src/sources-config.ts:17`, `:40`, `:57`, `:74` |
| Porta | `MeetingExports` (sola lettura della cartella di Verbale) | `packages/application/src/ports.ts:215` |
| Porta | `MeetingReader` (Claude legge e prepara le riunioni) | `ports.ts:853` |
| Use case | `createMeetings`: `view`, `save`, `sync`, `configured`, `readableHere`, `imported`, `unassigned`, `assign`, `move` | `packages/application/src/meetings.ts:97`, `:141` |
| Use case | Alimentazione: la lettura delle riunioni parte solo se la cartella è leggibile da questo computer | `packages/application/src/feeding.ts:53`, `:78` |
| Use case | Chiusura del giorno: `meetings.imported` e file delle riunioni dati a Claude | `packages/application/src/day-closing.ts:84`, `:133` |
| Use case | «Oggi»: stato della fonte, riunioni del progetto, preparazione | `packages/application/src/today.ts:349`, `:467`, `:874` |
| Use case | Mappa delle fonti | `packages/application/src/source-map.ts:51` |
| Adattatore | `createFsMeetingExports` | `packages/infrastructure/src/fs/fs-meeting-exports.ts:42` |
| Adattatore | Lettore Claude delle riunioni (prompt di preparazione) | `packages/infrastructure/src/claude/meeting-reader.ts:37` |
| Composizione | `createMeetings({ exports: createFsMeetingExports(…) })` | `apps/desktop/src/main/main.ts:555-558` |
| IPC | `meetings.sync`, `meetings.imported` | `apps/desktop/src/main/ipc.ts:864`, `:877`, `:895` |
| Schermate | Impostazioni del progetto → sezione Riunioni (`MeetingsSection`, con `MeetingsHeld`) | `apps/desktop/src/renderer/ProjectSettings.tsx:89`, `MeetingsSection.tsx:34,71,78,171`, `MeetingsHeld.tsx:35,37,58` |
| Schermate | «Oggi» (agenda e riunioni) | `TodayView.tsx:389`, `TodayAgenda.tsx` |
| Schermate | Deliverable: campo «riunione» | `DeliverablesView.tsx:500`, `MeetingField.tsx:26` |
| Schermate | Guida iniziale | `SetupGuide.tsx` |

Chiedi non chiama `Meetings`: l'agente (Claude Code con Read, Grep e Glob) cerca nella cartella del progetto, quindi legge `_octo/riunioni/` come ogni altro file [CODICE, `docs/architettura-server.md:98` su `feat/server-architecture`].

### 1.2 Documenti (oggi: file della cartella del progetto) [CODICE]

| Strato | Elemento | Dove |
|---|---|---|
| Dominio | `EXTRACTED_TEXT_FOLDER = _octo/testo`, `extractedTextPath`, `sourcePathOf`, `SourceFileStamp`, `extractedDocument`, `isCurrentText` | `packages/domain/src/extracted-document.ts:22-40` |
| Porte | `TextExtractor` (Office e PDF → testo con localizzatori), `ProjectFiles` | `ports.ts:298`, `:307` |
| Use case | `createDocuments.convert`: converte ogni file nuovo o cambiato e toglie il testo dei file spariti | `packages/application/src/documents.ts:22-60` |
| Use case | Limite `MAX_DOCUMENT_BYTES` (100 MB), riusato dalla chat | `documents.ts:35`, `chat-files.ts:9` |
| Use case | Alimentazione: `documents.convert` | `feeding.ts:84` |
| Adattatore | `createWorkerTextExtractor`, `createFsProjectFiles` | `packages/infrastructure/src/extract/worker-extractor.ts:15`, `main.ts:537`, `:596-597` |
| IPC | `documents.convert` | `ipc.ts:936` |
| Schermate | Impostazioni del progetto → sezione Documenti | `ProjectSettings.tsx:105`, `DocumentsSection.tsx:21,38` |

I documenti non hanno una configurazione: sono i file che il PM mette nella cartella del progetto. `SourcesConfig` non ha una voce `documents` (`sources-config.ts:17`) [CODICE].

### 1.3 Fonti remote già presenti, il modello da seguire [CODICE]

- Porta `FeedReader` (`check`, `choices`, `read` con cursore): `ports.ts:322`. Implementata da `createConnectorFeedReader` (`packages/infrastructure/src/feeds/connector-feed-reader.ts:460`) sopra `packages/connectors` (Jira, Confluence, Azure DevOps, DWSI; `createSafeHttp` in `packages/connectors/src/safe-http.ts:187`).
- Credenziali in `SecretVault` (`ports.ts:344`), implementato da `createFileVault` cifrato con `safeStorage` di Electron (`main.ts:226-228`, `:487`).
- Configurazione divisa tra quella del progetto (`_octo/.impostazioni/sources.json`, `project-files.ts:126`) e quella della persona (`createSplitSourceSettings`, `main.ts:531`).

---

## 2. Capacità dei due server MCP

### 2.1 Brainy (`https://brainy.self-en.uk/api/mcp`)

**Trasporto e autenticazione** [REALE, `esempi/auth-discovery.txt`]: Streamable HTTP. Senza token risponde 401 con `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728). Server di autorizzazione: endpoint `authorize`, `token`, `register` (registrazione dinamica, RFC 7591) e `revoke`; codice di autorizzazione con PKCE S256; `refresh_token`; client pubblico (`token_endpoint_auth_methods_supported: none`); scope `read` e `write`.

**Tool** [REALE: 44 tool esposti al connettore di Claude Code]. Quelli di sola lettura che servono a Octo:

| Tool | Uso per Octo | Paginazione e limiti |
|---|---|---|
| `list_workspaces` | scelta del workspace nella pagina Fonti | — |
| `list_spaces`, `list_pages` | scelta della collection | — |
| `query_collection` | elenco delle riunioni con le loro proprietà | `limit` 1–500 (predefinito 100), `offset`, `total_rows`; fino a 20 filtri (`Date` con `on_or_after`, `People contains`…), ordinamento [REALE] |
| `fetch_page` | resoconto di una riunione in Markdown | intestazione YAML con `page_id`, `url`, `workspace_id`, `parent`, `icon`, `role` [REALE] |
| `list_blocks` | resoconto diviso in blocchi con id stabile (utile per le citazioni) | [REALE] |
| `search` | ricerca per parole e per significato, filtrabile per workspace o spazio | `limit` 1–50; ogni risultato dice `match: words / meaning / both` [REALE] |
| `backlinks`, `list_comments` | non servono | — |

Gli altri tool (`create_*`, `update_*`, `delete_*`, `trash_page`, `upload_image`, automazioni…) scrivono. **Con lo scope `read` il server dovrebbe rifiutarli** [DEDOTTO: non provato, perché provarlo vorrebbe dire tentare una scrittura].

**Limiti osservati** [REALE]:
- **aggiornato il 4/12** [REALE]: ogni riga di `query_collection` ha `edited_at` (quando sono cambiate le proprietà o il contenuto della pagina, al millesimo e con il fuso, per esempio `2026-12-04T09:47:51.647+01:00`), e il nuovo parametro `edited_after` restituisce solo le righe cambiate dopo un istante. Lo strumento consiglia di passare l'ora dell'ultima lettura meno un minuto: una riga può tornare due volte, nessuna va persa. Provato con `edited_after` = 3/12 12:00: 171 righe. Le date con ora arrivano con il fuso del workspace, ma qui l'ora sta ancora in `Time` come testo. La lettura incrementale non richiede più una `fetch_page` per riga;
- **(3/12, superato in parte dal 4/12)** l'intestazione di `fetch_page` ora ha `created_at`, `last_edited_at` (istanti ISO in UTC) e `revision` (impronta esadecimale di 16 cifre). Il 2/12 mancavano. Restano però **solo in `fetch_page`**: le righe di `query_collection` e `list_blocks` non li riportano, e `query_collection` non li accetta come filtro né come ordinamento (`Unknown property "last_edited_at"`). Per accorgersi di un resoconto cambiato bisogna quindi rileggere ogni pagina con `fetch_page` e confrontare `revision`. Con 176 righe sono 176 chiamate per lettura; basterebbe che Brainy esponesse `last_edited_at` nelle righe e come filtro per leggere solo le pagine cambiate;
- gli id sono UUID v7, quindi l'id contiene il momento della creazione;
- **viste** [REALE sullo schema, non eseguito]: `add_view` crea una vista di una collection con fino a 20 filtri (anche `Project is <opzione>`), ordinamenti e colonne scelte; `create_linked_view` mostra la collection in un'altra pagina con una vista sua; `query_collection` con `view_id` applica i filtri e gli ordinamenti della vista. Oggi la collection ha la sola vista «Table». Non ho creato viste, per il vincolo di sola lettura;
- la `search` per significato trova anche pagine vuote («Untitled», `match: meaning`, `snippet` vuoto);
- non si sono visti limiti di frequenza né tempi lunghi: ogni chiamata ha risposto in meno di un secondo (impressione, non misurata).

### 2.2 Galley (`https://galley.self-en.uk/mcp`)

**Trasporto e autenticazione** [REALE]: come Brainy (Streamable HTTP, 401 con metadati, OAuth 2.1, registrazione dinamica, PKCE, refresh), ma con il solo scope `read`.

**Tool** [REALE]: 21 tool, tutti di lettura (elenco e schemi in [`esempi/galley-tools.md`](spike-brainy-galley/esempi/galley-tools.md)). Nessun tool di upload, modifica o cancellazione, coerente con lo scope `read`. Quelli che servono a Octo:

- `list_collections`: id, nome, documenti per stato, byte, ruolo. DEEM (`01a2362b-…`): 96 documenti, tutti `indexed`, 262 MB, nessun template di metadati.
- `list_documents` (`collection_id`, `prefix`, `status`, `limit` ≤ 500, `after`): per ogni documento `id`, `path`, `kind` (pdf, docx, pptx, xlsx, text…), `size`, `status`, `pageCount`, `version`, `contentAt` (quando è arrivato il contenuto), `updatedAt` (= `indexedAt`), `sha256`, `warnings`, `error`. In DEEM tutti i path stanno sotto `.uploads/` (caricati dal web, non con `galley sync`) in 5 cartelle: `Economics`, `Functional Documents`, `Other Documents`, `SAL Docs & Deliverables`, `SOW`.
- `fetch_document` (`document_id`, `page_from`, `page_to`): **testo Markdown** con intestazione (id, path, link, stato, pagine) e segni `<!-- page N -->` (dettagli in §4).
- `list_changes` (`collection_id`, `after` = cursore, `limit` ≤ 1000): cambi dopo un cursore (aggiunto, nuovo contenuto, ripristinato, cancellato). Senza cursore risponde `reset: true` con un cursore da cui ripartire, dopo un elenco completo. È ciò che usa `galley sync --watch`.
- `get_digest` / `list_folder_digests`: impronta (XOR di path+sha256) dell'intera collection o per cartella, con conteggio e byte, calcolata ogni pochi minuti; serve a dire «niente di nuovo» con una chiamata.
- `list_versions`: versione corrente e precedenti (chi, quando); le precedenti non sono indicizzate. In DEEM ogni documento è alla versione 1.

**Ricerca** [REALE]: `search` (`query` ≤ 1000 caratteri, `collection_id` o `hub_id`, `filters` sui metadati, `limit` ≤ 50, `per_document` ≤ 50) cerca per parole e per significato insieme (`"search": "words and meaning"`; modello di embedding Qwen3-Embedding-0.6B da `get_status`). Ogni risultato dà `documentId`, `path`, `section`, `pageFrom`/`pageTo`, `sheet`, `text` del passaggio, `snippet`, `match` (words, meaning, both, path), `score` e un `url` che apre Galley sul passaggio. Esempio in [`esempi/galley-search.json`](spike-brainy-galley/esempi/galley-search.json). `find_documents` cerca per nome del file o titolo.

**Paginazione e limiti** [REALE]: gli elenchi hanno `next` da ripassare come `after`; `fetch_document` si pagina per intervallo di pagine. Le risposte sono arrivate in meno di un secondo (impressione, non misurata) e non si sono visti limiti di frequenza. Galley accetta pdf, immagini, docx, pptx, xlsx, audio/video, md e txt (`get_status`).

**Altre osservazioni** [REALE]: due xlsx in cartelle diverse hanno lo stesso `sha256` (copie identiche); per i pptx il `title` è quello del master («<TITOLO DEL MASTER>», uguale per tutti i deck), quindi il nome da mostrare è `filename`; per 3 docx e un pptx l'anteprima è fallita (`preview: failed`), ma il testo c'è.

---

## 3. Workspace DEEM su Brainy e modello della riunione

### 3.1 Com'è organizzato [REALE]

- Workspace «DEEM» (`01a153bf-…`), ruolo owner, impostato come predefinito. **Nessuno spazio** (`list_spaces` → `[]`).
- La pagina indicata (`01a15a2d-…`) contiene una sola collection inline, **«Logbook 2026»** (`01a23640-…`), con una vista Table.
- Al 2/12 c'erano 7 righe, tutte del 2026-12-02. **Al 3/12 sono 176**, dal 2026-11-03 al 2026-12-03: lo storico è stato caricato. Ogni riga è una pagina con icona 🎙️. La pagina contenitore si chiama «Meetings».
- C'è anche una pagina «Untitled» vuota nel workspace, trovata dalla ricerca.

Proprietà della collection:

| Proprietà | Tipo | Note |
|---|---|---|
| `Name` | title | titolo della riunione; a volte generico («Meeting 2026-12-02 11:14») |
| `Date` | date | giorno, senza ora |
| `Time` | text | ora locale «HH:MM», **testo**, senza fuso |
| `Duration (min)` | number | minuti; si arriva a 0 |
| `Project` | select | **aggiornato il 3/12**: opzioni Logbook, SRtP, Viking, Repo Pilot, WSO2, Petrolvalves, Fincantieri. Righe per progetto: Petrolvalves 8, SRtP 31, **vuoto 77 su 176**. **Non c'è un'opzione «DEEM»** |
| `Topics` | multi_select | argomenti |
| `People` | text | nomi separati da virgole, **senza indirizzi**; anche «Speaker 1» |
| `Summary` | text | riassunto breve |

Corpo di ogni pagina ([REALE], `esempi/brainy-fetch_page.md`, `esempi/brainy-list_blocks.json`):

- le proprietà ripetute in elenco;
- una riga «Recorded <data> <ora> · <min> min · <persone>», dove le persone possono includere «Unknown speaker»;
- `## Riepilogo`;
- `## Decisioni` (elenco puntato);
- `## Azioni`: blocchi `to_do` «- [ ] testo — Assegnatario», con l'assegnatario a volte assente;
- `## Dettagli` con `###` per argomento.

Nessun allegato e nessun collegamento all'invito del calendario. **Dal 4/12** [REALE] la trascrizione può esserci come sottopagina «Transcript: <titolo>» (icona 📜, letta con `list_pages` sulla riga e poi `fetch_page`): intestazione «Recorded <data ora> · <durata> · <persone>», poi turni `**<persona>** · mm:ss` seguiti dal testo. Il 4/12 c'è solo sotto una riga di prova.

**Contenuto** [REALE]: il workspace «DEEM» tiene le riunioni di tutti i progetti, quindi è l'archivio di Logbook e non quello di un progetto. Il 2/12 nessuna delle 7 righe riguardava DEEM. Il 3/12 l'opzione `Project` riconosce già Petrolvalves e SRtP; quale opzione corrisponda al progetto Octo «DEEM» è da chiarire (§13).

### 3.2 Corrispondenza con il modello di dominio

| `RecordedMeeting` / `_meta.md` | Da Brainy | Esito |
|---|---|---|
| `id` | `page_id` | ok, stabile [REALE] |
| `title` | `Name` | ok |
| `started` (istante) | `Date` + `Time` | **diverso**: ora come testo, senza fuso; va interpretata come ora italiana [DEDOTTO] |
| `timezone` | — | **manca**: si assume `Europe/Rome` (`PRODUCT_TIME_ZONE`) |
| `durationSeconds` | `Duration (min)` × 60 | approssimato al minuto |
| `participants` | `People` (testo) | **diverso**: nomi senza indirizzi. `placeMeeting` confronta le persone con `attends` (`packages/domain/src/attends.ts`), che con i soli nomi lavora peggio. Da verificare sui nomi della squadra DEEM |
| `calendarEventUID`, `onlineMeetingURL` | — | **mancano**: l'aggancio della riunione all'invito («Oggi», riunioni tenute e non registrate) perde la chiave sicura e resta il confronto per ora e titolo [DEDOTTO] |
| `exportRevision`, `exportedAt` | `revision` di `fetch_page`, `edited_at` della riga | **ci sono** [REALE]: `edited_after` dice quali righe rileggere (dal 4/12); `revision` è un'impronta, si confronta per uguaglianza. Vanno nel `_meta.md`, e una revisione diversa vuol dire resoconto cambiato |
| progetto della riunione | `Project` | **nuovo** [REALE]: filtro diretto per progetto. Le 77 righe senza progetto restano da assegnare con `placeMeeting` [DEDOTTO] |
| File `transcript.md` | sottopagina «Transcript: <titolo>» | **dal 4/12, solo per le registrazioni nuove** [REALE]: turni `**persona** · mm:ss`, convertibili nel formato di Verbale [DEDOTTO]. Lo storico ne è senza |
| File `report.md` / `notes.md` | corpo di `fetch_page` | ok come `report.md` |
| File `markers.json` | — | manca |
| Decisioni, azioni | sezioni del corpo | **in più**: oggi Octo le ricava da sé (Claude). Si possono passare già strutturate alla chiusura del giorno [DEDOTTO] |
| `Topics`, `Summary` | proprietà | in più; il `Summary` può andare nel `_meta.md` |

---

## 4. Collection DEEM su Galley e modello del documento

Cosa serve sapere per decidere, la risposta trovata e cosa ne segue:

| Domanda | Risposta | Conseguenza |
|---|---|---|
| Galley restituisce il **testo estratto** con localizzatori (pagina, diapositiva)? | **Sì** [REALE]: `fetch_document` dà Markdown con `<!-- page N -->`; nessun tool dà il file | vale la riga «se sì»: si scrive `_octo/testo/galley/<path>.md` con `extractedDocument`, senza `TextExtractor` né `createWorkerTextExtractor` [DEDOTTO] |
| C'è una **data di modifica** o un'impronta per documento? | **Sì** [REALE]: `contentAt`, `sha256`, `version`, più `list_changes` e `get_digest` per la collection | lettura incrementale: `contentAt` in `modifiedAt`, `list_changes` per sapere cosa rileggere [DEDOTTO] |
| La **ricerca** nei contenuti è esposta? | **Sì** [REALE]: parole e significato, filtro per collection | per la v1 non serve, l'agente cerca nei file; utile per l'opzione C (§12) |
| I metadati (autore, versione, tag) | in DEEM nessun template; `version` e `createdBy` da `list_versions` [REALE] | `version` nell'intestazione del testo estratto; l'autore non serve [DEDOTTO] |

**Localizzatori, nel dettaglio** [REALE, esempi in [`esempi/galley-fetch_document.md`](spike-brainy-galley/esempi/galley-fetch_document.md)]:

- **pdf**: i segni `<!-- page N -->` cadono all'inizio di ogni passaggio indicizzato, che copre una o più pagine. Chiedendo le pagine 5–7 di un pdf di 7, la risposta parte da `<!-- page 4 -->` e la pagina 5 non ha un segno suo. Il numero di pagina è quindi quello d'inizio del passaggio; `search` dà `pageFrom`–`pageTo`.
- **pptx**: «page» è la diapositiva, con la stessa granularità per passaggio: un deck di 23 diapositive ha `<!-- page 1 -->` per un passaggio che ne copre diverse. Il testo di immagini e grafici nelle diapositive non c'è: in un deck di 4 diapositive le ultime 3 danno solo il titolo («## Sprint 19»), con 1 solo passaggio e nessun avviso.
- **docx**: nessuna pagina (`pageCount: null`), nessun segno; in `search` `pageFrom`, `pageTo` e `section` sono `null`. Le tabelle diventano righe con `|`.
- **xlsx**: `search` ha un campo `sheet`; il testo di un foglio non è stato letto [DA VERIFICARE].

**Corrispondenza con il dominio** [CODICE per i tipi, DEDOTTO per la scelta]:

- `SourceFileStamp` (`packages/domain/src/extracted-document.ts:26`): `path` → `galley/<path senza «.uploads/»>` (leggibile e stabile finché il file non viene spostato; l'`id` va nell'intestazione per ritrovarlo); `size` → `size`; `modifiedAt` → `contentAt`, non `updatedAt`, che cambia a ogni reindicizzazione. `isCurrentText` funziona così com'è. Lo `sha256` non ha un campo in `SourceFileStamp`: o si aggiunge, o basta `list_changes`.
- `Extraction` / `Locator` (`packages/domain/src/extraction.ts:2`): il testo di `fetch_document` si divide sui segni `<!-- page N -->`; ogni parte diventa un `TextChunk` con `{ kind: 'page' }` per i pdf e `{ kind: 'slide' }` per i pptx, con il numero d'inizio del passaggio. Il docx è un solo pezzo senza localizzatore di pagina (`paragraph` richiederebbe di contare i paragrafi da sé). `extractor`: `"galley"`, così `isCurrentText` distingue un testo di Galley da uno estratto in locale. Gli avvisi di Galley (`warnings`) hanno valori non visti (in DEEM sono tutti vuoti): vanno mappati su `ExtractionWarning` quando se ne vede uno.
- Conseguenza per Chiedi: la citazione «p. N» di un pdf di Galley può indicare la pagina d'inizio del passaggio, non quella esatta; il testo stampato «Pag. 5/ 7», quando c'è, resta nel file.

---

## 5. Associazione progetto → sorgenti

**Proposta** [DEDOTTO], nello stile di `SourcesConfig`:

```ts
// packages/domain/src/sources-config.ts: due voci nuove, entrambe opzionali (null = non configurata)
brainy: { workspaceId: string; collectionId: string; viewId: string | null; project: string | null; since: string | null; released?: string[]; kept?: string[] } | null
galley: { collectionId: string } | null
```

- **Dove**: nel `sources.json` del progetto (`_octo/.impostazioni/`), condiviso con la cartella come le altre fonti. Gli id sono del progetto, non della persona.
- **Il token OAuth è della persona**: va in `SecretVault` (`createFileVault`, cifrato), come i token di Jira. Un token per server, non per progetto: con un solo accesso si vedono tutti i workspace della persona.
- **Scelta, non id digitati**: la pagina Fonti offre i workspace e le collection presi da `list_workspaces`/`list_pages` e da Galley, come fa oggi `FeedReader.choices`.
- **Più progetti**: ogni progetto ha la sua coppia. Più progetti puntano alla stessa collection, perché è unica per tutti. Chi sceglie le righe del progetto, in ordine di preferenza [DEDOTTO]:
  1. **una vista dedicata per progetto** in Brainy (per esempio «Octo · Petrolvalves» con filtro `Project is Petrolvalves`): Octo salva il `viewId` e legge con `query_collection(view_id)`. Il filtro è visibile e modificabile in Brainy senza toccare Octo. La vista la crea il PM in Brainy, perché Octo non scrive;
  2. **l'opzione `Project`** salvata in `project`, filtrata da Octo con `Project is <opzione>`: niente da creare in Brainy, ma il filtro sta solo in Octo;
  3. **`placeMeeting`** sulle righe senza progetto (77 su 176 oggi), proposte come «da assegnare» come fa oggi Verbale, con `released` e `kept`.
- **Gli indirizzi dei server** sono configurazione dell'app (`OCTO_BRAINY_URL`, `OCTO_GALLEY_URL`, con i valori di oggi come predefiniti), non scritti nel codice.

Alternativa: **un file per persona con la mappa progetto → id**. È più semplice da scrivere, ma non viaggia con la cartella e va contro la divisione `mergeSources`/`splitSources`. Sconsigliata.

---

## 6. Progetto senza destinazione (oggi Petrolvalves)

| Opzione | Pro | Contro |
|---|---|---|
| **A. Fonti attuali finché non si configura** (default richiesto) | niente si rompe; Petrolvalves resta com'è | per un periodo convivono due modi di leggere le riunioni; Verbale va tenuto installato |
| B. Fonte vuota con avviso | un modo solo | Petrolvalves perde riunioni e documenti fino alla configurazione |
| C. Destinazione predefinita (un workspace comune filtrato da `placeMeeting`) | nessuna configurazione per i progetti nuovi | si lega ogni progetto al workspace sbagliato; mescola i clienti |

**Raccomandazione: A.** La regola è: `brainy !== null` → riunioni da Brainy e Verbale spento per quel progetto; altrimenti `meetings` (Verbale) come oggi. Stessa cosa per `galley` e i documenti. Impatto: la pagina Fonti mostra una sola delle due voci per progetto, e `feeding.ts` sceglie quale lettura pianificare.

**Da decidere**: con Galley configurato, i file pdf, docx e pptx nella cartella del progetto si convertono ancora? Proposta: no (la fonte è una sola), ma restano leggibili da Chiedi come file. Vedi §10.

---

## 7. Client MCP dentro Octo

- **Libreria**: `@modelcontextprotocol/sdk` (TypeScript, ufficiale), con `Client`, `StreamableHTTPClientTransport` e il supporto OAuth (`OAuthClientProvider`: registrazione dinamica, PKCE, aggiornamento del token) [DEDOTTO: non è ancora una dipendenza del repository, va scelta una versione fissa come le altre]. Alternativa: un client minimo su `createSafeHttp` (JSON-RPC via POST), con più codice nostro ma gli stessi controlli di rete di oggi (`net-guard.ts`, `private-hosts.ts`).
- **Trasporto**: Streamable HTTP [REALE]. SSE solo dentro le risposte, se il server lo usa.
- **Accesso**: una volta per server, dalla pagina Fonti. Octo apre il browser di sistema sull'`authorization_endpoint` (scope `read`) e riceve il codice su un indirizzo `http://127.0.0.1:<porta>/callback` (client pubblico, PKCE). Token di accesso e di aggiornamento vanno in `SecretVault`. Con la revoca (`revoke`) si esce.
- **Autonomia**: Octo non usa i connettori di Claude Code. L'agente di Chiedi resta senza tool MCP: legge i file che gli adattatori hanno scritto. È coerente con la «modalità ristretta, soli Read, Grep, Glob» del runner [CODICE, `docs/architettura-server.md:98`].
- **Piano server**: secondo `docs/architettura-server.md` (§5, righe 124-129) le credenziali delle fonti sono **personali e cifrate sul server**, e il worker legge a nome di chi le ha date. Un token OAuth con aggiornamento si adatta bene: oggi va nel `SecretVault` del desktop, domani in `source_credentials` sul server. **Contrasto**: la riga 33 esclude Brainy dal piano (vedi §13).

---

## 8. Architettura proposta

```mermaid
flowchart LR
  subgraph infrastructure/connectors
    MC[McpClient<br/>SDK + OAuth + SafeHttp] --> BR[BrainyMeetings<br/>implementa MeetingSource]
    MC --> GA[GalleyDocuments<br/>implementa DocumentSource]
  end
  BR --> M[createMeetings]
  GA --> D[createDocuments]
  M -->|_octo/riunioni/…/_meta.md + report.md| F[(cartella del progetto)]
  D -->|_octo/testo/galley/…md| F
  F --> T[«Oggi», chiusura, Chiedi, deliverable]
```

- **Dominio**: quasi intatto. Servono le due voci in `SourcesConfig` (§5) e un'origine in `meetingMeta`: oggi la riga `origine` dice «Verbale · cartella» (`model.ts:244`), va resa parametrica («Brainy · <titolo collection>»). Nessuna entità nuova.
- **Porte**: `MeetingExports` è legata ai file (`root`, `folder`, `readable`). Due strade:
  - *(a)* una porta nuova e più astratta `MeetingSource` (`list(since)`, `read(id)`), implementata sia dall'adattatore di Verbale che da quello di Brainy;
  - *(b)* un adattatore Brainy che finge di essere una cartella.

  **Consiglio (a)**: (b) porta concetti di file system su un servizio remoto. Per i documenti, una porta `DocumentSource` accanto a `ProjectFiles`, usata da `createDocuments` quando `galley` è configurato.
- **Composizione**: in `apps/desktop/src/main/main.ts` vicino a `:555` e `:597`, scegliendo la sorgente per progetto in base alla configurazione.
- **Adattatori**: in `packages/connectors/src/brainy/` e `packages/connectors/src/galley/` (come `confluence/`), con il client MCP in `packages/connectors/src/mcp/`.

---

## 9. Server non raggiungibile o lento

[DEDOTTO, sul modello di `SourceState`/`SharedReadings` di oggi]

- **Tempo massimo per chiamata** (per esempio 15 s), con `AbortSignal` come `FeedReader.read`. Superato il tempo, la lettura finisce con errore; ciò che era stato scritto prima resta.
- **Ripiego**: la memoria scritta nella cartella è già la cache. Con il server giù, «Oggi», Chiedi e la chiusura usano l'ultima lettura riuscita. Nessuna cache in più.
- **Cosa vede l'utente**: nella pagina Fonti e nell'indicatore di «Oggi» uno stato distinto per «server non raggiungibile» (riprova), «accesso scaduto: rientra in Brainy/Galley» (serve un'azione) e «letto, niente di nuovo», come la distinzione già prevista per i token scaduti (`architettura-server.md:128`). Il testo dice da quando i dati sono fermi.
- **401 con token di aggiornamento valido**: un tentativo silenzioso di aggiornare il token; se fallisce, stato «accesso scaduto».
- Le letture riprendono dove si erano fermate: `since` e l'elenco degli id già importati.

---

## 10. Fonti attuali di DEEM e dati già presenti (proposte, non decise)

| Opzione | Riunioni già importate da Verbale in `_octo/riunioni/` | Testi già estratti in `_octo/testo/` |
|---|---|---|
| **1. Coesistenza in sola lettura** (consigliata) | restano dove sono, leggibili e citabili; non si aggiornano più; Verbale viene spento per DEEM | restano finché il file sorgente è nella cartella |
| 2. Migrazione | si caricano su Brainy: **vietato** dal vincolo di sola lettura, e Logbook non le ha | — |
| 3. Rimozione | si perde la storia e le citazioni dei punti aperti e dei deliverable non si aprono più | idem |

Rischio della coesistenza: una riunione registrata sia da Verbale sia da Logbook nello stesso periodo compare due volte. Rimedio: una data di taglio (`since` di Brainy uguale al giorno in cui si spegne Verbale per DEEM).

---

## 11. Test e demo

- **Fake MCP** [DEDOTTO], sul modello di `packages/infrastructure/test/fake-claude.mjs`: `packages/connectors/test/fake-mcp.mjs`, un piccolo server Streamable HTTP su `127.0.0.1` con lo `McpServer` dell'SDK. Espone `query_collection`, `fetch_page`, `list_workspaces` e i tool di Galley con risposte prese dagli esempi anonimizzati di questa spike. Comportamenti scelti dal test, come in `fake-claude.mjs`: lento, 401, 500, pagina cambiata.
- **OAuth nei test**: il fake accetta un token fisso, così il flusso con il browser si prova solo nell'adattatore OAuth, con un server di autorizzazione finto nello stesso processo.
- **Unit test**: corrispondenza Brainy → `RecordedMeeting` (ora senza fuso, persone senza indirizzi, durata 0), `placeMeeting` con i nomi soli, scelta della sorgente per progetto.
- **Demo**: `demo/lib/fake-mcp.ts` avvia il fake e punta `OCTO_BRAINY_URL`/`OCTO_GALLEY_URL` verso di esso, come gli altri `demo/lib/fake-*.ts`.

---

## 12. Opzioni, raccomandazione e rischi

**Opzioni di fondo**

| | Pro | Contro |
|---|---|---|
| **A. Adattatori che scrivono la memoria nel formato di oggi** (consigliata) | dominio e funzioni intatti; citazioni verificabili sui file; funziona senza rete; si porta sul server come le altre fonti | copia dei dati nella cartella; serve accorgersi dei cambiamenti senza revisione |
| B. Lettura dal vivo (Chiedi e «Oggi» interrogano gli MCP) | dati sempre freschi, niente copia | l'agente deve avere tool MCP (contro la modalità ristretta); citazioni non verificabili senza revisione; tutto si ferma col server giù |
| C. Ibrido: A per la memoria, `search` di Brainy e Galley per Chiedi | ricerca per significato | due vie per la stessa domanda; rimandabile |

**Raccomandazione**: A, con la porta astratta `MeetingSource` (§8, opzione a), scope `read`, default «fonti attuali» per i progetti non configurati.

**Rischi**

1. Il workspace mescola i progetti, e `placeMeeting` con i soli nomi può sbagliare: riunioni di un altro cliente finirebbero in DEEM. *Mitigazione*: le prove con la squadra DEEM vera, `released` e `kept`.
2. Per le riunioni senza trascrizione (tutto lo storico fino al 4/12) la chiusura del giorno cita solo il resoconto generato da Logbook: una sintesi di una sintesi. Una citazione resta verificabile sul file, ma non sul parlato.
3. Un resoconto rigenerato da Logbook cambia sotto una citazione già fatta. *Mitigazione*: `revision` di `fetch_page` nel `_meta.md` (c'è dal 3/12), e con una revisione diversa una nuova versione con avviso. Costo: dal 4/12 una `fetch_page` solo per le righe restituite da `edited_after`.
4. L'ora come testo senza fuso, e «Unknown speaker»/«Speaker 1» tra le persone.
5. Galley: il testo è quello di Galley, non controllabile da Octo [REALE]. Le pagine si conoscono per passaggio (una citazione può dire la pagina d'inizio invece di quella esatta), i docx non hanno pagine e il contenuto in immagini dei pptx manca senza avviso. *Mitigazione*: il localizzatore dice «da pagina N», e gli avvisi di Galley vanno nell'intestazione del testo [DEDOTTO]. Il download dei file non serve più: per DEEM, 262 MB diventano un testo di pochi KB per documento (un pptx da 17 MB ha un solo passaggio).
6. Contrasto con il piano server (Brainy escluso) e con la regola dei rami (lavoro su `feat/server-architecture`).
7. Dipendenza nuova (`@modelcontextprotocol/sdk`) nel conto delle righe e nella catena di rilascio.

---

## 13. Domande aperte

1. **Piano server**: la riga 33 di `architettura-server.md` («Brainy fuori dal piano») va rivista? Dal 3/12 data e revisione ci sono.
2. **Rami**: questo lavoro parte da `main`, mentre la regola del 21/11 vuole tutto su `feat/server-architecture`. Si fa un'eccezione, o si rifà il ramo da lì prima di sviluppare?
3. **Logbook e progetti**: quale opzione di `Project` è il progetto Octo «DEEM»? Oggi non c'è un'opzione con quel nome. Va scelto anche il filtro: una vista dedicata per progetto creata in Brainy (consigliata, §5) o l'opzione salvata in Octo. E chi assegna le 77 righe senza progetto: Logbook, il PM in Brainy, o Octo con `placeMeeting`?
3b. ~~**Brainy**: può esporre `last_edited_at`/`revision` nelle righe di `query_collection` e come filtro?~~ Risolto il 4/12: `edited_at` nelle righe e filtro `edited_after`.
4. **Trascrizione**: dal 4/12 Logbook la salva come sottopagina, ma solo per le registrazioni nuove. Lo storico verrà recuperato? E la trascrizione arriva sempre, o solo quando la registrazione ha certi requisiti?
5. **Galley** (verificato, §2.2 e §4): basta il localizzatore per passaggio («da pagina N»), o la citazione della pagina esatta è un requisito? Nel secondo caso serve, per i soli pdf, chiedere a Galley un segno per pagina, oppure leggere i file in locale come oggi. E i documenti caricati nella cartella `.uploads/` resteranno lì, o la collection sarà tenuta da `galley sync` (path diversi)?
6. **Documenti con Galley configurato**: i file nella cartella del progetto si convertono ancora (§6)?
7. **Verbale per DEEM**: data di taglio (§10).

---

## 14. Piano a incrementi (ciascuno con la sua demo)

| # | Incremento | Cosa prova la demo |
|---|---|---|
| 0 | Chiudere la spike su Galley (solo lettura) e decidere le domande 1-3 | — (solo documento, come A0) |
| 1 | Client MCP con fake, scope `read`, token in `SecretVault`; pagina Fonti: «Collega Brainy/Galley» e scelta di workspace e collection | `demo/NN-brainy-galley-accesso`: accesso al fake, scelta della collection, sources.json con gli id, nessun id nel codice |
| 2 | `MeetingSource` + adattatore Brainy: riunioni in `_octo/riunioni/` con `_meta.md` di origine Brainy; `placeMeeting` sui nomi | `demo/NN-riunioni-da-brainy`: DEEM legge 3 riunioni dal fake, una di un altro cliente resta fuori; Petrolvalves continua con Verbale |
| 3 | Stati di errore e ripresa (lento, 401, server giù, niente di nuovo) | `demo/NN-brainy-irraggiungibile`: il fake si ferma, «Oggi» mostra l'ultima lettura e lo stato giusto |
| 4 | `DocumentSource` + adattatore Galley: testo da `fetch_document` in `_octo/testo/galley/` con `extractedDocument` (pagina/diapositiva dai segni, `contentAt` come data), aggiornamento con `list_changes` | `demo/NN-documenti-da-galley`: Chiedi cita «da pagina N» di un pdf di Galley; un documento cambiato nel fake viene riletto, gli altri no |
| 5 | Chiusura del giorno e «Oggi» sulle riunioni Brainy (decisioni e azioni già strutturate) | `demo/NN-chiusura-da-brainy`: un'azione di Logbook diventa un punto aperto con citazione |
| 6 | Messa in servizio su DEEM: data di taglio, Verbale spento per DEEM, vecchie riunioni in sola lettura | `demo/NN-deem-su-brainy`: le riunioni vecchie e nuove si vedono, nessun doppione |

---

## Allegati

- Esempi anonimizzati: [`spike-brainy-galley/esempi/`](spike-brainy-galley/esempi/): `brainy-query_collection.json`, `brainy-fetch_page.md`, `brainy-list_blocks.json`, `brainy-search.json`, `auth-discovery.txt`, `galley-tools.md`, `galley-list_documents.json`, `galley-fetch_document.md`, `galley-search.json`.
- Nessun prototipo scritto: non è servito.
