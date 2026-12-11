# Fonti e funzioni: il desktop contro la web app del server

5/12/2026 · branch `feat/fonti-e-funzioni-vere` · inventario scritto partendo dal desktop (`OctoApi`, `packages/ui/src/api.ts`).

**Conto (rifatto, misurato con uno script sul codice):** `OctoApi` ha **168** comandi. All'apertura il server ne serviva **84** e **84** rispondevano `not_served`; dei serviti, **6 erano finti** (un valore fisso senza chiedere nulla al server). **A fine sessione del 5/12/2026: 96 serviti, 72 non serviti, 5 finti.** I numeri di riga `H:` e `S:` sono quelli dell'apertura.

Legenda delle colonne:

- **Web**: sì = il comando è servito; finto = servito con un valore fisso; no = `not_served`.
- **Vero**: sì = letto nel codice che chiede al server e il server legge il sistema o il database; n.p. = non provato a schermo con dati veri; cred. = da provare con la credenziale di Giovanni.
- **Stato**: aperta · chiusa · cred. (resta solo la prova con la credenziale) · s.e. (senza equivalente, con il motivo).
- Riscontri: `H:n` = `packages/ui/src/http-api.ts` riga n; `S:n` = `apps/server/src/app.ts` riga n. «Schermo» = visto nella revisione di usabilità (`output/usabilita-web.md`).

Tutto ciò che è «n.p.» è un fatto letto nel codice, non una prova.

## 1. Fonti

