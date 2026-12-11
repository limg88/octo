# Piano dopo la prova end-to-end di Octo server — 11 dicembre 2026

Fonti: il rapporto `output/prova-end-to-end-octo-2026-12-11.md` (rilievi R01–R46) e l'analisi dell'interfaccia fatta con impeccable (`critique`) sulle schermate della prova e sul sorgente di `packages/ui`.

## 1. Analisi dell'interfaccia (impeccable)

⚠️ DEGRADED: single-context (le regole del progetto vietano i subagent; il rilevatore `impeccable detect` sul sorgente di `packages/ui/src` non ha dato rilievi; la revisione è fatta sulle 44 schermate della prova e sul codice, senza overlay nel browser).

Modo della superficie: **Operate** (strumento di lavoro). Lo stile di Octo («lo strumento da banco»: tema scuro, accento viola, un solo pulsante pieno per contesto, blu = fonte, ambra = da verificare) è rispettato quasi ovunque e **resta com'è**: i rilievi sotto si correggono con i controlli e i colori già presenti.

Punteggio per euristica (0–4, Nielsen):

| Euristica | Voto | Perché |
|---|---|---|
| 1. Stato del sistema visibile | **1** | Coda, worker fermo, corsa rifiutata, deliverable fermo, esito lontano dal pulsante: lo stato non si vede (R17, R25, R27, R29, R37, R46) |
| 2. Parole del mondo reale | 2 | Parole del desktop sul server, «motore nuovo», «modello strong», «30234 minuti» (R06, R15, R24, R30, R36) |
| 3. Controllo e libertà | **1** | «Ferma» non ferma; il deliverable fermo non si può riprovare né togliere (R19, R29) |
| 4. Coerenza | 2 | Cinque comandi «Leggi…» simili; validazione di Jira diversa da quella di Azure DevOps e Confluence; etichette dei tipi incoerenti (R21, R30) |
| 5. Prevenzione degli errori | 3 | Pulsanti spenti a campo vuoto, doppio clic assorbito, conflitto fra due persone mostrato bene; manca la conferma su «Togli la delega» (R32) |
| 6. Riconoscere, non ricordare | 3 | Navigazione chiara, titoli di scheda giusti |
| 7. Efficienza | 3 | Scorciatoie dei progetti, bozza che resta; sessione per scheda (R26) |
| 8. Essenzialità | 3 | Pagine sobrie; «Fonti» lunga con moduli che si aprono in mezzo |
| 9. Riconoscere e rimediare agli errori | 2 | Messaggi di validazione buoni; quello senza modello è sbagliato (R11); nessun «non hai accesso» (R43) |
| 10. Aiuto | 2 | «Come ottengo il token?» c'è; manca dove si sceglie il modello (R05) |

Rilievi propri dell'analisi (oltre a quelli della prova):

| Id | Gravità | Schermata | Componente | Proposta (nello stile esistente) |
|---|---|---|---|---|
| I1 | media | 38 | selettore dei progetti (`styles.css`) | Una riga per progetto: nome a sinistra, «condiviso» come etichetta quieta a destra, senza andare a capo |
| I2 | media | 33, 27 | `ServerSourcesView.tsx` | L'esito di un comando sta accanto al comando che l'ha prodotto (riga `status` già usata sotto «Prova e salva») |
| I3 | media | 21, 43 | `AskView.tsx` | Lo stato «in attesa» è uno stato, non un'azione: stesso indicatore, testo diverso («In coda…») |
| I4 | minore | 29 | pulsante del sollecito nel cruscotto | Il pulsante al lavoro tiene la propria larghezza o va a capo: mai testo tagliato ai due lati |
| I5 | minore | 37 | scheda del responsabile di unità | Stesso margine di pagina (`page-x` 24 px) delle altre sezioni |
| I6 | minore | 38 (campi) | `ServerSettings.tsx` | I campi disattivati usano l'aspetto «disattivato» già previsto dai controlli |
| I7 | minore | 30 | dettaglio di un deliverable fermo | Un riquadro vuoto «Rilettura / VALUTATO DAL MODELLO» senza contenuto non va mostrato |
| I8 | minore | 40 | «Oggi» al telefono | La nota «Il modello non ha ancora letto…» va a capo invece di troncarsi a «Il model…» |
| I9 | minore | 28 | contatori del cruscotto | I pulsanti dei contatori e delle righe hanno un nome accessibile |
| I10 | minore | 07 | «Fonti» | «Aggiorna» e «Leggi ora» non si mostrano se Brainy e Galley non sono configurati (uno stato non è un comando) |

**Proposte che chiederebbero un linguaggio visivo diverso (fuori dal piano):**
- Una barra di stato globale o notifiche a comparsa per le corse in corso.
- Riorganizzare «Impostazioni» separando «Server» dai progetti con una voce propria nella navigazione.
- Un'area laterale per leggere la fonte citata accanto alla risposta.

## 2. Voci del piano

Legenda dello stato: **da fare** · **fatto** (con commit) · **non fatto** (con motivo) · **decisione**.

### Eseguibili subito, in quest'ordine

| # | Voce | Origine | Gravità | Causa probabile | Correzione | Test che deve fallire prima | Verifica a schermo | Dipende da | Stato |
|---|---|---|---|---|---|---|---|---|---|
| 1 | «Ferma» non ferma (R19) | prova | grave | `packages/ui/src/AskView.tsx:465` mostra il comando anche se `cancelAsk` non è servito | Il comando si mostra solo se servito (`servedFor`) | `AskView`: con un'API che non serve `cancelAsk` il pulsante «Ferma» non c'è | Domanda `[lenta]`: nessun quadrato «Ferma» | — | **fatto**, commit `0483a73` |
| 2 | Deliverable approvato non scaricabile (R23) | prova | grave | Il web non chiama `GET …/deliverables/:id/word` (`apps/server/src/app.ts:1327`) | Comando «Scarica il Word» sul deliverable approvato | `DeliverablesView`: approvato → comando presente e chiama l'API; non approvato → assente | Deliverable «Dicembre 2026»: il file si scarica | — | **fatto**, commit `18d5ca4` |
| 3 | Deliverable fermi «In scrittura» dopo un riavvio (R29, I7) | entrambe | grave | `apps/server/src/worker.ts:60-80` non recupera i deliverable | All'avvio il worker chiude come non riuscite le scritture rimaste a metà, come fa per domande e consigli | Test dell'applicazione: una scrittura lasciata in corso, dopo `recover()`, è «non riuscita» | Riavvio a metà: lo stato cambia e si può riprovare | — | **fatto**, commit `c35a0ed` |
| 4 | Messaggio sbagliato senza modello scelto (R11) | prova | media | Il caso «modello non scelto» cade nel messaggio «indirizzo o chiave» | Messaggio proprio: «Il modello non è stato ancora scelto…» | Test del messaggio per il codice d'errore del modello mancante | Domanda senza modello: messaggio giusto | — | **fatto**, commit `926c685` |
| 5 | «Prossima lettura fra 30234 minuti» (R06) | prova | media | Formattazione in soli minuti | Minuti, ore o giorni secondo la distanza | Test della formattazione: 30234 minuti → «fra 21 giorni» | «Oggi» | — | **fatto**, commit `926c685` |
| 6 | Parole del desktop sul server: «su questo computer…» (R30) | entrambe | minore | `packages/ui/src/messages.ts:2320` | Testo che vale anche sul server | Test del messaggio | Jira a campi vuoti | — | **fatto**, commit `926c685` |
| 7 | Etichetta del sollecito tagliata; «1 di questi sono fermi», «I 0 validati» (R31, I4) | entrambe | minore | Larghezza fissa del pulsante; frasi senza singolare | Pulsante che non taglia; singolare e zero detti bene | Test delle frasi con 1 e 0 | Cruscotto | — | **fatto**, commit `926c685 (frasi) e f9e1f6c (pulsante)` |
| 8 | Campo «Finestra di contesto» «0128000» (R14) | prova | minore | Campo numerico controllato che riscrive 0 | Campo vuoto resta vuoto | Test: svuotare e digitare dà «128000» | Scheda Server | — | **fatto**, commit `a78719c` |
| 9 | `octo.sh import` «Scartati 0:» (R09) | prova | minore | Riga stampata anche a zero | Senza i due punti quando non c'è elenco | Test dell'uscita dell'importazione | Comando | — | **fatto**, commit `f3d6dc1` |
| 10 | Guida §20 senza `OCTO_SIM_ENTRA_PORT` (R01) | prova | minore | Variabile non documentata | Una riga nella guida | — (documento) | Rilettura | — | **fatto**, commit `6f52f83` |
| 11 | Menu dei progetti a capo (R44, I1) | entrambe | media | CSS del selettore | Una riga per progetto | — (solo stile: verifica a schermo) | Menu aperto | — | **fatto**, commit `bbd7b91` |
| 12 | Esito lontano dal pulsante in «Fonti» (R37, R39, I2) | entrambe | media | L'errore è reso in cima alla scheda | Esito anche nella riga di stato accanto a «Prova e salva» | `ServerSourcesView`: errore di salvataggio visibile nella riga di stato | Chiave inesistente | — | **fatto**, commit `e58034f` |

