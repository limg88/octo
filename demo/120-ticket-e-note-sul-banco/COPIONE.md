# Demo 120 — Ticket, wiki e note del PM sul banco del server

Durata: 2 minuti. Nessun modello. Serve Docker per il Postgres di prova.

## Perché
Verifica critica del piano A14 su un progetto vero (`docs/esiti-a14.md`, sezione del 5/12/2026). L'import della cartella portava in Postgres solo posta, riunioni e testo dei documenti: i ticket dei tracker, le pagine della wiki e le note che il PM tiene nella cartella restavano fuori, e il banco non poteva rispondere su un ticket. In più `read_document` leggeva solo le prime dieci parti di un testo senza pagine.

## Prerequisiti
- `pnpm install` fatto, Docker avviato (il Postgres di prova lo prepara `pnpm db:setup`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/120-ticket-e-note-sul-banco/run.sh
   ```
   L'ultima riga attesa è `Demo 120 riuscita.`
2. **Import** — attesa `Testi trovati: record 2, document 1, transcript 1.` e due scartati con il motivo: l'export del tracker (`tracker_export`) e i dati del sistema aziendale (`company_data`).
3. **Il ticket dal suo numero** — `search_records` con «45235» dà `record:_octo/fonti/ADO/45235.md` con `state: Design`.
4. **Wiki e nota del PM** — `search_records` trova la pagina dei certificati; `search_project_texts` trova la nota come `document:Riunioni mie/…`.
5. **Trascrizione lunga** — `read_document` dà `parts 1-10 of 25`; con `from: 21` dà `parts 21-25 of 25` e l'ultima battuta.

## Che cosa prova
Ciò che le fonti consegnano (un ticket, una pagina) e le note del PM sono testi del progetto, cercati e citati come gli altri; un ticket si trova dal suo numero; gli export, che ripetono i ticket com'erano quel giorno, e i dati del sistema aziendale non entrano nei testi; un testo senza pagine si legge fino in fondo.

## Che cosa non prova
- Una risposta di un modello vero su questi testi: non verificata, manca una chiave del fornitore (`docs/esiti-a14.md`).
- La ricerca su un progetto vero: provata a mano su DEEM il 5/12/2026, esiti nello stesso documento.
