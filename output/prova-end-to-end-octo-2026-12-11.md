# Prova end-to-end di Octo server dal web — 11 dicembre 2026

Revisione provata: `a8e2d26` (ramo `feat/fonti-e-funzioni-vere`), immagine `v0.10.0-249-ga8e2d26-dirty`.
Schermate: cartella `prova-end-to-end-octo-2026-12-11/` accanto a questo file (i numeri fra parentesi rimandano ai file `NN-….jpg`).

## Giudizio

**Una persona può completare il lavoro senza assistenza? Non ancora.**

Il percorso normale funziona quasi tutto: entrare, fare una domanda e leggere la risposta con le fonti, preparare un deliverable interno o per il cliente, collegare Jira, leggere il cruscotto, gestire i punti aperti in due, delegare, copiare e ripristinare. I testi a video sono in genere chiari e gli errori di compilazione sono detti bene.

Ci si ferma in quattro punti, e in ognuno la persona non ha modo di uscirne da sola:

1. **Il deliverable approvato non si scarica**: il file esiste sul server, il web non ha il pulsante (R23).
2. **Una domanda o un deliverable in corso non sopravvivono a ciò che una persona fa di solito**: ricaricare la pagina fa sparire la domanda (R18); un riavvio del worker lascia i deliverable «In scrittura» per sempre, senza un comando per riprovare o toglierli (R29).
3. **«Ferma» non ferma** (R19).
4. **Quando il server aspetta, non lo dice**: domanda in coda, worker fermo, seconda richiesta rifiutata: a schermo è sempre «Sto cercando…» o nulla (R17, R25, R27, R46).

Il resto sono confusioni e rifiniture, elencate sotto.

## Come è stata fatta la prova

- Istanza isolata: copia del repository in scratchpad, progetto Compose `octo-prova-umana`, porte 18190 (web) e 18191 (accesso finto) su 127.0.0.1, volumi nuovi, file di ambiente proprio. Avviata con `deploy/octo.sh install` seguendo `docs/installazione-server.md` e `compose.sim.yml`.
- Nessun modello vero, nessuna credenziale vera, nessun sistema esterno. Dati solo sintetici: cartella «Aurora» creata per la prova (9 testi, 2 originali, regole) e importata con `octo.sh import`.
- Cinque persone sintetiche: amministratore del modello, titolare (Paola Verdi), delegato (Dario Delegato), responsabile di unità (Bruna Unità), persona senza ruolo (Nino Nessuno).
- Tutto ciò che segue è stato fatto dal browser integrato, con mouse e tastiera, salvo dove è scritto «preparazione» o «conferma».