### Servono una tua decisione

| # | Voce | Origine | Gravità | Decisione | Default prudente |
|---|---|---|---|---|---|
| D1 | La domanda in corso sparisce al ricaricamento o al riavvio (R18, R28) | prova | grave | Il server deve dare al web le domande in corso (stato e passo) quando si riapre la chat: è una funzione nuova con demo, non una correzione | Farla come prossimo incremento; fino ad allora nulla cambia |
| D2 | Coda e worker fermo non si vedono (R27, R46, I3) | entrambe | media | Mostrare «In coda» chiede uno stato in più negli eventi della corsa | Farlo insieme a D1 |
| D3 | Seconda domanda o secondo deliverable mentre uno è in corso (R17, R25) | prova | media | Mettere in coda oppure dire «aspetta che finisca» | Dire «aspetta che finisca», senza mettere in coda |
| D4 | Annullare davvero una corsa («Ferma» servito dal server) | prova | media | Dopo la voce 1 il comando sparisce: va servito? | Sì, con D1 |
| D5 | Il delegato e la scheda «Evidenze» (R35) | prova | media | Il delegato può dire che cosa va al cliente? Il server lo permette, il web no | Lasciare al solo titolare e correggere il testo delle deleghe |
| D6 | Unità del progetto dal web (R34) | prova | media | Chi la scrive: il titolare o arriva dal sistema aziendale? | Non aggiungere il campo finché non è deciso |
| D7 | Delega a un indirizzo qualunque (R32) | prova | media | Limitare al dominio dell'organizzazione? Conferma prima di togliere? | Avviso se l'indirizzo non è del dominio di chi delega; nessun blocco |
| D8 | L'amministratore del modello senza progetti (R05) | prova | media | Pagina «Server» fuori dai progetti (tocca la navigazione) | Tenere la scheda dov'è e aggiungere un collegamento da «Nessun progetto» |
| D9 | Sessione per scheda (R26) | prova | minore | Tenere la sessione fra le schede (scelta di sicurezza) | Lasciare com'è |
| D10 | Aprire la fonte citata e l'evidenza (R16, R21) | entrambe | media | Funzione nuova sul server (`openEvidence`) | Togliere l'invito «Leggi il contesto» finché non c'è |
| D11 | Indirizzo non valido o non proprio (R08, R43) e dopo «Esci» (R12) | prova | media | Mostrare «non hai accesso» rivela che il progetto esiste | Messaggio generico «Questa pagina non c'è o non è tua» |
| D12 | Simulazione: fornitore che risponde e più persone nell'accesso finto (R02, R03) | prova | media | Portare nel repository le estensioni fatte nella copia di prova | Sì, come incremento a parte con la sua demo |

### Rifiniture rimandate (nessuna decisione, non fatte in questo giro)

R13, R20, I9 (nomi accessibili) · R15, I10 («Aggiorna»/«Leggi ora» senza Brainy e Galley; «motore nuovo») · R21 (etichette dei tipi) · R22 («modello strong») · R24, R36 (altre parole del desktop) · R33 («0 ticket seguiti») · R40 («2 fonti lette») · R41 (403 per il responsabile di unità) · R42, I5 (margine) · R45, I6 (campi disattivati) · I8 (nota troncata al telefono) · R04 (service worker, da rivedere in Chrome).

## 3. Esito delle correzioni (11/12/2026)

Le dodici voci eseguibili sono **fatte**, una per commit (colonna «stato» qui sopra), sul branch `feat/fonti-e-funzioni-vere`, non pushate. Le decisioni D1–D12 e le rifiniture rimandate **non sono state toccate**.

Ricontrollo a schermo sull'istanza di prova ricostruita con le correzioni (schermate 45–49 nella cartella della prova):

- Voce 1: domanda `[lenta]`, nessun comando «Ferma» (48).
- Voce 2: «Scarica il Word» sul deliverable approvato; la richiesta del file risponde 200 (45).
- Voce 3: al riavvio il worker scrive `closed 2 writing(s) a worker left without an outcome`; i due deliverable fermi dicono «Non riuscito».
- Voce 5: «Prossima lettura fra 21 giorni» (46). Voce 7: «1 di questi è fermo… Nessun bug validato in attesa di rilascio» (47).
- Voce 11: menu dei progetti su una riga (46). Voce 12: «Ultima lettura … 2 aggiornati» sotto i comandi (49).

Non ricontrollato a schermo, solo con i test: voce 4 (messaggio senza modello), 6 (credenziale mancante), 7 per la parte del pulsante del sollecito, 8 (finestra di contesto), 9 (`import`), 12 per la parte dell'errore di «Prova e salva». Voce 12: il test è stato scritto insieme alla correzione e non l'ho visto fallire prima.

Suite a chiusura (su `e58034f`): 2.157 test verdi in 191 file; copertura 96,95% righe, 89,32% rami; `pnpm typecheck` e `pnpm arch` puliti; `pnpm lint` segnala solo il formato di `output/forget-recent-meetings.ts` (bozza non tracciata, già nota).

Istanza di prova smontata: contenitori, volumi, rete, le immagini `octo-server`/`octo-worker` `v0.10.0-249-ga8e2d26-dirty` e le quattro `octo-prova-umana-*`, file temporanei. **Lasciate** `octo-server` e `octo-worker` `v0.10.0-249-ga8e2d26` (senza «dirty», create nelle stesse ore): non sono certo che siano della prova.

## 4. Decisioni prese da Giovanni (11/12/2026)

