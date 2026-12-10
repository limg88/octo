# Usabilità della web app di Octo: inventario dei difetti

5/12/2026 · branch `fix/usabilita-web` · server di prova `deploy/prove/brainy-galley.ts --import DEEM` senza worker (nessun modello chiamato).

Guardato a schermo: accesso, «Oggi», «Registro dei rischi», «Chiedi» (vuoto e con una risposta lunga seminata nel database di prova), «Deliverable», «Cruscotto», «Commessa», «Impostazioni», a 1440, 1024 e 375 px, tema chiaro e scuro, con la tastiera e con l'albero di accessibilità. Gli screenshot sono in `output/usabilita-web/`.

Gravità: **blocca** (non si riesce a fare la cosa), **intralcia** (si riesce, ma male o con un giro), **rifinitura**.

## Blocca

| # | Schermata | Che cosa succede | Che cosa ci si aspetta | Riscontro |
|---|---|---|---|---|
| B1 | Tutta l'app | L'indirizzo resta sempre `http://localhost:8090/`: al refresh si torna a «Oggi» del primo progetto; indietro e avanti del browser escono dall'app; un link non si può incollare; il titolo della scheda è sempre «Octo». Un indirizzo profondo (`/progetti/prova/chiedi`) risponde 404. Causa: progetto e sezione sono solo `useState` in `App.tsx:69-72`, e il server serve solo i file (`app.ts:1363`). | Progetto, sezione, sotto-pagina (registro dei rischi, parte di «Commessa»), chat e deliverable aperti stanno nell'indirizzo; refresh, indietro, avanti e link riportano lì; il titolo dice dove sei. | `02-impostazioni-1440-scuro.jpg` (indirizzo `/`), misurato con `location.href` |
| B2 | Sessione scaduta | Con un token che il server non accetta più l'app resta aperta e mostra spiegazioni **false**: «Su questo server le letture automatiche non sono attive: manca la chiave…», «Brainy e Galley non sono collegabili…», e in ogni riquadro «Per continuare devi entrare con il tuo utente aziendale» senza alcun pulsante. Causa: `http-api.ts:181` butta il token ma `App` non lo viene a sapere; i riquadri leggono «nessuna risposta» come «non configurato». | Si torna alla pagina di accesso con una riga che dice che la sessione è finita, e dopo l'accesso si è di nuovo dove si era. | `09-sessione-scaduta.jpg` |
| B3 | «Chiedi» e «Deliverable» a 375 px | Toccando un richiamo numerato non succede nulla di visibile: la scheda della fonte è 1.700 px più in basso, sotto la risposta, e non viene portata in vista. | La fonte si vede subito (portata in vista, con il modo di tornare alla risposta). | `12-risposta-375.jpg` (`panelTop: 1719`, `inView: false`) |
| B4 | Ritorno dall'accesso | L'accesso aziendale riporta sempre a `/` (`main.tsx:19`, `redirectUri` fisso): chi apre un link o ricarica dopo la scadenza perde dove era. Stessa causa di B1. | Dopo l'accesso si torna all'indirizzo da cui si era partiti. | misurato |

## Intralcia

