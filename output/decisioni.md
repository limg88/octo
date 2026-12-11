# Decisioni prese in autonomia

Branch `feat/fonti-e-funzioni-vere`. Per ciascuna: che cosa ho scelto, perché, come si torna indietro.

## 5/12/2026 — Incremento 1: fonti configurate dal web

1. **Il modulo è quello del desktop, riusato.** Il server serve `feed`, `saveFeed`, `feedChoices` e `syncFeed` di `OctoApi`, e la vista del web apre `FeedSection` sotto la riga della fonte. *Perché:* stesse regole e stessi testi del desktop, nessun secondo modulo da tenere allineato. *Indietro:* togliere i quattro nomi da `ServerApi` in `packages/ui/src/http-api.ts`: i comandi tornano nascosti.
2. **Che cosa legge una fonte resta in `_octo/.impostazioni/sources.json` della cartella del progetto sul server**, scritto ora dal server. *Perché:* è dove lo leggono già le letture, il cruscotto e le ore; nessuna migrazione del database. *Indietro:* `settingsOf(...).save` in `apps/server/src/readings.ts` torna a non scrivere. Quando la cartella esce dal server (A14.9) questo file va portato in Postgres con il resto.
3. **L'account è della persona, non del progetto.** Nel file resta l'account di chi ha collegato la fonte per primo (come sul desktop); quello di ciascuno sta con la sua credenziale. *Indietro:* nessun dato da convertire.
4. **Salvare o scollegare chiede `project.configure`** (titolare e delegato); vedere, cercare e leggere chiedono `project.work`. *Perché:* è la regola già usata per le regole del progetto e l'unità. *Indietro:* una parola nelle rotte di `apps/server/src/app.ts`.
5. **Scollegare una fonte toglie le credenziali di tutti per quella fonte.** *Perché:* una fonte spenta non è letta da nessuno, e ricollegarla a un altro sito non deve riusare segreti vecchi. *Indietro:* il ciclo in `saveFeed` di `packages/application/src/server-readings.ts`.
6. **«Leggi» dal web legge dentro la richiesta**, come la lettura pianificata (prima persona che può, registro delle evidenze, tracker e ore dopo Jira). *Perché:* è il comportamento del desktop e non richiede il worker. *Limite:* su un tracker grande la richiesta resta aperta a lungo; la lettura in coda con avanzamento è l'incremento 2. *Indietro:* la rotta `POST …/feeds/:feed/readings`.
7. **La credenziale non è offerta a una fonte non collegata**; un server che non dice `configured` (più vecchio) è trattato come prima. *Indietro:* la condizione in `ServerSourcesView.tsx`.
8. **Lo script di prova continua a copiare `sources.json` dalla cartella importata.** *Perché:* non toglie nulla e lascia provare DEEM con le sue impostazioni; non è più necessario. *Indietro:* nulla da fare.
9. **DWSI resta fuori da questo incremento** (fonte `dwsi` rifiutata dalle rotte nuove): è l'incremento 4.

10. **Cambiare che cosa legge una fonte toglie le credenziali degli altri** (rilievo della revisione di sicurezza automatica sul commit). *Perché:* il server legge come il primo che ha dato la credenziale; senza questo, chi configura potrebbe far leggere al server, con la credenziale di un collega, ciò che solo il collega vede. Salvare lo stesso perimetro non tocca nulla. *Indietro:* il blocco in `saveFeed`.
11. **«Oggi» non chiede una credenziale che il server custodisce.** Le pagine sanno solo *se* qualcuno l'ha data (`createPgCredentialHeld`), non la aprono. *Indietro:* l'ultimo argomento di `createSectionsOnServer` in `apps/server/src/asking.ts`.
12. **«Leggi ora» di «Oggi» sul web** legge le fonti collegate e poi Brainy e Galley, dentro la richiesta (`POST …/feeding`). Stesso limite del punto 6.

## 5/12/2026 — Persone e glossario dal web

