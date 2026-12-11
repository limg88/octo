# Appunti di lavoro della prova (per riprendere dopo un reset)

Istanza: scratchpad /private/tmp/claude-501/s/920717291622/scratchpad/octo-prova (clone), env octo-prova.env, progetto compose octo-prova-umana,
web http://localhost:18190, accesso finto :18191, Jira finto localhost:18192 (dentro server e worker; account <persona>@example.test, token demo-token, progetto AUR).
Estensioni SOLO nella copia: deploy/sim/provider.ts (risponde; «[lenta]» 60 s, «[errore]» 500), fake-entra con 5 persone, deploy/compose.prova.yml.
Persone: admin@ (sim-admin, admin del modello), pm@ (titolare Aurora), delegato@, bu@ (ruolo Octo.Bu.Digital), nessuno@.
Progetto: Aurora id aurora-c7a1229e, cartella sintetica scratchpad/Aurora importata (9 testi, 2 originali).
Screenshot: file tool-results copiati in questa cartella.

## Rilievi (in ordine di scoperta)
- R01 guida §20: l'appendice fissa le porte 18080/18081; per cambiarle serve OCTO_SIM_ENTRA_PORT, che la guida non nomina (lo usa solo la demo 125).
- R02 fornitore finto non risponde a nessuna domanda: «Chiedi» e deliverable non provabili con la simulazione com'è; esteso nella copia.
- R03 accesso finto offre una sola persona: esteso nella copia (5 persone).
- R04 console: a ogni caricamento errore «Failed to register a ServiceWorker… unknown error when fetching the script» (curl dà 200: forse limite del browser integrato; da verificare).
- R05 admin senza progetti: «Nessun progetto … project manager in NetSuite o delega»: non dice nulla del modello; l'admin non può salvare il modello senza un progetto (noto).
- R06 «Oggi»: «Prossima lettura fra 30255 minuti» (minuti non convertiti in ore/giorni).
- R07 «Oggi» su progetto importato: «Il modello non ha ancora letto le riunioni di questo progetto» benché 2 riunioni siano importate; pagina vuota (noto: dati di Oggi non su Postgres).
- R08 indirizzo con sezione inesistente (/evidenze) porta a «Oggi» senza dirlo.
- R09 octo.sh import: riga «Scartati 0:» con due punti e nulla dopo.
- R10 ritorno all'indirizzo chiesto dopo l'accesso: da riprovare con /chiedi (con /evidenze non vale, sezione inesistente).
- R11 «Chiedi» senza modello scelto: nessun avviso prima; dopo l'invio «Il server non ha l'indirizzo o la chiave del fornitore: chiedili a chi gestisce il server» (fuorviante: manca il modello, non l'indirizzo). Screenshot 06. Log worker: «ended in 0.008s» senza dire fallita.
- R12 dopo «Esci» titolo della scheda e indirizzo restano «Chiedi · Aurora · Octo» / chat di Paola; l'admin che entra dopo viene portato in silenzio al suo progetto.
- R13 a11y: selettore del progetto senza nome accessibile; tre pulsanti «Collega» identici; select del modello senza etichetta associata (nome = valore).
- R14 Modello: campo «Finestra di contesto» svuotato mostra «0», poi digitando resta «0128000» a schermo (salva 128000). Screenshot 09, 10.
- R15 Modello: testo «il motore nuovo non risponde» (gergo). «Aggiorna»/«Leggi ora» mostrati con Brainy e Galley «non configurato su questo server».
- Fatto: modello salvato dall'admin (sim/standard, sim/strong) da progetto Pilota (pilota-e831fe8c, creato apposta: l'admin senza progetto non raggiunge la pagina).
- OK ritorno all'indirizzo chiesto dopo l'accesso (/chiedi). OK bozza della domanda resta al ricaricamento. OK domanda con risposta e 4 richiami (screenshot 11).
- R16 richiamo aperto: «Leggi il contesto della fonte per valutare la conclusione» ma non c'è modo di aprire la fonte (noto: openEvidence non servito). «N citazioni riscontrate nei file» (sul server non ci sono file).
- R17 seconda domanda mentre una è in corso: Invio non fa nulla, nessun messaggio (resta nel campo). Screenshot 12.
- R18 GRAVE: ricaricando la pagina mentre una domanda è in corso, la domanda sparisce dalla chat (né domanda né indicatore); ricompare solo a corsa finita e dopo un altro ricaricamento. Screenshot 13. Corsa 2b22d6a3 durata 120 s.
- R19 GRAVE: «Ferma» in «Chiedi» non fa nulla: nessuna richiesta di rete, l'indicatore continua. Screenshot 14. (cancelAsk non servito ma il comando si mostra.)
- R20 a11y: i collegamenti alle fonti hanno come nome accessibile l'id tecnico («document:note/appunti-pm.md») invece del titolo a schermo.

## Rilievi R21–R39 (seconda parte della prova)

