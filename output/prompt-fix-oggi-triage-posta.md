# Prompt — bugfix del triage della posta in «Oggi»

Requisiti concordati il 01/12/2026. Da dare a una nuova sessione, che parte da `main`.

---

Correggi il triage della posta nella sezione «Oggi» di Octo. Parti da `main`, su un ramo
`fix/oggi-triage-posta`. Segui CLAUDE.md del progetto. Non toccare i miei progetti reali in
~/Documents/Projects/ né lo stato dell'app in ~/Library/Application Support/Octo: test e demo
solo su dati sintetici (progetto «Aurora», sistemi finti di demo/lib).

PROBLEMA
«Oggi» fa troppo rumore sulla posta: mostra mail che non mi chiedono nulla, mail già risolte da
un collega, mail che ho segnato come fatte e che tornano, e mail «da seguire» che non mi servono.

COME FUNZIONA OGGI (verifica leggendo, prima di cambiare)
- packages/domain/src/mail/thread.ts — mailThreads: quali mail aspettano; `answered_by_own` scatta
  per qualunque mail successiva di una persona della squadra, senza leggerne il contenuto.
- packages/infrastructure/src/claude/today-judge.ts — MAIL_JUDGE_PROMPT: dice due volte «nel
  dubbio è del PM»; riceve solo l'ultima mail della conversazione.
- packages/application/src/today.ts — `unjudged` e judgeMails: una mail giudicata non si rilegge.
- packages/domain/src/today/mail-signals.ts — mailItems: righe mail_reply, mail_follow, mail_waiting.
- packages/domain/src/today/decisions.ts — comesBack: una riga segnata fatta torna dopo
  DONE_GRACE_WORKDAYS se è ancora lì.
- packages/domain/src/today/open-points.ts — open point, chiusura con citazione, `signalKey`.

REQUISITI
R1. Nessuna riga mail_follow in pagina né nel conteggio. Le mail seguite restano nell'elenco
    delle righe messe da parte, con il motivo.
R2. Nel dubbio, fuori: in «da rispondere» solo ciò che chiede chiaramente qualcosa a me (unico
    destinatario, nominato, o richiesta palesemente mia). Rovescia i due «when in doubt» del prompt.
R3. Se una persona della squadra del progetto ha risposto con quanto richiesto, la riga è
    risolta. Lo dice Claude leggendo la richiesta e le mail successive della conversazione; il
    codice verifica la citazione nella mail di risposta. Risposta parziale o «ci guardo»: la riga
    resta. Citazione non trovata: non si toglie nulla. In elenco: «risolto da <nome>».
R4. Una mail già giudicata si giudica di nuovo quando nella conversazione arriva una mail più
    recente del giudizio.
R5. Una mail «da rispondere» segnata come fatta non torna dopo i giorni di grazia: torna solo se
    nella conversazione arriva una mail nuova.
R6. «In attesa di risposta»: se la mia mail chiede una risposta entro una data, la riga compare
    da quel giorno; altrimenti dopo 3 giorni lavorativi (packages/domain/src/workdays.ts). Smette
    dopo 14 giorni. La data la propone Claude con citazione verificata; senza giudizio vale la
    regola dei 3 giorni lavorativi.
R7. Una mail di un collega che risolve un open point del registro lo chiude, con le regole della
    chiusura della giornata sulle riunioni: solo su parole trovate nel file, altrimenti resta
    aperto con una domanda per me; mai su un open point che ho modificato nel frattempo.

VINCOLI
- Claude propone, il codice verifica: nessuna riga esce dalla pagina e nessun open point si
  chiude senza una citazione trovata nel file.
- Chi conta come squadra resta quello di oggi (ownPeople in mailThreads).
- I giudizi già salvati senza i campi nuovi si rileggono, come già si fa per addressee/asksAction.
- Non cambiare i segnali non di posta.
- Per ogni requisito: prima un test che fallisce, poi la correzione.

PUNTI LASCIATI A TE, DA DICHIARARE
- Se R3 e R7 stanno nello stesso giro di Claude o in due (costo contro semplicità).
- «Risolto da <nome>» va nell'elenco delle righe messe da parte che esiste già (hiddenItems,
  stato `claude`): di' se serve uno stato nuovo.

CONSEGNA
- Test di dominio e di applicazione per R1…R7; copertura ≥ 80%.
- Demo `demo/86-oggi-triage-posta/` (run.sh, COPIONE.md ≤ 5 minuti, riga in demo/README.md) su
  «Aurora» con Claude finto: una mail risolta da un collega, una risposta parziale, una mail
  dubbia, una segnata fatta, una mia con scadenza, un open point chiuso da una mail.
- Scrivi in docs/verifiche-da-fare.md ciò che va provato sui miei progetti reali con Claude vero:
  io confronto la pagina prima e dopo.
- Dimmi le scelte che hai fatto sui punti lasciati aperti, e cosa non hai verificato.
- Commit sul ramo; niente push né pull request senza che te lo chieda.
