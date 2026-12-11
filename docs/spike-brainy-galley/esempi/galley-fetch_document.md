# Galley — `fetch_document` per pdf, pptx, docx (2026-12-02)

Risposte reali, accorciate con «…»; persone, clienti, importi e codici sostituiti.

## pdf, 7 pagine, `page_from: 5, page_to: 7`

```markdown
# REGIME FISCALE\TAX TREATMENT

- Document: 01a2362e-d13d-…
- Path: .uploads/Economics/PI4/<ORDINE>_COMPILED.pdf
- Link: https://galley.self-en.uk/documents/01a2362e-d13d-…?page=5
- Status: indexed
- Pages: 7
- Showing pages 5–7

<!-- page 4 -->
## 2 - PROPOSTA STATO AVANZAMENTO LAVORI (SAL)
Sulla base di quanto previsto dal paragrafo CONDIZIONI DI PAGAMENTO, …
Pag. 4/ 7 Page … | Buyer: <PERSONA 2> …
…
Pag. 5/ 7 Page …

<!-- page 6 -->
dalla Sezione 1502 del Dodd-Frank Act del 2010, …
## ALLEGATI\ENCLOSURES
…

<!-- page 7 -->
## APPROVAZIONE SPECIFICA DI CLAUSOLE
…
```

Osservazioni: chiesta la 5–7, la risposta parte da `<!-- page 4 -->`; le pagine 5 e 2–3 (in un'altra chiamata, 1–2) non hanno un segno proprio. I segni cadono **all'inizio di ogni passaggio indicizzato**, che copre una o più pagine, non a ogni pagina. Il numero di pagina vero resta nel testo («Pag. 5/ 7»), quando il documento lo stampa.

## pptx, 23 diapositive, `page_from: 2, page_to: 3`

```markdown
# <TITOLO DEL MASTER>

- Document: 01a2362d-4e8e-…
- Path: .uploads/SAL Docs & Deliverables/PI4/<CLIENTE>_DEEM_PI4Status_20240318.pptx
- Link: https://galley.self-en.uk/documents/01a2362d-4e8e-…?page=2
- Status: indexed
- Pages: 23
- Showing pages 2–3

<!-- page 1 -->
<CLIENTE> Digital Ecosystem
DEEM
March 2026
## Agenda
0
Operating Model Overview
1
PI4 Activity Status - <FORNITORE 1>
…
## Operating Model Overview
LPM Core Team
…
1
PI4 Activity Status - <FORNITORE 1>
```

Osservazioni: per un pptx «page» è la diapositiva; il segno è uno solo (`page 1`) per un passaggio che copre più diapositive; il testo è quello delle caselle, in ordine (se ci siano anche le note del relatore non si è visto). Il titolo del documento è quello del master, uguale per tutti i deck («<TITOLO DEL MASTER>»), non il nome del file.

## pptx, 4 diapositive, intero

```markdown
<!-- page 1 -->
<CLIENTE> Digital Ecosystem
Sprint 19 – Activities and Deliverables
30/04/2026
## Sprint 19
## Sprint 19
## Sprint 19
```

Le diapositive 2–4 hanno solo il titolo: il contenuto è in immagini o tabelle non lette. `get_document` conferma `vectors: { chunks: 1, embedded: 1 }`, nessun avviso.

## docx, intero

```markdown
# TEMPLATE VERBALE DI CONSEGNA

- Document: 01a2362d-877c-…
- Path: .uploads/Other Documents/TEMPLATE VERBALE DI CONSEGNA.docx
- Link: https://galley.self-en.uk/documents/01a2362d-877c-…
- Status: indexed

TEMPLATE VERBALE DI CONSEGNA
VERBALE DI CONSEGNA
DATA: Esempio: …
Partecipanti:
- Nome azienda: Nome dell'addetto per azienda X
…
Posizione dell'ordine | Avanzamento precedente | Avanzamento corrente
Numerico | In % | In %
Firme:
…
```

Osservazioni: nessun conteggio di pagine (`pageCount: null`) e nessun segno; le tabelle diventano righe con `|`. In questo docx nessun titolo è diventato `##`; nei pdf invece i titoli compaiono come `##`.
