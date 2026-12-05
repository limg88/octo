# Prossima sessione

Aggiornato il 5/12/2026, dopo la verifica critica del piano A14 e la prova su DEEM.
Branch `feat/a14-openai-senza-cartella`, non pushato. Esiti completi: `docs/esiti-a14.md` (ultima sezione).

## Stato

- Piano A14 chiuso il 4/12; il 5/12 verifica critica con cinque difetti corretti (lettura a parti dei testi lunghi, prezzo e uso di una corsa, ticket/wiki/note del PM nei testi, ticket trovato dal numero). Demo 120.
- Suite verde: 2.052 test, copertura 97,00% righe e 89,26% rami; `pnpm arch` pulito.
- DEEM importato in un Postgres di prova (4.943 testi) e ricerca provata a mano. **Nessun modello vero chiamato:** il token dell'abbonamento (`OCTO_LLM_OAUTH_TOKEN`) è rifiutato dall'endpoint OpenAI-compatibile (429 fisso).

## Da fare, in ordine

1. **Prova reale su DEEM con un modello vero.** In `.env.local` servono `OCTO_LLM_API_KEY` e `OCTO_LLM_BASE_URL`: una chiave API a consumo, oppure il gateway `llm-api` avviato (`http://127.0.0.1:8080/v1`, token di una sua app, alias `claude/sonnet-tools`; limiti e cose da sapere in `docs/esiti-a14.md`, «Il gateway llm-api»). Poi:
   `node deploy/prove/brainy-galley.ts --worker --import ~/Documents/Projects/DEEM DEEM` e, dal browser su `http://localhost:8090`, «Modello del server», cinque domande in «Chiedi», «Oggi», cruscotto, un deliverable, Brainy e Galley da «Fonti». Tetto già a 20 $. Consuma quota.
2. **La cartella dei dati sul server** (incremento nuovo): «Oggi», punti, letture, evidenze e viste delle corse su Postgres. Finché manca, su un progetto importato «Oggi» è vuoto e nessun testo si può segnare «per il cliente».
3. Ricerca: mittente e destinatari di una mail nel testo cercato; rango che tenga conto della lunghezza del passaggio.
4. **Sandbox con l'IT:** gVisor su Linux vero e privilegi del worker; due rilievi di sicurezza aperti (`architettura-server.md` §20).
5. Decidere se cancellare lo sportello MCP (`desk/desk-server.ts`, `recinto/desk.recinto.ts`) e Claude Code nell'immagine delle prove.
6. Minori: `packages/ui/test/hours.test.tsx` instabile sotto carico; «Il punto» nomina Claude anche sul server; con Anthropic come fornitore `GET /models` chiede `anthropic-version`; gRPC di SeaweedFS (porta 18333); cartelle non inviabili dal web.

## Non verificato

Tutto ciò che chiede un modello vero (qualità, `tool_choice` con `reasoning_effort`, citazioni su dati veri, «Oggi», cruscotto e deliverable sul motore nuovo), Brainy e Galley veri sul banco locale, il percorso web → coda → worker con un fornitore vero, gVisor su Linux vero. Vedi `docs/esiti-a14.md`.
