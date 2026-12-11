# Demo 110 — Il modello del server, a livelli

Durata: 3 minuti. Un fornitore OpenAI-compatibile finto, un accesso aziendale finto, un database di prova, il progetto sintetico «Aurora». Nessun modello vero.

## Perché
Incremento A14.2 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server i compiti (risposte, scrittura, rilettura) non scelgono un modello ma un livello, `standard` o `forte`; ogni livello è un modello e un ragionamento. Il menu dei modelli viene dal fornitore (`GET /models`) e il server controlla che li offra prima di salvare.

## Prerequisiti
- `pnpm install` fatto, Docker acceso (serve il Postgres di prova di `pnpm db:setup`), Playwright con Chromium installato.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/110-modello-del-server/run.sh
   ```
   L'ultima riga attesa è `Demo 110 riuscita.`
2. **La pagina** — attesi `OK  la pagina dice che nessun modello è ancora scelto` e la riga `menu del livello forte: Come lo standard, modello-standard, modello-forte`.
3. **Il salvataggio** — attesa la riga `riga salvata: {…}` con `modello-forte` ed effort `high`, poi `OK  le impostazioni sono in Postgres` e `OK  la chiave del fornitore non è nella tabella`. La schermata è nel file indicato da `schermata:`.
4. **Senza accesso** — atteso `OK  senza accesso il server non accetta nulla`.

## Che cosa prova
La pagina «Modello del server» nelle Impostazioni di un progetto condiviso legge il menu dal fornitore e salva livelli, ragionamento, finestra e livello di ogni compito in Postgres (`engine_settings`). Indirizzo e chiave del fornitore restano nella configurazione del server (`OCTO_LLM_BASE_URL`, `OCTO_LLM_API_KEY`); chi può cambiare il modello lo dice `OCTO_ENGINE_ADMINS`, con l'id immutabile della persona (non l'indirizzo).

## Che cosa non prova
- Il rifiuto di un modello che il fornitore non offre e dei non amministratori: lo provano `apps/server/test/engine.test.ts` e `packages/ui/test/server-engine.test.tsx`.
- Un fornitore vero e il suo elenco di modelli.
- Il listino dei prezzi non ha ancora un campo nella pagina: si scrive solo con l'API (`PUT /api/engine`).
