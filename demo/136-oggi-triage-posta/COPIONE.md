# Demo 136 — Il triage della posta in «Oggi»

Durata: 5 minuti. Progetto sintetico «Aurora», cartella di Mail finta, Claude finto.

## Perché
«Oggi» faceva rumore sulla posta: mail che non chiedono nulla al PM, mail già risolte da un collega, mail segnate fatte che tornavano, righe «da seguire» che non servono.

## Prerequisiti
- Node 24, pnpm 12, due terminali.
- Nessun accesso a Claude né alla posta vera. Chi entra è già «Paola Verdi»; «Rossi Mario» è della squadra e scrive dallo stesso dominio di Paola (conta come collega solo chi è in elenco e scrive da un dominio del PM), Carla Bianchi e Luca Neri sono del cliente.
- Il Claude finto legge la prima riga di ogni mail: un nome seguito da una virgola dice a chi è rivolta; una mail a molti che non nomina nessuno è «nel dubbio»; una risposta con «ecco» o «in allegato» dà quanto richiesto, «ci guardo» no; «entro martedì 1 dicembre» è una data.

## Che cosa c'è nella posta finta
| Conversazione | Che cosa succede |
|---|---|
| Credenziali dell'ambiente di prova | Carla chiede a Paola (a molti); Rossi Mario risponde a Carla: «ecco le credenziali… in allegato» |
| Elenco dei casi di prova | Carla chiede a Paola (a molti); Rossi Mario risponde: «ci guardo io e ti faccio sapere» |
| Errore nei log di notte | Luca scrive a molti: «qualcuno può guardare?» |
| Data del rilascio | Paola ieri a Carla: «mi confermi la data del rilascio entro» oggi |
| Ambiente di prova | Paola cinque giorni fa a Luca, senza data |
| Budget aggiuntivo approvato | Carla a Paola sola |

Nel registro ci sono due open point: «Credenziali dell'ambiente di prova al cliente» (di Rossi Mario) e «Elenco dei casi di prova firmato» (di Bianchi Anna).

## Passi

1. **Avvia.**
   ```bash
   bash demo/136-oggi-triage-posta/run.sh
   ```
   Octo si apre su «Oggi», legge la posta e chiede la valutazione a Claude: aspetta in fondo alla pagina «Valutazione di Claude del …».
   Atteso: fra le mail a cui rispondere ci sono solo il budget (in «Adesso») e «Aurora: elenco dei casi di prova» (in «Da fare oggi»). Nessuna riga «Da seguire» in «Da tenere d'occhio». Il numero accanto a «Oggi» nella barra laterale non conta le mail messe da parte.
   Dimostra (R1, R2): in pagina solo ciò che chiede chiaramente qualcosa a te.

2. **Risolta da un collega, risposta parziale, mail dubbia.** In fondo premi «Messe da parte: 0 · da Claude: 1 · non toccano a te: 1».
   Atteso, due righe:
   - «Rispondi a Carla Bianchi · «Aurora: credenziali dell'ambiente di prova»», stato «Risolto da Rossi Mario», con «Nella risposta: «Ciao Carla, ecco le credenziali…»».
   - «Da seguire: «Aurora: errore nei log di notte»», stato «Non tocca a te», con «Rivolta a tutti, senza chiedere a te.».

   L'elenco dei casi di prova invece è rimasto in pagina: Rossi Mario ha solo scritto «ci guardo io».
   Dimostra (R3, R2): una riga esce solo se la frase citata è nella mail di risposta del collega; una risposta parziale non toglie nulla; nel dubbio una mail non è tua, ma resta in elenco con il motivo e «Ripristina» la riporta.

3. **La mia mail con scadenza.** Guarda «Da tenere d'occhio».
   Atteso: «Aspetti una risposta da Carla Bianchi · «Aurora: data del rilascio»» con «Avevi chiesto una risposta entro il …» (la data di oggi): scritta ieri, compare perché oggi è il giorno chiesto. «Aspetti una risposta da Luca Neri · «Aurora: ambiente di prova»» dice invece «Hai scritto 5 giorni fa…»: non nomina una data, compare dopo tre giorni lavorativi.
   Dimostra (R6): la data la legge Claude e il codice la cerca nella mail; senza data vale la regola dei tre giorni lavorativi.

4. **Un open point chiuso da una mail.** In alto, in «Il punto», premi «Chiuso dal …: 1».
   Atteso: «Credenziali dell'ambiente di prova al cliente», «chiuso il … · da una mail di un collega», con la frase della mail di Rossi Mario e «Fonte». «Elenco dei casi di prova firmato» resta aperto fra i punti delle altre persone.
   Dimostra (R7): un open point si chiude solo su parole trovate nella mail del collega.

5. **Segnata fatta, e una mail nuova.** In «Da fare oggi» scegli «Aurora: elenco dei casi di prova» e premi «Fatto».
   Atteso: la riga sparisce; fra le messe da parte è «Fatto».
   Nell'altro terminale:
   ```bash
   bash demo/136-oggi-triage-posta/run.sh nuova
   ```
   In Octo premi «Leggi ora» e aspetta qualche secondo: la pagina chiede da sola a Claude di leggere la mail appena arrivata.
   Atteso: torna «Rispondi a Carla Bianchi · «R: Aurora: elenco dei casi di prova»», con la nota «L'avevi segnata come fatta: nella conversazione è arrivata una mail nuova.».
   Dimostra (R5, R4): una mail fatta torna solo per una mail nuova nella conversazione; una mail che Claude non ha ancora letto viene letta subito, anche se la valutazione del giorno c'è già stata.

## Che cosa non si vede in cinque minuti
- Che una mail segnata fatta **non** torni dopo i giorni di grazia, e che «in attesa di risposta» smetta dopo 14 giorni: servono giorni di calendario. Li provano i test:
  ```bash
  pnpm vitest run packages/domain/test/mail-triage.test.ts packages/application/test/today.test.ts -t "R5|R6"
  ```
- Una citazione non trovata (la riga resta, l'open point resta aperto con una domanda): il Claude finto cita sempre parole vere. Test: `-t "R3|R7"` e `packages/application/test/mail-closing.test.ts`.

## Test e copertura
```bash
pnpm test
```
```bash
pnpm test:coverage
```
