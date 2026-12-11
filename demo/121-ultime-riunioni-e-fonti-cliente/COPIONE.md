# Demo 121 — Le ultime riunioni per data e le fonti «per il cliente» di un progetto importato

Durata: 2 minuti. Nessun modello. Serve Docker per il Postgres di prova.

## Perché
Prova del piano A14 con un modello vero su un progetto reale (`docs/esiti-a14.md`, sezione «Prova con un modello vero attraverso llm-api»). Alla domanda «negli ultimi daily quali blocchi sono emersi?» la risposta si fermava a una settimana prima: le riunioni entravano in Postgres senza data e il banco sapeva cercare solo per parole. E un deliverable per il cliente usciva vuoto, perché un testo portato da una cartella non si poteva segnare «per il cliente».

## Prerequisiti
- `pnpm install` fatto, Docker avviato (il Postgres di prova lo prepara `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/121-ultime-riunioni-e-fonti-cliente/run.sh
   ```
   L'ultima riga attesa è `Demo 121 riuscita.`
2. **Import** — attesa `Testi trovati: document 1, meeting 4.` e le quattro riunioni, ciascuna con il giorno della sua cartella, dal 1/12 al 25/11.
3. **Le ultime riunioni** — `list_recent` con `kind: meeting` e `limit: 3` dà, in ordine, 2026-12-01, 2026-11-30, 2026-11-27, ognuna con il suo id `meeting:…`. I quattro verbali dicono le stesse parole: una ricerca non saprebbe quale viene prima.
4. **Per il cliente, prima** — la stessa corsa con destinazione «cliente» non elenca riunioni e non trova documenti.
5. **Segnare il SoW** — il registro delle acquisizioni è vuoto (il file viene da una cartella), eppure la classificazione riesce; un percorso che non esiste resta sconosciuto. L'elenco dei file mostra quattro `interna` e un `cliente`.
6. **Per il cliente, dopo** — la ricerca trova `document:SOW/sow-pi7.md`; le riunioni interne restano fuori.

## Che cosa prova
Una riunione importata ha la sua data; il banco sa dire quali riunioni (e quali mail) sono le ultime, senza dare testo citabile finché non le si legge; un testo senza evidenza nel registro si può segnare «per il cliente», e da quel momento una corsa per il cliente lo legge e non legge altro.

## Che cosa non prova
- Che un modello vero scelga `list_recent` quando serve: visto a schermo su DEEM il 5/12/2026 (`docs/esiti-a14.md`), non ripetuto qui.
- Il pannello «Evidenze per il cliente» e la rotta `GET /evidence/classes`: coperti dai test del server e dell'interfaccia, e provati a schermo lo stesso giorno.
