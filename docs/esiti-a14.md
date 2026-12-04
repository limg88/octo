# Esiti del piano A14 — il server senza claude CLI e senza cartella

Piano: `output/piano-a14-openai-senza-cartella.md`. Decisioni: `docs/architettura-server.md` §20.
Nessun modello reale è stato chiamato: ogni prova del motore nuovo è contro un server OpenAI finto.

## Fatto

- **A14.1** (4/12/2026): adattatore Chat Completions e ciclo degli strumenti, 23 test contro un server finto; suite completa 1.909 test, copertura 96,9% righe / 89,2% rami. Demo 109.

- **A14.2** (4/12/2026): livelli e pagina «Modello del server», provata a schermo in Chromium con il fornitore finto (demo 110). Scelta mia: chi può cambiare il modello lo dice la variabile `OCTO_ENGINE_ADMINS` con gli id immutabili delle persone (corretto dopo la revisione di sicurezza: un indirizzo può passare ad altri), perché il server non ha un ruolo di amministratore; la chiave del fornitore non si salva in tabella ma resta nella configurazione, quindi la cassaforte non serve.
- **A14.3** (4/12/2026): citazioni in due forme e registro della corsa, con test di dominio, interfaccia e lettura delle risposte salvate. Il desktop si è adattato solo dove leggeva `citation.path` (helper `citedPath`, `citedSource`). Demo 111.
- **A14.4** (4/12/2026): testi e regole in Postgres, specchio delle letture, import una tantum con prova a secco; test d'integrazione su Postgres vero. Scelta mia: la posta si indicizza senza l'intestazione YAML (i campi stanno nei metadati del testo); il comando di import è uno script del server (`node apps/server/src/import-folder.ts`), non una rotta. Demo 112.
- **A14.5** (4/12/2026): archivio degli originali su SeaweedFS, provato con test d'integrazione sul container vero (firma, revisioni, chiave sbagliata rifiutata). Licenza e immagine verificate dall'etichetta OCI `org.opencontainers.image.licenses=Apache-2.0` dell'immagine 4.56: Garage non è servito. Scelte mie: firma SigV4 scritta nel progetto invece dell'SDK AWS (una dipendenza in meno, tre richieste in tutto); un solo bucket di prova con un progetto a caso per test, perché SeaweedFS prepara circa sette volumi per ogni bucket; nel compose la chiave segreta è obbligatoria (`OCTO_S3_SECRET_KEY`), aggiunta anche alla demo 87. Demo 113.
- **A14.6** (4/12/2026): nove strumenti del banco in `desk-tools.ts`, un test per regola (ruolo, cliente, non inviabile, citazione di una fonte esclusa) e la demo 114 con una corsa sul fornitore finto. Scelte mie: un file nuovo invece di allungare `question-tools.ts` (che resta per Galley e Brainy dal vivo); «inviabile al fornitore» usa le cartelle non inviabili di `RunReach.unsendable` con nomi di cartella per le fonti che non sono testi.

## Bloccato

## Non verificato

- A14.1: `tool_choice` imposto e `prompt_tokens_details.cached_tokens` su un provider vero; la regola «4 caratteri per token» usata per i tetti è una stima, non misurata.
- A14.2: il listino dei prezzi non ha un campo nella pagina (si imposta con `PUT /api/engine`). A schermo, i riquadri «Ticket» ed «Evidenze per il cliente» delle impostazioni di un progetto condiviso appaiono senza il bordo delle schede vicine: era già così, non l'ho cambiato.
- A14.4: la qualità della ricerca a parole (`ts_rank` con OR) su un progetto vero e la sua velocità su molti testi; l'import di una cartella reale (provato solo su cartelle sintetiche). Gli allegati non estratti in `_octo/testo/` restano fuori, come le pagine wiki e i file di lavoro.
- A14.5, dopo la revisione di sicurezza: nel servizio `objects` master, volume e filer ascoltano solo dentro il container e i cataloghi Iceberg e Lance sono spenti; fuori restano il gateway S3 (porta 8333, chiede le chiavi) e il suo gRPC (porta 18333), di cui **non ho verificato** se chiede autenticazione: lo raggiungono il server e il worker sulla rete del compose. Da chiudere con una rete interna dedicata o con i JWT di `security.toml` se il gRPC risulta aperto.
- A14.5: la licenza di SeaweedFS è letta dall'etichetta dell'immagine, non dal file LICENSE del sorgente; `deploy/compose.yml` con il servizio `objects` è validato con `docker compose config`, non avviato (la demo 87 `--compose` non l'ho lanciata). Le letture dei feed vere non sono state provate con l'archivio acceso: lo specchio è provato con test unitari e con la demo 113.
- A14.6: il tracker è la storia dei cambi di stato confermati in Octo (`ticket_event`), non lo stato attuale dei ticket letto dal tracker; il previsionale non ha uno strumento perché oggi sta solo nella cartella. Dove il proprietario scrive le cartelle non inviabili sul server: il campo `unsendable` non è ancora salvato né modificabile dal web, quindi oggi vale solo nei test e nella demo.
- `biome check .` segnala un file non mio e non versionato, `output/forget-recent-meetings.ts` (formattazione): lasciato com'è, è un file di fonte dell'utente.
