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
