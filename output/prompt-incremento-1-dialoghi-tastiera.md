# Prompt — incremento 1 della revisione Impeccable: dialoghi e tastiera

Preparato il 01/12/2026. Da dare a una nuova sessione. Fonte: `docs/revisione-impeccable.md`
(ramo `docs/revisione-impeccable`, commit `c0834b2`), correzioni 1, 15 e 28.

---

Applica l'incremento 1 di `docs/revisione-impeccable.md`: «Dialoghi e tastiera». Solo le tre
correzioni qui sotto, nient'altro della revisione. Valgono tutte le regole di `CLAUDE.md`.

DA DOVE PARTI
- Ramo `fix/dialoghi-tastiera` da `main` aggiornato. I file toccati non dipendono dalla PR #6 del
  triage della posta: se non è ancora in `main`, parti lo stesso da `main`.
- Leggi prima le righe 1, 15 e 28 della tabella in `docs/revisione-impeccable.md` (il documento è
  sul ramo `docs/revisione-impeccable`: `git show docs/revisione-impeccable:docs/revisione-impeccable.md`).

CHE COSA CORREGGI
1. **Esc e fuoco nella conferma «Togliere «…» da Octo?»** (P1). Oggi, aperta la conferma da
   «I tuoi progetti» → «Togli da Octo», il fuoco è su `body` ed Esc non chiude: misurato
   nell'app. Causa da confermare prima di cambiare: `Dialog.tsx:22-28` porta il fuoco nel
   pannello solo al montaggio, e `ProjectDialogs.tsx:82-85` mette la conferma al posto
   dell'elenco nello stesso dialogo. Prima un test che fallisce (Esc chiude la conferma; il
   fuoco è dentro il dialogo), poi la correzione. Controlla gli altri dialoghi che cambiano
   contenuto senza rimontarsi.
2. **Pulsanti a capo in «I tuoi progetti»** (P2). Il percorso della cartella toglie spazio a
   «Cambia cartella…» e «Togli da Octo», che vanno su due righe (`ProjectDialogs.tsx:104`,
   `styles.css:497-551`). Percorso su una riga con ellissi al centro e intero al passaggio;
   pulsanti con `white-space: nowrap`.
3. **Schede interne di «Cruscotto» e «Commessa»** (P3). Hanno `role="tab"` senza pannello
   collegato e senza frecce (`DashboardView.tsx:381`, `ProjectSheetView.tsx:221`); quelle di
   «Impostazioni» le frecce le hanno (`ProjectSettings.tsx:26-56`). Stesso comportamento nelle
   altre due, riusando ciò che c'è: niente componente nuovo se non toglie una duplicazione.

VINCOLI
- Ricalca controlli e stile già presenti; nessun cambio a `DESIGN.md`.
- Niente modelli veri e niente suite completa: i test mirati dei file toccati, poi `pnpm build`
  e la verifica a schermo con Playwright sul progetto sintetico «Aurora» con il Claude finto.
  Mai i progetti reali né lo stato dell'app installata.

VERIFICA A SCHERMO
- Conferma di «Togli»: Esc chiude; Tab resta dentro; alla chiusura il fuoco torna al selettore.
- «I tuoi progetti» a 1280×860 e a 900×600, nei due temi: pulsanti su una riga.
- Frecce sinistra e destra sulle schede di «Cruscotto» e «Commessa».
- Rifai le schermate `49`, `50`, `51` e mettile accanto a quelle della revisione.

CONSEGNA
- Demo in `demo/NN-<slug>/` con `run.sh` e `COPIONE.md`, e la riga in `demo/README.md`.
- Commit sul ramo; niente push né pull request senza che te lo chieda.
- Alla fine: che cosa è cambiato e dove, il comando della demo, il comando di test e copertura,
  e che cosa non hai verificato.
