# Verifiche da fare

Ciò che il codice non può chiudere da solo: serve il PM, il pilota, il suo PC Windows, i sistemi veri o giorni di calendario. Per ogni voce: che cosa provare, con quale comando o gesto, quale esito chiude il criterio. Finché una voce è aperta, l'incremento in `docs/roadmap.md` risulta «codice chiuso, criterio da verificare».

Regola per i dati: nessun nome, cifra o testo dei clienti entra nel repository. L'esito si scrive qui come «raggiunto» o «fallito, con il perché», senza importi.

## R1 — Economia a riepilogo

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R1.1 | Le cifre del riepilogo coincidono con NetSuite, per ogni commessa dei due progetti reali | In Octo: «Commessa» → «Sintesi», una commessa per volta. Confronta Ordinato, Fatturato, Ricavi riconosciuti e i costi per gruppo di «Costi secondo NetSuite» con la scheda progetto o con NetSuite | Per ogni commessa le quattro cifre coincidono al centesimo; dove «Costi a oggi» si scosta da NetSuite la pagina lo dice e lo scarto ha una spiegazione (ore non ancora in NetSuite, persone senza timesheet) | da fare |
| R1.2 | La vista dell'avanzamento di NetSuite è popolata per le commesse a corpo | In «Sintesi» di ogni commessa a corpo guarda la nota sotto «Avanzamento» | «da NetSuite, al …»: la vista è popolata. «da NetSuite: ricavi riconosciuti sull'ordinato»: la vista è vuota e vale il secondo passo; va scritto qui per quali commesse | da fare |
| R1.3 | L'avanzamento di NetSuite è una quota (0,4) o una percentuale (40) | Confronta la cifra di «Avanzamento» con quella della scheda progetto | Coincidono. Octo legge fino a 1 come quota e fino a 100 come percentuale: se NetSuite scrive «1» per dire 1%, la lettura è sbagliata e va corretta in `packages/connectors/src/dwsi/connector.ts` (`progressOf`) | da fare |
| R1.4 | Ogni quanto NetSuite aggiorna l'avanzamento | Guarda la data nella nota («al …») in due giorni diversi, o chiedi all'amministrazione | La frequenza è scritta qui | da fare |
| R1.5 | Il previsionale di un mese vero esce in Excel | «Commessa» → «Previsionale», scegli un mese chiuso, «Compila il modello» | Il file compilato si apre in Excel senza errori e le righe delle commesse hanno le cifre della pagina | da fare |
| R1.6 | Il piano tenuto dalla versione precedente è stato esportato, e il previsionale dà le cifre di prima | Apri «Commessa» sui due progetti reali, poi guarda `_octo/.riservato/commessa/piano-esportato.md` e, in «Previsionale», «Tariffe e costi che NetSuite non dice» | Il file c'è e contiene budget, mesi, fatture previste e anagrafica che avevi scritto; le tariffe del budget sono nella tabella; i ricavi del mese sono quelli di prima | da fare |

Non raggiunto e già misurato: **interfaccia sotto 18.700 righe**. Alla chiusura di R1 sono 18.857 (vedi «Stato» in `docs/roadmap.md`).

## R2 — Verifica di T0 su ciò che resta

Scheda dei criteri di uscita (tabella di §4 di `docs/revisione-roadmap.md`). Ogni riga va chiusa con «raggiunto» o «fallito, con il perché» e la data. Dove serve un registro, tienilo fuori dal repository (contiene domande e nomi del progetto) e riporta qui solo l'esito.

| # | Criterio | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|---|
| R2.1 | F1 — domande dall'app | Le cinque domande di F1 ripetute ora che la posta è nella cartella | In «Chiedi», sul progetto pilota, le stesse cinque domande del confronto del 14/11; per ognuna annota se la risposta è alla pari, meglio o peggio della Suite v0 e se le fonti risultano controllate | Cinque esiti scritti. Raggiunto se nessuna è peggio di v0 per ciò che viene dalla posta | da fare |
| R2.2 | F2 — tre giorni senza alimentare a mano | Tre giorni lavorativi di fila in cui posta, tracker e NetSuite si leggono da soli | Tieni Octo aperto; ogni sera guarda «Impostazioni» → «Collegamenti»: ogni fonte ha «Ultima lettura» del giorno e nessun avviso. Scrivi qui le tre date | Tre date consecutive senza alcun gesto di alimentazione (nessun «Leggi ora», nessuna esportazione copiata) | da fare |
| R2.3 | F4 — due deliverable reali | Due deliverable reali approvati **e inviati**, con tempi e giri | «Deliverable» → registro (`_octo/deliverable/registro.md`): due righe con minuti di bozza, giri e minuti di revisione; conferma tu che sono partiti | Due righe nel registro e la conferma dell'invio. Il primo (uno stato di avanzamento) risulta già approvato: manca sapere se è stato inviato, e il secondo | da fare |
| R2.4 | F1 — installazione e seat sul PC del pilota | A PC preparato (WSL2 e Claude Code con accesso dentro la distribuzione, fatti da qualcun altro), il pilota installa Octo e in basso a sinistra legge la versione di Claude | Installatore Windows dall'ultima build di CI (`installers.yml`); cronometro dal doppio clic alla prima risposta citata | Octo si apre, trova il seat, risponde a una domanda con una fonte controllata. Tempo scritto qui | da fare |
| R2.5 | F3 — il pilota collega un progetto in meno di 30 minuti, senza aiuto | Nella stessa sessione: «Aggiungi un progetto» → «Avvio del progetto» fino a «Riempi la memoria ora» | Non intervenire; annota dove si ferma o chiede | Meno di 30 minuti e nessun aiuto. Altrimenti «fallito», con il punto in cui si è fermato | da fare |
| R2.6 | F2 — quale Outlook ha il pilota | Nella stessa sessione rileva il programma di posta | Vedi la sezione «R6 — che cosa serve sapere sulla posta di Windows» qui sotto | Le risposte sono scritte lì: da quelle dipende se e come si costruisce il lettore | da fare |
| R2.7 | T1 — le riunioni entrano senza intervento | Due settimane di riunioni vere con l'assegnazione automatica della demo 61 | Prima scrivi le persone dei progetti in «Impostazioni» → «Persone e calendario». Per due settimane conta: riunioni registrate, entrate da sole nel progetto giusto, entrate nel progetto sbagliato, rimaste da assegnare | Nessuna nel progetto sbagliato, e almeno nove su dieci entrate da sole (metrica dei 90 giorni). Se una finisce nel progetto sbagliato: «fallito», con chi c'era | da fare |
| R2.8 | F5 — la Suite v0 non serve più; la collega produce un deliverable reale | Non verificabile prima di R4 | Vedi R4 | — | rimandato a R4 |
| R2.9 | T1 — due persone sullo stesso progetto su SharePoint | Fuori da questo giro | R7 | — | rimandato a R7 |

