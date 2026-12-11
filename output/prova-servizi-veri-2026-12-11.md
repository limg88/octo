# Prova con i servizi veri — 11/12/2026

Fase 6 della sesta sessione sul branch `feat/fonti-e-funzioni-vere`. In questo resoconto non ci sono dati personali né contenuti dei documenti del cliente: solo esiti, tempi e codici.

## Dove

- **Server di prova:** `deploy/prove/brainy-galley.ts --worker --originals`, su `http://localhost:8090`, con Postgres di prova e originali nello storage S3 di prova (container locale).
  - Per le prove di accesso è stato riavviato con `--entra <tenant>/<client>` (registrazione «Octo» del tenant aziendale) e con l'utente come titolare di DEEM (`--owner`).
- **Progetto:** DEEM, reimportato con il sì dell'utente.
  - Contenuto: 1.214 mail, 96 trascrizioni, 92 riunioni, 314 documenti, 198 originali.
- **Modello:** `claude/sonnet` attraverso il gateway locale (`~/dev/llm-api`), avviato su richiesta dell'utente.
- **Desktop:** quello di questo branch, avviato con `pnpm dev`.
  - Stato in una cartella a parte (`OCTO_DATA_DIR`), progetto su una copia di DEEM.
  - L'app installata e la cartella vera del progetto non sono stati toccati.

## Esiti

| Prova | Esito | Note |
|---|---|---|
| Demo 126 sotto la Content-Security-Policy | **verde** | «Tutto come atteso» |
| Demo 127 sotto la Content-Security-Policy | **verde al secondo giro** | il primo giro è fallito per un timeout; causa non trovata |
| «Chiedi» con citazioni (web) | **verificato** | 32 s, 19 fonti citate |
| Deliverable (verbale di riunione, web) | **verificato** | 58 s |
| Chiusura della giornata (web) | **verificato** | 4 s, su una trascrizione di prova inventata caricata dal web; propone un punto aperto |
| Domanda fermata dopo l'arrivo al modello | **verificato** | contata 0,50 USD, come dice la decisione 63 |
| «Scarica l'originale» di un Word e di un PDF (D10, web) | **verificato** | entrambi identici byte per byte all'originale (SHA-256 confrontato). Corretto prima un difetto (decisione 134) |
| Tracker vero in coda, con il worker fermo e poi riacceso | **verificato** | con il worker fermo la lettura resta in coda («il server non l'ha ancora presa»); riacceso, parte subito e dura **183,8 s**. Esiti: Jira 483 elementi, Azure DevOps 3.196, Confluence 55, Brainy e Galley senza novità |
| «Leggi ora» di Brainy e Galley dai collegamenti | **verificato** | nella stessa lettura in coda |
| R55: spazio di Brainy con un gruppo che non esiste | **verificato** | Brainy rifiuta e il modulo lo dice. Non controllato in Brainy che lo spazio non sia nato |
| Entra vero: accesso | **verificato dopo tre correzioni della registrazione** | API esposta (AADSTS500011), ritorno come «Applicazione a pagina singola» (AADSTS9002326), claim `acct` nel token (rifiuto «token account» del server) |
| R54: ritorno alla pagina da cui si entra | **verificato** | entrando da «Chiedi» si torna su «Chiedi». Dopo «Esci» l'indirizzo torna apposta all'inizio |
| D9: due schede, una sola sessione | **verificato** | la seconda scheda è già dentro |
| D9: «Esci» chiude tutte le schede | **verificato** | |
| Desktop: accesso | **verificato dopo una correzione della registrazione** | flussi client pubblici accesi (AADSTS7000218). Riguardava anche l'app installata, che usa la stessa registrazione |
| Desktop: «Oggi» | **verificato** | si apre con «Il punto». Gli avvisi di credenziali mancanti e di Mail non leggibile sono attesi su uno stato nuovo e su un Electron avviato dalla shell |
| Desktop: «Apri la fonte» | **verificato dopo una correzione** | il visore mostra il testo; «Apri con il sistema» ora apre il PDF in Anteprima e il Word in Word (decisione 138) |
| Desktop: «Chiedi» | **verificato** | una domanda vera con citazioni di un Word e di due PDF |

## Difetti trovati e corretti

Per ognuno ho scritto prima un test e l'ho visto fallire, poi ho corretto e fatto un commit.

| Commit | Difetto | Decisione |
|---|---|---|
| `d743246` | «Il punto» diceva «non ha ancora letto le riunioni» anche quando non c'era nessuna riunione da leggere | 130 |
| `8eb06ff` | La chiusura della giornata sul server ignorava le riunioni con la sola trascrizione | 131 |
| `8080095` | Il browser teneva in cache la pagina dell'app, con una Content-Security-Policy vecchia | 132 |
| `516ca70` | Un accesso che non riusciva a partire restava per sempre su «Ti aspetto nel browser» | 133 |
| `0d6a845` | «Scarica l'originale» non trovava gli originali archiviati dall'import | 134 |
| `52b759a`, `36503dc` | Tornando da un accesso rifiutato la pagina non diceva niente; ora dice perché e mostra il codice AADSTS | 135 |
| `ac54550` | Il server rifiutava un token senza scrivere il motivo nel log | 136 |
| `20f4c4c` | Il desktop perdeva il codice del rifiuto di Microsoft («Controlla la rete») | 137 |
| `54a68e1` | Sul desktop «Apri con il sistema» apriva il testo estratto invece dell'originale | 138 |

## Annotati, non corretti

- L'elenco «Fonti» e l'avanzamento di «Chiedi» sul web mostrano identificativi tecnici al posto dei titoli.
- «Riunioni lette il …» non dice con quale modello.
- Dopo «Salva il modello» l'avviso «modello non impostato» resta finché non si ricarica la pagina.
- La tendina del modello mostra «claude» come scelto anche quando nessun modello è salvato.
- Sul web il modello non ha trovato la cartella dei documenti funzionali; il desktop sì.
- Il modulo dello spazio di Brainy riparte da «Scegli…» invece di mostrare le scelte salvate, e dopo «Annulla» il messaggio di rifiuto resta visibile.
- Il desktop mostra il codice AADSTS solo nel suo log, non nella pagina (decisione 137).

## Spesa sul modello vero

- **Web: 2,50 USD contati** per 5 corse. Il gateway non riporta i token, quindi Octo conta la prenotazione di 0,50 USD a corsa: la spesa vera non è misurabile da qui.
- **Desktop: una domanda**, stimata in 0,50 USD. Lo stato del desktop non registra il costo, quindi questo valore non è misurato.
- **Totale stimato: 3,00 USD**, entro il tetto di 10.

## Non verificato

- Il clic su una citazione di PDF nel visore del web: lo scaricamento è provato, il clic dal visore no.
- R55: che lo spazio non sia nato davvero in Brainy.
- La causa del timeout della demo 127.
- La riga di log del desktop (decisione 137): non ha un test.
- Con la registrazione «Octo» corretta, l'accesso dell'app Octo installata: è provato solo il desktop di questo branch.