| # | Schermata | Che cosa succede | Che cosa ci si aspetta | Riscontro |
|---|---|---|---|---|
| I1 | Menu a 375 px | Le sezioni stanno in una striscia che scorre in orizzontale: «Commessa» è tagliata, «Impostazioni» è fuori vista senza alcun segno, la sezione attiva non viene portata in vista. Intestazione, utente, progetto e menu occupano 350 px su 812 prima del contenuto. | Tutte le sezioni raggiungibili a vista; quella attiva sempre visibile; meno spazio perso in alto. | `05-menu-375.jpg` |
| I2 | «Chiedi» a 375 px | La risposta scorre in orizzontale (`.ask-reading` 479 > 365 px) per un indirizzo lungo. | Nessuno scorrimento orizzontale: l'indirizzo va a capo. | `12-risposta-375.jpg` |
| I3 | «Oggi» → «Leggi ora» | Risponde «Per un progetto condiviso questo si fa ancora dall'app sul computer»: il pulsante c'è ma non può funzionare (`http-api.ts:521`). Lo stesso vale per ogni azione che il server non serve. | Un comando che qui non si può usare non si mostra, o dice che cosa fare qui. | testo letto a schermo |
| I4 | «Oggi», «Registro dei rischi», «Deliverable», «Regole del progetto» | Testi del desktop: «Claude non ha ancora letto le riunioni», «Proposti da Claude», «Chiedi a Claude di cercare rischi», «le pagine che Octo fa leggere per prime a Claude», «Sul desktop sono il CLAUDE.md della cartella». Sul server il motore è il modello scelto in «Modello del server», e non c'è alcuna cartella. | Su un progetto condiviso si parla di «Octo» e del «server»; niente cartella, computer, CLAUDE.md. | `01-oggi-1440-scuro.jpg`, `10-registro-rischi.jpg`, `08-regole-modello-1024-chiaro.jpg` |
| I5 | Scheda della fonte | «Documento letto dagli strumenti · data non nota» anche per una mail del 3/12; «Frase riscontrata nel file», «non è appoggiato a nessun file» dove un file non c'è. Causa: `checkDocumentCitation` (`answer.ts:249`) mette sempre `modifiedAt: null` e il passaggio letto non porta la data del testo. | La scheda dice il tipo di fonte (mail, riunione, documento, ticket) e la sua data. | `11-risposta-fonte-1440.jpg` |
| I6 | «Impostazioni» | Sette riquadri in fila, 3.470 px a 1440 e 4.970 px a 375, senza indice: fonti, riunioni e documenti, deleghe, ticket, evidenze, regole, modello. I primi tre e gli ultimi quattro hanno spaziature diverse (titoli attaccati al testo in «Ticket», «Evidenze», «Regole», «Modello»). | Un indice in testa con cui saltare alla parte; una sola spaziatura per tutti i riquadri; la parte aperta sta nell'indirizzo. | `02-impostazioni-1440-scuro.jpg`, `06-impostazioni-375-ticket.jpg` |
| I7 | «Impostazioni» → «Modello del server» | Vale per tutto il server ma è l'ultimo riquadro delle impostazioni di un progetto, e chi non può cambiarlo lo vede come modulo. | Separato da ciò che è del progetto e detto chiaramente «di tutto il server». Proposta prudente: resta nella pagina ma in un gruppo a parte «Server», in fondo, con la sua voce nell'indice (spostarlo fuori dal progetto è togliere una schermata: lo chiedo). | `08-regole-modello-1024-chiaro.jpg` |
| I8 | «Impostazioni» → «Evidenze per il cliente» | Elenca i primi 30 di 4.943 file in ordine di percorso (`_octo/fonti/ADO/1-340ca71c.md`): il conto sta solo in fondo («Altri 4913 file: restringi la ricerca»), i nomi sono percorsi tecnici e a 375 px sono tagliati e indistinguibili; il campo di ricerca è stretto e senza segnaposto. | Il totale e «ne vedi 30» detti in testa, accanto alla ricerca; il titolo del testo (oggetto della mail, titolo del documento) invece del percorso; campo di ricerca largo. | `07-evidenze-375.jpg`, `08-regole-modello-1024-chiaro.jpg` |
| I9 | Rete assente | Ogni chiamata fallita dice «Qualcosa non ha funzionato. Riprova.» (`http-api.ts:184`): non si capisce che manca la rete. | «Il server non si raggiunge: controlla la rete e riprova.» | letto nel codice, da provare a schermo |
| I10 | Stato che si perde al refresh | La bozza della domanda in «Chiedi», la chat aperta, il deliverable aperto, la parte di «Commessa» e la ricerca in «Evidenze» vivono solo in memoria. Dentro la sessione reggono (le sezioni restano montate), al refresh spariscono. | Chat, deliverable e parte aperta nell'indirizzo (B1); la bozza della domanda tenuta nella scheda del browser finché non è inviata. | misurato |
| I11 | Ritorno da Brainy e Galley | `/links/<servizio>/callback` mostra una pagina nuda «Puoi chiudere questa scheda e tornare a Octo», e in caso di errore dice «riprova da «Fonti»»: la sezione si chiama «Impostazioni». Nessun link per tornare. | Un link «Torna a Octo» che riporta a «Impostazioni» del progetto da cui si era partiti; il nome giusto della sezione. | letto nel codice (`app.ts:193`): non provabile senza il tuo accesso |

