# Demo 99 — Le riunioni da Brainy

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.3 del piano «Brainy e Galley» (`docs/architettura-server.md` §18). Le riunioni di un progetto si leggono da Brainy, dal server, come una persona del progetto. Entra solo ciò che sta nella collection dello spazio e ha l’opzione del progetto.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/99-riunioni-da-brainy/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 99 riuscita.`
2. **Spazio e archivio** — atteso: (nessuna riga `OK`: è la preparazione). Che cosa prova: Un kickoff di Aurora e un colloquio nell’archivio; nello spazio, messe a mano, una riunione di Borea e una senza data.
3. **La lettura** — atteso: `lettura: read, come Paola Verdi`, i due file del kickoff, `OK  colloquio, Borea e riunione senza data no`, `OK  la trascrizione resta in Brainy`. Che cosa prova: Smista, legge, pubblica nel registro.
4. **Com’è scritta** — atteso: l’intestazione di `_meta.md`: `data: "2026-11-10T09:00:00.000Z"`, `partecipanti: "Paola Verdi"`, `origine: "Brainy · Aurora"`. Che cosa prova: Ora italiana letta bene, voci senza nome scartate, della trascrizione solo l’id.
5. **Gli scarti** — atteso: due righe: «SAL Borea» e «Senza data», ciascuna con la ragione. Che cosa prova: Chi partecipa non fa entrare una riunione; uno scarto è detto, non taciuto.
6. **Lettura incrementale** — atteso: `OK  nessuna novità`, `OK  la collection è chiesta «da» l’ultima lettura (edited_after)`, `OK  nessun resoconto è stato riscaricato`.
7. **Riunione tolta** — atteso: `OK  il kickoff non è più nel progetto`. Che cosa prova: Cestino e spostamenti si vedono alla lettura completa (ogni 24 ore).

## Che cosa non prova
- Il worker vero con Postgres e la sua pianificazione: la lettura qui è chiamata a mano.
- Il glossario delle parole sentite male e la pulizia dei punti aperti di una riunione tolta: sul server non sono ancora collegati.
- Che una riunione tolta esca anche dal registro delle evidenze (verifica A13.9).
