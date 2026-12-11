# Demo 102 — I documenti da Galley

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.6 del piano «Brainy e Galley» (`docs/architettura-server.md` §18). I documenti di un progetto si leggono da Galley come testo, divisi dove iniziano le pagine. Un documento è riconosciuto dal suo id: spostarlo è una rinomina, non un nuovo scaricamento.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/102-documenti-da-galley/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 102 riuscita.`
2. **La collection** — atteso: `collection: Aurora`. Che cosa prova: Scelta da un elenco, come la vede Paola.
3. **La lettura** — atteso: i tre testi sotto `_octo/testo/galley/`, l’intestazione con `estrattore: "galley"`, `OK  citabile «da pagina 3»`, `OK  una presentazione si cita per diapositiva`, `OK  un Word si cita per documento`, `OK  un percorso che uscirebbe dalla cartella dei testi è ignorato`.
4. **Niente di nuovo** — atteso: `OK  nessuna novità, nessuna chiamata`.
5. **Spostato e rinominato** — atteso: `OK  il testo ha il nuovo nome`, `OK  e a Galley non è stato chiesto di nuovo`, `OK  il documento cancellato è uscito dal progetto`.
6. **Contenuto nuovo** — atteso: `OK  una sola chiamata, per il documento cambiato`.
7. **Galley non sa più i cambi** — atteso: `OK  trovato il documento nuovo`, `OK  una chiamata in più: gli altri sono riconosciuti dal loro id`.

## Che cosa non prova
- Galley vero: la forma delle voci di `list_changes` e che cosa vede un PM (verifica A13.5).
- La sigla fissa degli avvisi e il segno per ogni pagina: sono attività di Galley; oggi l’avviso è la frase inglese e la pagina è «da pagina N».
- Una domanda vera che cita un documento.
