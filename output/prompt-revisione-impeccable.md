# Prompt — revisione dell'interfaccia di Octo con Impeccable

Preparato il 01/12/2026. Da dare a una nuova sessione **dopo** che il bugfix del triage della
posta (`output/prompt-fix-oggi-triage-posta.md`) è entrato in `main`: la pagina «Oggi» cambia con
quel bugfix, e va rivista com'è dopo.

---

Fai una revisione critica dell'interfaccia di Octo con la skill Impeccable. Te lo chiedo in modo
esplicito: per questa sessione la regola di CLAUDE.md che vieta le skill non vale per Impeccable.
Le altre regole di CLAUDE.md restano tutte.

In questa sessione non si cambia codice dell'app: il risultato è un documento con le correzioni
proposte, in ordine, che approvo io prima di qualunque modifica.

DA DOVE PARTI
- Ramo `main` aggiornato. Crea un ramo `docs/revisione-impeccable` per il documento.
- Leggi prima ciò che esiste, per non ripeterlo:
  - `PRODUCT.md` e `DESIGN.md` — che cos'è Octo e come deve apparire: sono il metro della revisione.
  - `.impeccable/design.json` e `.impeccable/audit/` — l'esito dell'ultimo passaggio di Impeccable.
  - `docs/valutazione-interfaccia.md` (15/11/2026), `docs/revisione-ux.md`,
    `docs/claude-design/esito.md` — le revisioni precedenti e ciò che avevano deciso.
- L'interfaccia è in `apps/desktop/src/renderer/`.

COME GUARDI L'APP
- Solo l'app vera, costruita con `pnpm build`, sul progetto sintetico «Aurora» delle demo con il
  Claude finto (vedi `demo/lib/open-today.sh` e gli script `e2e/*.e2e.mjs`, che già la guidano con
  Playwright). Mai i miei progetti in ~/Documents/Projects/ né lo stato dell'app in
  ~/Library/Application Support/Octo.
- Ogni sezione: Oggi, Chiedi, Deliverable, Cruscotto, Commessa (sintesi, fatturazione, ore,
  previsionale), Impostazioni, più accesso, elenco dei progetti e finestre di dialogo.
- Ogni sezione in tema chiaro e scuro, alla dimensione della finestra (1280×860) e a una
  finestra stretta. Guarda anche gli stati che di solito non si fotografano: vuoto, caricamento,
  errore, fonte mai letta, elenco lungo.
- Salva le schermate in `docs/revisione-impeccable/schermate/`.

CHE COSA VALUTI
1. Coerenza con `DESIGN.md`: dove l'app si è allontanata da colori, tipografia, spaziature e
   componenti dichiarati. Indica file e riga.
2. Gerarchia e densità: in ogni pagina, ciò che serve per primo si vede per primo? Dove c'è
   rumore, ripetizione o spazio sprecato?
3. Coerenza fra sezioni: stessi controlli per le stesse azioni, stessi allineamenti nelle tabelle,
   stessi stati vuoti e di errore.
4. Leggibilità e accessibilità: contrasto nei due temi, uso della tastiera, fuoco visibile,
   etichette dei controlli, dimensione dei bersagli.
5. «Oggi» in particolare: dopo il bugfix del triage le righe sono meno e l'elenco delle righe
   messe da parte è il posto dove controllo che Octo non abbia nascosto qualcosa di mio. Deve dire
   a colpo d'occhio perché una mail è lì («risolto da <nome>», «non chiede nulla», «dubbia»).
6. Che cosa è stato fatto delle revisioni precedenti: per ogni punto di
   `docs/valutazione-interfaccia.md` e `docs/revisione-ux.md` di' se è risolto, ancora aperto o
   superato.

VINCOLI
- Critica dentro lo stile di Octo, non un ridisegno: le correzioni ricalcano controlli e stile già
  presenti. Se proponi di togliere o rinominare una schermata, dillo come proposta a parte.
- Ogni osservazione ha una schermata e un riferimento al codice (`file:riga`). Niente giudizi
  senza prova a schermo.
- Distingui ciò che hai visto da ciò che deduci dal codice.
- Niente modelli veri e niente suite complete: basta `pnpm build` e la guida con Playwright.

CONSEGNA
- `docs/revisione-impeccable.md`, in italiano:
  - sintesi in dieci righe;
  - tabella delle correzioni in ordine di importanza, ciascuna con: problema, schermata,
    `file:riga`, correzione proposta, sforzo (piccolo, medio, grande), rischio di rompere altro;
  - le correzioni raggruppate in incrementi che si possono fare e provare uno alla volta;
  - stato dei punti delle revisioni precedenti;
  - che cosa non hai potuto guardare e perché.
- Aggiorna `DESIGN.md` solo se trovi che descrive qualcosa che l'app non fa più: segnalalo, non
  cambiare lo stile dichiarato.
- Commit sul ramo; niente push né pull request senza che te lo chieda.
- Alla fine dimmi: le cinque correzioni che faresti per prime e perché, e cosa non hai verificato.

DOPO
Le correzioni che approvo si fanno in una sessione successiva, un incremento alla volta, ognuno
con la sua verifica a schermo.
