# Demo 86 — Le prove d'arresto del piano del server

Durata: 5 minuti (2 senza la credenziale del provider). Dati sintetici: il progetto «Aurora» e l'accesso finto dell'organizzazione. Nessuna finestra di Octo: sono prove, non funzioni.

## Perché
Prima di costruire il server (`docs/architettura-server.md`) vanno provate le tre cose su cui il piano regge: che il motore di oggi lavori su un server Linux pagato a consumo (S1), che lì il recinto dei calcoli tenga (S2), che web app e desktop ottengano un token che l'API sa verificare (S3). S1 fallita ferma il piano. Gli esiti sono scritti in `docs/prove-arresto.md`.

## Prerequisiti
- `pnpm install` fatto; Docker acceso.
- Per S1 e S2: la credenziale a consumo del provider nella variabile `OCTO_LLM_API_KEY` (nell'ambiente, o in `.env.local`, che git ignora). Facoltativo `OCTO_LLM_BASE_URL`. In mancanza, `OCTO_LLM_OAUTH_TOKEN` con il token di `claude setup-token`: paga un abbonamento, e vale solo per le prove. Senza né l'una né l'altro, i due passi vengono saltati e lo script lo dice (ed esce con errore: le prove non sono complete).
- S1 e S2 spendono pochi centesimi di credito.

## Passi
1. Lancia tutto:
   ```bash
   bash demo/86-prove-arresto/run.sh
   ```
2. **S3, test** — atteso: 6 test verdi in `api-access.test.ts`. Dicono che il token di accesso arriva insieme all'accesso quando Octo ha un'API, che porta persona e ruoli, e che è rifiutato se falsificato, scaduto, per un'altra API, senza il permesso, o di un'altra organizzazione.
3. **S3, browser vero** — atteso: 4 test verdi in `s3-access-token.recinto.ts`. Una pagina in Chromium fa l'accesso con PKCE come lo farà la web app e ottiene il token; una pagina non registrata non ottiene nulla; il desktop lo ottiene con l'accesso che fa già; l'API rifiuta il falso e l'altra organizzazione.
4. **Sandbox nel container** — atteso:
   ```
   == sandbox, default profile of Docker
   does not start
   == sandbox, profile of the fence alone
   does not start
   == sandbox, profile of the fence and systempaths=unconfined
   starts
   ```
   Con le opzioni predefinite di Docker il recinto non parte; il profilo del recinto (`deploy/server/seccomp-recinto.json`) da solo non basta, perché il kernel rifiuta un `/proc` nuovo finché Docker ne maschera parti.
5. **S1** — atteso: 2 test verdi e, nell'uscita, il blocco `S1 { … }` con `credential` (chi paga: `provider` o `subscription`), `system: linux-…`, il modello, `usage` con i token letti dal risultato e le citazioni tutte `verified`.
6. **S2** — atteso: 2 test verdi in `hostile.recinto.ts`: lo script ostile non scrive nulla fuori dalla cartella di lavoro, della home vera non vede nulla, e il calcolo legittimo riesce.

Per rifare un solo passo:
```bash
pnpm test:recinto s3
bash deploy/prove/run.sh sandbox
bash deploy/prove/run.sh s1
bash deploy/prove/run.sh s2
```

## Che cosa prova
- Il runner di oggi è lo stesso sul server: cambia solo da dove prende indirizzo e credenziale, e ora dice i token che ha usato.
- Il controllo del token è una funzione sola, usata dal desktop e, da A2, dal server.
- Il recinto sul server dipende da come l'host fa partire il container: va deciso prima di offrirvi «Con calcoli».

## Che cosa non prova
- Un Entra ID vero, e l'accesso da un telefono non gestito (S4): dipendono dall'IT, sono in `docs/verifiche-da-fare.md`.
- L'host vero: la sandbox è provata su Docker Desktop.
