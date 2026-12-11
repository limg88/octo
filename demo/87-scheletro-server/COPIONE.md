# Demo 87 — Lo scheletro del server

Durata: 3 minuti (5 con i container). Dati sintetici: il progetto «Aurora», due persone finte e l'accesso finto dell'organizzazione. Nessuna finestra di Octo: il server per ora risponde solo in HTTP.

## Perché
È il primo pezzo del server condiviso (`docs/architettura-server.md`, A2): un programma che risponde in HTTP, riconosce chi chiama dal token dell'organizzazione e, a ogni richiesta, chiede a un posto solo (`AccessPolicy`) se quella persona può. Il criterio: l'elenco dei progetti arriva solo a chi ha un ruolo, e una persona di un'altra organizzazione è rifiutata.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova e, al passo 4, per i container).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/87-scheletro-server/run.sh
   ```
   Parte il Postgres di prova, un accesso finto, una base dati nuova con «Aurora» (titolare Paola Verdi) e il server, avviato come nel suo container (`node apps/server/src/main.ts`), che crea da sé le tabelle.
2. **Sette chiamate** — atteso, tutte con `OK` in fondo:
   ```
   1. Senza token                                   -> 401 {"error":"not_signed_in"}
   2. Paola Verdi, titolare di Aurora               -> 200 [{"id":"aurora",…,"role":"owner"}]
   3. Marco Neri, stessa organizzazione, senza ruoli -> 200 []
   4. Marco Neri apre Aurora dal suo indirizzo      -> 403 {"error":"access_denied"}
   5. Una persona di un'altra organizzazione        -> 403 {"error":"sign_in_refused"}
   6. Un token firmato da un'altra chiave           -> 401 {"error":"sign_in_failed"}
   7. Paola non è più titolare, stesso token        -> 403 {"error":"access_denied"}
   ```
   Che cosa prova: chi non ha un ruolo non vede nulla, nemmeno conoscendo l'indirizzo del progetto (4); l'organizzazione conta prima dell'indirizzo di posta (5); una revoca vale dalla richiesta successiva, senza aspettare che il token scada (7).
3. **Registro di audit** — atteso quattro righe: le due richieste dell'elenco (`allowed`), Marco su Aurora (`denied`), Paola su Aurora dopo la revoca (`denied`). Le chiamate rifiutate prima di sapere chi chiama (1, 5, 6) non ci sono: non c'è una persona a cui attribuirle. La base dati rifiuta di modificare o svuotare il registro (lo prova il test di `packages/persistence`).
4. Facoltativo, **i container**:
   ```bash
   bash demo/87-scheletro-server/run.sh --compose
   ```
   Atteso, dopo la demo: l'immagine del server costruita, `db` e `server` sani, poi
   ```
   GET http://127.0.0.1:8087/health -> {"status":"ok"}
   GET http://127.0.0.1:8087/api/projects -> {"error":"not_signed_in"}
   ```
   e i container rimossi, volume compreso. È `deploy/compose.yml`, lo stesso file dell'installazione vera, con valori usa e getta.

## Che cosa non c'è ancora
- I titolari li scriverà il lettore di NetSuite (A8): qui sono seminati dalla demo. Deleghe e responsabile di BU arrivano con A8; le regole dei tre ruoli sono già nel dominio.
- Nessuna interfaccia: la web app arriva con A3.
- L'accesso vero dell'organizzazione e l'host vero: voci A2.1 e A2.2 di `docs/verifiche-da-fare.md`.
