# Prossima sessione

Aggiornato il 4/12/2026, a chiusura del piano A14 (`output/piano-a14-openai-senza-cartella.md`).
Branch `feat/a14-openai-senza-cartella`, non pushato. Esiti completi: `docs/esiti-a14.md`.

## Stato

- Fatti A14.0–A14.6 e A14.10; A14.7 e A14.8 in parte; A14.9 bloccato (solo documenti).
- Suite verde: 2.011 test, copertura 96,95% righe e 89,21% rami; `pnpm arch` pulito.
- Nessun modello reale chiamato: il motore OpenAI è provato solo con un server finto.

## Da fare, in ordine

1. **A14.7, resto:** adattatori OpenAI di `DeliverableWriter`, `TodayJudge`, `MeetingReader`, `TrackerAdvisor`, `GlossaryAdvisor`; poi la valutazione A12.6 sul motore nuovo (chiede un sì esplicito: consuma quota).
2. **A14.8, resto:** provare la sandbox con gVisor vero su Linux (`OCTO_RUNSC=… OCTO_RUNSC_ROOTFS=… pnpm test:recinto -- runsc`); poi lo strumento `run_python`, gli script dei deliverable e il Dockerfile del worker.
3. **A14.9:** quando 1 è fatto, togliere CLI, `OCTO_ENGINE`, `OCTO_DATA_FOLDER`, `viewsFolderOf` e sportello MCP dal server, cancellare l'elenco chiuso del piano e fare la demo 117.
4. Chiudere il gRPC di SeaweedFS (porta 18333) se risulta aperto; salvare e rendere modificabili dal web le cartelle non inviabili (`unsendable`).

## Non verificato

Vedi la sezione omonima di `docs/esiti-a14.md` (provider vero, ricerca su un progetto vero, gVisor, percorso web → coda → worker).
