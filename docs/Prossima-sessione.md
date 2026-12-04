# Prossima sessione

Aggiornato il 4/12/2026, a chiusura del piano A14 (`output/piano-a14-openai-senza-cartella.md`).
Branch `feat/a14-openai-senza-cartella`, non pushato. Esiti completi: `docs/esiti-a14.md`.

## Stato

- Fatti A14.0–A14.8 e A14.10; A14.9 in gran parte (worker solo sul motore OpenAI, Brainy e Galley sul banco locale, niente Claude Code nell'immagine del worker).
- Suite verde: 2.037 test, copertura 96,97% righe e 89,25% rami; `pnpm arch` pulito.
- Nessun modello reale chiamato: il motore OpenAI è provato solo con un server finto. gVisor è provato davvero, ma in Docker sul Mac.

## Da fare, in ordine

1. **Valutazione A12.6 sul motore nuovo** con un modello vero: chiede un sì esplicito, consuma quota.
2. **La cartella dei dati sul server** (incremento nuovo): portare su Postgres «Oggi», punti, letture, evidenze e le viste delle corse, poi togliere `OCTO_DATA_FOLDER` e `viewsFolderOf`.
3. **Sandbox con l'IT:** provare gVisor sull'host Linux vero (anche x86_64) e decidere i privilegi. Due rilievi di sicurezza aperti: worker intero root e privilegiato in `deploy/compose.sandbox.yml`; nessun tetto sul totale dei file scritti da un calcolo (`architettura-server.md` §20).
4. Decidere se cancellare lo sportello MCP (`desk/desk-server.ts`, `recinto/desk.recinto.ts`), non più usato dal server, e Claude Code nell'immagine delle prove (serve alla prova ostile del desktop).
5. Chiudere il gRPC di SeaweedFS (porta 18333) se risulta aperto; salvare e rendere modificabili dal web le cartelle non inviabili (`unsendable`).

## Non verificato

Vedi la sezione omonima di `docs/esiti-a14.md` (provider vero, ricerca su un progetto vero, gVisor su Linux vero, Brainy e Galley veri sul banco locale, percorso web → coda → worker).
