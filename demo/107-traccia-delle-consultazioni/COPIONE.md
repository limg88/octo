# Demo 107 — Traccia e tetto delle consultazioni

Durata: 3 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi che ha collegato Brainy e Galley e Lucia Bruno che non li ha collegati, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.12 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). Prima non restava scritto che cosa Octo avesse letto da Brainy o Galley per una domanda. Ora ogni consultazione entra nel record della domanda (strumento, che cosa è stato chiesto, quanti risultati, esito) e si legge sotto la risposta: «Consultato: …». Una domanda può consultare al più 12 volte. Se chi chiede non ha collegato un servizio, la risposta lo dice.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/107-traccia-delle-consultazioni/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 107 riuscita.`
2. **La traccia** — atteso: tre righe `strumento «che cosa» → esito, quanti`, poi `OK  tre consultazioni, nell’ordine in cui sono state fatte`, `OK  la ricerca fra le riunioni: nessun risultato, e lo dice`, `OK  nella traccia c’è che cosa è stato chiesto, non il testo letto`.
3. **Il tetto** — atteso: `This question has already asked 12 times: nothing more is read…`, `OK  e a Galley la ricerca in più non è arrivata`, `OK  il rifiuto resta scritto nella traccia`, e la frase che la persona legge: `Raggiunto il tetto di 12 consultazioni per domanda…`.
4. **Chi non ha collegato i servizi** — atteso: `OK  per la sua domanda non ci sono strumenti`, `OK  e la risposta saprà dire che cosa non ha consultato`, e le due frasi `Non hai collegato Galley…`, `Non hai collegato Brainy…`.

## Che cosa non prova
- La riga «Consultato: …» a schermo: è provata dal test `packages/ui/test/consulted.test.tsx`, non in una finestra vera.
- Che la traccia arrivi nel record salvato nel database: lo prova `packages/application/test/shared-ask.test.ts`, con un archivio in memoria.
- Se 12 sia il numero giusto: si vede dai tempi e dai costi sui dati veri (A13.14).
