# Demo 111 — Fonti in due forme

Durata: 1 minuto. Solo il dominio: nessun modello, nessun database, nessun servizio.

## Perché
Incremento A14.3 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server non c'è più una cartella: una citazione nomina un documento e la sua pagina, o il minuto di una registrazione, e la frase si controlla sul testo che gli strumenti hanno restituito in quella corsa (il registro della corsa). Sul desktop resta percorso più frase.

## Prerequisiti
- `pnpm install` fatto.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/111-fonti-in-due-forme/run.sh
   ```
   L'ultima riga attesa è `Demo 111 riuscita.`
2. **Il registro** — attese due righe: la pagina 4 del contratto (Galley) e un passaggio del kickoff fra il minuto 5 e il 7 (Brainy).
3. **Le citazioni** — attese quattro righe: `[1] … p. 4 → verified, si apre in Galley`, `[2] … 6:10 → verified, si apre in Brainy`, `[3] gal-offerta, p. 2 → document_not_read`, `[4] … p. 7 → passage_not_read`, poi cinque `OK`.
4. **Il desktop** — attesa `[1] wiki/stato.md → verified`: una citazione senza tipo è di un file, come quelle già salvate.

## Che cosa prova
Il modello non può citare un documento, né una pagina di un documento, che nessuno strumento gli ha dato in quella corsa. Le citazioni già salvate (senza `kind`) restano leggibili come citazioni di file.

## Che cosa non prova
- Il pannello della citazione nell'interfaccia: lo prova `packages/ui/test/document-citation.test.tsx` (nome e pagina, «Apri in Galley», niente percorso).
- La lettura di una risposta salvata prima di A14.3: la prova `packages/infrastructure/test/infrastructure.test.ts`.
- Il registro riempito dagli strumenti veri: arriva con A14.6.
