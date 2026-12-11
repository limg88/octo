# Demo 93 — Il sistema aziendale e la BU sul server

Durata: 4 minuti. Dati sintetici: il progetto «Aurora» (commessa PRJ000101), un warehouse finto su questo computer e tre persone finte: Paola Verdi (project manager della commessa), Lucia Bruno e Bruno Costa (responsabile della BU «Delivery Nord»). Nessuna finestra di Octo: il server, il programma del lettore remoto e chiamate HTTP.

## Perché
È l'ottavo pezzo del server condiviso (`docs/architettura-server.md`, A8): ciò che il sistema aziendale dice di un progetto arriva al server da un lettore remoto, che sta nella rete del warehouse, esce soltanto e ha una chiave sua. Il criterio: connessione interrotta a metà, resta il periodo precedente e il nuovo tentativo non duplica; il responsabile di BU vede gli indicatori e non i documenti.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova, che ospita anche il warehouse finto).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/93-azienda-server/run.sh
   ```
2. **Prima del lettore** — «Aurora» esiste sul server e non è di nessuno: Paola non vede alcun progetto.
3. **La connessione cade a metà** — dopo tre file inviati il lettore si interrompe. Atteso: `OK  nulla del periodo è in vista: né file né evidenze né cifre`.
4. **Il nuovo tentativo** — parte il programma vero del lettore (`apps/server/src/remote.ts`): `aurora: published, 13 file(s)`. Rilanciato, il registro è identico, e in tutto c'è una sola acquisizione: quella caduta e quelle riuscite hanno lo stesso identificativo, che viene da ciò che contengono.
5. **La titolarità** — Paola ora vede «Aurora» da titolare: lo dice il warehouse, che la indica come project manager della commessa. Lucia no.
6. **Gli indicatori** — una riga per commessa con ordinato, fatturato, da fatturare e ricavo riconosciuto: somme e differenze fatte dal codice, mai dal modello.
   Poi **«Commessa» dal server**: la scheda della commessa (ordinato, costi, margini) è calcolata dal server sulle ore e sugli ordini che il lettore ha pubblicato nel database. Atteso: `OK  nella cartella che il modello legge non c’è il costo di alcuna persona`: i costi per persona stanno solo nel database, per titolare e delegati.
   Infine **«Previsionale» e budget**: il previsionale di un mese è calcolato dal server; il budget dei costi che Paola salva entra nella scheda della commessa. Il foglio dell'amministrazione non si compila dal server.
7. **La delega** — Paola delega Lucia: Lucia lavora sul progetto e non può delegare a sua volta.
8. **Il responsabile di BU** — finché «Aurora» non ha una BU, Bruno non la vede. Quando Paola la assegna a «Delivery Nord», Bruno vede gli indicatori e riceve 403 su documenti, «Chiedi», «Oggi», deleghe e scheda con i costi.
9. **La titolarità cambia** — nel warehouse la commessa passa a un altro project manager; alla lettura successiva Paola non è più titolare e la delega a Lucia cade con lei.

## Che cosa non prova
- Il warehouse vero e l'host del lettore: voci A8.1–A8.3 di `docs/verifiche-da-fare.md`.
- Il ruolo dell'app in Entra ID assegnato a un gruppo vero: voce A8.4.
- La schermata: indicatori, deleghe e BU hanno l'API e i test, non ancora una pagina.
