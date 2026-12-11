# Demo 112 — I testi del progetto in Postgres

Durata: 2 minuti. Nessun modello. Serve Docker per il Postgres di prova.

## Perché
Incremento A14.4 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server ciò che stava nella cartella di un progetto (posta, report e trascrizioni delle riunioni, testo dei documenti) sta in Postgres, cercato per parole in italiano. Una cartella esistente si porta dentro una volta sola con un comando.

## Prerequisiti
- `pnpm install` fatto, Docker avviato (il Postgres di prova lo prepara `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/112-testi-in-postgres/run.sh
   ```
   L'ultima riga attesa è `Demo 112 riuscita.`
2. **Prova a secco** — attese `Testi trovati: meeting 1, document 1, mail 1.`, `Regole del progetto: importate.` e tre file scartati con il motivo (`uncitable`, `meeting_meta`, `not_text`); poi `OK nessun testo in Postgres`.
3. **Import vero** — attesa `Nuovi 3, cambiati 0, invariati 0.` e `OK regole nel progetto`.
4. **Di nuovo** — attesa `Nuovi 0, cambiati 0, invariati 3.`: l'import si può ripetere senza creare revisioni.
5. **Ricerca senza la cartella** — la cartella viene cancellata; «penale ritardo» trova la mail e la pagina 4 del contratto («penali» e «ritardata» contano come le stesse parole). Attesi tre `OK`: pagina 4, kickoff riletto da Postgres, nessun testo interno per un risultato per il cliente.

## Che cosa prova
Una cartella di progetto entra in Postgres una volta, con le regole del progetto e la classe di ogni file; da lì si cerca e si rilegge senza file. La riservatezza (`_octo/.riservato`) resta fuori e un risultato per il cliente legge solo ciò che è `cliente`.

## Che cosa non prova
- Lo specchio delle letture del server (una lettura che scrive anche in Postgres): lo prova `packages/application/test/project-texts.test.ts`.
- La classe che segue l'evidenza quando la si cambia: lo prova `apps/server/test/texts.test.ts`.
- Gli strumenti che leggono questi testi durante una corsa: arrivano con A14.6.