**Estensioni fatte solo nella copia di prova** (sono rilievi: la simulazione com'è non basta a provare il web):

| Che cosa | Perché | Rilievo |
|---|---|---|
| `deploy/sim/provider.ts`: risponde davvero (cerca nei testi, cita, `[lenta]` = 60 s, `[errore]` = 500) | Il fornitore finto non rispondeva a nessuna domanda | R02 |
| Accesso finto con cinque persone | Ne offriva una sola | R03 |
| Jira finto dei test dentro la rete di server e worker (`compose.prova.yml`) | `OCTO_DEV_JIRA_URL` deve essere locale al container | — |

**Preparazione o conferma fuori dal web** (dichiarate): unità «Digital» del progetto scritta nel database (il web non ha il campo, R34); stato delle code letto da `pgboss.job`; file Word scaricato dall'API (il web non ha il pulsante, R23); log del worker.

## Esito per flusso

| # | Flusso | Esito | Che cosa ho fatto | Che cosa ho visto |
|---|---|---|---|---|
| 1 | Accesso | Riuscito con riserve | Entrata e uscita di tutte e cinque le persone; sessione scaduta; indirizzo incollato in scheda nuova | Entrata e ritorno «dove eri» funzionano (01, 03, 42). Scheda nuova: si rientra ogni volta (R26). Dopo «Esci» restano titolo e indirizzo della persona di prima (R12) |
| 2 | Primo avvio | Riuscito con riserve | Amministratore sceglie il modello; domanda senza modello scelto | L'amministratore senza progetti non raggiunge la pagina del modello (R05, 02). Senza modello il messaggio parla di «indirizzo o chiave del fornitore» (R11, 06). Campo numerico «0128000» (R14, 09–10) |
| 3 | Progetti e navigazione | Riuscito con riserve | Elenco, cambio progetto, avanti/indietro, titoli, «Salta al contenuto», sezione inesistente, progetto altrui | Cambio, cronologia, titoli e «Salta al contenuto» funzionano. Menu dei progetti impaginato male (R44, 38). Sezione inesistente o progetto non proprio: si finisce altrove senza una parola (R08, R43) |
| 4 | Oggi | Riuscito con riserve | Punto aperto creato, modificato, chiuso; conflitto fra due persone; «Leggi ora» con doppio clic | Conflitto gestito molto bene, con le due versioni e lo storico (36). «Prossima lettura fra 30234 minuti» (R06). «2 fonti lette» con il solo Jira (R40). Pagina quasi vuota sul progetto importato (R07, noto) |
| 5 | Evidenze | Riuscito con riserve | Ricerca, segna e togli «per il cliente», ricarica | Funziona e resta. La fonte non si apre, etichette dei tipi incoerenti, nessun riscontro di salvataggio (R21, 15). Il delegato non ha la scheda (R35) |
| 6 | Chiedi | **Fallito in parte** | Domanda con risposta e fonti; seconda domanda in corsa; ricarica a metà; «Ferma»; bozza | Risposta, richiami e bozza funzionano (11). Ricaricando la domanda sparisce (R18, 13). «Ferma» non fa nulla (R19, 14). Seconda domanda ignorata in silenzio (R17, 12). La fonte citata non si apre (R16) |
| 7 | Deliverable | **Fallito in parte** | Interno e per il cliente; modulo incompleto; avviso senza evidenze; doppio clic; approvazione; file | Modulo, avviso, avanzamento e approvazione funzionano; nel file per il cliente solo le fonti segnate, nessun testo interno (conferma dal file Word: 16–18). **Il file approvato non si apre né si scarica dal web** (R23, 19). Secondo modulo bloccato in silenzio (R25, 20) |
| 8 | Coda e interruzioni | **Fallito in parte** | Più corse insieme, riavvio di server e worker a metà, worker fermo | La domanda in coda riparte da sola dopo il riavvio. I deliverable in corsa restano «In scrittura» per sempre (R29, 23, 30). In «Chiedi» la domanda sparisce con «il server non si raggiunge» e logo rotto (R28, 22). Coda e worker fermo non si vedono (R27, R46, 21, 43). Annullare: non eseguibile (R19) |
| 9 | Fonti | Riuscito con riserve | Jira dal web: campi vuoti, credenziale sbagliata, giusta, lettura; seconda persona con la propria credenziale; cambio di ciò che legge con chiave inesistente; Azure DevOps e Confluence solo compilazione | Jira completo (26, 27); due persone sulla stessa fonte («con la credenziale di Paola Verdi, Dario Delegato»). Errore mostrato lontano dal pulsante (R37, 33). Parole del desktop (R30, R36). Azure DevOps e Confluence validano campo per campo (34) |
| 10 | Cruscotto e Ore | Riuscito con riserve | «Leggi da Jira» con doppio clic, Bug, Sprint, Andamento, sollecito; Commessa e Ore senza letture | Dati giusti e sollecito scritto (28). Etichetta tagliata mentre lavora (R31, 29). Pagine senza letture dette bene. Lettura già in corso di un'altra persona e lettura delle ore: **non provate** |
| 11 | Impostazioni | Riuscito con riserve | Persone (validazione, salvataggio, ricarica), regole, delega data e tolta, Ticket, Server | Tutto si salva e resta (35). Delega a qualunque indirizzo senza avviso (R32, 31). Unità: nessun campo (R34). Brainy e Galley «non configurato», con «Aggiorna» e «Leggi ora» comunque mostrati (R15). Glossario: non provato |
| 12 | Permessi | Riuscito con riserve | Delegato, responsabile di unità, senza ruolo, amministratore | Ognuno vede solo ciò che può (32, 37, 39). Il delegato non vede il modulo delle deleghe. Nessun messaggio «non puoi» quando si incolla un indirizzo non proprio (R43). 403 in rete a ogni caricamento del responsabile di unità (R41) |
| 13 | Tenuta | Riuscito | `octo.sh backup`, volumi tolti, `install`, `restore --yes`, stesso progetto riaperto, stessa domanda rifatta, stesso file riscaricato dall'API, `check`, log | Tutto torna: chat, deliverable, fonti, risposta (44). `check` passa e non trova segreti nei log. I log del worker non dicono se una corsa è fallita (R11) |

Larghezza telefono (375 px) su Oggi, Chiedi, Deliverable, Cruscotto, Impostazioni: utilizzabili, nessuno scorrimento orizzontale della pagina (40, 41). Sparisce «Sei <nome>»; una nota di «Oggi» è troncata a «Il model…».

## Difetti

### Gravi — la persona si ferma

**R23 · Il deliverable approvato non si può aprire né scaricare**
1. Preparare un deliverable, approvarlo. 2. Cercare il file.
Atteso: un comando «Scarica il Word». Osservato: stato «Approvato», testo «…spariscono dal file approvato», nessun comando (19). Il server ha la rotta e il file è giusto (scaricato dall'API: `Dicembre 2026.docx`).
Dove: `packages/ui/src/DeliverablesView.tsx:797-808` (pannello dei file solo se `deliverable.files.length > 0`); `apps/server/src/app.ts:1327` (rotta `/word` mai chiamata dal web).

**R18 · Ricaricando la pagina la domanda in corso sparisce**
1. Fare una domanda lunga. 2. Ricaricare mentre lavora.
Atteso: la domanda con «sto cercando…». Osservato: chat senza domanda né indicatore; ricompare a corsa finita e dopo un altro ricaricamento (13).
Dove: `packages/ui/src/AskView.tsx` (stato della corsa solo in memoria), elenco delle domande del server.

**R19 · «Ferma» non ferma**
1. Fare una domanda lunga. 2. Premere il quadrato «Ferma».
Atteso: la corsa si ferma, o il comando non c'è. Osservato: nessuna richiesta di rete, l'indicatore continua per 120 s (14).
Dove: `packages/ui/src/AskView.tsx:465` (`api.cancelAsk` chiamato anche se il server non lo serve; `packages/ui/src/api.ts:100` `servedFor`).

**R29 · Dopo un riavvio i deliverable in corso restano «In scrittura» per sempre**
1. Avviare due deliverable. 2. Riavviare server e worker. 3. Aspettare.
Atteso: «non riuscito, riprova» oppure ripresa. Osservato: dopo 15 minuti ancora «In scrittura»; aperti mostrano solo «Rilettura», nessun comando (23, 30). In coda i lavori sono `failed`.
Dove: `apps/server/src/worker.ts:60-80` (all'avvio recupera domande e consigli, non i deliverable).

**R28 · Riavvio a metà di una domanda: la domanda sparisce**
Osservato: «Il server di Octo non si raggiunge: controlla la rete e riprova», logo rotto, domanda sparita (22); la domanda in coda riparte da sola. Stessa radice di R18: lo stato della corsa non è riletto dal server.

### Medi — la persona si confonde o deve chiedere

| Id | Difetto | Atteso | Dove (probabile) | Schermata |
|---|---|---|---|---|
| R11 | Senza modello scelto «Chiedi» risponde «Il server non ha l'indirizzo o la chiave del fornitore» | «Il modello non è stato ancora scelto: lo sceglie chi gestisce il server» | messaggi d'errore di `AskView`, codice d'errore del worker | 06 |
| R05 | L'amministratore del modello senza progetti vede «Nessun progetto» e non può scegliere il modello | Pagina del server raggiungibile senza progetto | `packages/ui/src/App.tsx`, `ServerSettings.tsx` | 02 |
| R17, R25 | Seconda domanda o secondo deliverable mentre uno è in corso: il clic non fa nulla, senza dirlo | Messaggio «aspetta che finisca» o messa in coda | `AskView.tsx`, `DeliverablesView.tsx` | 12, 20 |
| R27, R46 | Domanda in coda o worker fermo: sempre «Sto cercando nella memoria del progetto…» | «In coda» / «in attesa da N minuti» | `AskView.tsx`, eventi della corsa | 21, 43 |
| R35 | Il delegato non ha la scheda «Evidenze», mentre il testo dice «lavora come il titolare, tranne delegare» e il server lo permette | Scheda visibile, oppure testo corretto | `packages/ui/src/ServerSettings.tsx:51` | 32 |
| R34 | L'unità del progetto non si può dire dal web | Campo in Impostazioni | `apps/server/src/app.ts:1438` (rotta senza interfaccia) | — |
| R37, R39 | In «Fonti» l'esito di «Prova e salva» e di «Leggi…» compare in cima alla scheda, fuori vista | Esito accanto al pulsante | `packages/ui/src/ServerSourcesView.tsx` | 33 |
| R32 | La delega accetta qualunque indirizzo, senza avviso né conferma; «Togli la delega» senza conferma | Avviso se l'indirizzo è fuori dall'organizzazione o mai entrato | `ServerSourcesView.tsx`, `delegations` | 31 |
| R12 | Dopo «Esci» restano titolo e indirizzo di chi è uscito; chi entra dopo è portato altrove in silenzio | Titolo e indirizzo neutri dopo l'uscita | `App.tsx` | — |
| R08, R43 | Sezione inesistente o progetto non proprio nell'indirizzo: si finisce altrove senza messaggio | «Questa pagina non c'è» / «Non hai accesso a questo progetto» | instradamento in `App.tsx` | 39 |
| R44 | Menu dei progetti: nome, «·» e «condiviso» su tre righe | Una riga per progetto | `styles.css` del selettore | 38 |
| R06 | «Prossima lettura fra 30234 minuti» | «fra 21 giorni» | testo della prossima lettura in «Oggi» | 05 |
| R16, R21 | La fonte citata o l'evidenza non si aprono, benché il testo inviti a «leggere il contesto» | Apertura del testo, o invito tolto | `AskView.tsx`, evidenze | 11, 15 |

### Minori

- R14 campo «Finestra di contesto»: svuotato mostra «0», poi «0128000» (09, 10).
- R31 Cruscotto: etichetta «l modello scrive il solleci» tagliata (29); «1 di questi sono fermi», «I 0 validati»; «Li trova il codice».
- R13, R20, R31, R32 nomi accessibili: selettore del progetto e molti pulsanti del cruscotto senza nome; tre «Collega» e due «Togli la delega» identici; select senza etichetta; fonti citate con l'id tecnico come nome.
- R24, R30, R36, R16 parole del desktop sul server: «su questo computer non ce n'è una salvata», «uno per file», cartella «_octo/fonti/Jira», «riunione importata da Verbale», «citazioni riscontrate nei file».
- R15 «il motore nuovo» (gergo); «Aggiorna» e «Leggi ora» mostrati con Brainy e Galley non configurati.
- R33 Ticket: «0 ticket seguiti» subito dopo aver letto 5 voci da Jira.
- R40 «2 fonti lette» con una sola fonte collegata (Jira e «Tracker (Jira)» contati due volte).
- R41 responsabile di unità: `GET …/today` → 403 a ogni caricamento (richiesta che il ruolo non può fare).
- R42 scheda del responsabile di unità: testo attaccato al bordo sinistro (37).
- R45 modello del server per chi non lo gestisce: campi disattivati ma d'aspetto uguale a quelli attivi.
- R09 `octo.sh import`: «Scartati 0:» con i due punti e nulla dopo.
- R22 deliverable: etichetta «modello strong»; contesto di una cifra tagliato a metà parola.
- R26 scheda nuova: si rientra ogni volta (sessione per scheda).
- R04 console: «Failed to register a ServiceWorker…» a ogni caricamento (vedi «Non verificato»).

## Punti in cui una persona si confonde

- «Oggi» sul progetto appena importato è quasi vuota e dice «Il modello non ha ancora letto le riunioni» benché le riunioni ci siano (R07).
- Chi gestisce il server non capisce dove si sceglie il modello: la scheda «Server» sta dentro le impostazioni di un progetto (R05).
- «Leggi con le impostazioni salvate», «Leggi ora» (Oggi), «Leggi da Jira» (Cruscotto), «Leggi le ore da Jira» (Ore), «Aggiorna»: cinque comandi di lettura con nomi vicini e nessuna spiegazione della differenza.
- Aprire un secondo modulo di fonte chiude il primo e ne perde i campi, senza dirlo.
- Il punto aperto creato da Paola risulta «tuo» anche a Dario.

## Scostamenti fra la guida e il comportamento

| Guida (`docs/installazione-server.md`) | Comportamento | Rilievo |
|---|---|---|
| §20: l'appendice fissa le porte 18080/18081 | Per cambiarle serve anche `OCTO_SIM_ENTRA_PORT`, che la guida non nomina | R01 |
| §20: la simulazione «prova» l'installazione | Con il fornitore finto com'è nessuna domanda riceve risposta e l'accesso offre una persona sola: il web non è provabile | R02, R03 |
| §13: copia e ripristino | Come scritto, senza scostamenti | — |
| Controlli (`check`) | Come scritto | — |

## Non verificato, e perché

- **Lettura già in corso di un'altra persona** (cruscotto) e **lettura delle ore**: non provate per tempo; il comando «Leggi le ore da Jira» c'è. *(Provate nel secondo giro: vedi in fondo.)*
- **Commessa con cifre e vista del responsabile di unità con dati**: il sistema aziendale (DWSI) non è simulato; viste solo le pagine senza letture.
- **Brainy e Galley**: non configurati nell'istanza; visti solo i testi «non configurato».
- **Confluence e Azure DevOps**: solo compilazione e validazione, come richiesto.
- **Glossario**, **export dei ticket**, **registro dei rischi**, **memoria del progetto**, **«Chiudi la giornata»**: non provati.
- **R04 (service worker)**: `curl` riceve 200 sullo script; l'errore può dipendere dal browser integrato. Va rivisto in Chrome.
- **Annullare una corsa in coda**: non eseguibile, «Ferma» non manda nulla (R19).
- **Tema chiaro** e **lettore di schermo vero**: non provati; i nomi accessibili sono letti dall'albero di accessibilità.
- Il modello è simulato: nulla si può dire sulla qualità delle risposte e dei testi.

## Verifiche aggiunte (11/12/2026, secondo giro)

Sei punti rimasti fuori dal primo giro, provati dal browser su un'istanza locale (server e worker di Octo avviati da uno script temporaneo, non Docker) con i servizi finti già presenti nel repository: accesso, Jira (rallentabile), Brainy, Galley, magazzino aziendale letto dal lettore remoto (`apps/server/src/remote.ts`), fornitore finto. Solo dati sintetici, nessun modello e nessuna credenziale veri. Revisione provata: `202ea61` (con le dodici correzioni). Schermate 50–60.

| Punto | Esito | Che cosa ho visto |
|---|---|---|
| Lettura già in corso da un'altra persona | Riuscito con riserve | Mentre Dario legge da Jira (lettura di 28 s), Paola preme «Leggi da Jira»: «Una lettura è già in corso.» (51). Nessun doppione. Riserve R47, R48 |
| Lettura delle ore | Riuscito con riserve | «Leggi le ore da Jira»: «Lette 4 registrazioni di ore (2026-12)», tabella per persona, 20 ore (52). Riserve R49, R50, R51 |
| Commessa con cifre | Riuscito con riserve | Dopo la pubblicazione del lettore remoto: Sintesi (ordinato, fatturato, costi, margine, scostamento), Fatturazione, Previsionale con cifre (50, 59). Riserva R52 |
| Brainy e Galley | Riuscito con riserve | Collegamento dal web di entrambi, spazio del cliente creato, prova e smistamento («Spostate: 1», la riunione di un altro progetto resta fuori), collection di Galley, «Leggi ora»; riunione e documento compaiono in «Evidenze» e sono citati in una risposta di «Chiedi» (54, 55). Riserve R53, R54, R55, R56 |
| Glossario | Riuscito con riserve | Coppia aggiunta, «Salvato.», resta sul server (53). Riserva R57 |
| Tema chiaro | Riuscito con riserve | Oggi, Chiedi, Deliverable, Cruscotto, Commessa, Impostazioni leggibili e coerenti (56–60). Riserva R58 |

Confermate a schermo in questo giro anche due correzioni che avevano solo il test: il messaggio «Il modello non è pronto…» (voce 4) e il campo della finestra di contesto, vuoto e poi «128000» (voce 8).

### Rilievi nuovi

| # | Gravità | Rilievo | Dove (probabile) |
|---|---|---|---|
| R47 | media | Finita la lettura dell'altra persona, la pagina resta su «Una lettura è già in corso» e «Non c'è ancora una lettura»: i dati compaiono solo ricaricando | `DashboardView` (nessun riascolto a fine lettura) |
| R48 | minore | Il messaggio non dice chi sta leggendo; e con la credenziale già data il testo invita ancora a darla | testi del cruscotto |
| R49 | media | «Ore» si apre sul mese scorso: la prima lettura dice «Lette 0 registrazioni» anche se il mese in corso ne ha | mese predefinito di «Ore» |
| R50 | minore | Tabella delle ore: la colonna «Persona» è stretta, i nomi vanno a capo a metà («Marc/o») e l'intestazione è tagliata | stile della tabella |
| R51 | minore | «Letti 1 file di timesheet», «alle 11/12/26, 07:38»: singolare e preposizione | `messages.ts` |
| R52 | media | «Timesheet non letti da NetSuite: 2026-10, 2026-12. Octo li legge da solo quando NetSuite è collegato; qui non c'è riuscito»: parole del desktop; sul server li pubblica il lettore remoto. Da verificare se i due mesi mancano davvero o è il dato finto | testi di «Commessa» |
| R53 | media | In «Evidenze» i file del sistema aziendale (dati economici, ore, ordini) e i file tecnici (`_lettura.md`, `_meta.md`) sono elencati senza titolo e si possono segnare «per il cliente» | `ServerSettings` › Evidenze |
| R54 | minore | Dopo il collegamento a Brainy o Galley: «Puoi chiudere questa scheda e tornare a Octo», ma si è nella stessa scheda; «Torna a Octo» porta alla pagina iniziale, non dove si era | pagina di ritorno `/links/<servizio>/callback` |
| R55 | minore | Spazio nuovo con un gruppo che non esiste: messaggio generico («La lettura non è riuscita… risposto in modo inatteso») e fuori vista. Con il Brainy vero il messaggio può essere diverso | modulo dello spazio |
| R56 | minore | «Leggi ora» non dice quante riunioni e documenti ha letto; «Legge i documenti di una collection di Galley» non dice quale | `LinkedSourcesSection` |
| R57 | minore | Glossario: salvare una coppia vuota dice «Salvato.»; il testo promette «Il modello propone le coppie», ma sul web non c'è il comando | sezione del glossario |
| R58 | media | Il tema scelto non resta: a ogni ricaricamento torna quello scuro (nulla è salvato nel browser) | scelta del tema |
| R59 | minore | «Oggi» dice «Jira: collegata ma mai letta» mentre la stessa riga in alto dice «Tracker (Jira): 11/12/26, 07:37» | «Oggi» (lettura della fonte e lettura del cruscotto sono due cose) |

### Ancora non verificato

Vista del responsabile di unità con dati; lettura in corso vista da due schede di browser vere (la seconda persona ha agito via API); Brainy e Galley veri (qui sono i servizi finti dei test); lettore di schermo vero; R04 in Chrome; export dei ticket, registro dei rischi, «Chiudi la giornata».