13. **Parte nuova «Persone e glossario» in «Impostazioni»**, seconda dopo «Fonti e deleghe», con le sezioni del desktop (`TeamSection`, `GlossarySection`). *Indietro:* togliere `persone` da `SERVER_SETTINGS_PARTS`.
14. **Leggere chiede `project.work`, salvare `project.configure`**, come per le fonti.
15. **Restano nei file delle impostazioni della cartella del server** (`team.json`, `glossario.json`), dove li leggono già riunioni e ore; le persone sono scritte anche come testo del progetto attraverso lo specchio su Postgres. Andranno in Postgres con il resto quando la cartella esce dal server.
16. **«Chiedi al modello le coppie» è nascosto** finché il server non lo serve (stessa regola degli altri comandi non serviti).
17. **Codice d'errore nuovo `glossary_invalid`** per un glossario che non è tale. *Indietro:* una riga in `errors.ts` e una in `messages.ts`.
18. **Su un server senza chiave delle credenziali la parte risponde «non servito»**: persone e glossario sono cablati insieme alle letture. Da separare se un server senza chiave diventa un caso reale.

## 5/12/2026 — Tracker e ore letti dal web

19. **«Leggi da <tracker>» e la lettura delle ore chiedono `project.work`** e leggono con la credenziale di chi chiede (nessuna credenziale propria: `secret_missing`, detto a schermo). *Perché:* è la regola delle altre letture. *Indietro:* togliere le tre rotte `…/dashboard/readings`, `…/dashboard/refresh`, `…/hours/readings`.
20. **La lettura avviene dentro la richiesta**, come «Leggi ora»: su un tracker grande resta aperta a lungo. La coda con avanzamento è nel resto dell'incremento 2.
21. **In «Ore» del web è offerta solo la lettura del tracker**, non quella dei timesheet: NetSuite/DWSI è l'incremento 4.
22. **La fine del periodo del cruscotto può essere un giorno o un istante** (`dayOrInstant`): la rotta accetta di più, non di meno; il desktop non la usa. *Indietro:* rimettere `to: day` (il cruscotto del web torna a rispondere 400).

23. **Una sola lettura del tracker (e una delle ore) per progetto alla volta su tutto il server, chiunque chieda**; la seconda risponde `source_busy`; la lettura che una pagina chiede da sola (`refresh`) e quella a orario, se ne trovano una in corso, non fanno nulla. `refresh` non rilegge se l'ultima lettura ha meno di un'ora. *Perché:* rilievo della revisione automatica di sicurezza sul commit `48a7e7c`: il servizio è costruito a ogni richiesta e la sua guardia non tratteneva nessuno; senza l'età dell'ultima lettura ogni apertura del «Cruscotto» rileggeva il tracker. *Indietro:* commit `fix: one reading of the tracker of a project at a time…`.

## Corse con un modello vero

Nessuna in questa sessione: nessuna spesa.

## 10–11/12/2026 — Installazione su un server Linux (simulata con Docker)