- R21 Evidenze: la fonte non si apre; etichette dei tipi incoerenti («File del progetto» per le riunioni, «jira» minuscolo); nessun riscontro di salvataggio; nove select senza etichetta. Ricerca e segna/togli funzionano e restano.
- R22 Deliverable per il cliente: avviso senza evidenze OK, modulo incompleto dice che cosa manca, doppio clic → una sola POST, nessun testo interno nel file. Minori: etichetta «modello strong», contesto di una cifra tagliato a metà parola.
- R23 (grave) Deliverable approvato: nessun pulsante per aprire/scaricare il file, benché la pagina parli di «file approvato» e il server abbia la rotta /word (apps/server/src/app.ts:1327; packages/ui/src/DeliverablesView.tsx:797-808).
- R24 «Verbale di riunione»: il suggerimento parla di «riunione importata da Verbale… nome del file della trascrizione» (parole del desktop).
- R25 Mentre un deliverable è in scrittura, un nuovo modulo nella stessa scheda mostra «Scrivo…» e il clic non manda nulla; da una seconda scheda funziona.
- R26 Scheda nuova o indirizzo incollato: bisogna rientrare (sessione per scheda).
- R27 Domanda in coda: «Sto cercando nella memoria del progetto…», nessuna indicazione «in coda».
- R28 (grave) Riavvio di server/worker a metà: in «Chiedi» la domanda sparisce, «Il server di Octo non si raggiunge», logo rotto; la domanda in coda parte dopo il riavvio.
- R29 (grave, confermato dopo 15 minuti) I due deliverable in scrittura al riavvio restano «In scrittura» per sempre; aperti mostrano solo «Rilettura / VALUTATO DAL MODELLO», nessuna azione (riprova, togli). In pgboss i job sono failed. apps/server/src/worker.ts:60-80 recupera ask e advice, non i deliverable. Schermata 30.
- R30 Jira «Cerca progetti e aree» a campi vuoti: «Serve la credenziale: su questo computer non ce n’è una salvata.» (parole del desktop; packages/ui/src/messages.ts:2320). Azure DevOps e Confluence invece validano campo per campo senza chiamare il server (bene).
- R31 Cruscotto: «Prepara il sollecito» mentre lavora diventa «l modello scrive il solleci» (etichetta tagliata ai due lati). Testi: «1 di questi sono fermi», «I 0 validati non sono più aperti», «Li trova il codice». «Apri su Jira» porta all'indirizzo interno del Jira finto (solo simulazione). Molti pulsanti senza nome accessibile (schede dei contatori, «Leggi da Jira», righe dei bug).
- R32 Delega: accetta qualunque indirizzo (sconosciuto@altrove.test) senza avviso; «Togli la delega» senza conferma; due pulsanti «Togli la delega» identici per chi usa lo screen reader. Campo vuoto → pulsante spento (bene).
- R33 Impostazioni › Ticket: «0 ticket seguiti» subito dopo aver letto 5 voci da Jira (il cruscotto le mostra): non si capisce che cosa conti.
- R34 Unità del progetto: nessun campo nel web (esiste PUT …/unit, apps/server/src/app.ts:1438); impostata da DB per la prova (preparazione dichiarata).
- R35 Delegato: la scheda «Evidenze» non c'è (packages/ui/src/ServerSettings.tsx:51 `evidenze: role === 'owner'`), mentre il testo dice «lavora come il titolare, tranne delegare» e il server lo permette (project.configure).
- R36 Fonti › Avanzate: campo «_octo/fonti/Jira» (cartella del desktop) mostrato sul server; testi «uno per file».
- R37 Fonti: l'errore di «Prova e salva» («Non trovo ciò che hai indicato…») compare in cima alla scheda, fuori vista rispetto al pulsante: sembra che non succeda nulla. Schermata 33.
- R38 Commessa senza letture: messaggi chiari («Il sistema aziendale non ha ancora pubblicato le cifre…»). Ore: «Leggi le ore da Jira» presente.
- R39 Dopo «Leggi con le impostazioni salvate» il riscontro («Ultima lettura … 5 aggiornati») c'è ma in cima alla scheda; nel punto del clic il messaggio «Collegamento riuscito e salvato» sparisce soltanto.

OK visti: Jira collegata dal web (token sbagliato → messaggio chiaro; giusto → progetti proposti, salvataggio, lettura); due persone sulla stessa fonte («con la credenziale di Paola Verdi, Dario Delegato»); cruscotto Bug/Sprint/Andamento con i dati del Jira finto; doppio clic su «Leggi da Jira» → nessun errore; sollecito scritto dal modello finto; persone (validazione allocazione, salvataggio, ricarica), regole (salvate), delega data e tolta; il delegato non vede il modulo delle deleghe.

## Stato al momento dell'interruzione (limite d'uso raggiunto, 11/12/2026)

- Fase 1 chiusa: rapporto in output/prova-end-to-end-octo-2026-12-11.md, schermate 01–44 qui.
- Rilievi R40–R46 (solo nel rapporto): «2 fonti lette» con il solo Jira; 403 su /today per il responsabile di unità; testo attaccato al bordo nella sua scheda; progetto non proprio nell'indirizzo → altrove in silenzio; menu dei progetti impaginato male; campi disattivati che sembrano attivi; worker fermo non si vede.
- Fase 2 appena iniziata: `impeccable context` chiede di scegliere il target (usare packages/ui: rilanciare da quella cartella o con --target packages/ui/src/App.tsx), poi leggere reference/critique.md e critique-rubric.md. Piano NON scritto.
- Fase 3 non iniziata: nessuna modifica al codice del repository, nessun commit.
- Istanza di prova ANCORA ACCESA (progetto compose octo-prova-umana, porte 18190/18191). Per smontarla:
  cd /private/tmp/claude-501/s/920717291622/scratchpad/octo-prova && OCTO_ENV_FILE=/private/tmp/claude-501/s/920717291622/scratchpad/octo-prova.env deploy/octo.sh compose down --volumes
  poi togliere le immagini octo-server/octo-worker v0.10.0-249-ga8e2d26-dirty e octo-prova-umana-*.