| # | Decisione | Che cosa ne segue |
|---|---|---|
| D1 | Domande in corso date dal server al web: **prossimo incremento** | Funzione nuova con demo: stato e passo della domanda quando si riapre la chat |
| D2 | «In coda» mostrato: **sì, insieme a D1** | Uno stato in più negli eventi della corsa |
| D4 | Fermare davvero una corsa: **sì, insieme a D1** | Il server annulla la corsa e restituisce la quota non spesa; «Ferma» torna a video |
| D3 | Seconda richiesta mentre una è in corso: **dire «aspetta che finisca»** | Messaggio accanto al campo, nessuna coda |
| D5 | Evidenze «per il cliente»: **anche il delegato** | La scheda «Evidenze» si mostra al delegato (`packages/ui/src/ServerSettings.tsx:51`); il testo delle deleghe resta vero |
| D6 | Unità del progetto: **dal sistema aziendale** | La scrive il lettore remoto; nessun campo sul web |
| D7 | Delega: **avviso senza blocco**, conferma prima di togliere | Avviso se il dominio è diverso da quello di chi delega |
| D8 | Amministratore senza progetti: **collegamento da «Nessun progetto»** | La scheda «Server» resta dov'è |
| D9 | Sessione: **fra le schede** | Il token resta nel browser finché non si esce: va scelto dove (da progettare con attenzione alla sicurezza) |
| D10 | Aprire la fonte: **incremento** (è il 6 di `output/fonti-e-funzioni.md`); intanto si toglie l'invito | |
| D11 | Indirizzo non valido o non proprio: **messaggio generico**; dopo «Esci» titolo e indirizzo neutri | «Questa pagina non c'è o non è tua» |
| D12 | Simulazione nel repository: **sì, incremento con demo** | Bozza dello script usato nel secondo giro: `output/prova-end-to-end-octo-2026-12-11/simulazione/` (file `.txt`, da portare accanto a `deploy/prove`) |

Stato al termine della sessione dell'11/12/2026 (terza): vedi §5. Ordine proposto in origine: (a) piccole, senza funzioni nuove: D3, D5, D7, D8, D11, l'invito di D10; (b) D12, così le prove successive hanno l'istanza pronta; (c) D1 con D2 e D4; (d) D9; (e) D6 e D10 nei loro incrementi. I rilievi nuovi R47–R59 del secondo giro sono nel resoconto e non hanno ancora una voce di piano.

## 5. Esecuzione delle decisioni piccole (11/12/2026, terza sessione)

Sul branch `feat/fonti-e-funzioni-vere`, un commit per voce, non pushati. Per ognuna: test scritto prima e visto fallire, poi la correzione.

| # | Stato | Che cosa è cambiato | Dove | Verifica a schermo |
|---|---|---|---|---|
| D3 | **fatto**, commit `2b90fb5` e `fdaf7c1` | In «Chiedi», con una risposta in corso, ciò che si scrive resta nel campo e accanto compare «Aspetta che finisca la risposta in corso…». In «Deliverable» il secondo modulo ha il pulsante spento (non più «Scrivo…») e, sotto, «Aspetta che finisca il deliverable in corso…». Nessuna coda | `packages/ui/src/AskView.tsx:453`, `DeliverablesView.tsx:614`, `messages.ts` | Vista in tutti e due i posti. La riga propria dell'avviso nei deliverable (`fdaf7c1`) è stata fatta dopo la schermata: solo test |
| D5 | **fatto**, commit `bc7877b` e `280086c` | Il delegato vede la scheda «Evidenze» e segna «per il cliente»; anche a lui l'avviso «nessuna evidenza per il cliente» offre «Apri «Evidenze»» | `ServerSettings.tsx:60`, `App.tsx:582` | Dario Delegato: scheda visibile, `PUT …/evidence/class` 200, la scelta resta al ricaricamento |
| D7 | **fatto**, commit `14e6313` | Avviso sotto il campo se il dominio dell'indirizzo è diverso da quello di chi delega (nessun blocco); «Togli la delega» chiede conferma («Sì, togli» / «Annulla») | `packages/domain/src/access/bu.ts:43` (`outsideDomainOf`), `ServerSourcesView.tsx:209` e `:252` | Avviso con `altrove.example`; conferma vista e annullata |
| D8 | **fatto**, commit `aebf56e` | In «Nessun progetto», solo a chi gestisce il modello: una riga di spiegazione e «Apri «Modello del server»», che apre la stessa pagina della scheda «Server» | `packages/ui/src/NoProjectEngine.tsx`, `App.tsx:788` | Ada Admin (amministratrice senza progetti): collegamento, pagina, «Salvato» |
| D11 | **fatto**, commit `dcd71c3` | Sezione inesistente, sezione non offerta al ruolo o progetto non proprio: si arriva alla prima pagina visibile con «Questa pagina non c'è o non è tua: ti ho portato alla prima che puoi vedere.», uguale nei tre casi. Dopo «Esci»: indirizzo `/`, titolo «Octo» | `packages/ui/src/place.ts:69` (`leadsNowhere`), `App.tsx:237` e `:312` | `/progetti/aurora/altrove` e `/progetti/di-un-altro/chiedi`: stesso avviso; dopo «Esci» indirizzo e titolo neutri |
| D10 (parte piccola) | **fatto**, commit `67a8faa` | L'invito «Leggi il contesto della fonte…» non compare dove la fonte non ha un file da aprire (le fonti lette dagli strumenti, cioè quelle del server). L'incremento «Apri la fonte» resta da fare | `packages/ui/src/CitationPanel.tsx:136` | Pannello «Fonte citata» di una risposta: nessun invito |

Rilievi del secondo giro (R47–R59), ora con una voce:

