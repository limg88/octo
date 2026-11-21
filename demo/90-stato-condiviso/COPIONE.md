# Demo 90 — Lo stato condiviso, con le versioni

Durata: 3 minuti. Dati sintetici: il progetto «Aurora» e due persone finte, Paola Verdi e Lucia Bruno, entrambe titolari. Nessuna finestra di Octo: le due persone parlano col server in HTTP, come fa l'interfaccia.

## Perché
È il quinto pezzo del server condiviso (`docs/architettura-server.md`, A5): ciò che più persone scrivono dello stesso progetto ha una versione, un autore e uno storico. Chi scrive su una versione che un altro ha già sostituito non sovrascrive nulla: vede le due versioni e sceglie. Il criterio: due utenti cambiano lo stesso punto, entrambi vedono il conflitto, lo storico dice chi ha scelto.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/90-stato-condiviso/run.sh
   ```
2. **Un punto alla versione 1** — Paola apre «Chiedere al cliente le credenziali del magazzino».
3. **Il primo conflitto** — Paola lo assegna a Rossi (versione 2). Lucia, che l'aveva letto alla 1, lo chiude. Atteso: `OK  Lucia vede il conflitto, e nulla di suo è stato scritto`, con le due versioni una sotto l'altra (quella di Paola: di Rossi, aperto; la sua: di Rossi, chiuso).
4. **Lucia tiene la sua** — versione 3. Paola, che ha ancora la 2, cambia di nuovo: `OK  anche Paola vede il conflitto`.
5. **Paola tiene quella di Lucia** — il punto resta alla versione 3: nulla è stato scritto, ma la scelta sì.
6. **Lo storico** — atteso quattro righe:
   ```
   v1  Paola Verdi ha scritto
   v2  Paola Verdi ha scritto
   v3  Lucia Bruno ha tenuto la propria versione al posto di quella di Paola Verdi
   v3  Paola Verdi ha tenuto, al posto della propria, la versione di Lucia Bruno
   ```
7. **La cartella** — dopo ogni scrittura i punti sono riscritti in `_octo/progetto/open-point.md`, a senso unico: lo stato sta in Postgres, la cartella lo mostra all'agente che la legge e la cita.

## Nell'interfaccia
Quando il server risponde con un conflitto, «Oggi» apre un dialogo con le due versioni affiancate («La tua», «Quella di Paola Verdi») e due bottoni; fatta la scelta mostra lo storico del punto. Lo provano i test di `packages/ui` (`today.test.tsx`).

## Che cosa non c'è ancora
- Con versione e storico per ora ci sono i punti aperti. Rischi, decisioni e attività di «Oggi» passano dallo stesso archivio (`SharedRecords`) quando le loro sezioni arrivano sul server.
- Lo storico si apre dopo un conflitto; una voce sua nella pagina non c'è ancora.
- La conferma di un punto «da confermare» e la chiusura automatica di un punto il cui segnale è sparito arrivano con Claude e con le letture sul server (A6, A7).