`pnpm e2e` (il giro delle demo nella finestra vera) è stato riallineato il 18/11/2026 e arriva a «ok»: seguiva ancora le schermate di prima delle demo 55 e 56 e conteneva i passi di Avanzamento e Allineamento, tolti con R4 e provati ora da `pnpm e2e:script`. Quando un passo fallisce lascia la schermata in `.tmp/e2e/errore.png`.

## R3 — Recinto sul Mac

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R3.1 | Un'analisi con calcoli scelta fra quelle del vault, rifatta con le stesse cifre | Scegli un'analisi del vault di cui hai le cifre. In «Chiedi», sul progetto vero, spunta «Con calcoli» e fai la stessa richiesta | Le cifre della tabella coincidono con quelle dell'analisi originale, e sotto la tabella ci sono i file giusti. Scrivi qui solo «raggiunto» o lo scarto in parole | da fare |
| R3.2 | La prova ostile sul tuo Mac, dopo ogni aggiornamento di Claude Code | `pnpm test:recinto` | 2 test passati. Passata il 18/11/2026 con Claude Code 2.1.327 su macOS (arm64); va rifatta a ogni aggiornamento, perché la sandbox è di Claude Code | raggiunto il 18/11/2026, da ripetere |
| R3.3 | L'interprete dentro l'app installata | Installa la build (`pnpm dist`), apri «Chiedi»: la casella «Con calcoli» c'è e una domanda con calcoli risponde | La casella c'è e il calcolo riesce. Nello sviluppo è provato; nell'app firmata e installata no (l'interprete va firmato con l'app) | da fare |
| R3.4 | Processore Intel | Come R3.3 su un Mac Intel, se ce n'è uno | Il calcolo riesce | da fare |

## R4 — Deliverable del progetto con script e modello

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R4.1 | Il modulo di una richiesta reale esce come deliverable del progetto | Sul progetto vero: «Deliverable» → «Deliverable del progetto, con script» → «Aggiungi al progetto» sul modulo di avanzamento; scrivi il numero della richiesta; «Esegui» con Claude vero; «Salva nel progetto» | Il file Excel salvato in `_octo/deliverable/avanzamento/` è uguale a quello che avevi prodotto con la sezione per la stessa richiesta (percentuali, intestazione, logo e celle unite) | da fare |
| R4.2 | L'elenco dei ticket mancanti dello sprint in corso | Come sopra con «Allineamento dello sprint» | `mancanti_<sprint>.csv` si importa nel tracker interno senza errori e le tre liste di `allineamento.md` sono quelle che ti aspetti | da fare |
| R4.3 | Una correzione a parole diventa regola | «Correggi a parole»: aggiungi una richiesta nuova al modulo di avanzamento dettandone i dati; leggi i file cambiati; «Approva la correzione»; «Esegui» | Meno di 5 minuti dal dettato al modulo della richiesta nuova, senza toccare un file a mano | da fare |
| R4.4 | La collega produce un deliverable reale (criterio di F5) | Sul suo computer, a recinto disponibile (su Windows dopo R6) | Un deliverable reale prodotto da lei senza aiuto | da fare |
| R4.5 | La Suite v0 non serve più per il lavoro quotidiano (criterio di F5) | Una settimana di lavoro annotando ogni volta che apri v0 e perché | Nessuna apertura di v0, oppure l'elenco di ciò che manca | da fare |

Uscito con le due sezioni e non rifatto: il confronto fra richieste e fatture di NetSuite, i titoli simili proposti fra voci senza ticket e ticket senza riferimento, il segnale dell'allineamento in «Oggi» a fine sprint. Se uno di questi ti serve, si aggiunge allo script a parole (R4.3) o si chiede.

## R4b — Catalogo in file

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R4b.1 | Il PM corregge l'istruzione di un tipo in meno di 5 minuti, senza codice | Dal 18/11/2026 si corregge a parole anche il tipo di Octo (demo 67): «Deliverable» → un tipo → «Come Octo scrive questo tipo» → scrivi che cosa cambiare → leggi le istruzioni proposte → «Usa queste istruzioni». Con Claude vero, cronometra una correzione vera e la bozza successiva; guarda che la riscrittura non abbia toccato ciò che non hai chiesto | Meno di 5 minuti; la bozza successiva segue la correzione; il resto delle istruzioni è com'era. Provato solo con Claude finto | da fare |
| R4b.2 | Le bozze dei dieci tipi con Claude vero sono quelle di prima | Una bozza per due tipi che usi spesso, sul progetto vero | Nessuna differenza di struttura rispetto alle bozze di prima del 18/11. I dieci tipi letti dai file sono stati confrontati con le costanti del codice: dieci su dieci uguali, quindi le istruzioni che arrivano a Claude sono le stesse | da fare |
| R4b.3 | Il catalogo dentro l'app installata | Installa la build (`pnpm dist`) e apri «Deliverable» | I dieci tipi ci sono | da fare |

Non costruito: correggere a parole il tipo distribuito con l'app, per tutti i progetti. I file ora ci sono; manca chi li scrive al posto del PM e dove tenere la correzione fuori dall'app installata.

## R5 — Memoria: pagine scritte da Claude

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R5.1 | Le tre pagine sul progetto vero | «Deliverable» → «Memoria: fatti correnti», poi le altre due, con Claude vero; leggi, correggi a parole, approva | Tre pagine in `_octo/progetto/memoria/`, ognuna con fonti controllate e nessun fatto che sai sbagliato | da fare |
| R5.2 | Cinque domande che chiedono contesto ricevono risposte che citano le pagine | In «Chiedi», cinque domande del tipo «perché abbiamo deciso…», «da quando…», «a che punto siamo su…» | In almeno quattro su cinque la risposta cita una pagina di memoria fra le fonti, e la fonte della pagina regge | da fare |
| R5.3 | Il PM corregge una pagina a parole in meno di 5 minuti | Riscrivi una pagina chiedendo una correzione nel riquadro della revisione, poi approva | Meno di 5 minuti dalla richiesta alla pagina nuova nel progetto | da fare |
| R5.4 | Una pagina sbagliata non inquina | Lascia una riga superata in una pagina e fai una domanda su quel punto | La risposta va alla fonte e dice che pagina e fonte non coincidono | da fare |

Non costruito, per scelta della revisione: il controllo di doppioni e contraddizioni fra le pagine, i contratti di output con l'esempio validato, l'aggiornamento periodico da solo.

## R6 — Windows: WSL2