| # | Voce | Stato |
|---|---|---|
| R51 | «Letti 1 file», «alle 11/12/26, 07:38» | **fatto**, commit `33e16b2` (`messages.ts:1348`, `:1368`, `:1375`); solo test, non rivisto a schermo |
| R47 | Dopo la lettura di un'altra persona la pagina non si aggiorna | **non fatto**: chiede un riascolto a fine lettura (eventi), va con D1/D2 |
| R48 | Il messaggio non dice chi sta leggendo | **non fatto**: il server oggi non lo dice al web |
| R49 | «Ore» si apre sul mese scorso | **non fatto**: è una scelta (mese chiuso o mese in corso), da decidere |
| R50 | Colonna «Persona» stretta | **non fatto**: per tempo |
| R52 | «Timesheet non letti da NetSuite…» sul server | **non fatto**: va prima verificato se i mesi mancano davvero |
| R53 | File tecnici e del sistema aziendale segnabili «per il cliente» | **non fatto**: quali file nascondere è una scelta |
| R54 | Ritorno da Brainy e Galley | **non fatto**: per tempo |
| R55 | Gruppo inesistente in Brainy | **non fatto**: da rivedere con il Brainy vero |
| R56 | «Leggi ora» non dice quanto ha letto | **non fatto**: per tempo |
| R57 | Glossario: coppia vuota «Salvato.»; «il modello propone» senza comando | **non fatto**: per tempo (`proposeGlossary` è nell'incremento 3) |
| R58 | Il tema non resta | **non fatto**: le preferenze sul server sono nell'incremento 3; tenerle nel browser è una scelta |
| R59 | «Jira: collegata ma mai letta» accanto a una lettura del tracker | **non fatto**: per tempo |

D12: vedi §6. D1+D2+D4, D9, D6 e l'incremento di D10 non toccati, come chiesto.

Suite a chiusura (su `33e16b2`): 2.172 test verdi in 191 file; copertura 96,96% righe, 89,36% rami; `pnpm typecheck` e `pnpm arch` puliti; `pnpm lint` segnala solo il formato di `output/forget-recent-meetings.ts`.

Istanza del ricontrollo: processi locali (non Docker) avviati dallo scratchpad, fermati; file temporanei tolti. I database di prova li toglie lo script alla chiusura: non ho ricontrollato che non ne sia rimasto uno.

## 6. D12 — la simulazione nel repository (11/12/2026, stessa sessione)

**Fatto**, commit `e5b53f3` e `407c0a3`, non pushati. Demo: `demo/126-scena-di-prova` (`bash demo/126-scena-di-prova/run.sh`; con `--keep` la scena resta accesa per provare a mano).

| Che cosa | Dove | Test |
|---|---|---|
| L'accesso finto, con la pagina, offre ogni persona («Entra come …»): era R03 | `packages/infrastructure/test/support/fake-entra.ts` | `packages/infrastructure/test/fake-entra.test.ts` (visto fallire prima) |
| Il fornitore finto risponde senza un modello: cerca con gli strumenti offerti e cita le frasi trovate; `[lenta]` e `[errore]`: era R02 | `packages/infrastructure/test/support/fake-provider.ts` | `packages/infrastructure/test/fake-provider.test.ts` |
| La simulazione dell'installazione usa quel fornitore e accetta altre persone (`OCTO_SIM_OTHERS`) | `deploy/sim/provider.ts`, `deploy/sim/entra.ts`, `deploy/sim/Dockerfile`, `deploy/compose.sim.yml`, guida §20 | non rilanciata con Docker |
| Il progetto sintetico «Aurora» | `deploy/prove/aurora.ts` | `apps/server/test/scene.test.ts` (la cartella importata dal server) |
| La scena: server e worker con accesso, fornitore, Jira (rallentabile), Brainy, Galley e sistema aziendale finti; cinque persone con il loro ruolo; porta di chi prova | `deploy/prove/scena.ts` | demo 126, con un browser vero: otto controlli riusciti |

La bozza in `output/prova-end-to-end-octo-2026-12-11/simulazione/` resta dov'è: non serve più.

## 7. D1, D2 e D4 — la domanda in corso resta sul server (11/12/2026, quarta sessione)

**Fatto**, sul branch `feat/fonti-e-funzioni-vere`, **non committato**. Demo: `demo/127-domande-in-corso` (`bash demo/127-domande-in-corso/run.sh`), dodici controlli riusciti con un browser vero sulla scena di prova; la demo 126 rilanciata dopo aver messo in comune gli aiuti (`demo/lib/scene.ts`): otto controlli riusciti.

| # | Che cosa è cambiato | Dove | Test |
|---|---|---|---|
| D1 | Il server dice a chi ha chiesto le sue domande senza esito, con stato e passo (`GET …/questions/pending`); «Chiedi» riaperta riprende la domanda nella sua conversazione e ne mostra l'esito una volta sola. Se la linea degli eventi cade (rete, riavvio del server: R28) il client la riprende fino a cinque volte, a due secondi l'una | `packages/application/src/shared-ask.ts` (`pending`), `packages/persistence/src/asked-questions.ts`, `apps/server/src/app.ts:758`, `packages/ui/src/http-api.ts` (`outcomeOf`, `followQuestion`), `packages/ui/src/AskView.tsx:186` | `shared-ask.test.ts`, `asking.test.ts` (Postgres, dal client al worker), `http-questions.test.ts`, `ask.test.tsx` |
| D2 | Gli eventi della domanda dicono dove sta (`state`: `queued`, `running`, `stopping`); a video «In coda: il server non ha ancora preso la domanda…», con i minuti dopo il primo («In coda da 3 minuti: …»: R46), e «Fermo la domanda…» | `apps/server/src/app.ts:794`, `packages/ui/src/AskView.tsx:67`, `packages/ui/src/messages.ts` (`askQueued`, `askStopping`) | gli stessi; `combined-api.test.tsx` per l'ascolto che il computer non ha |
| D4 | «Ferma» è servito (`POST …/questions/:id/stop`) e torna a video. Una domanda in coda si chiude subito come «Domanda fermata.» e tutta la sua parte di quota torna; una in corso passa a `stopping`, il worker se ne accorge entro un secondo e lascia la corsa | `packages/application/src/shared-ask.ts` (`stop`, il controllo nella corsa), `packages/persistence/src/asked-questions.ts` (`stop`), `packages/ui/src/http-api.ts` (`cancelAsk`), `AskView.tsx` (`stopAsking`) | gli stessi |

La scena di prova ha un comando in più sulla porta di chi prova: `worker?on=0|1` ferma e riavvia il worker.

**Non fatto, o diverso da come scritto in §4:**

- **Quota di una domanda fermata mentre è in corso:** se la corsa era già stata passata al modello e non dice quanto ha usato, è contata per l'intera parte messa da parte (la regola che c'era già per le corse interrotte), non per «il non speso». Restituire solo il non speso chiede che il motore dica l'uso a ogni chiamata, non solo alla fine: da decidere.
- **R47** (la pagina non si aggiorna dopo la lettura di un'altra persona): non toccato, riguarda le letture e non le domande.
- Ripresa, coda e arresto valgono per «Chiedi». I deliverable «In scrittura» per sempre (R29) e le richieste accanto a «Oggi» restano com'erano.
- Con più domande senza esito della stessa persona (due schede) la pagina riprende l'ultima.
- Non provato: un riavvio vero del server a metà domanda (solo il test del client); un modello vero; l'app del computer collegata a un server (solo il test dell'API combinata).

Controlli a chiusura: 76 test mirati verdi in otto file, `pnpm typecheck` e `pnpm arch` puliti. **La suite completa e la copertura non sono state rilanciate.**

## 8. Chiusura dopo la prova (11/12/2026, quinta sessione)

Scelte di Giovanni (fase 0): decisione 63 = uso noto, altrimenti intera parte; R49 = «Ore» sul mese in corso; R53 = non segnabili i file tecnici di Octo e quelli del sistema aziendale (le letture del tracker restano); R58 = tema nel browser, ora; D9 = token in `sessionStorage` con passaggio fra schede, più una Content-Security-Policy.

Un commit per voce, non pushati. «Visto fallire» dice se il test è stato visto rosso prima della correzione.