## Rifinitura

| # | Schermata | Che cosa succede | Che cosa ci si aspetta | Riscontro |
|---|---|---|---|---|
| R1 | «Cruscotto» e «Commessa» vuoti | Dicono perché sono vuoti ma non offrono il passo: «dai la tua credenziale del tracker in «Impostazioni»» è solo testo. | Un pulsante che porta alla parte giusta di «Impostazioni». | `04-cruscotto-vuoto.jpg` |
| R2 | «Regole del progetto» | Area di testo larga 150 px in un riquadro di 600; «Salva» in alto a destra, lontano dal campo. | Campo largo quanto il riquadro, «Salva» sotto il campo. | `08-regole-modello-1024-chiaro.jpg` |
| R3 | «Registro dei rischi» | Il campo «Un rischio che vuoi tenere…» è largo 100 px e taglia il suo segnaposto. | Campo largo. | `10-registro-rischi.jpg` |
| R4 | Elenco «Fonti» sotto una risposta | Numero e titolo vanno su due righe («1.» e sotto il titolo). | Numero e titolo sulla stessa riga. | `11-risposta-fonte-1440.jpg` |
| R5 | «Evidenze» a 375 px | I menu «interna / per il cliente» escono di 7 px dal riquadro. | Dentro il riquadro. | `07-evidenze-375.jpg` |
| R6 | Menu | Le sezioni sono `role="tab"` in quattro `tablist` senza `tabpanel`: per un lettore di schermo sono schede senza pannello. Manca un «Salta al contenuto». | Con gli indirizzi (B1) le sezioni diventano link di navigazione con `aria-current`; un link per saltare al contenuto. | albero di accessibilità |
| R7 | Titolo della scheda | Sempre «Octo». | «Chiedi · DEEM · Octo». Si chiude con B1. | misurato |

## Che cosa va bene (da non toccare)