24. **La simulazione entra con un accesso finto** (`deploy/compose.sim.yml`: persona «Amministratore di prova», fornitore del modello finto) e non con Entra ID vero. *Perché:* nessuna registrazione di prova in Entra è disponibile senza l'IT; l'accesso vero resta «non verificato». *Scartata:* registrare un'app nel tenant aziendale di mia iniziativa.
25. **Il primo progetto si crea da riga di comando** (`octo.sh create-project`, `apps/server/src/create-project.ts`), non dal web. *Perché:* su un server appena installato nessuno ha un ruolo, quindi nessuno può creare dal web; il comando è di chi installa. *Scartata:* dare a ogni persona che entra il diritto di creare progetti.
26. **La copia è «a freddo»**: `octo.sh backup` ferma `server` e `worker`, copia database, dati e originali, e li riavvia (meno di un minuto nella prova). *Perché:* le tre parti restano coerenti senza altro. *Scartata:* copia a caldo con `pg_dump` e snapshot dei volumi, che può cogliere un file a metà.
27. **Nessuna copia viene cancellata da sola**: la rotazione è di chi gestisce il server. *Perché:* cancellare è distruttivo e la durata da tenere è una scelta dell'azienda.
28. **Il ripristino chiede `--yes`** e si rifiuta su un'installazione che ha già dati senza quella parola.
29. **I contenitori di Octo girano confinati**: utente non root, radice in sola lettura con `/tmp` in memoria, nessuna capability, `no-new-privileges`, limiti di memoria e di processi. Il solo `worker` con gVisor (`compose.sandbox.yml`) toglie questi vincoli, perché `runsc` li chiede. *Scartata:* lasciare i default di Docker.
30. **I log sono `json-file` con rotazione** (10 MB × 5) anche se l'host ha un altro driver. *Perché:* un disco pieno ferma Postgres. *Indietro:* togliere `x-logging` da `deploy/compose.yml`.
31. **Le immagini portano il nome della revisione** (`git describe`), e l'aggiornamento costruisce prima di fermare e copia prima di avviare. *Perché:* il ritorno indietro è riavviare l'immagine di prima; se le tabelle sono cambiate serve anche la copia.
32. **TLS con Caddy in un file a parte** (`compose.proxy.yml`), con tre modi: certificato dell'azienda (default consigliato), Let's Encrypt, certificato interno. *Scartata:* TLS dentro il server Node.
33. **`OCTO_PUBLIC_URL` è obbligatoria per l'installatore**, anche se il server parte senza. *Perché:* senza, l'accesso a Brainy e Galley e i collegamenti non tornano al posto giusto.
34. **`runsc` è fissato alla versione 20261130** nell'immagine del worker. *Perché:* un'immagine ricostruita mesi dopo deve avere la stessa sandbox. *Indietro:* `--build-arg RUNSC_RELEASE=…`.
35. **`host.docker.internal` è dato a `server` e `worker` nel compose di base**: su Linux non esiste da solo e un gateway del modello sull'host non si raggiungerebbe.
36. **Il server di prova (`deploy/prove/brainy-galley.ts`) tiene database, cartella e chiave da un avvio all'altro**; `--fresh` riparte da zero. *Perché:* era il difetto annotato («il database della prova riparte da zero»).
37. **La «prossima lettura» è calcolata dal server dalla riga di cron** (`OCTO_READINGS_CRON`, in UTC come la coda), non chiesta alla coda. *Perché:* nessuna dipendenza del server dalle tabelle interne di pg-boss. *Limite:* se `server` e `worker` avessero righe diverse il video direbbe un'ora sbagliata; il compose passa la stessa a entrambi.

### Corse con un modello vero (10–11/12/2026)

Autorizzate dal brief, via gateway llm-api con l'abbonamento. Circa otto corse in tutto: due deliverable con il modello forte (un «Verbale» interno e uno per il cliente), il resto con il modello più economico (domande di «Chiedi», gli stessi deliverable, la prova finale dalla guida). Numero provvisorio: contato a mano dai log della simulazione, non da un contatore. Il modello più economico ha scritto un «Verbale» incompleto (ha detto di non riuscire a leggere la trascrizione); quello forte lo ha scritto intero.

## 11/12/2026 — Prova end-to-end dal browser e correzioni

Prova: `output/prova-end-to-end-octo-2026-12-11.md`. Piano: `output/piano-prova-end-to-end-octo-2026-12-11.md`.

38. **«Ferma» è nascosto dove il server non lo serve**, invece di aggiungere al server il modo di fermare una domanda. *Perché:* fermare davvero una corsa in coda è una funzione nuova con scelte tue (decisione D4 del piano). *Scartata:* lasciare il comando e mostrare «non servito».
39. **«Scarica il Word» è trattato come correzione, senza demo nuova.** *Perché:* il server aveva già la rotta e il file; mancava solo il comando a video. *Scartata:* una demo `demo/126-…` per un pulsante.
40. **Una scrittura di deliverable interrotta è chiusa con `agent_failed` e contata come arrivata al modello**, come una domanda interrotta. Una modifica interrotta lascia la bozza che si stava rivedendo. *Scartata:* rimetterla in coda da sola (potrebbe spendere due volte senza che nessuno lo chieda).
41. **Senza modello scelto il messaggio resta uno solo per i due casi** («manca la scelta del modello, oppure l'indirizzo o la chiave»). *Perché:* il codice d'errore è lo stesso (`engine_not_configured`) e distinguerli chiede un codice nuovo nel dominio. *Scartata:* un codice `engine_model_not_chosen`.
42. **L'etichetta del pulsante al lavoro è «Scrivo…»**, non un pulsante più largo. *Perché:* il pulsante tiene apposta la sua larghezza. *Scartata:* cambiare `BusyButton` per tutti.
43. **In «Fonti», a modulo aperto, l'esito sta sotto i comandi; a riga chiusa resta in alto** (lì è l'unico posto). Vale anche per l'app sul computer, che usa lo stesso modulo.
44. **Le estensioni della simulazione usate per la prova** (fornitore finto che risponde, cinque persone, Jira finto) **non sono entrate nel repository**: sono nella copia di lavoro temporanea, smontata a fine prova. È la decisione D12 del piano.