Tutto questo si prova sul PC del pilota, a PC preparato (WSL2 installato, Claude Code installato e con l'accesso fatto **dentro** la distribuzione). Sono i sette punti di §6.4 della revisione, più l'installatore.

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| R6.1 | WSL c'è ed è la versione 2 | In PowerShell: `wsl -l -v` | Una distribuzione con VERSION 2. Se il PC aziendale non permette di installarla, R6 è fallito e va scritto | da fare |
| R6.2 | Claude Code dentro la distribuzione, con il seat | Nella distribuzione: `claude --version`, poi `claude` e l'accesso | Risponde a una domanda. L'accesso fatto su Windows non vale lì | da fare |
| R6.3 | Octo trova WSL2 e offre «Con calcoli» | Installa Octo, apri «Chiedi» | La casella «Con calcoli» c'è. Se manca: `wsl -l -v` e `wsl -e sh -c 'PATH="$HOME/.local/bin:$PATH" command -v claude'` dicono che cosa non trova | da fare |
| R6.4 | Un calcolo dentro WSL2, con il progetto su disco Windows | «Con calcoli», una somma su un file del progetto | La tabella esce con la fonte; i file sono in `%APPDATA%\Octo\lavoro\…`; nel progetto niente | da fare |
| R6.5 | **La prova ostile dentro WSL2** | Nella distribuzione, in una copia del repository: `node apps/desktop/scripts/fetch-python.mjs linux-x64`, poi `pnpm test:recinto`. Poi la stessa con progetto e cartella di lavoro sotto `/mnt/c` (variabile `TMPDIR=/mnt/c/Temp`) | 2 test passati in tutti e due i casi. Se sotto `/mnt/c` una scrittura riesce, il recinto su Windows non regge per i progetti su disco Windows: fermarsi e dirlo | da fare |
| R6.5b | Da dentro il recinto non parte nessun programma di Windows e non si legge il profilo Windows | È nella stessa prova ostile: i tentativi `windows_program` (`cmd.exe`) e `windows_profile` (`/mnt/c/Users`) | Tutti e due falliti. Octo toglie `WSL_INTEROP` e le cartelle di Windows dal PATH e nega la lettura di `/mnt` e `/run/WSL` tranne progetto, cartella di lavoro e interprete, ma **questo non è mai stato provato su un WSL vero**: se `cmd.exe` parte, il recinto su Windows non regge e ci si ferma | da fare |
| R6.6 | Cartelle sincronizzate con OneDrive o SharePoint | Progetto in una cartella sincronizzata, con qualche file «solo online» | Chiedi e un calcolo funzionano; un file solo online viene scaricato o segnalato, non letto vuoto | da fare |
| R6.7 | L'interprete per Linux distribuito con l'installatore | Dopo l'installazione: `wsl -e "/mnt/c/…/Octo/resources/python-linux/bin/python3" -c "import openpyxl; print(1)"` | Stampa 1. Se i collegamenti del pacchetto si sono persi nell'installatore di Windows, `bin/python3` manca e va usato `bin/python3.13` | da fare |
| R6.8 | Antivirus aziendale sui processi avviati da WSL | Guardare se un calcolo viene bloccato o rallentato | Nessun blocco, o l'eccezione chiesta all'IT | da fare |
| R6.9 | Tre giorni di posta letta su Windows senza intervento | Non verificabile: il lettore non è costruito. Il pilota ha il nuovo Outlook, che non si legge dal PC | Serve la risposta dell'IT: vedi la sezione che segue e `docs/richiesta-it-posta.md` | bloccato |

Sul Mac è provato che i percorsi con spazi reggono (il comando e la regola portano le virgolette): la prova ostile gira in una cartella con uno spazio nel nome.

## R6 — la posta su Windows: che cosa si sa e che cosa manca

**Rilevato il 18/11/2026**: il pilota usa il **nuovo Outlook per Windows** (versione 1.2026.1103.200, client 20261106001.18, WebView2 157.0.4341.46). È l'applicazione costruita su WebView2, non l'Outlook classico (Win32).

Che cosa ne segue:

| # | Domanda | Risposta | Conseguenza |
|---|---|---|---|
| P1 | Outlook classico o nuovo | **Nuovo** | Non c'è un archivio locale in un formato documentato (niente file OST o PST) e non c'è l'automazione sul PC (COM, MAPI) su cui si appoggiava il classico. Le strade «leggere il file» e «chiedere a Outlook» sono chiuse |
| P2-P4 | Tipo di account, dove sta l'archivio, Outlook aperto | Non più pertinenti | Riguardavano il file OST |
| P5 | Che cosa permette l'azienda | **Aperta: è la richiesta all'IT** (`docs/richiesta-it-posta.md`) | Restano tre strade, tutte da far dire all'IT: permesso delegato `Mail.Read` di Microsoft Graph sull'app di accesso di Octo; Outlook classico sul PC del pilota; IMAP |
| P6 | Le cartelle del progetto in Outlook | Da guardare con il pilota | Le regole di Octo (parole chiave, indirizzi, cartelle) valgono come sul Mac qualunque sia la strada |

Deciso dal PM il 18/11/2026: **non si costruisce nulla finché l'IT non risponde.** La strada di Graph rimetterebbe in discussione una scelta scritta in `docs/identita-e-login.md` («all'IT si chiede la sola identità: nessun permesso su posta o calendario»): la si riapre solo con la risposta in mano.

Esito che chiude: la risposta dell'IT scritta qui, con la strada scelta. Solo allora si stima il lettore. Fino ad allora su Windows la posta non si legge, e con lei mancano le mail e le riunioni di «Oggi».

## R6c — Esiti della prova da zero

Ciò che il codice chiude e solo la prossima prova sul progetto reale può confermare. I rilievi sono in `docs/esiti-prova-deem.md`.