- Il focus da tastiera si vede ovunque (anello di 3 px), nei due temi; ogni controllo provato ha un nome accessibile.
- Nessuno scorrimento orizzontale della pagina a 1440, 1024 e 375 px (salvo I2); la tabella di una risposta scorre nel suo riquadro.
- Risposta lunga: titoli, tabella, elenco numerato, richiami, «da confermare» e «richiamo senza fonte» si leggono bene a 1440.
- Nessun bersaglio tattile sotto 24 px a 375 px (salvo l'etichetta «Cerca un file»).
- Gli stati vuoti di «Chiedi» e «Deliverable» dicono che cosa fare.

## Non guardato

- Una risposta e un deliverable scritti da un modello vero (servirebbe `--worker`: non avviato). La risposta lunga è stata seminata a mano nel database di prova.
- Il collegamento vero a Brainy, Galley e ai tracker (serve il tuo accesso).
- «Cruscotto» e «Commessa» con dati (su un progetto importato restano vuoti).
- L'app installata sul telefono. (La rete assente è stata poi provata a schermo fermando il server: «Il server di Octo non si raggiunge: controlla la rete e riprova.»)

## Esito delle correzioni (5/12/2026)

Ogni correzione ha il suo test (scritto prima) e il suo commit sul branch `fix/usabilita-web`. «Visto a schermo» vuol dire guardato nel browser sul server di prova dopo la correzione.

| # | Esito | Commit | Visto a schermo |
|---|---|---|---|
| B1, B4, R7 | Corretto: ogni posto ha un indirizzo `/progetti/<id>/<sezione>[/<cosa aperta>]`, il titolo della scheda dice dove sei, l'accesso riporta all'indirizzo di partenza. | b2b88e1 | sì: link profondo → accesso → ritorno; indietro e avanti; titoli |
| B2, I9 | Corretto: sessione finita → pagina di accesso con la riga che lo dice; server irraggiungibile detto come tale. | ba2f8fd | sì la sessione finita (`dopo-09-sessione-scaduta.jpg`); la rete assente solo nei test |
| B3 | Corretto: la fonte viene portata in vista, con «Torna alla risposta». | d28f8ac | sì (`dopo-12-fonte-375.jpg`) |
| I1 | Corretto: a 375 px tutte le sezioni a vista, intestazione su una riga. | b5ac1d5 | sì (`dopo-05-menu-375.jpg`) |
| I2 | Corretto: un indirizzo lungo va a capo. | 29c2dea | sì |
| I3 | Corretto: un comando che il server non serve non si mostra («Leggi ora», «Crea un tipo tuo», correzione del tipo, istruzioni del progetto, «Impostazioni di «Oggi»»). | a91946c | sì |
| I4 | Corretto: sul web i testi dicono «il modello» dove dicevano «Claude»; via «CLAUDE.md della cartella». | f394ac5 | sì (`dopo-01-oggi-1440.jpg`) |
| I5, R4 | Corretto: la scheda dice tipo, titolo e data del testo citato («Posta · 3 dic 2026»), «Frase riscontrata nel testo»; via «Apri la fonte» spento; elenco «Fonti» su una riga. | c8c3681 | sì con una risposta seminata (`dopo-11-fonte-1440.jpg`); non con una risposta di un modello vero |
| I6, I7, R2 | Corretto: «Impostazioni» a parti (Fonti e deleghe · Ticket · Evidenze · Regole · Server) con la parte nell'indirizzo; «Modello del server» nella parte «Server», detta «di tutti i progetti»; campo delle regole largo e «Salva» sotto. | 36f0484 | sì a 1440 e 375 |
| I8, R5 | Corretto: conteggio in testa («4943 file · ne vedi 30»), titolo del testo con provenienza e percorso sotto, ricerca larga anche sui titoli, scelta dentro il riquadro a 375 px. | 8e5e8eb | sì (`dopo-08-evidenze-1440.jpg`, `dopo-07-evidenze-375.jpg`) |
| I10 | Corretto: la bozza della domanda resta al ricaricamento, per la scheda del browser; «Esci» e un'altra persona la dimenticano. | 531945c, 1eec63f | sì il ricaricamento |
| I11 | Corretto: la pagina di ritorno offre «Torna a Octo» e nomina «Impostazioni». | 3dad974, b2b88e1 | no: serve il tuo accesso a Brainy o Galley |
| R1 | Corretto: il cruscotto vuoto ha «Apri «Impostazioni»». «Commessa» vuota non ha un passo da offrire (pubblica il sistema aziendale). | 4e01972 | sì |
| R3 | Corretto: campo del rischio largo. | 8e27d23 | sì |
| R6 | **Non corretto**: le sezioni restano `role="tab"` senza pannello e manca «Salta al contenuto». Cambiare il ruolo tocca il menu anche del desktop e decine di test: lo lascio a una decisione tua. | — | — |

## Revisione di design (impeccable)

Revisione critica (valutazione A, fatta da un secondo agente nel browser) più il rilevatore automatico (`impeccable detect` su `packages/ui/src`: **0 rilievi**). Euristiche di Nielsen prima delle correzioni: **17/40** (giudizio dell'agente, provvisorio; non ricalcolato dopo). Il sistema visivo è stato giudicato coerente con DESIGN.md: il difetto era di forma del prodotto (comandi e testi del computer rimasti sul server), non di stile.

Rilievi in più rispetto all'inventario, con l'esito:

| Rilievo | Esito |
|---|---|
| «Impostazioni di «Oggi»» apriva una pagina dove quelle impostazioni non ci sono | corretto (a91946c) |
| «Commessa» › «Ore» e «Previsionale»: «Indica dove sono i timesheet» dove li legge il server | corretto sul web (c81a0fd), visto a schermo |
| «Modello del server»: a 375 px i menu uscivano dal riquadro | corretto (0200e9d), misurato |
| «Oggi» a 375 px: stato de «Il punto» troncato | corretto (b5ac1d5) |
| «Deliverable» › email al cliente: il modulo non avvisa che senza evidenze «per il cliente» la bozza non ha fonti | corretto: avviso con «Apri «Evidenze»», visto a schermo |
| «Deliverable»: «Come Octo scrive questo tipo» mostra istruzioni in inglese; «Technical proposal», «backlog» | chiuso in parte: una riga dice che sono le istruzioni per il modello; «Technical proposal» e «backlog» lasciati (il primo è il nome del tipo nel catalogo del desktop e nei suoi test) |
| «Deliverable»: «Scrivi la bozza» spento senza dire quali campi mancano | corretto: «Per scrivere manca: …», visto a schermo |
| «Deliverable» a 375 px: descrizioni del catalogo troncate | corretto: vanno a capo, misurato (0 tagliate) |
| «Fonti»: «Token o credenziale» senza dire dove prenderlo | corretto: la «i» del desktop con i passi, vista a 1280 e 375 px |
| «Oggi»: titolo ripetuto; «open point» contro «punti aperti»; due «Registro» | corretto: il giorno da solo; sempre «open point»; «Registro dei tempi» in «Deliverable» (scelte mie, reversibili) |
| «mai letta» come testo grigio e non etichetta di stato | corretto, anche per Brainy e Galley |
| Richiami viola dove DESIGN.md li vuole verdi o ambra | corretto: allineato il codice a DESIGN.md (verde riscontrato, ambra no, viola solo quello scelto) |
| Telefono: selettore del progetto 32 px, campo di «Chiedi» 28–30 px, sotto i 44 px | corretto: con il dito tutti i comandi di «Chiedi» sono ≥ 44 px, misurato |
| «modello claude/sonnet» sotto la risposta | corretto: «modello Sonnet» |

## Scelte fatte al posto tuo (prudenti e reversibili)

1. **«il modello» al posto di «Claude» solo sul web** (`sayServerWords`, una chiamata in `apps/web/src/main.tsx`): toglierla riporta i testi di prima. Il desktop non cambia.
2. **Comandi non serviti nascosti**, non spenti: tornano da soli quando il server li serve (`serves` in `http-api.ts`).
3. **Forma degli indirizzi** `/progetti/<id>/<sezione in italiano>/<cosa>`; il server serve la pagina su `/progetti/*` (una rotta in più, solo quando serve la web app; nessuna rotta dell'API cambiata).
4. **«Modello del server» resta in «Impostazioni»**, nella parte «Server»: nessuna schermata tolta. Spostarlo fuori dal progetto resta una decisione tua.
5. **«Apri la fonte» tolto dalla scheda di un testo letto dagli strumenti senza indirizzo esterno**: era sempre spento. Aprire quel testo dal server è una funzione da fare.
6. Due campi in più, facoltativi, in ciò che il server già risponde: `name` sulla citazione di un documento, `title` sui file di «Evidenze». Il desktop li ignora se mancano.

## Chiusura dei difetti aperti (5/12/2026, secondo giro)

- R6: le sezioni restano schede ma ora hanno il loro pannello (`aria-controls`, `role="tabpanel"` con il nome della sezione in uso) e c'è «Salta al contenuto». Scelta mia: non le ho trasformate in link, perché demo e test del desktop le cercano come schede.
- Restano fuori: «Apri la fonte» dal server (funzione nuova), il punteggio delle euristiche non ricalcolato, «Cruscotto» e «Commessa» con dati, modello vero, Brainy, Galley e tracker veri.