## 11/12/2026 — Decisioni piccole dopo la prova (D3, D5, D7, D8, D11, D10)

Piano: `output/piano-prova-end-to-end-octo-2026-12-11.md` §5.

45. **«Aspetta che finisca» compare appena c'è del testo nel campo, non solo dopo Invio.** *Perché:* con una risposta in corso il pulsante «Chiedi» non c'è, e chi lo cerca deve capire subito perché. *Scartata:* mostrarlo solo al tentativo di invio.
46. **L'avviso sul dominio della delega confronta con l'indirizzo di chi è entrato** (mail, o il nome utente se la mail manca); se non c'è nulla da confrontare non dice nulla. *Scartata:* un elenco di domini dell'organizzazione nella configurazione del server (funzione nuova).
47. **La conferma di «Togli la delega» sta nella riga** («Sì, togli» / «Annulla»), come per i ticket da creare, non in una finestra. *Scartata:* una finestra di dialogo.
48. **La pagina del modello aperta da «Nessun progetto» non ha un indirizzo proprio**: ricaricando si torna all'avviso. *Perché:* un indirizzo nuovo tocca la navigazione e le rotte che il server serve, e D8 dice che la scheda resta dov'è. *Scartata:* `/server/modello`.
49. **Un solo messaggio anche per la sezione non offerta al proprio ruolo** (oltre a sezione inesistente e progetto non proprio), e resta finché non lo si chiude. Un indirizzo con il solo progetto (`/progetti/<id>`) non è un errore. *Scartata:* messaggi distinti, che direbbero se il progetto esiste.
50. **Dopo «Esci» l'indirizzo diventa `/`; a sessione scaduta resta com'è**, perché lì il testo promette «entra di nuovo e torni dove eri».
51. **L'invito a leggere il contesto è tolto solo per le fonti senza file da aprire** (quelle del server); sull'app del computer, dove «Apri la fonte» c'è, resta. L'avviso per una citazione non riscontrata resta ovunque.
52. **Il delegato è mandato a «Evidenze» anche dall'avviso dei deliverable** (commit a parte): senza, D5 restava a metà.
53. **Dei rilievi R47–R59 fatto solo R51**; gli altri hanno una voce nel piano con il motivo. R49, R53 e R58 li ho trattati come scelte tue e non li ho toccati.

### D12 — la simulazione nel repository (commit `e5b53f3`, `407c0a3`)

54. **Il fornitore finto che risponde sta fra i supporti dei test** (`packages/infrastructure/test/support/fake-provider.ts`), accanto all'accesso finto, e `deploy/sim/provider.ts` lo avvia soltanto. *Perché:* lì ha i suoi test e lo usano sia la simulazione con Docker sia la scena. *Scartata:* tenerlo dentro `deploy/`, dove nessun test lo raggiunge.
55. **La simulazione dell'installazione ora risponde a «Chiedi»** (prima il fornitore finto rispondeva 503). La guida §20 dice che dietro non c'è un modello. *Scartata:* due fornitori finti, uno muto e uno che risponde.
56. **La pagina dell'accesso finto elenca tutte le persone; senza pagina (nei test) resta la prima**, o quella chiesta con l'indirizzo. Nessun test esistente cambia.
57. **Il progetto sintetico è un modulo che scrive i file** (`deploy/prove/aurora.ts`), non una cartella nel repository. *Perché:* la cartella contiene un `CLAUDE.md` di regole finte, che dentro il repository verrebbe letto come regola vera da chi ci lavora con Claude Code.
58. **La scena riparte da zero a ogni avvio** (database tolto e cartella svuotata alla chiusura), a differenza di `deploy/prove/brainy-galley.ts` che tiene i dati. *Perché:* una prova ripetibile parte dagli stessi dati. *Scartata:* un'opzione per tenerli.
59. **Cinque persone, come nella prova:** titolare, delegato, responsabile di unità, nessun ruolo, chi gestisce il modello senza progetti. La delega e l'unità la scena le dà all'avvio con le rotte del server, come farebbe la titolare.

