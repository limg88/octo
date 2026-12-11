# Demo 95 — Export e riconciliazione: un ticket, tre fonti

Durata: 3 minuti. Dati sintetici: il progetto «Aurora» con il ticket AUR-1 raccontato tre volte: dal tracker (il file che la sua lettura ha scritto), da un export caricato a mano e da una mail di notifica. Nessuna finestra di Octo e nessun modello: il server e chiamate HTTP come le farà l'interfaccia.

## Perché
È il decimo pezzo del server condiviso (`docs/architettura-server.md`, A10). Lo stesso ticket arriva da fonti diverse, in momenti diversi e in ordine sparso: Octo ne fa un ticket solo, dice perché ogni campo vale ciò che vale, e mostra ciò che le date non decidono. Il criterio: API, export e mail sullo stesso ticket: un solo ticket, precedenza spiegata, storico ricostruibile anche fuori ordine.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/95-riconciliazione/run.sh
   ```
2. **L'anteprima dell'export** — senza mappatura il server dice le colonne che trova (`Chiave, Modificato, Stato, Assegnatario`) e non tiene nulla. Con la mappatura (quale colonna è la chiave, quale la data, quali i campi) dice che leggerebbe 2 righe e che la riga 4 è scartata perché senza chiave.
3. **Le tre fonti arrivano in ordine sparso** — prima l'export (del 21 novembre), poi la mail (del 20 alle 18), per ultimo ciò che dice il tracker (del 20 alle 12). La mail è presa come notifica solo dopo che il progetto ha nominato il suo mittente (`@freshservice.example`): prima è rifiutata, perché chiunque può scrivere una mail che sembra una notifica.
4. **Un solo ticket, con la ragione di ogni campo** — atteso, fra le righe: `state: «Done», da export: è l'ultima cosa detta dal tracker`, `title: «Integrazione con il magazzino», da api: le fonti che lo nominano concordano`. Ciò che la mail non nomina (titolo, priorità) non è stato tolto.
5. **Lo storico** — tracker, poi mail, poi export: com'è andata nel tracker, non com'è arrivata a Octo.
6. **Niente doppioni** — lo stesso export e la stessa mail, rimandati, non aggiungono eventi.
7. **Una discrepanza** — il tracker ora dice «Closed» nello stesso istante in cui l'export dice «Done». Il server la mostra con ciò che dice ciascuna fonte; vale il tracker, la fonte a cui il progetto crede di più. Quando il titolare dice di credere agli export per lo stato, vale «Done».

## Che cosa non prova
- Le notifiche vere di Freshservice: il testo della mail della demo è inventato sul modello «Stato: …», «Agente: …». Voce A10.1 di `docs/verifiche-da-fare.md`.
- Gli export veri dei tracker dei clienti: voce A10.2.
- La schermata di caricamento con la mappatura delle colonne: c'è l'API, non ancora la pagina.
