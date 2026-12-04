# Esiti del piano A14 — il server senza claude CLI e senza cartella

Piano: `output/piano-a14-openai-senza-cartella.md`. Decisioni: `docs/architettura-server.md` §20.
Nessun modello reale è stato chiamato: ogni prova del motore nuovo è contro un server OpenAI finto.

## Fatto

- **A14.1** (4/12/2026): adattatore Chat Completions e ciclo degli strumenti, 23 test contro un server finto; suite completa 1.909 test, copertura 96,9% righe / 89,2% rami. Demo 109.

## Bloccato

## Non verificato

- A14.1: `tool_choice` imposto e `prompt_tokens_details.cached_tokens` su un provider vero; la regola «4 caratteri per token» usata per i tetti è una stima, non misurata.
- `biome check .` segnala un file non mio e non versionato, `output/forget-recent-meetings.ts` (formattazione): lasciato com'è, è un file di fonte dell'utente.