## 11/12/2026 — D1, D2 e D4: la domanda in corso resta sul server

Piano: `output/piano-prova-end-to-end-octo-2026-12-11.md` §7. Demo 127.

60. **«Ferma» su una domanda in corso non scrive l'esito dal server: la segna `stopping` e l'esito lo scrive il worker che la lascia.** *Perché:* solo il worker sa se la corsa era arrivata al modello, e quindi che cosa contare. Nessuna migrazione: lo stato è una parola in più nella colonna che c'è. *Scartata:* chiuderla subito dal server (la quota di un worker morto resterebbe messa da parte per sempre).
61. **Una domanda in coda fermata si chiude subito e rende tutta la sua parte**; il lavoro rimasto nella coda la trova chiusa e non la esegue.
62. **Il worker guarda ogni secondo se la domanda che sta rispondendo va fermata.** *Scartata:* un canale di notifica di Postgres (più veloce, ma un pezzo in più per un secondo di attesa).
63. **Una domanda fermata dopo essere arrivata al modello è contata per l'uso che il motore ha detto fino al fermo; se non ne ha detto, per l'intera parte messa da parte.** Scelta di Giovanni dell'11/12/2026 (quinta sessione). Nessun cambio al motore: quando una corsa cade dopo una chiamata tornata, il ciclo del motore dice già l'uso delle chiamate concluse (`packages/infrastructure/src/openai/tool-loop.ts:168`); resta fuori la chiamata in volo, e tutto se il gateway non riporta i token. Due test lo fissano (`tool-loop.test.ts`, `shared-ask.test.ts`). *Scartate:* stimare sempre il non speso (la stima può stare sotto il vero); contare sempre l'intera parte (penalizza chi ferma).
64. **Lo stato viaggia negli eventi che c'erano** (un evento `state` in più), non in una rotta da interrogare.
65. **La pagina riprende l'ultima domanda senza esito e apre la sua conversazione**, a meno che l'indirizzo ne nomini un'altra. Con due domande in corso (due schede) l'altra si vede solo quando ha l'esito.
66. **La linea che cade si riprende fino a cinque volte, a due secondi l'una**, poi è un errore: copre un riavvio del server, non un server spento.
67. **«In coda» dice i minuti dal secondo minuto in poi** e non distingue «altri prima di te» da «worker fermo»: il server oggi non sa quale dei due.
68. **Gli aiuti delle demo che usano la scena sono in `demo/lib/scene.ts`**, e la demo 126 ora li usa (rilanciata: otto controlli riusciti).
69. **La scena di prova ferma e riavvia anche il server** (`server?on=0|1`), con lo stesso aiuto del worker (`switchable` in `deploy/prove/scena.ts`). *Perché:* il riavvio vero a metà domanda va provato con un processo che muore davvero. *Scartata:* una scena a parte per il riavvio (due modi di avviare la stessa cosa).
70. **Nella demo 127 il fornitore finto ci mette quindici secondi per chiamata `[lenta]`, non un minuto** (`OCTO_SIM_SLOW_MS`): abbastanza per ricaricare e fermare, e la domanda del riavvio arriva all'esito in meno di un minuto.
71. **R29 — un deliverable chiesto al server dice se è in coda o in corso** (`line` sul deliverable: `queued` finché un worker non lo prende, `running` dopo), e all'avvio il worker chiude solo quelli `running`. *Perché:* prima il worker che ripartiva chiudeva come «Non riuscito» anche una scrittura mai presa (chiesta a worker fermo), che invece la coda consegna da sola. *Scartata:* una tabella a parte come per le domande (una migrazione per un'informazione che sta nel registro che c'è). Costo: una versione in più per scrittura (in coda, presa, scritta).
72. **«Riprova» rimette in coda la stessa richiesta di un deliverable «Non riuscito»; «Togli» cancella un deliverable che non ha una bozza** (non riuscito, o prima scrittura ancora senza esito), con conferma. Uno «Da rivedere», uno approvato, e una modifica in scrittura (che ha ancora la bozza di partenza) non si tolgono. *Scartata:* «Togli» su tutto (si perderebbe una bozza rivista).
73. **«Togli» è di chi può lavorare sul progetto** (`project.work`), non solo di chi ha chiesto la scrittura: come approvare. *Scartata:* solo chi l'ha chiesta (un deliverable fermo di chi è in ferie resterebbe lì). In cambio è attribuito e a versione: la pagina dice la versione che ha letto (409 se è cambiata) e la cronologia del registro si chiude con una riga `removed`, con chi ha tolto e che cosa c'era. Corretto dopo la revisione di sicurezza automatica del commit `8048035`, che aveva trovato «Togli» senza autore, senza versione, e possibile su una modifica in scrittura.
74. **Quota di un deliverable tolto:** in coda rende la sua parte; preso da un worker è contato per l'intera parte, come fa il worker all'avvio (lo scrittore non dice l'uso).
75. **La pagina rilegge l'elenco dei deliverable ogni tre secondi finché uno è in scrittura e non lo sta già seguendo lei**, solo dove li tiene il server. *Scartata:* eventi come per «Chiedi» (un canale in più per un'attesa di minuti).
76. **R47 — chi trova una lettura del tracker già in corso aspetta quella, non ne chiede un'altra.** Il server dice chi sta leggendo (`GET …/dashboard/readings`); la pagina lo chiede ogni tre secondi e, a lettura finita, rilegge impostazioni e cifre. *Scartate:* riprovare la lettura a fine attesa (due letture del tracker di seguito per lo stesso dato); eventi dal server (sono l'incremento 7). Il turno delle letture è uscito in un modulo suo (`apps/server/src/turns.ts`) per poterlo provare senza un tracker lento.
77. **Il turno vive nella memoria del processo del server**, com'era: con più processi del server davanti allo stesso progetto due letture potrebbero partire insieme. Oggi il server è uno; lasciato com'è.
78. **R49 vale anche sul computer:** «Ore» è una vista sola, e si apre sul mese in corso ovunque. *Scartata:* mese in corso solo sui progetti condivisi (due comportamenti della stessa pagina). Se sul computer serve il mese chiuso, è una riga da cambiare (`HoursView.tsx`, `currentMonth`).
79. **R50 — larghezza fissa alla colonna «Persona»** (200 px) invece di lasciarle «lo spazio che resta»: con la tabella a larghezze fisse lo spazio che resta, su una pagina stretta, era quasi nulla. *Scartata:* andare a capo fra le parole (il nome resta comunque spezzato su due righe).
80. **R53 — «del sistema aziendale» si riconosce dalla fonte dell'acquisizione, non dal percorso.** Il registro dice per ogni file quale fonte ha portato il contenuto in vista (`source`); quelli pubblicati dal lettore remoto (`dwsi`) e le note che Octo scrive per sé (`_lettura.md`, `_meta.md`) non compaiono in «Evidenze» e il server rifiuta di segnarli. *Scartata:* riconoscerli dalla cartella `_octo/fonti/NetSuite` (la cartella è una configurazione: cambiandola i file tornerebbero segnabili).
81. **Il file rifiutato risponde `evidence_not_found`**, come un file che non c'è: non è nell'elenco, quindi per chi chiede non esiste. *Scartata:* un errore suo (un testo in più per un caso che la pagina non può più produrre).
82. **R54 — il progetto da cui parte il collegamento viaggia nel cookie del collegamento, accanto allo stato** (`HttpOnly`, dieci minuti, solo `/links`); la pagina di ritorno porta a «Impostazioni» di quel progetto. *Scartate:* tenerlo nel browser e leggerlo con uno script nella pagina di ritorno (la Content-Security-Policy di D9 vieta gli script in linea); rimandare da soli a Octo senza pagina (chi sbaglia non leggerebbe perché).
83. **R55 — ogni rifiuto di Brainy a creare lo spazio si dice con un testo solo, che nomina il gruppo come causa più probabile** (`space_refused`); la risposta di Brainy resta nel log del server, non a video. *Scartata:* riconoscere «gruppo sconosciuto» dal testo di Brainy (il testo del Brainy vero non è stato provato qui: un riconoscimento sul testo finto sarebbe una promessa non verificata).
84. **L'errore di un modulo di «Brainy e Galley» si legge dentro il modulo aperto**, sopra i comandi; in cima alla sezione solo a modulo chiuso.
85. **R56 — il nome della collection di Galley si tiene con la scelta, com'è in Galley al momento del salvataggio**; lo scrive il server da ciò che Galley elenca, non il browser. Una collection scelta prima di oggi resta senza nome («una collection») finché non la si salva di nuovo. *Scartata:* chiedere il nome a Galley a ogni apertura della pagina (una chiamata in più, e chi non ha l'accesso collegato non lo vedrebbe).
86. **«Leggi ora» conta solo le fonti lette da quel comando** (quelle la cui ultima lettura è cambiata) e solo le letture riuscite; una lettura fallita resta detta accanto al servizio.
87. **R57 — una coppia con una forma sola non si salva, e lo si dice con il numero della riga**; prima il server la teneva o la scartava senza dirlo. Un glossario svuotato (aveva coppie, ora nessuna) si salva: è una modifica. *Scartata:* disattivare «Salva il glossario» finché manca qualcosa (un comando spento non dice perché).
88. **R58 — le preferenze del web stanno nell'adattatore HTTP, sopra ciò che il browser tiene per il sito** (`localStorage`, chiave `octo.preferences`): la vista del tema non cambia, e quando il server le terrà (incremento 3) si sostituiscono due funzioni. Un browser che non tiene nulla segue il sistema senza errori. *Scartata:* leggere `localStorage` dentro `use-theme.ts` (la vista saprebbe dove gira). Resta un istante del tema di sistema prima che la pagina applichi la scelta: accettato.
89. **R59 — una fonte da cui il cruscotto ha letto il tracker non è detta «mai letta» in «Oggi»**, né fra i segnali né nella riga delle fonti: per lei parla «Tracker (Jira)». Vale solo per «mai letta»: una lettura sua fallita o vecchia si dice ancora. *Scartata:* cambiare il testo in «i ticket non sono ancora fra le fonti» (un avviso in più ogni giorno per una cosa che la pagina ha già).
90. **D9 — una scheda prende il token di un'altra solo mentre lo sta chiedendo** (all'apertura, per 300 ms al più): una scheda ferma alla pagina di accesso non entra da sola quando un'altra entra. *Scartata:* far entrare tutte le schede aperte appena una entra (una pagina che cambia da sola sotto gli occhi; basta ricaricarla).
91. **«Esci», e il rifiuto del token da parte del server, valgono per tutte le schede**: il token è lo stesso, tenerlo in una scheda dopo che un'altra è uscita sarebbe un'uscita a metà.
92. **Content-Security-Policy su ogni pagina HTML del server** (app web e pagina di ritorno dai servizi): script e stili solo del sito, stili sugli elementi ammessi (l'interfaccia imposta così le larghezze), connessioni al sito e all'origine dell'autorità di accesso, nessun frame. *Scartate:* una policy solo «report-only» (non protegge); `nonce` per gli script (la pagina non ha script in linea da ammettere). Le risposte dell'API non la portano: sono dati.
93. **D10 — una citazione di «documento» riscontrata su un testo del progetto porta il file da cui il testo è stato letto** (`file`), e «Apri la fonte» apre quello; una non riscontrata non porta nulla, perché il suo file potrebbe essere uno che la corsa non poteva leggere. *Scartata:* far citare al modello il percorso (sul server gli strumenti danno documenti, non file: sarebbe un secondo modo di citare da verificare).
94. **Un testo che il server tiene senza file accanto si legge da Postgres**, titolo e passaggi in ordine, senza revisione (non è un'evidenza del registro): la demo ha mostrato che i verbali della scena si aprivano vuoti. *Scartata:* scrivere quei testi anche come file nella cartella del progetto (due copie da tenere uguali).
95. **Sul web il comando del lettore è «Scarica l'originale»**: dà il file com'è ora nel registro (non alla revisione citata; il testo sopra resta quello della revisione), e chiesto dal testo estratto dà il documento da cui è estratto. Se il server tiene solo il testo lo dice. *Scartate:* nascondere il comando quando non c'è originale (servirebbe una chiamata in più a ogni apertura); servire l'originale alla revisione citata (rimandato: il registro tiene il contenuto per impronta, ma non è stato chiesto).