| Fonte | Sul desktop | Sul web oggi | Si configura dal web | Legge il vero | Che cosa manca · equivalente proposto | Riscontro | Stato |
|---|---|---|---|---|---|---|---|
| Jira | `FeedSection`: sito, account, progetti da elenco, token, «Leggi ora» | modulo del desktop in «Fonti e deleghe»: collega, cerca, salva, leggi, scollega | **sì** | sì con il Jira finto, a schermo (demo 123); il vero è da provare | Solo la prova con una credenziale vera | `apps/server/test/feed-settings.test.ts`, demo 123, `output/fonti-e-funzioni/*.png` | **cred.** |
| Confluence | come Jira (spazi) | come Jira | **sì** | n.p. a schermo: stesse rotte e stesso modulo di Jira, coperti dai test del desktop (`feeds.test.tsx`) | Prova a schermo e con una credenziale vera | rotte `…/feeds/:feed` | **cred.** |
| Azure DevOps | come Jira (organizzazione, progetto, aree) | come Jira | **sì** | n.p. a schermo: come Confluence | Prova a schermo e con una credenziale vera | rotte `…/feeds/:feed` | **cred.** |
| DWSI / NetSuite (ore, commesse, ordini, titolari) | `FeedSection` `dwsi`: host, database, utente, codici di commessa, password | i dati arrivano dal lettore remoto (`/api/published/*`, S:1317-1363); nessuna fonte `dwsi` fra quelle del server (`SERVER_FEEDS`) | **no** (i codici di commessa si danno solo alla creazione del progetto) | n.p.: sul server di prova il lettore remoto non gira | Configurare dal web i codici di commessa del progetto; dire a schermo quando il lettore remoto ha pubblicato l'ultima volta; lettura diretta dal server dove la rete lo consente, con la credenziale di chi la dà | `domain/server-readings.ts:7`, `architettura-server.md` §5 | aperta — incremento 4 |
| Posta | `SourcesView`: regole, anteprima, lettura dall'archivio di posta del computer | nessuna lettura; entra solo ciò che il desktop condivide o ciò che porta l'import della cartella | **no** | no | Sul server non c'è l'archivio di posta del computer. Equivalente: (a) caricamento dal web di messaggi `.eml`/`.msg`; (b) lettura della casella con l'accesso aziendale della persona (Microsoft Graph, `Mail.Read`: dipende dall'IT, `docs/richiesta-it-posta.md`). Regole e anteprima sul web come sul desktop | `architettura-server.md` §6 «Posta» | aperta — incremento 5 |
| Riunioni | `MeetingsSection`: cartella di Verbale sul computer | Brainy (collegamento, spazio, smistamento, «Leggi ora») | sì (Brainy) | cred. | Manca il caricamento dal web di una trascrizione o di un'esportazione di Verbale per chi non usa Brainy | `LinkedSourcesSection.tsx`, S:804-873 | cred. + aperta (caricamento) — incremento 5 |
| Documenti | `DocumentsSection`: file Office e PDF della cartella, convertiti accanto | Galley (collegamento, raccolte, «Leggi ora») | sì (Galley) | cred. | Manca il caricamento dal web di un documento del progetto (va nell'archivio del server, il testo lo estrae il server) | `LinkedSourcesSection.tsx` | cred. + aperta (caricamento) — incremento 5 |
| Brainy | `sources.json` › `brainy` | collegamento personale, scelta da elenco | sì | cred. | Solo la prova vera | S:804-873 | cred. |
| Galley | `sources.json` › `galley` | collegamento personale, scelta da elenco | sì | cred. | Solo la prova vera | S:804-873 | cred. |
| Tracker del cruscotto | lettura di Azure DevOps o Jira «com'è ora», export dalla cartella | letto dopo ogni lettura della fonte (`readings.ts` `afterReading`); export caricato in «Ticket» | impostazioni sì (S:1090-1097); la fonte no | n.p. | Dipende dall'incremento 1 (senza fonte configurata il cruscotto resta vuoto); manca «leggi ora» dal web | `readings.ts:236-270` | aperta — incrementi 1 e 2 |

## 2. Funzioni, comando per comando

### 2.1 Accesso, progetti, app

| Comando | Web | Vero | Dipende sul computer da · equivalente sul server · che cosa manca | Riscontro | Stato |
|---|---|---|---|---|---|
| `session`, `signIn`, `signOut`, `cancelSignIn`, `onSessionEnded` | sì | sì | — | H:299-318, schermo | chiusa |
| `configureSignIn` | no | — | Sul desktop dice a un'app appena installata dove si accede. Sul web lo dice il server (`/web-config`, S:473): chi apre la pagina non ha nulla da configurare | S:473 | s.e. (lo fa già il server: nessun passo per la persona) |
| `listProjects` | sì | sì | — | H:319, schermo | chiusa |
| `createProject` | no | — | Cartella nuova sul disco. Equivalente: progetto condiviso creato dal web con nome e codici di commessa (`POST /api/projects` esiste, S:503, ma l'interfaccia non lo usa) | S:503 | aperta — incremento 3 |
| `addProject` | no | — | Sceglie una cartella. Equivalente: caricamento dal web di una cartella (archivio) che il server importa (`import-folder.ts` oggi è solo un comando) | `import-folder.ts` | aperta — incremento 3 |
| `removeProject`, `restoreProject` | no | — | Toglie il progetto dall'elenco senza cancellare. Equivalente: archiviare e ripristinare un progetto condiviso (solo il titolare) | — | aperta — incremento 3 |
| `relocateProject` | no | — | Dice dove è finita una cartella spostata | — | s.e.: sul server un progetto non ha una cartella che la persona possa spostare. Provato: nessun dato del server dipende da un percorso scelto dalla persona |
| `chooseProjectPath` | no | — | Finestra del sistema per scegliere un file della cartella. Equivalente: scelta fra i file caricati nel progetto, o caricamento | usato da `PathField.tsx` | aperta — con gli incrementi 6 e 8 |
| `todayOverview` | no | — | «Tutti i progetti» in breve. Equivalente: una rotta che riassume i progetti che la persona vede | `AllProjectsView.tsx` | aperta — incremento 3 |
| `assignment` | no | — | Sul desktop chiede a DWSI se il progetto è della persona. Sul server il ruolo c'è già (`role` del progetto) | H:148-155 | aperta — incremento 3 (risposta dal ruolo) |
| `agentStatus` | no | — | Claude Code installato e con l'accesso fatto. Equivalente: stato del modello del server (configurato, raggiungibile) | `ServerEngineView.tsx` | aperta — incremento 3 |
| `preferences`, `savePreferences` | no | — | File dell'app sul computer. Equivalente: preferenze della persona tenute dal server | — | aperta — incremento 3 |
| `nextReading` | finto | no | Risponde sempre «non noto» (H:532). Il server ha un calendario delle letture: va detto | H:532 | aperta — incremento 2 |
| `serves` | sì | sì | — | H:298 | chiusa |
| `checkForUpdate`, `installUpdate`, `onUpdateProgress`, `updateJustDone` | no | — | Aggiornano l'app installata | — | s.e.: la web app è sempre quella che il server serve; non c'è nulla da installare. Da fare a parte: mostrare la versione del server |
| `openDiskAccessSettings` | no | — | Impostazioni di macOS | — | s.e.: un browser non apre le impostazioni del sistema e la web app non legge il disco |
| `focusWindow` | no | — | Porta in primo piano la finestra | — | s.e.: un browser non lo consente a una pagina |
| `saveBackup`, `restoreBackup` | no | — | File di backup sul disco. Equivalente: scaricare dal web l'elenco dei progetti e lo stato; il ripristino sul server è dell'amministratore (il database) | — | aperta — incremento 9 (scaricamento); ripristino da decidere |
| `sharing`, `shareProject` | no | — | Portano sul server un progetto del computer | `api.ts:711-717` | s.e.: sul web il progetto è già sul server. L'equivalente utile è `createProject`/`addProject` sopra |
| `shareMail` | no | — | Lascia salire una mail proposta | — | aperta — con la posta, incremento 5 |

### 2.2 «Oggi», open point, rischi

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `todayView` | sì | n.p. | Corretto il 5/12: la pagina non dice più «manca la credenziale» per una fonte la cui credenziale è custodita dal server (commit `a54578b`). Resta: su un progetto importato la pagina è vuota: «Oggi», punti, letture e viste delle corse non sono ancora in Postgres (`docs/Prossima-sessione.md` punto 3) | H:323, schermo (vuota) | aperta — incremento 2 |
| `decideToday`, `muteTodayKind`, `setMailTurn`, `saveOwnAddresses`, `setTodayNotify`, `markTodaySeen`, `placeMeeting` | sì | n.p. | Servite, ma senza segnali non c'è nulla su cui usarle; «Impostazioni di «Oggi»» è nascosta sul web | H:324-334, H:431 | aperta — incremento 2 |
| `evaluateToday`, `closeToday` | sì | n.p. (modello vero) | Da provare con `--worker` | H:437-451 | aperta — prova con modello vero |
| `cancelEvaluateToday` | no | — | Fermare una corsa in coda | — | aperta — incremento 7 |
| `onTodayProgress`, `onTodayEntered` | no (mai detti) | — | Passi di una corsa e segnale nuovo: canale di eventi dal server | H:536 | aperta — incremento 7 |
| `addOpenPoint`, `updateOpenPoint`, `confirmOpenPoint`, `resolveOpenPoint`, `openPointHistory` | sì | sì | — | H:335-368, schermo | chiusa |
| `risks`, `addRisk`, `updateRisk`, `acceptRisk`, `dismissRisk` | sì | sì | — | H:479-488, schermo | chiusa |
| `proposeRisks` | sì | n.p. (modello vero) | Da provare con `--worker` | H:490 | aperta — prova con modello vero |

### 2.3 «Chiedi»

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `listQuestions`, `ask`, `onProgress` | sì | n.p. sul web con modello vero (provato il 5/12 sul motore, non in questa revisione) | Prova a schermo con `--worker` | H:369-381 | aperta — prova con modello vero |
| `cancelAsk` | no | — | Fermare la domanda in corso | — | aperta — incremento 7 |
| `attachToChat`, `chatFiles` | no | — | Finestra del sistema per scegliere un file. Equivalente: caricamento dal browser nell'archivio del server | `AskView.tsx` | aperta — incremento 6 |
| `keepWork` | no | — | Copia nella cartella i file di un calcolo. Equivalente: tenerli nell'archivio del progetto e scaricarli | — | aperta — incremento 8 |
| `readEvidence`, `sourceAt` | sì | sì | — | H:382-386 | chiusa |
| `openEvidence` | no | — | Apre il testo in Octo o il file nel Finder. Equivalente: lettore del testo nel web (`SourceReader` con `readEvidence`) e scaricamento dell'originale dall'archivio. È «Apri la fonte» tolto perché sempre spento | `usabilita-web.md` scelta 5 | aperta — incremento 6 |

### 2.4 «Deliverable»

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `deliverableCatalog`, `listDeliverables`, `startDeliverable`, `reviseDeliverable`, `approveDeliverable` | sì | n.p. con modello vero in questa revisione | Prova con `--worker`; il catalogo è solo quello di Octo (non i tipi propri) | H:387-408, schermo | aperta — prova con modello vero |
| `onDeliverableDraft`, `onDeliverableProgress` | no (mai detti) | — | Il web guarda di nuovo ogni 700 ms (H:268): i passi non si vedono | H:128 | aperta — incremento 7 |
| `deliverableInstructions` | finto | no | Risponde sempre vuoto (H:530) | H:530 | aperta — incremento 8 |
| `saveDeliverableInstructions` | no | — | Istruzioni del progetto per un tipo: nel database del server | — | aperta — incremento 8 |
| `saveDeliverableKind`, `removeDeliverableKind` | no | — | Tipi propri: nel database del server | — | aperta — incremento 8 |
| `correctKind`, `approveKindCorrection`, `restoreKind` | no | — | Correzione di un tipo con il modello: corsa del server, tenuta solo all'approvazione | `KindCorrection.tsx` | aperta — incremento 8 |
| `kindTemplates`, `chooseKindTemplate`, `removeKindTemplate` | no | — | Modello Word o presentazione scelto dal disco. Equivalente: caricamento nell'archivio del server | `KindTemplate.tsx` | aperta — incremento 8 |
| `hasLetterhead`, `chooseLetterhead`, `removeLetterhead` | no | — | Carta intestata: come sopra | `ModelFile.tsx` | aperta — incremento 8 |
| `hasDeckModel`, `chooseDeckModel`, `removeDeckModel` | no | — | Modello delle diapositive: come sopra | `ModelFile.tsx` | aperta — incremento 8 |
| `scriptedDeliverables`, `installScripted`, `runScripted`, `keepScripted`, `correctScripted`, `approveScripted` | no | — | Script eseguiti nel recinto del computer. Equivalente: la sandbox dei calcoli del server (`architettura-server.md` §20, A14.8); i file prodotti si scaricano | `ScriptedDeliverables.tsx` | aperta — incremento 8 |
| `missingTickets`, `createTickets` | no | — | Ticket mancanti nel Jira interno e loro creazione. Si costruisce e si prova con il Jira finto: scrivere sul Jira vero è vietato in questa sessione | `MissingTickets.tsx` | aperta — incremento 8, poi cred. |

### 2.5 «Cruscotto»

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `dashboardView`, `dashboardSettings`, `saveDashboardSettings`, `openTrackerItem` | sì | n.p. (su un progetto importato è vuoto) | Dati veri dopo l'incremento 1 | H:409-429, schermo (vuoto) | aperta — incrementi 1 e 2 |
| `commentDashboard`, `draftReminder` | sì | n.p. (modello vero) | Prova con `--worker` | H:494-497 | aperta — prova con modello vero |
| `refreshTrackerSnapshot` | sì | sì | `POST …/dashboard/refresh`: rilegge il tracker solo se la lettura è vecchia, con la credenziale di chi chiede | `app.ts` (TRACKER_NOW) | **c'è sul web** (5/12, test con Jira finto) — da provare con la credenziale di Giovanni |
| `readTrackerSnapshot` | sì | sì | `POST …/dashboard/readings`; pulsante «Leggi da <tracker>» nel «Cruscotto» del web | `app.ts`, `DashboardView.tsx` | **c'è sul web**, a schermo con il Jira finto (demo 123, passo 7) — da provare con la credenziale di Giovanni |
| `dashboardCandidates` | finto | no | Risponde sempre vuoto (H:415): gli export sul server sono quelli caricati in «Ticket» | H:415 | aperta — incremento 2 |
| `tickets`, `previewTicketExport`, `takeTicketExport` | sì | sì (export caricato) | — | H:466-470, schermo | chiusa |

### 2.6 «Commessa»: scheda, ore, previsionale

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `projectIndicators`, `projectSheets` | sì | n.p. (serve il lettore remoto DWSI) | Dati veri: fonte DWSI | H:430, H:498 | aperta — incremento 4, poi cred. |
| `onSheetStep` | no (mai detto) | — | Passi della lettura delle schede | — | aperta — incremento 7 |
| `hoursView`, `hoursSettings`, `saveHoursSettings` | sì | n.p. | Timesheet dal lettore remoto, ore dal Jira della fonte | H:452-456 | aperta — incrementi 1 e 4 |
| `hoursCandidates` | finto | no | Risponde sempre vuoto (H:458) | H:458 | aperta — incremento 4 |
| `readTrackerHours` | sì | sì | `POST …/hours/readings` con il periodo; pulsante in «Commessa» › «Ore» del web | `app.ts`, `HoursView.tsx` | **c'è sul web** (test del server e della pagina; non a schermo) — da provare con la credenziale di Giovanni |
| `readTimesheets` | no | — | Lettura dei timesheet da NetSuite ora | — | aperta — incremento 4, poi cred. |
| `forecastView`, `forecastSettings`, `saveForecastSettings`, `readForecastOrders` | sì | n.p. | Le tariffe (`ForecastRates.tsx`) vanno verificate a schermo sul web | H:459-463 | aperta — incremento 4 |
| `forecastCandidates` | finto | no | Risponde sempre vuoto (H:465) | H:465 | aperta — incremento 9 |
| `compileForecast` | no | — | Scrive una copia compilata del modello dell'amministrazione nella cartella. Equivalente: modello caricato nell'archivio, copia compilata scaricata dal browser | `ForecastView.tsx` | aperta — incremento 9 |

### 2.7 «Impostazioni»: fonti

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `feed`, `saveFeed`, `feedChoices`, `syncFeed` | sì | sì (Jira finto, a schermo) | Fatto il 5/12: `GET`/`PUT …/feeds/:feed`, `POST …/feeds/:feed/choices`, `POST …/feeds/:feed/readings`. Limite: la lettura risponde quando è finita (su un tracker grande la richiesta resta aperta a lungo). DWSI è rifiutata: incremento 4 | commit `00afc0f`, `8d84540`, `6f64410`; demo 123 | **cred.** |
| `serverFeeds`, `keepFeedCredential`, `forgetFeedCredential` | sì | sì (Jira finto, a schermo) | Fatto il 5/12: la vista dice `configured` e la credenziale è offerta solo a fonte collegata. Cambiare che cosa legge una fonte toglie le credenziali degli altri (la ridanno) | `server-sections.test.tsx`, demo 123 | **cred.** |
| `feedingStatus`, `fill` | sì | sì (a schermo, demo 123 passo 8) | Fatto il 5/12: `GET`/`POST …/feeding`; «Leggi ora» in «Oggi» legge le fonti collegate, poi Brainy e Galley. Sul server la posta non è letta: `mail` è sempre falso | commit `0137316` | chiusa (salvo posta, incremento 5) |
| `onFeedingStep` | no (mai detto) | — | I passi mentre «Leggi ora» lavora: canale di eventi | — | aperta — incremento 7 |
| `onSourcesChanged` | no (mai detto) | — | Avviso a fine lettura: canale di eventi | — | aperta — incremento 7 |
| `mailSource`, `saveMailSource`, `syncMail`, `previewMail` | no | — | Vedi la fonte «Posta» | `SourcesView.tsx` | aperta — incremento 5 |
| `meetingsSource`, `importedMeetings` | no | — | Vedi la fonte «Riunioni»; l'elenco delle riunioni tenute dal progetto si può già leggere dai testi del server | `MeetingsSection.tsx`, `MeetingsHeld.tsx` | aperta — incremento 5 |
| `documentsState`, `convertDocuments` | no | — | Vedi la fonte «Documenti» | `DocumentsSection.tsx` | aperta — incremento 5 |
| `linkedSources`, `linkService`, `unlinkService`, `linkedChoices`, `saveBrainySource`, `saveGalleySource`, `createClientSpace`, `sortMeetings`, `readLinkedSources` | sì | cred. | Solo la prova vera (lo smistamento e lo spazio nuovo scrivono su Brainy: in questa sessione non si provano sul vero) | H:507-522 | cred. |

### 2.8 «Impostazioni»: progetto, persone, modello, server

| Comando | Web | Vero | Che cosa manca · equivalente | Riscontro | Stato |
|---|---|---|---|---|---|
| `team`, `saveTeam` | sì | sì (a schermo, demo 124) | Fatto il 5/12: `GET`/`PUT …/team`, parte «Persone e glossario» con la sezione del desktop; le persone sono scritte come testo del progetto | demo 124, `6-persone.png` | chiusa |
| `glossary`, `saveGlossary` | sì | sì (a schermo, demo 124); n.p. applicato a una trascrizione vera | Fatto il 5/12: `GET`/`PUT …/glossary`; il glossario è dato alla lettura delle riunioni da Brainy | demo 124 | cred. (Brainy) |
| `proposeGlossary` | no (nascosto) | — | Proposta del modello: corsa del server in coda, come i rischi | — | aperta — incremento 3 |
| `modelSettings`, `saveModelSettings` | no | — | Modello per progetto (risposta, scrittura, rilettura). Sul server il modello è uno per tutti (`engineSettings`). Equivalente: scelta per progetto fra i modelli del server | `ModelsSection.tsx` | aperta — incremento 3 |
| `engineSettings`, `saveEngineSettings` | sì | sì | — | H:472-473, schermo | chiusa |
| `projectRules`, `saveProjectRules` | sì | sì | — | H:474-476, schermo | chiusa |
| `evidenceClasses`, `classifyEvidence` | sì | sì | — | H:471, H:477, schermo | chiusa |
| `delegations`, `delegate`, `takeBackDelegation`, `nameUnit` | sì | n.p. (ruoli delegato e responsabile di BU mai provati) | Prova con un secondo utente | H:523-528 | aperta — prova dei ruoli |

## 3. Parti delle impostazioni del desktop che sul web non ci sono

Riscontro: `ProjectSettings.tsx` (desktop) contro `ServerSettings.tsx` (web: Fonti e deleghe · Ticket · Evidenze · Regole · Server).

| Parte del desktop | Sul web | Incremento |
|---|---|---|
| Fonti: posta, riunioni, Jira, Confluence, Azure DevOps, DWSI, documenti | solo credenziale di Jira, Confluence, Azure DevOps; Brainy e Galley | 1, 4, 5 |
| Persone del progetto | **sì** (5/12, demo 124) | — |
| Glossario | **sì** (5/12, demo 124); manca la proposta del modello | 3 |
| Deliverable: modelli, carta intestata, modello delle diapositive, tipi propri, correzione, istruzioni | no | 8 |
| Modelli (avanzate) | solo «Modello del server» | 3 |
| Impostazioni di «Oggi» (`TodaySettings.tsx`) | nascosta | 2 |
| Tariffe del previsionale (`ForecastRates.tsx`) | da verificare a schermo | 4 |
| Allegati in «Chiedi» | no | 6 |

## 4. Ordine degli incrementi

1. ~~**Configurare dal web che cosa legge una fonte**~~ — **fatto il 5/12/2026** (demo 123). Resta la prova con credenziali vere.
2. ~~**La cartella dei dati sul server e «Leggi ora»**~~ — **fatto l'11/12/2026** (demo 131, 132; `dashboardCandidates` chiuso senza codice). (`fill` fatto il 5/12): «Oggi» pieno su un progetto importato, `readTrackerSnapshot`, `readTrackerHours`, `refreshTrackerSnapshot`, `nextReading` veri.
3. ~~**Progetto e persone**~~ — **fatto l'11/12/2026** (demo 133): creare, importare, archiviare un progetto dal web; persone, glossario, modello per progetto, preferenze, «Tutti i progetti», stato del modello.
4. ~~**DWSI dal web**~~ — **fatto l'11/12/2026** (demo 134; D6 dall'amministratore; `readTimesheets` e `hoursCandidates` chiusi senza codice): codici di commessa, stato dell'ultima pubblicazione, ore e timesheet, tariffe.
5. ~~**Posta, riunioni e documenti caricati dal web**; regole della posta~~ — **fatto l'11/12/2026** (demo 135; `.msg` fuori, decisione 127). Resta la lettura della casella, quando l'IT la consente.
6. **Allegati in «Chiedi» e «Apri la fonte»** (lettore del testo e scaricamento dell'originale).
7. **Eventi dal server**: passi delle corse, fine lettura, segnale nuovo; fermare una corsa.
8. **Deliverable completi**: tipi propri, correzioni, istruzioni, modelli e carta intestata, deliverable con script, ticket mancanti.
9. **Previsionale compilato e copia dei dati**.

Prove trasversali: modello vero su «Chiedi», deliverable e chiusura della giornata **fatte l'11/12/2026** (`output/prova-servizi-veri-2026-12-11.md`); restano rischi e cruscotto con il modello vero, e i ruoli delegato e responsabile di BU.

## 5. In attesa di una credenziale di Giovanni

| Che cosa | Fin dove è provato |
|---|---|
| Credenziale vera di Jira, Confluence, Azure DevOps | **provata l'11/12/2026**: lettura in coda dal server di prova, 183,8 s (Jira 483, Azure DevOps 3.196, Confluence 55) |
| «Leggi da <tracker>» del «Cruscotto» e lettura delle ore dal tracker in «Ore», dal web | cruscotto a schermo con il Jira finto (demo 123); ore solo nei test |
| Collegamento a Brainy e a Galley dal web di questa revisione | **provato l'11/12/2026** dall'utente, ritorno dall'accesso compreso; «Leggi ora» e R55 con il Brainy vero |
| DWSI / NetSuite | non provato |
| Posta | non provato |

## 6. Senza equivalente (con il motivo)

`relocateProject`, `configureSignIn`, `checkForUpdate`, `installUpdate`, `onUpdateProgress`, `updateJustDone`, `openDiskAccessSettings`, `focusWindow`, `sharing`, `shareProject`: 10 comandi, motivo nella riga di ciascuno (§2.1). Restano nel conto della parità finché non dici tu che ne escono.

## 7. Avanzamento

| Data | Chiuso | Resta |
|---|---|---|
| 5/12/2026 | inventario | 9 incrementi; 84 comandi non serviti (10 senza equivalente), 6 finti |
| 5/12/2026 | incremento 1 (fonti Jira, Confluence, Azure DevOps dal web) e «Leggi ora» dell'incremento 2: 6 comandi in più serviti; demo 123; suite verde (2.117 test su `77de4b2`, copertura 97,02% righe e 89,4% rami) | 78 comandi non serviti (10 senza equivalente), 6 finti; incrementi 2 (resto) – 9 |
| 5/12/2026 | persone, calendario e glossario dal web (parte dell'incremento 3): 4 comandi in più; demo 124 | 74 comandi non serviti (10 senza equivalente), 6 finti. Ordine: resto dell'incremento 2 (dati di «Oggi» su Postgres, `readTrackerSnapshot`, `readTrackerHours`, `nextReading`), resto del 3, poi 4–9 |
| 5/12/2026 | letture del tracker e delle ore chieste dal web (incremento 2): 2 comandi in più serviti, `refreshTrackerSnapshot` non più finto; corretto un difetto che precedeva la sessione: il «Cruscotto» di un progetto condiviso dal web rispondeva sempre 400 (fine del periodo mandata come istante) | 72 comandi non serviti (10 senza equivalente), 5 finti. Ordine: resto dell'incremento 2 (dati di «Oggi» su Postgres, `nextReading`, lettura in coda), resto del 3, poi 4–9 |
| 11/12/2026 | incrementi 2 (resto), 3, 4 e 5 (demo 131–135), D6 dal web; prove con i servizi veri (modello, tracker, Brainy, Entra, originali, desktop): nove difetti corretti, decisioni 130–138. Misura grezza, da rifare con lo script: `ServerApi` elenca 127 comandi su circa 190 righe di `OctoApi` (il conto di `OctoApi` è cresciuto con i comandi nuovi) | incrementi 6–9; lettura della casella con l'IT; voci annotate in `output/prova-servizi-veri-2026-12-11.md` |
