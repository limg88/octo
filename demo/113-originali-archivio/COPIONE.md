# Demo 113 — Gli originali nell'archivio

Durata: 2 minuti. Nessun modello. Serve Docker per il Postgres e l'archivio S3 di prova.

## Perché
Incremento A14.5 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server gli originali (fogli di calcolo, PDF, allegati) stanno in un archivio S3-compatibile (SeaweedFS, licenza Apache-2.0), per progetto, file e revisione. Il loro testo, quando c'è, sta in Postgres (demo 112).

## Prerequisiti
- `pnpm install` fatto, Docker avviato. `pnpm db:setup` (lanciato dalla demo) avvia Postgres sulla porta 5460 e SeaweedFS sulla 5461, solo su questo computer, con chiavi di prova.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/113-originali-archivio/run.sh
   ```
   L'ultima riga attesa è `Demo 113 riuscita.`
2. **Prova a secco** — attese `Originali nell'archivio: 2.`, lo scarto `_octo/.riservato/costi.xlsx (uncitable)` e `OK l'archivio è vuoto`.
3. **Import** — attese le righe `allegati/sal-novembre.xlsx rev. 1` e `contratti/aurora.pdf rev. 1`, poi due `OK`: la cartella riservata resta fuori.
4. **Il foglio cambia** — attese `OK la revisione 2 è la nuova` e `OK la revisione 1 si rilegge`.
5. **Una lettura del server** — attesa `OK l'allegato letto è nell'archivio`: ciò che una lettura scrive come file binario va anche nell'archivio.

## Che cosa prova
Un originale si conserva per revisioni e si rilegge senza la cartella; lo stesso contenuto non crea revisioni; ciò che è riservato non entra.

## Che cosa non prova
- Il servizio `objects` di `deploy/compose.yml` avviato con il server e il worker: la configurazione è validata (`docker compose config`), non avviata.
- Una chiave sbagliata rifiutata dall'archivio: la prova `packages/infrastructure/test/storage/s3-originals.test.ts`.