| # | Che cosa | Come | Esito atteso | Stato |
|---|---|---|---|---|
| R6c.1 | Una richiesta a Claude sopravvive al cambio di sezione (rilievi 4, 20) | In «Chiedi» una domanda lunga, poi «Commessa» e ritorno; lo stesso con una stima in «Deliverable» | Accanto alla sezione la rotella «Claude sta lavorando qui»; al rientro la risposta o la bozza ci sono | da fare |
| R6c.2 | «Sintesi» e «Fatturazione» si caricano su una commessa che parte da zero (rilievi 21, 22) | Stato dell'app vuoto, apri «Commessa» con il cronometro | La riga di attesa nomina il mese e il conto («mese 3 di 12»); alla fine le cifre. **Scrivere quanto dura**: sul progetto reale non è stato misurato, perché la lettura passa dalla credenziale di NetSuite. Se si ferma, la pagina dice perché e «Riprendi la lettura» chiede solo i mesi che mancano | da fare |
| R6c.3 | Il dettaglio di una voce di «Adesso» si apre sotto la voce (rilievi 8, 9) | Clic su una voce di «Adesso» | Il dettaglio compare sotto la riga; «Perché contano oggi» è chiuso all'apertura | da fare |
| R6c.4 | Dove va il tempo di una stima (rilievo 20) | Scrivi una stima vera; leggi accanto ai tempi «ultimo giro: scrittura … s, controllo delle fonti … s, rilettura critica … s» | La bozza si legge prima dei rilievi. **Scrivere i tre tempi**: dicono se la lentezza è di chi scrive o della rilettura, e se serve altro | da fare |
| R6c.5 | «Oggi» mostra solo ciò che tocca al PM (rilievi 7, 12) | Apri «Oggi» sul progetto reale | In «Il punto» e in «Da tenere d'occhio» restano le voci tue; quelle di altri sono dietro una riga di conteggio. **Dire se la regola taglia troppo o troppo poco**: un punto è tuo se non ha nome o ha il tuo; una conversazione non tocca a te se è rivolta a un altro, se ha già risposto un collega o se non chiede nulla | da fare |
| R6c.6 | Le riunioni si agganciano al progetto giusto (rilievi 7, 11) | Una settimana di calendario e di Verbale con i due progetti aperti | Nessuna riunione di un altro progetto in «Oggi»; le dubbie in «Da assegnare» con la frase di Claude. **Contare quante finiscono in «Da assegnare»**: se sono molte, la regola è troppo stretta. Serve che in «Persone e calendario» ci siano le persone del progetto: senza, Octo tiene tutte le riunioni come prima | da fare |
| R6c.7 | La notifica arriva quando una voce entra in «Adesso» (rilievo 6) | Build non firmata, Octo in secondo piano, una mail importante in arrivo | La notifica di macOS compare. Se no: Impostazioni di Sistema → Notifiche → Octo, e in «Impostazioni di «Oggi»» l'opzione è accesa (nasce accesa); se il permesso è negato Octo lo scrive sotto l'opzione | da fare |
| R6c.8 | L'email dà del tu a chi il PM dà del tu (rilievo 16) | Un'email a una persona a cui hai già scritto dandole del tu, senza toccare «Tu / lei»; poi con «Tu / lei» fissato | Nel primo caso Claude segue le tue mail già mandate (è un'istruzione: **dire se la rispetta**); nel secondo segue il campo, sempre | da fare |
| R6c.9 | Rilettura critica breve e correggibile un rilievo alla volta (rilievi 17-19) | Una bozza vera con almeno due rilievi; «Correggi questo» su uno | Rilievi di una frase; dopo la correzione cambia solo quel passo (**confrontare il resto del testo**: è Claude a doverlo lasciare com'è); il campo generale è precompilato | da fare |
| R6c.10 | Un verbale entra da solo nel progetto giusto con la regola nuova | Verbali di una settimana | Un verbale entra quando un solo progetto ha una sua persona fra i partecipanti. **Guardare se entra qualcosa che non c'entra** (una riunione su altro a cui partecipa una persona del progetto): si toglie da «Riunioni» → «Sposta», e se succede spesso la regola va stretta | da fare |
| R6c.11 | Una risposta costruita su un file allegato (rilievo 15) | In «Chiedi» allega un Word o un PDF e fai una domanda che solo quel file sa; poi la stessa con «Con calcoli» su un Excel allegato | La risposta cita l'allegato e la citazione risulta controllata. **Dire se con «Con calcoli» l'allegato si legge**: il recinto non è stato provato sugli allegati | da fare |
| R6c.12 | «Con calcoli» si capisce (rilievo 14) | Leggi la «i» accanto all'opzione | Sai dire quando accenderlo senza chiedere | da fare |
| R6c.13 | Le fonti si leggono dentro Octo (rilievo 1) | Apri una citazione di una mail, di una riunione e di una pagina del progetto | Il testo è impaginato e parte dalla frase citata, evidenziata. **Dire se una fonte lunga si legge bene** e se serve altro oltre al paragrafo evidenziato | da fare |
| R6c.14 | Le sigle delle trascrizioni tornano alla forma giusta (rilievo 3) | «Chiedi a Claude le coppie» sul progetto reale; approva quelle giuste; rileggi le riunioni | Le coppie proposte sono sensate; dopo la lettura le trascrizioni hanno la forma giusta. **Guardare se una coppia cambia parole che non c'entrano**: vale la parola intera, senza guardare maiuscole | da fare |
| R6c.15 | Logo e icona (rilievo 2) | Guardare l'app installata nel Dock e nel Finder | Il polpo è l'icona. È il PNG da 256 punti ingrandito: **se sgrana serve l'originale a risoluzione piena** | da fare |
| R6c.16 | Colonne e previsionale (rilievi 5, 23, 24) | Allarga le colonne che ti servono; apri «Calcolo e dettagli» e «Dati che mancano» sul mese vero | Le larghezze restano; il modulo sotto la riga è compatto; l'elenco di ciò che manca si legge | da fare |

## R6d — Esiti della seconda prova

Ciò che il codice chiude dopo la seconda prova sul progetto reale (build R6c) e che solo la prossima prova può confermare. I rilievi e gli esiti sono in `docs/esiti-seconda-prova.md`.

| # | Che cosa | Come | Esito atteso | Stato |
|---|---|---|---|---|
| R6d.1 | Riunioni fuori squadra (rilievo «Il punto») | «Fonti» → «Leggi ora» sulle riunioni, poi «Oggi» → «Leggi ora» | Le riunioni registrate con partecipanti noti e nessuno della squadra escono da `_octo/riunioni/` con i loro punti e stanno in «riunioni da assegnare» con «non partecipa nessuno della squadra»; in «Il punto» non c'è più alcun punto di un altro progetto | da verificare |
| R6d.2 | La squadra decide | Controllare «Persone e calendario»: ci sono tutte le persone del fornitore e del cliente che partecipano alle riunioni del progetto | Le riunioni vere del progetto restano in agenda; quelle finite fra «da assegnare» per una persona mancante rientrano aggiungendola alla squadra o con «È di questo progetto» | da verificare |
| R6d.3 | Punti senza responsabile | «Chiudi la giornata» su una riunione registrata | I punti che nessuno ha preso non sono in coda come tuoi: stanno fra quelli «di altri»; al massimo 6 punti nuovi per chiusura | da verificare |
| R6d.4 | Colonne | Trascinare il bordo destro di un'intestazione in Sintesi, Fatturazione, Cruscotto, previsionale | Si muove solo quella colonna, la tabella scorre di lato se serve, la larghezza resta al ritorno; doppio clic la toglie | da verificare |
| R6d.5 | Logo in tema scuro | Passare al tema scuro | Il polpo si legge, su una tessera chiara | da verificare |
| R6d.6 | Deliverable in scrittura | Lanciare una stima, premere «Nuovo deliverable» | In testa all'elenco «<tipo> · In scrittura…» riporta al modulo compilato | da verificare |
| R6d.7 | Chiedi | Una conversazione nuova, una domanda pronta, un allegato, «Con calcoli», una conversazione di ieri | Pagina a chat come in `demo/75`; nulla di ciò che c'era è andato perso | da verificare |
| R6d.8 | Rilettura critica | Una mail al cliente vera | Al massimo 5 rilievi di una riga; «Visto» e «Correggi» sotto ciascuno; nessun elemento fuori scala | da verificare |
| R6d.9 | Catalogo | Aprire «Deliverable» | «Memoria del progetto» a parte con la sua spiegazione; «Storia con criteri di accettazione» | da verificare |
| R6d.10 | Ticket su Jira | «Allineamento dello sprint» → «Crea su Jira i ticket mancanti…» → spuntarne uno → conferma | Il ticket esiste sul Jira interno nel progetto scelto, con `[prefisso id]` nel titolo e il tipo giusto; `_octo/.lavori/allineamento/scritture.json` lo riporta; un secondo tentativo non lo ricrea. Se il token non può creare issue: «Jira lo ha rifiutato» e nulla è scritto | da verificare |
| R6d.11 | Glossario su note e riepilogo | Aggiungere una coppia, «Leggi ora» sulle riunioni | La forma giusta è anche in `notes.md` e `report.md` delle riunioni già lette | da verificare |

## A0 — richieste all'IT (piano del server)

Il testo è in `richiesta-it-server.md`. Finché una risposta manca, gli incrementi che ne dipendono si chiudono nel codice contro i sistemi finti e risultano «codice chiuso, criterio da verificare».

| # | Che cosa serve | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A0.1 | La richiesta è partita | Completa le parti fra parentesi quadre di `richiesta-it-server.md` e mandala | Data di invio scritta qui | da fare |
| A0.2 | Registrazione Entra: scope dell'API, ritorno della web app, ruolo dei responsabili di BU | Risposta dell'IT al punto 1 | Identificativi scritti nella configurazione del server (non nel repository); serve ad A2, A3, A8 | in parte, 23/11/2026: la registrazione c'è (client pubblico, scope `octo.access`, token in versione 2, claim `acct`, ritorno `http://localhost`) e gli identificativi sono noti, fuori dal repository. Mancano il ritorno della web app (serve il nome dell'host) e il ruolo dei responsabili di BU |
| A0.3 | Host dei container e punto di lettura di DWSI | Risposta al punto 2 | Nome host e rete noti; serve alla prima installazione e ad A8 | da fare |
| A0.4 | Tracker dei clienti raggiungibili dall'host | Risposta al punto 3 | Elenco di ciò che si raggiunge e di ciò che no; serve ad A7 | da fare |
| A0.5 | Provider del modello approvato per i dati dei clienti, e contratto | Risposta al punto 4 | Provider e tetto di spesa noti; fino ad allora il motore sul server gira solo su «Aurora» | da fare |

## A1 — prove d'arresto

Esiti in `prove-arresto.md`.

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A1.1 | S4: accesso Entra vero da un telefono non gestito | Dopo la risposta dell'IT (A0.2): apri la web app dal telefono personale ed entra | Si entra, oppure è scritto quale regola dell'accesso condizionato lo impedisce | da fare |
| A1.2 | S3 su un Entra vero: il token di accesso ha la forma attesa | Con la registrazione dell'API: entra dal desktop e dal browser, poi guarda destinatario (`aud`), emittente (`iss`), permesso (`scp`) e ruoli (`roles`) del token | Il verificatore di Octo lo accetta senza modifiche; se no, è scritto che cosa differisce | in parte, 23/11/2026: con l'accesso del desktop (`node deploy/prove/entra.ts`) il verificatore accetta il token senza modifiche: `ver` 2.0, `iss` del tenant, `aud` uguale all'ID del client (non all'URI `api://…`), `scp` `octo.access`, nessun ruolo. Finché il manifesto non chiede la versione 2 il token esce in versione 1 ed è rifiutato. Dal browser non provato |
| A1.3 | S2 sull'host vero: la sandbox parte nel container | Sull'host dei container: `bash deploy/prove/run.sh sandbox` | Parte con il profilo del recinto e `systempaths=unconfined` (terza riga dell'uscita), o è scritto che non parte | sospesa il 21/11/2026: sul server i calcoli non sono offerti (quarto esito di S2), quindi la sandbox non serve sull'host |
| A1.4 | S1 con la credenziale a consumo del pilota | Con `OCTO_LLM_API_KEY` del provider scelto: `bash deploy/prove/run.sh s1` | La prova passa con `credential: provider`; il costo della domanda è confrontato con quello fatturato | da fare |

## A2 — scheletro del server

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A2.1 | Il server accetta i token dell'Entra vero | Dopo la registrazione dell'API (A0.1): server avviato con autorità, organizzazione e destinatario veri; chiedi `/api/projects` con il token di un PM | 200 con i suoi progetti; con il token di un'altra app o di un altro tenant 401 o 403 | in parte, 23/11/2026: con `node deploy/prove/entra.ts` un server avviato con autorità, organizzazione e destinatario veri risponde 401 senza token e 200 con il progetto sintetico «Aurora» e la sua pagina «Oggi» al token del PM. Non provati il token di un'altra app e quello di un altro tenant |
| A2.3 | Il nome d'accesso è l'indirizzo che NetSuite conosce, e gli ospiti sono marcati | Con l'Entra vero: guarda `preferred_username` e `acct` nel token di un PM e di un ospite (chiede il claim facoltativo `acct` nella registrazione dell'API) | `preferred_username` del PM è l'indirizzo del project manager in NetSuite; il PM ha `acct: 0`; l'ospite ha `acct: 1` ed è rifiutato; senza il claim nessuno entra | in parte, 23/11/2026: il token del PM porta `preferred_username` (da cui Octo ricava l'indirizzo; `email` e `upn` non ci sono) e `acct: 0`. Non confrontato con l'indirizzo in NetSuite; nessun ospite provato |
| A2.2 | I container sull'host vero | Sull'host: `docker compose --env-file <file> -f deploy/compose.yml up -d --build --wait`, dietro il reverse proxy dell'host | `db` e `server` sani; `/health` risponde in HTTPS dall'indirizzo pubblicato | da fare |

## A3 — interfaccia condivisa

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A3.1 | La web app su un telefono vero | Dopo A2.2: apri l'indirizzo pubblicato dal telefono, entra, apri «Oggi»; poi «Aggiungi a Home» | «Oggi» si legge senza scorrere di lato; l'app installata si apre a tutto schermo | da fare |
| A3.2 | L'accesso dal browser sull'Entra vero | Con la registrazione della web app (applicazione a pagina singola, ritorno all'indirizzo pubblicato con la barra finale): entra dal browser | Si entra e `/api/session` dice chi sei; se no, è scritto che cosa l'Entra vero chiede di diverso (CORS, forma del ritorno) | da fare |

## A6 — motore sul server

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A6.1 | Una domanda con il modello vero, pagata a consumo | Con `OCTO_LLM_API_KEY` del provider: `docker compose … up`, importa «Aurora», chiedi dalla web app | Risposta con citazioni verificate; in `llm_usage` una riga con modello, token e costo dichiarati dalla corsa; è scritto il costo medio di una domanda | da fare |
| A6.2 | La chiave a consumo non arriva a ciò che una corsa esegue | Con `OCTO_LLM_API_KEY`: `bash deploy/prove/run.sh s2` (la prova ostile cerca la credenziale nell'ambiente) | `credential_in_environment: false` anche con la chiave a consumo. Riguarda solo le corse con calcoli, che sul server oggi non sono offerte | da fare |
| A6.3 | La vista della corsa su un progetto di misura vera | Su un progetto sintetico di qualche migliaio di file, sul volume del server | Il tempo per aprire la vista è scritto; i collegamenti fisici funzionano sul volume (altrimenti i file sono copiati, ed è scritto quanto costa) | da fare |
| A6.4 | Tetto del mese e quota riservata del pilota | Dopo A6.1, con il costo medio vero | Sono scritti i valori di `OCTO_LLM_MONTHLY_CAP_USD` e `OCTO_LLM_RESERVATION_USD` scelti per il pilota (oggi 50 e 0,5 dollari, non misurati) | da fare |

## A7 — letture a PC spento

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A7.1 | Il worker raggiunge i tracker veri | Dall'host dei container: una credenziale vera di Jira data all'API, poi una lettura | Lo stato è `read` e i ticket sono nella cartella sul server; se la rete dell'host non esce verso Atlassian o Azure DevOps, è scritto che cosa aprire | da fare |
| A7.2 | Azure DevOps e Confluence dal server | Come A7.1, con un PAT di Azure DevOps e un token di Confluence | Le tre fonti si leggono; per ciascuna è scritto con quale account si entra | da fare |
| A7.3 | Il cambio di stato sul Jira interno vero | Su un ticket di prova: proposta, conferma, rilettura | Il ticket cambia stato e l'esito registrato è `done`; il token usato ha solo i permessi che servono | da fare |
| A7.4 | La chiave principale sull'host | Con l'IT: dove sta `OCTO_MASTER_KEY` (archivio dei segreti dell'host), chi la può leggere, come si ruota | È scritto dove sta e che non è nelle copie del database; provata una rotazione, o scritto che le persone ridanno le credenziali | da fare |

## A8 — sistema aziendale e BU

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A8.1 | Il lettore remoto sul warehouse vero | Sull'host nella rete del DWSI, con l'utente di sola lettura: `docker run --rm --env-file … octo-remote` | Per un progetto vero: `published`, i file nella cartella sul server e gli indicatori che tornano con NetSuite | da fare |
| A8.2 | La titolarità letta dal warehouse | Dopo A8.1: confronta i titolari scritti dal lettore con i project manager di NetSuite | Coincidono; è scritto che cosa succede ai nomi ambigui (omonimi), che oggi non danno titolarità | da fare |
| A8.3 | L'host del lettore esce verso il server e non riceve nulla | Con l'IT: regole di rete dell'host | È scritto che esce solo verso il warehouse e verso Octo; la chiave `OCTO_PUBLISHER_KEY` sta nell'archivio dei segreti dei due host | da fare |
| A8.4 | Il ruolo di responsabile di BU in Entra ID | Con l'IT: ruolo dell'app `Octo.Bu.<nome>` assegnato a un gruppo; entra una persona del gruppo | Il token porta il ruolo; la persona vede gli indicatori dei progetti di quella BU e 403 sul resto | da fare |

## A9 — desktop come client

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A9.1 | L'app desktop contro il server vero | Con `serverUrl` e `apiScope` in `accesso.json` e l'accesso dell'organizzazione: apri l'app | I progetti condivisi compaiono accanto a quelli del computer; «Oggi» e «Chiedi» di uno condiviso rispondono dal server; uscendo e rientrando il token si rinnova da solo | in parte, 23/11/2026: con l'Entra vero e un server avviato su questo computer (`http://127.0.0.1`, progetto sintetico «Aurora») l'app desktop entra da sola al riavvio, mostra il progetto condiviso e apre «Oggi» dal server. La prova ha trovato tre difetti, corretti: la finestra chiedeva l'accesso mentre la sessione si rinnovava, l'indirizzo del server era negato prima dell'accesso, l'unione dei progetti non reggeva l'oggetto che Electron espone alla pagina. Non provati: un server in HTTPS su un host vero, progetti locali e condivisi insieme, «Chiedi» |
| A9.2 | Condividere un progetto vero di prova | Da «Fonti» → «Condivisione», con una commessa di prova | Il progetto nasce sul server; dopo la lettura successiva del lettore remoto i titolari sono quelli di NetSuite | da fare |
| A9.3 | La posta dei canali dedicati su un progetto vero | Su un progetto con cartella di posta o indirizzi dedicati: guarda che cosa sale e che cosa è proposto | Sale solo la posta dei canali dedicati; è scritto quante mail restano proposte in una settimana, per capire se la regola regge | da fare |

## A10 — export e riconciliazione

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A10.1 | Le notifiche vere di Freshservice | Su dieci mail di notifica vere condivise da un progetto: `POST …/ticket-notifications` | Per ognuna: il ticket è riconosciuto dall'oggetto e i campi dal testo, o è scritto quale forma hanno davvero (e le righe di `eventOfNotification` da cambiare) | da fare |
| A10.2 | Un export vero di un tracker di un cliente | Carica un export vero con la sua mappatura | Anteprima e scarti tornano con il file; è scritto quali colonne servono e in che formato è la data | da fare |
| A10.3 | La precedenza giusta per un progetto vero | Con il PM di un progetto che ha tracker ed export: guarda le discrepanze di una settimana | È scritto a quale fonte credere per ogni campo, e se la regola «vale l'ultima cosa detta dal tracker» regge | da fare |

## A11 — deliverable e SAL

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| A11.1 | Un SAL con il modello vero | Con `OCTO_LLM_API_KEY`: chiedi un SAL di un progetto di prova dalla web app | La bozza arriva con citazioni verificate e rilettura critica; è scritto quanto costa una scrittura (bozza più rilettura) e quanto riservare | da fare |
| A11.2 | Le evidenze «per il cliente» di un progetto vero | Con il PM: quali file del progetto possono andare al cliente | È scritto come si decide (per cartella? per fonte?) e se dirlo file per file regge; oggi ogni file è interno finché non si dice altro | da fare |
| A11.3 | L'approvazione da un telefono vero | Dopo A3.1: approva un SAL di prova dal telefono | Si legge e si approva senza scorrere di lato; il Word scaricato si apre | da fare |
| A12.4 | I costi per persona fuori dalla cartella, sul warehouse vero | Dopo la prima lettura del lettore remoto sul DWSI vero: cerca `laborcost` nei file della cartella del progetto sul server; apri «Commessa» da titolare e da responsabile di BU | Nessun file della cartella porta il costo di una persona; la scheda mostra costi e margini al titolare; il responsabile di BU riceve 403 sulla scheda. Se una lettura precedente ad A12.4 avesse già pubblicato file con i costi, vanno tolti dalla cartella e dalle revisioni | da fare |
| A12.5 | Il commento del cruscotto con il modello vero | Con `OCTO_LLM_API_KEY` e un tracker letto dal server: chiedi il commento di un periodo e un sollecito dalla web app | Le frasi citano solo numeri del cruscotto; il sollecito si copia e non viene inviato; nel registro d'uso c'è una riga con scopo `advice` e il suo costo; è scritto quanto riservare per una richiesta di questo tipo (oggi la stessa riserva di una domanda) | da fare |
| A12.6 | La valutazione di «Oggi» con il modello vero e posta vera di prova | Con `OCTO_LLM_API_KEY` e un progetto condiviso con posta nel canale dedicato: chiedi la valutazione dalla web app | Le mail sono pesate con citazione verificata; nel registro d'uso una riga `advice` somma le chiamate; è deciso con il pilota se la valutazione debba restare solo su richiesta o partire una volta al giorno | da fare |
| A12.7 | Il registro dei rischi in due | Con il pilota: titolare e delegato aprono il registro dello stesso progetto condiviso e lo cambiano nello stesso momento; uno chiede i candidati a Claude col modello vero | Nessuna modifica si perde quando toccano rischi diversi; è deciso se serve il confronto delle versioni come per i punti aperti; i candidati arrivano con fonte verificata | da fare |
| A12.8 | «Ore» dal server su Jira e DWSI veri | Dopo una lettura del lettore remoto e una del worker su un progetto condiviso vero: apri «Commessa → Ore» sul mese precedente da titolare | Il confronto ha entrambe le parti; i nomi delle persone coincidono o si sistemano con i nomi equivalenti; è deciso con il pilota quanti mesi indietro il server debba leggere le ore del tracker | da fare |
| A12.9 | Il previsionale dal server contro il foglio dell'amministrazione | Con il pilota, su un progetto condiviso vero e un mese chiuso: confronta il previsionale del server con quello che il desktop calcola in locale per lo stesso progetto | Le righe coincidono; è deciso se il foglio dell'amministrazione debba potersi compilare e scaricare anche dal server | da fare |
| A12.10 | Le riunioni in dubbio su un progetto condiviso vero | Con la posta del progetto condivisa dal canale dedicato: apri «Oggi» dalla web app con un invito che la regola non sa attribuire | La riunione aspetta da parte; dirla «del progetto» o «di altro» la sistema e vale solo per chi l'ha detto; è deciso come portare la chiusura della giornata sul server | da fare |
| A12.11 | La chiusura della giornata con un desktop e il modello veri | Con un desktop che importa da Verbale su un progetto condiviso e `OCTO_LLM_API_KEY`: registra una riunione di prova, aspetta la condivisione, chiedi la chiusura dalla web app | La riunione nuova arriva sul server senza gesti; i punti si chiudono solo su parole che stanno nel verbale; è deciso con il pilota se trascrizioni e verbali possano stare sul server per tutti i delegati | da fare |
| A12.12 | Gli indirizzi che il server può chiamare per una fonte | Con l'IT: leggi come i connettori di Jira, Azure DevOps e Confluence controllano l'indirizzo configurato, e prova dal desktop a condividere un progetto la cui fonte punta a un indirizzo interno | Il server non chiama indirizzi fuori da quelli ammessi; è scritto l'elenco degli indirizzi ammessi e chi può cambiarlo; solo dopo si decide se la configurazione delle fonti si può fare dalla web app | da fare |
| A12.12b | Un export vero del tracker dalla web app | Con il PM: carica un export CSV vero di Jira o Azure DevOps da «Impostazioni → Ticket», anche dal telefono | L'anteprima dice righe lette e scartate prima di tenere nulla; le discrepanze mostrate sono vere; la tabella si legge senza scorrere la pagina di lato | da fare |

## A13 — Brainy e Galley

| # | Che cosa | Come | Che cosa deve risultare | Stato |
|---|---|---|---|---|
| A13.1 | Il login vero a Brainy e a Galley dal server | Con `OCTO_PUBLIC_URL` impostato: «Collega Brainy» e «Collega Galley» da «Impostazioni» di un progetto condiviso | Il browser torna su Octo e la fonte risulta collegata; dopo un'ora la lettura riesce ancora (rinnovo); è scritto se la registrazione accetta l'indirizzo di ritorno del server | da fare |
| A13.2 | Lo spostamento di una riga fra collection | Nel workspace `demo-integration`: una riga di prova con proprietà e una sottopagina, spostata con `move_page` in una collection creata con `like` | Stesso id, stesse proprietà, sottopagina al suo posto | da fare |
| A13.3 | I gruppi e che cosa vede un altro PM | Crea in Brainy un gruppo per cliente (Impostazioni → Gruppi), crea lo spazio da Octo, entra con un utente del solo gruppo | L'utente vede il suo spazio e non l'archivio né gli altri spazi | da fare |
| A13.4 | Lo smistamento sui dati veri | Prova a vuoto dalla pagina Fonti su DEEM e Petrolvalves, poi lo smistamento vero | L'elenco contiene solo riunioni del progetto; nessun colloquio, 1:1 o riunione di altri clienti; dopo lo smistamento Logbook assegna ancora bene il progetto alle riunioni nuove | da fare |
| A13.5 | Che cosa vede un PM in Galley | Dopo l'utente PM su Galley: «Collega Galley» con quell'utente | L'elenco delle collection è quello che il PM deve vedere | da fare |
| A13.6 | I test con Postgres degli incrementi A13 | Con Docker acceso: `pnpm db:setup && pnpm test:coverage` | `apps/server/test/linked.test.ts` verde (login dal browser, sigillo, rotte, lettura nel registro); copertura ≥ 80% | da fare: il 4/12 Docker era spento |
| A13.7 | La forma delle risposte di scrittura di Brainy | Durante A13.2: guarda che cosa rispondono `create_space`, `create_collection` e `move_page` | Octo ne legge l'id (oggi accetta `page_id`, `collection_id` o `id`) | da fare |
| A13.8 | `edited_at` di una riga quando cambia solo la sua sottopagina | Aggiungi la trascrizione a una riunione già letta e rileggi | La riga torna fra quelle cambiate, oppure la trascrizione compare alla lettura completa del giorno dopo | da fare |
| A13.9 | Le riunioni tolte restano nel registro delle evidenze | Togli una riunione dallo spazio e rileggi | La cartella non c'è più; nel registro la riga resta (le acquisizioni parziali non tolgono): decidere se serve toglierla | da decidere |
| A13.10 | Il rinnovo del token fra server e worker | Con il server e il worker accesi, un'ora dopo il login: «Leggi ora» mentre il worker legge | Nessuno dei due perde l'accesso (chi perde la corsa rilegge il token nuovo) | da fare |

## Triage della posta in «Oggi» (demo 136, ramo `fix/oggi-triage-posta`)

Il codice è provato su «Aurora» con Claude finto. Ciò che segue si può dire solo sui progetti reali, con Claude vero: quanto bene Claude legge le mail vere, e quanto costa. Prima di installare la versione nuova apri «Oggi» su ogni progetto e salva la pagina di prima: uno screenshot di «Da fare oggi», di «Da tenere d'occhio» e dell'elenco «Messe da parte», e il numero accanto a «Oggi». Dopo l'installazione premi «Valuta di nuovo tutte» (i giudizi salvati non hanno i campi nuovi e vanno riletti: è una valutazione intera, consuma quota) e confronta.

| # | Che cosa provare | Come | Esito che chiude | Esito |
|---|---|---|---|---|
| TP.1 | Nessuna riga «Da seguire» in pagina né nel conteggio (R1) | Confronta «Da tenere d'occhio» e il numero accanto a «Oggi» prima e dopo | Dopo: nessuna riga «Da seguire»; le stesse conversazioni sono in «Messe da parte» come «Non tocca a te», con il motivo | da fare |
| TP.2 | Nel dubbio, fuori: nessuna richiesta vera persa (R2) | Scorri «Messe da parte» → «Non tocca a te» e «Claude: non chiede un'azione» | Nessuna mail a cui dovevi davvero rispondere è lì. Se ce n'è una: scrivi qui che cosa diceva (senza testo del cliente) e come ti nominava: è il caso che il prompt non coglie | da fare |
| TP.3 | Meno rumore in «Da rispondere» (R2) | Conta le righe «Rispondi a…» prima e dopo | Dopo sono meno, e quelle rimaste chiedono davvero qualcosa a te | da fare |
| TP.4 | Mail risolte da un collega (R3) | Cerca in «Messe da parte» le righe «Risolto da <nome>» e apri la mail di risposta | Per ognuna la frase citata è nella risposta del collega e la risposta dà davvero quanto richiesto. Nessun «ci guardo» o risposta a metà fra le risolte | da fare |
| TP.5 | Chi conta come collega (R3, R7) | «Impostazioni» → «Persone e calendario» | Le persone del fornitore che rispondono al cliente sono in elenco dal lato del fornitore: solo le loro mail possono risolvere una riga o chiudere un open point. Il nome nella mail e quello in elenco devono coincidere (in qualunque ordine) e la mail deve venire da un dominio dei tuoi indirizzi: controlla se un consulente che scrive da un altro dominio resta escluso, e se ti serve | da fare |
| TP.6 | Rigiudizio su mail nuova (R4) | Aspetta una mail nuova in una conversazione già giudicata; il giorno dopo, o con «Aggiorna la valutazione», guarda il giudizio | Il giudizio è rifatto e tiene conto della mail nuova | da fare |
| TP.7 | Una mail arrivata a giornata iniziata viene letta subito (R2, R4; deciso il 01/12/2026) | Arriva una mail a molti dopo la valutazione del mattino; aspetta la lettura successiva della posta | Alla lettura la pagina chiede da sola la valutazione, una volta per quella mail; poi la mail è in pagina o fra le messe da parte con il motivo di Claude. Conta quante valutazioni partono in una giornata: ognuna rifà anche «Perché contano oggi» e le cose da portare alle riunioni | da fare |
| TP.8 | Mail fatta che non torna (R5) | Segna «Fatto» una mail a cui hai risposto fuori da Octo; guarda la pagina dopo quattro giorni lavorativi | Non è tornata. Torna solo se nella conversazione arriva una mail nuova, con la nota che lo dice | da fare |
| TP.9 | «In attesa di risposta» con data (R6) | Scrivi a un cliente una domanda con «entro <giorno>»; guarda «Da tenere d'occhio» quel giorno | La riga compare da quel giorno con «Avevi chiesto una risposta entro il …». Una mail senza data compare dopo tre giorni lavorativi. Controlla una mail con «entro venerdì» senza numero: la data letta da Claude è quella giusta? | da fare |
| TP.10 | «In attesa di risposta» finisce (R6) | Una tua domanda senza risposta da più di 14 giorni | Non è più in pagina | da fare |
| TP.11 | Open point chiuso da una mail (R7) | «Il punto» → «Chiusi dal …» | I punti «da una mail di un collega» sono chiusi a ragione, con la frase della mail. Un punto letto chiuso su una frase non trovata è rimasto aperto, con la domanda per te | da fare |
| TP.12 | Quota | «Valutazione di Claude»: tempo di una valutazione prima e dopo | Annota la durata. Dopo, Claude legge anche le altre mail della conversazione, e ci sono due domande in più: la data delle tue mail in attesa (modello piccolo) e gli open point nelle mail dei colleghi | da fare |
| TP.13 | Lo stesso triage su un progetto condiviso (server) | Su un progetto condiviso con il motore del server: «Oggi» dal web, «Aggiorna la valutazione» | Valgono le stesse regole del desktop: «Risolto da …», data delle tue mail in attesa, open point chiuso da una mail di un collega alla versione letta (un punto cambiato da un'altra persona nel frattempo resta com'è). Provato solo con il fornitore finto dei test | da fare |

Non verificato dal codice: le demo 29, 32 e 33 e i giri `pnpm e2e*` descrivono in parte la pagina di prima (righe «Da seguire» in «Da tenere d'occhio»); i copioni hanno una nota, i giri e2e non sono stati rilanciati.