| Voce | Stato | Che cosa è cambiato | Dove | Verifica |
|---|---|---|---|---|
| Suite a chiusura di D1, D2, D4 | **fatto** | 2.193 test verdi in 195 file; copertura 96,98% righe, 89,37% rami (95,63% istruzioni, 94,85% funzioni); nessun rosso | su `f627956` | `pnpm test:coverage`, 24,7 s |
| Riavvio vero del server a metà domanda | **fatto** | La scena ferma e riavvia il server (`server?on=0|1`); la demo 127 lo fa mentre un worker risponde: la domanda resta, arriva alla risposta, e ricaricata è nella cronologia | `deploy/prove/scena.ts` (`switchable`), `demo/127-domande-in-corso/demo.ts` | demo 127: quindici controlli riusciti; schermata `6-dopo-il-riavvio-del-server.png` guardata |
| Decisione 63 | **fatto**, nessun cambio al codice | Due test fissano il comportamento che c'era: il motore fermato dice l'uso delle chiamate tornate; «Chiedi» conta quello e non l'intera parte | `packages/infrastructure/test/openai/tool-loop.test.ts`, `packages/application/test/shared-ask.test.ts` | test verdi; non visti fallire (descrivono ciò che c'è) |
| R29 | **fatto** | Un deliverable chiesto al server dice «In coda» finché un worker non lo prende; il worker che riparte chiude solo le scritture che aveva preso (prima chiudeva anche quelle mai partite); la pagina rilegge lo stato da sola; su «Non riuscito» ci sono «Riprova» e «Togli», su uno ancora in scrittura «Togli» (con conferma) | `packages/application/src/shared-deliverables.ts` (`retry`, `remove`, `line`), `packages/persistence/src/shared-records.ts` (`remove`), `apps/server/src/app.ts` (`POST …/retry`, `DELETE …/deliverables/:id`), `packages/ui/src/http-api.ts`, `DeliverablesView.tsx`, `messages.ts` | test visti fallire (applicazione, rotte con Postgres, client, vista); a schermo sulla scena: chiesti a worker fermo → «In coda» e «Togli»; worker riavviato → «Da rivedere» senza ricaricare; `[errore]` → «Non riuscito», «Riprova» (2 giri), «Togli» con «Sì, togli» |
| R29, seguito | **fatto** | «Togli» dice chi toglie e la versione letta (409 se è cambiata), lascia nella cronologia una riga `removed`, e non è offerto né accettato su una modifica in scrittura, che ha ancora la sua bozza. Due rilievi della revisione di sicurezza automatica sul commit di R29 | `shared-deliverables.ts` (`remove`), `shared-records.ts`, `packages/domain/src/shared-state.ts` (`removed`), `app.ts`, `http-api.ts`, `DeliverablesView.tsx` | test visti fallire prima (applicazione, rotte con Postgres, client, vista); non rivisto a schermo dopo questa correzione |
| R47 | **fatto** | Chi preme «Leggi da Jira» mentre un'altra persona sta leggendo vede «Una lettura da Jira è già in corso: aspetto che finisca e aggiorno la pagina.»; finita quella, le cifre compaiono senza ricaricare. Il server dice chi sta leggendo (`GET …/dashboard/readings`) | `apps/server/src/turns.ts` (nuovo), `apps/server/src/readings.ts`, `app.ts`, `packages/ui/src/DashboardView.tsx`, `http-api.ts`, `messages.ts` | test visti fallire (`turns.test.ts`, `feed-settings.test.ts`, `dashboard.test.tsx`); a schermo: Jira rallentato, Dario legge, Paola preme il comando → attesa, poi cruscotto pieno da solo |
| R48 | **fatto** | Il messaggio d'attesa nomina chi sta leggendo («Dario Delegato sta già leggendo da Jira: …»). Dove non c'è ancora una lettura, chi ha già dato la sua credenziale non è più invitato a darla: «…premi «Leggi da Jira» per farla adesso.» | `packages/ui/src/DashboardView.tsx`, `messages.ts` (`otherReading`, `waitingForReading`) | test visti fallire; a schermo il nome di chi legge; il testo senza invito solo nei test (sulla scena la lettura c'era già) |
| R49 | **fatto** | «Ore» si apre sul mese in corso (scelta di Giovanni); il mese chiuso è un passo indietro. Vale anche sul computer: la vista è la stessa | `packages/ui/src/HoursView.tsx` (`currentMonth`) | test visto fallire; a schermo: «dicembre 2026» all'apertura |
| R50 | **fatto** | La colonna «Persona» ha la sua larghezza (200 px): su una pagina stretta la tabella scorre di lato e i nomi restano su una riga | `packages/ui/src/HoursView.tsx` (`PERSON_WIDTH`) | test visto fallire; a schermo a 800 px: «Marco Neri», «Anna Riva», intestazione intera |
| R52 | **verificato e corretto** | Il difetto c'è, ma è nel testo, non nel dato: sul server i mesi elencati sono quelli che il lettore remoto non ha ancora pubblicato interi, e il mese in corso lo è sempre (`apps/server/src/remote-reading.ts:101`). Dopo la pubblicazione di dicembre resta solo «2026-12»; il «2026-10» della prova era un mese mai pubblicato. Il testo ora dice «Timesheet non completi sul server: … Li pubblica il lettore remoto del sistema aziendale, il mese in corso solo a mese chiuso.» | `packages/ui/src/messages.ts` (`serverForecast`, `serverGap` in `sayServerWords`) | test visto fallire; a schermo in «Commessa › Sintesi». Resta «…il cui timesheet non è ancora in NetSuite» nella riga delle ore stimate: è vero anche sul server, lasciato |
| R53 | **fatto** | Non segnabili «per il cliente» le note che Octo scrive per sé (`_lettura.md`, `_meta.md`) e i file pubblicati dal sistema aziendale: tolti dall'elenco di «Evidenze», rifiutati dal server (`neverForClient`, `packages/domain/src/ingestion.ts`). Il registro ora dice la fonte di ogni file. Le letture del tracker restano segnabili. Visto a schermo: 9 file, nessuno di NetSuite; `PUT …/evidence/class` su un file di NetSuite → 404. Decisioni 80–81. |
| R54 | **fatto** | Sul web la pagina di ritorno dice «Collegamento riuscito.» senza «chiudi questa scheda», e «Torna a Octo» porta a «Impostazioni» del progetto da cui si era partiti (`apps/server/src/return-page.ts`). Dove il server non serve il web (app sul computer) il testo resta quello di prima. Visto a schermo collegando il Brainy finto. Decisione 82. |
| R55 | **verificato e corretto** | Il difetto c'è: il Brainy finto rifiuta un gruppo che non conosce e il rifiuto arrivava come «La lettura non è riuscita…», in cima alla sezione. Ora ha un codice suo (`space_refused`) e un testo che dice di controllare il gruppo, mostrato nel modulo sopra «Crea lo spazio e salva»; ciò che era scritto resta. Visto a schermo sulla scena. **Non verificato:** che cosa risponde il Brainy vero (escluso da questa sessione). Decisioni 83–84. |
| R56 | **fatto** | Dopo «Leggi ora» una riga dice che cosa ha portato la lettura («Letto ora. Riunioni: 2 nuove o cambiate, 1 invariata · Documenti: …»); la collection di Galley è nominata («Legge i documenti della collection «Aurora» di Galley.»). Visto a schermo con il Galley finto (2 documenti); il conteggio delle riunioni solo nei test. Decisioni 85–86. |
| R57 | **fatto** | Salvare senza coppie dice «Non c'è nessuna coppia da salvare», una coppia a metà dice quale riga completare; nessuno dei due chiama il server. «Claude propone le coppie, tu le approvi» si legge solo dove il comando c'è (non sul web). Visto a schermo. Il test è stato scritto prima ma non visto fallire. Decisione 87. |
| R58 | **fatto** | Il tema scelto sul web resta nel browser e si ritrova al ricaricamento (`packages/ui/src/http-api.ts`, `preferences`/`savePreferences`). Visto a schermo: tema chiaro scelto, pagina ricaricata, ancora chiaro. Vale per quel browser, non segue la persona altrove (lo farà l'incremento 3). Decisione 88. |
| R59 | **fatto** | «Oggi» non dice più «Jira: collegata ma mai letta» quando il cruscotto ha letto il tracker da Jira, e la riga in alto non la conta come «la meno recente … mai letta» (`sourceItems`, `packages/application/src/today.ts`). Visto sulla scena: prima della lettura del tracker il segnale c'è, dopo non c'è. Decisione 89. |
| D9 | **fatto** (demo 128) | Il token resta in `sessionStorage`; una scheda nuova lo chiede alle schede aperte (`BroadcastChannel`, `packages/ui/src/web-sign-in.ts`), «Esci» e sessione finita si propagano a tutte; nulla sul disco. Ogni pagina del server arriva con una Content-Security-Policy (`apps/server/src/content-security.ts`). Demo 128: 14 controlli riusciti con due schede e un secondo profilo. **Non verificato:** con Entra vero (l'origine dell'autorità è nella policy, ma là non è provata); demo 126 e 127 non rilanciate sotto la nuova policy. Decisioni 90–92. |
| D6 | **non fatto: manca un fatto** | Il web non ha (e non avrà) il campo; resta da far scrivere l'unità al lettore remoto. Ma la vista `dwsi.v_project` del sistema aziendale, com'è stata sondata il 09/11/2026 (`packages/connectors/test/support/fake-dwsi.ts:41–62`), non ha una colonna d'unità: codice, nome, project manager, cliente, stato, date, ore, commerciale. Non invento una colonna. Serve sapere da dove viene l'unità di un progetto (domanda aperta a fine sessione). Fino ad allora l'unità si scrive come oggi, con `PUT …/unit` dall'API (nessuna interfaccia). |
| D10 | **fatto** (demo 129) | Una citazione riscontrata su un testo del progetto porta il suo file (`openablePath`, `packages/domain/src/answer.ts`) e il pannello offre «Apri la fonte» con l'invito a leggere il contesto; il testo tenuto senza file si legge da Postgres (`ProjectTexts.ofFile`); rotta `GET projects/:id/sources/original` e «Scarica l'originale» nel lettore. Difetto trovato dalla demo e corretto: i verbali si aprivano vuoti. Non verificato: scaricamento di un PDF/Word vero a schermo (solo test), desktop a schermo. Decisioni 93–95 |
| Incr. 2, pezzo a | **fatto** (demo 130) | Misurato: sulla scena (progetto importato) `GET …/today` era vuoto. «Oggi» sul server prende mail e riunioni registrate dai testi di Postgres (`packages/application/src/kept-texts.ts`, `TodayDeps.mails`, `apps/server/src/today.ts`); la mail tiene in `meta` i campi che servono (`storedMailOf`). A schermo: «Rispondi a Marco Neri» e «Apri la mail». Non verificato: inviti e agenda a schermo, chiusura con modello vero, progetto grande. Decisioni 96–98. Restano del 2: lettura in coda con avanzamento, `dashboardCandidates`, stato personale su Postgres |
| Incr. 2, pezzo b | **fatto** (demo 131) | Le letture chieste dal web vanno in coda e le fa il worker (`packages/application/src/requested-readings.ts`, `apps/server/src/requested.ts`, rotte in `app.ts`, `worker.ts`); l'adattatore HTTP aspetta l'esito e la pagina dice «Lettura in coda…» / «in corso…» (`ReadingWaitLine.tsx`). A schermo sulla scena: worker fermo → in coda; worker riacceso → letta. Demo 123 adattata (avvia anche il worker) e rilanciata verde. Non verificato: worker che cade a metà lettura sulla scena, tracker vero, «Leggi ora» di Brainy e Galley dai collegamenti (resta nella richiesta). Decisioni 99–102 |

## 9. Parità con il desktop e prove vere (11/12/2026, sesta sessione)

Scelte di Giovanni (fase 0): vedi `output/decisioni.md`, intestazione della sesta sessione. Un commit per voce, non pushati. «Visto fallire» dice se il test è stato visto rosso prima della correzione.

| Voce | Stato | Che cosa è cambiato | Dove | Verifica |
|---|---|---|---|---|
| Incr. 2, «Leggi ora» di Brainy e Galley dai collegamenti | **fatto** | `POST …/linked/read` risponde 202 e mette in coda una lettura `linked` che il worker fa; la pagina aspetta l'esito e rilegge i collegamenti. Decisione 103 | `packages/application/src/requested-readings.ts`, `apps/server/src/requested.ts`, `app.ts`, `packages/ui/src/http-api.ts` | test visti fallire (`apps/server/test/linked.test.ts`: 200 invece di 202; `packages/ui/test/http-readings.test.ts`); a schermo sulla scena: worker fermo → «Lettura in coda, chiesta da Paola Verdi…» e «Leggo…»; worker riacceso → «Letto ora. Documenti: 2 nuovi o cambiati, 0 invariati.» |
| Incr. 2, `dashboardCandidates` | **chiusa: senza equivalente** | Verificato: sul web il ramo del server non mostra mai l'elenco degli export, e `exportPath` è del server. La pagina non chiede più l'elenco su un progetto condiviso; la risposta vuota del server è detta vera nel codice. Decisione 105 | `packages/ui/src/DashboardView.tsx`, `http-api.ts` | test visto fallire (`dashboard.test.tsx`: chiamato 1 volta) |
| Incr. 2, «Oggi» con migliaia di mail | **fatto: era un difetto** | Misurato: le mail erano tagliate a 50 (le più recenti), non lente. Ora `keptMails` chiede al database tutto il periodo dei mesi (`ProjectTexts.within`). Con 10.000 mail, 5.000 nel periodo: 12–15 ms su Postgres locale. Decisione 106 | `packages/application/src/ports.ts`, `kept-texts.ts`, `packages/persistence/src/project-texts.ts` | test visto fallire (`apps/server/test/texts.test.ts`: 50 invece di 301); misura con un test temporaneo, tolto |
| Incr. 2, stato personale e stato delle letture su Postgres | **fatto** | Porta `KeptDocuments` (`packages/application/src/ports.ts`), adattatore `createPgKeptDocuments` e tabella `kept_document` (migrazione `0013`), archivi `createKeptTodayStore`, `createKeptSourceStates`, `createKeptPersonalSources` (`packages/infrastructure/src/kept/kept-stores.ts`); il server li usa per «Oggi» di ogni persona (`apps/server/src/today.ts`, `asking.ts`) e per lo stato delle sue letture (`readings.ts`). Decisioni 107–108 | vedi a sinistra | test visti fallire: adattatore Postgres (funzione mancante), archivi (funzioni mancanti), server («Oggi» senza riga in Postgres; lettura senza stato in Postgres); 200 test del server verdi. Non rivisto a schermo: nessuna interfaccia cambiata |
| Demo 123, 126, 127, 131 rilanciate dopo la fase 1 | **fatto** | Le letture ora tengono lo stato in Postgres: rilanciate le demo che le usano, tutte «Tutto come atteso.» (126 e 127 anche sotto la Content-Security-Policy, che era fra i «non verificato») | `demo/…/run.sh` | quattro demo verdi |
| D6 — unità di un progetto | **fatto** | Solo l'amministratore del server la scrive (`PUT …/unit`) e la legge per tutti i progetti (`GET /api/units`); parte «Unità dei progetti» sotto «Modello del server» (`packages/ui/src/ServerUnitsView.tsx`), anche nella pagina dell'amministratore senza progetti. Decisioni 109–110 | `packages/application/src/server-admins.ts`, `apps/server/src/app.ts`, `main.ts`, `deploy/prove/scena.ts`, `packages/ui/src/…` | test visti fallire (server: 404 invece di 403 e titolare ancora ammesso; vista: modulo mancante); a schermo sulla scena come Ada: elenco con Aurora, «Delivery Nord» salvata («Salvata»); la prima forma (campo nelle impostazioni del progetto) scartata dopo averla vista: Ada non ci arriva |
| D6, seguito: registro degli accessi | **fatto** | Rilievo della revisione di sicurezza automatica: le rotte dell'unità non passavano più dalla policy e nulla restava scritto. Ora ogni scrittura e ogni elenco, concessi o rifiutati, sono nel registro. Decisione 111 | `apps/server/src/app.ts` (`administering`) | test visto fallire (`company.test.ts`: nessuna riga nel registro) |
| Incr. 3, creare e importare un progetto dal web | **fatto** | `POST /api/projects` (già c'era) e `POST /api/projects/:id/import` con un `.zip` (`unpackArchive`, difesa dallo zip-slip, limite 1 GiB); finestra «Nuovo progetto» (nome, codici, archivio facoltativo) per chiunque sia entrato, dal selettore e dall'avviso «Nessun progetto». Decisioni 112–113 | `packages/infrastructure/src/fs/archive.ts`, `apps/server/src/import-folder.ts`, `app.ts`, `main.ts`, `packages/ui/src/ProjectDialogs.tsx`, `App.tsx`, `http-api.ts` | test visti fallire (archivio, rotta d'import, finestra e adattatore); a schermo sulla scena come Nino: creato «Progetto Nino», aperto sulle impostazioni da titolare. Non visto a schermo: il caricamento di un archivio (il riquadro del browser non sceglie file); provato dai test del server e dell'adattatore |
| Incr. 3, archiviare e ripristinare un progetto dal web | **fatto** | Azione `project.archive` (solo titolare), colonna `archived_at` (migrazione `0014`), `POST …/archive` e `…/restore`; il server non legge più i progetti archiviati (`all()`). Finestra «I tuoi progetti sul server» dal selettore: «Archivia» dopo conferma, «Ripristina». Decisione 114 | `packages/domain/src/access/access.ts`, `packages/persistence/src/access.ts`, `migrations.ts`, `apps/server/src/app.ts`, `packages/ui/src/ProjectDialogs.tsx`, `App.tsx`, `http-api.ts` | test visti fallire (dominio, adattatore, server, finestra e adattatore della pagina); a schermo come Paola: Aurora archiviata e ripristinata. Difetto trovato a schermo e corretto con un test visto fallire: dopo il ripristino la pagina restava su «Nessun progetto» |
| Import dal web, seguito: sicurezza | **fatto** | Rilievi della revisione automatica: il corpo veniva letto prima dell'accesso (fino a 1 GiB per chiunque) e lo zip si scompattava in memoria fidandosi delle dimensioni dichiarate. Ora l'accesso si chiede in `onRequest`, il limite da 1 GiB vale solo per l'import, lo scompattamento va a flusso con tetti ai byte veri e ai file. Decisione 115 | `apps/server/src/app.ts`, `packages/infrastructure/src/fs/archive.ts` | test visti fallire (401 atteso, 400 ricevuto; zip con dimensioni false accettato; troppi file accettati); 557 test di server e infrastruttura verdi |
| Import dal web, seguito: codici obbligatori | **fatto** | Difetto trovato a schermo: la finestra lasciava creare un progetto senza codici, il server lo rifiutava (`shared_project_invalid`, regola di `company.createProject`, non dello schema della rotta). La finestra torna a chiedere almeno un codice; decisione 112 corretta | `packages/ui/src/ProjectDialogs.tsx`, `messages.ts` | test visto fallire (pulsante attivo senza codici); a schermo: pulsante spento senza codice, «Borea di prova» creato con un codice finto |
| Incr. 3, «Tutti i progetti» | **fatto** | `GET /api/today/overview` (progetti con `project.work`, non archiviati), righe da `overviewOf`/`failedOverviewOf` estratte da `createToday`; la pagina la offre sul web con più di un progetto. Decisione 116 | `packages/application/src/today.ts`, `apps/server/src/app.ts`, `packages/ui/src/http-api.ts`, `App.tsx` | test visti fallire (rotta 404; adattatore `not_served`; voce assente dal selettore); a schermo come Paola: Aurora con una cosa da fare, «Borea di prova» con niente da segnalare |
| Import dal web, seguito: scompattamento a fette | **fatto** | Rilievo della revisione automatica: l'archivio passato intero al decompressore faceva decomprimere ogni voce in un pezzo solo, prima del conto. Ora a fette di 16 KiB. Decisione 117 | `packages/infrastructure/src/fs/archive.ts` | test visto fallire (`archive-slices.test.ts`: una fetta di 240 KB) |
| Incr. 3, preferenze sul server | **fatto** | Tabella `person_preference` (migrazione `0015`), `GET/PUT /api/preferences`, la pagina le chiede al server e ne tiene copia nel browser. Decisione 118 | `packages/persistence/src/person-preferences.ts`, `migrations.ts`, `apps/server/src/app.ts`, `main.ts`, `packages/ui/src/http-api.ts` | test visti fallire (adattatore mancante; rotta 404; un altro browser non trovava il tema); a schermo come Paola: tema scuro scelto, copia del browser cancellata, alla riapertura il tema scuro torna dal server |
| Incr. 3, stato del modello | **fatto** | `GET /api/agent` (`apps/server/src/agent-status.ts`), variabile `OCTO_CALCULATIONS` (in `deploy/compose.sandbox.yml` per il server), la pagina lo chiede anche sul web: avviso del server, «Modello del server: …», «Calcola» quando il server calcola. Decisione 119 | `apps/server/src/agent-status.ts`, `config.ts`, `app.ts`, `main.ts`, `deploy/compose.sandbox.yml`, `packages/ui/src/App.tsx`, `http-api.ts`, `messages.ts` | test visti fallire (configurazione, stato, rotta 404, adattatore, app); a schermo come Paola sulla scena senza modello scelto: avviso «Il modello del server non è ancora impostato». Non visto a schermo: «Calcola» sul web (la scena non ha la sandbox) |
| Incr. 3, modello per progetto | **fatto** | Livello per compito scelto dal progetto (`ProjectTiers`, `cleanProjectTiers`), `GET/PUT …/projects/:id/model`, il motore lo applica alle corse del progetto (risposte, deliverable, rilettura); sezione «Modello di questo progetto» nella parte «Regole». Decisione 120 | `packages/domain/src/engine.ts`, `packages/infrastructure/src/openai/desk-run.ts`, `agent-runner.ts`, `apps/server/src/openai-engine.ts`, `server-kept.ts`, `app.ts`, `main.ts`, `packages/ui/src/ProjectTiersView.tsx`, `ServerSettings.tsx`, `http-api.ts` | test visti fallire (dominio; motore: modello forte invece di standard; rotta 404; vista mancante); a schermo come Paola: scrittura su «Forte», salvata e ritrovata dopo il ricaricamento. Non verificato con un modello vero |
| Incr. 3, proposeGlossary | **fatto** | `POST …/glossary/proposals` in coda (`glossary.propose`), il worker propone con il motore del server e lascia le coppie proposte; la pagina aspetta e rilegge il glossario. Decisione 121 | `apps/server/src/advice.ts`, `asking.ts`, `app.ts`, `worker.ts`, `openai-engine.ts`, `packages/ui/src/http-api.ts` | test visti fallire (rotta 404; `proposeGlossary` non offerto); a schermo come Paola: 202, corsa del worker in 3 s senza errore, glossario riletto. Il fornitore finto non propone coppie (risponde con il minimo dello schema): che una coppia compaia lo provano i test, non lo schermo |
| Difetto: «Modello di questo progetto» letto tre volte | **corretto** | `ServerSettings` passava un oggetto `api` nuovo a ogni disegno: la vista rileggeva il livello e una scelta fatta nel frattempo tornava «Come il server». Ora l'effetto dipende dalla funzione di lettura | `packages/ui/src/ProjectTiersView.tsx` | trovato dalla demo 133; test visto fallire (2 letture invece di 1); sulla scena una sola lettura per apertura (prima tre) |
| Demo rilanciate dopo il modello per progetto | **verdi** | 123, 126, 127, 131 e 133. La 123 contava come errore l'avviso «Il modello del server non è ancora impostato» (giusto: in quella demo nessuno sceglie il modello); ora lo esclude e il copione lo dice | `demo/123-fonti-dal-web/demo.ts`, `COPIONE.md` | rilanciate tutte con l'esito «Tutto come atteso» |
| Incr. 4, codici di commessa e ultima pubblicazione | **fatto** | `GET …/company` (codici e data dell'ultima pubblicazione di timesheet, ordini, economia), `PUT …/codes` (`project.configure`, codice di un altro progetto rifiutato); vista «Codici di commessa» in «Fonti e deleghe». Decisione 123 | `packages/application/src/company.ts`, `ports.ts`, `packages/persistence/src/company.ts`, `apps/server/src/app.ts`, `packages/ui/src/ProjectCodesView.tsx`, `ServerSettings.tsx`, `http-api.ts` | test visti fallire (server: 404 e campi mancanti; pagina: vista mancante); a schermo come Paola: «PRJ000101, prj000999» salvati come «PRJ000101, PRJ000999»; prima «non ha ancora pubblicato nulla», dopo `publish` della scena le tre date |
| Incr. 4, hoursCandidates e readTimesheets | **chiuse senza codice** | Sul server le ore sono pubblicate dal lettore remoto, non file; «leggi ora» chiederebbe di cambiare il lettore remoto installato dall'IT. Decisioni 124–125 | — | a schermo: «Ore» sul web dice che li legge il server e non offre file né «Leggi i timesheet» |
| Incr. 4, tariffe a schermo | **verificato** | Sulla scena, dopo una pubblicazione: «Impostazioni del previsionale» › «Tariffe e costi che NetSuite non dice»; una tariffa (persona finta, 450 al giorno) salvata (PUT 200) e riletta dal server | — | non verificato: il previsionale ricalcolato con la tariffa (la scena non ha il mese pubblicato in corso) |
| Difetto di sicurezza: codici cambiati dal delegato | **corretto** | Nuova azione `project.codes`, solo del titolare; la pagina offre «Salva i codici» solo al titolare. Decisione 126 | `packages/domain/src/access/access.ts`, `apps/server/src/app.ts`, `packages/ui/src/ServerSettings.tsx` | test visti fallire (server: il delegato otteneva 200; dominio; pagina: il delegato vedeva il pulsante) |
| Incr. 5, posta caricata dal web e regole della posta | **fatto** | `parseEml`; `GET/PUT …/mail/rules`, `POST …/mail` (`message/rfc822`, `project.work`): la mail voluta dalle regole è scritta come sul desktop e importata con i testi; sezione «Posta» in «Fonti e deleghe». Decisione 127 | `packages/infrastructure/src/mail/emlx.ts`, `packages/domain/src/mail/project-rules.ts`, `packages/application/src/mail-upload.ts`, `apps/server/src/import-folder.ts`, `app.ts`, `main.ts`, `packages/ui/src/MailUploadView.tsx`, `ServerSettings.tsx`, `http-api.ts` | test visti fallire (lettore, caso d'uso, server, pagina); a schermo la sezione e il suo riquadro (corretto: mancava il margine). Il caricamento di un file a schermo: nella demo 135 |
| Incr. 5, documenti e riunioni dal web (server) | **fatto** | `POST …/documents?name=` (testo estratto nel worker), `POST …/meetings`; da una pagina si aggiunge soltanto (`upload_exists`). Decisioni 128–129 | `packages/application/src/uploads.ts`, `apps/server/src/import-folder.ts`, `app.ts`, `main.ts`, `packages/infrastructure/src/extract/worker-extractor.ts` | test visti fallire (caso d'uso; rotte 404; sovrascrittura: 200 invece di 409 per mail, documento e riunione) |
| Incr. 5, documenti e riunioni dal web (pagina) | **fatto** | Sezione «Documenti e riunioni caricati» in «Fonti e deleghe»: documenti uno o più alla volta con l'esito di ciascuno; una riunione con titolo, giorno, trascrizione o resoconto da un file di testo | `packages/ui/src/TextsUploadView.tsx`, `ServerSettings.tsx`, `http-api.ts`, `api.ts`, `messages.ts` | test visti fallire (vista mancante); a schermo la sezione; il caricamento di file nella demo 135 |
| Suite completa a chiusura delle fasi 1–5 | **verde** | `pnpm test:coverage`: 221 file, 2.327 test; righe 96,93%, rami 89,1%, istruzioni 95,46%, funzioni 94,83% (prima della sessione: 2.257 test, 96,99% righe, 89,39% rami) | — | eseguita l'11/12/2026 con il sì dell'utente |
| Fase 6, ritorno da un accesso rifiutato | **corretto** | Con Entra vero la registrazione «Octo» non espone `api://<client>/octo.access` (AADSTS500011): la pagina tornava su «Entra in Octo» senza dire niente. Ora dice perché. Decisione 135 | `packages/ui/src/web-sign-in.ts`, `http-api.ts`, `api.ts`, `App.tsx`, `messages.ts`, `packages/domain/src/errors.ts` | test visti fallire (ritorno, server, pagina); a schermo con un ritorno simulato sul server di prova. L'accesso vero resta da provare dopo la correzione della registrazione |
| Fase 6, codice dell'accesso rifiutato | **corretto** | Dopo la correzione precedente il codice `AADSTS…` non si vedeva più da nessuna parte (in incognito neanche nella cronologia): ora è scritto sotto il messaggio. Decisione 135 rivista | `packages/ui/src/web-sign-in.ts`, `SignIn.tsx`, `App.tsx`, `http-api.ts`, `api.ts`, `messages.ts` | test visti fallire (ritorno, server, pagina); a schermo con un ritorno simulato |
| Fase 6, motivo di un token rifiutato | **corretto** | Con Entra vero, dopo l'accesso, `/api/session` dava 401 senza un motivo nel log. Ora il log dice quale controllo non passa, senza il token. Decisione 136 | `packages/infrastructure/src/entra/token.ts`, `apps/server/src/app.ts` | test visti fallire (verificatore, log del server) |
| Fase 6, Entra vero sulla web app | **verificato** | Dopo tre correzioni della registrazione «Octo» (API esposta, piattaforma SPA, claim `acct`) l'accesso vero riesce: ritorno alla pagina da cui si è entrati (R54, da `/progetti/prova/chiedi`), seconda scheda già dentro (D9), «Esci» che chiude tutte e due (D9), sotto la Content-Security-Policy | — | provato dall'utente nel suo browser in incognito l'11/12/2026 |
| Fase 6, motivo di un accesso del desktop rifiutato | **corretto** | Il cambio del codice rifiutato diceva solo «status 400»: ora tiene il codice AADSTS, e il desktop lo scrive nel log. Decisione 137 | `packages/infrastructure/src/entra/authority.ts`, `apps/desktop/src/main/main.ts` | test visto fallire (risposta che rifiuta); la riga del log del desktop non ha un test |
| Fase 6, desktop dopo D10: originale da «Apri la fonte» | **corretto** | Sul desktop «Apri con il sistema» di un PDF citato apriva il testo estratto in un editor. Ora apre l'originale: rivisto a schermo, il PDF in Anteprima e il Word in Microsoft Word, da una risposta vera di «Chiedi». Decisione 138 | `apps/desktop/src/main/source-file.ts`, `ipc.ts` | test visto fallire; a schermo sul desktop di questo branch, con una copia di DEEM e uno stato a parte |
| Fase 6, servizi veri (riepilogo) | **fatto** | Modello vero (Chiedi, deliverable, chiusura della giornata, domanda fermata), originale vero sul web (D10), tracker vero in coda con worker fermo e riacceso (183,8 s), Brainy vero (R55), Entra vero (D9, R54), desktop dopo D9 e D10, demo 126 e 127 sotto la Content-Security-Policy. Spesa: 2,50 USD contati sul web più una domanda dal desktop stimata in 0,50 | `output/prova-servizi-veri-2026-12-11.md` | dettaglio, difetti e non verificato nel resoconto |
| Suite completa dopo la fase 6 | **verde** | `pnpm test:coverage`: 224 file, 2.341 test; righe 96,94%, rami 89,13%, istruzioni 95,46%, funzioni 94,83% | — | eseguita l'11/12/2026 con il sì dell'utente, su `29566f1` |
