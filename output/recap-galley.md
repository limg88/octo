# Octo e Galley: cosa abbiamo verificato e cosa ci servirebbe

Octo leggerà i documenti di progetto da Galley tramite l'MCP (`https://galley.self-en.uk/mcp`). Li leggerà in sola lettura e li salverà come testo nella memoria del progetto, dove li consulta il suo assistente. Abbiamo fatto le verifiche il 3/12/2026, con chiamate di sola lettura sulla collection DEEM: 96 documenti, tutti indicizzati.

## Cosa funziona già

- **Accesso:** OAuth 2.1 con registrazione dinamica e PKCE, scope solo `read`; nessuno strumento carica o modifica documenti. Va bene per noi.
- **Elenco dei documenti:** `list_documents` restituisce per ogni documento percorso, tipo, dimensione, stato, numero di pagine, versione, `contentAt` e `sha256`. Si può scorrere a pagine.
- **Testo estratto:** `fetch_document` restituisce Markdown con il segno `<!-- page N -->` e si può chiedere per intervallo di pagine.
- **Lettura incrementale:**
  - `list_changes` con un cursore dice cosa è cambiato da una certa lettura in poi;
  - `get_digest` e `list_folder_digests` dicono con una sola chiamata se non è cambiato niente.
- **Ricerca:** `search` cerca per parole e per significato. Restituisce il passaggio con le sue pagine e il link che apre Galley in quel punto.
- **Velocità:** le risposte sono arrivate in meno di un secondo, senza limiti di frequenza visibili. È un'impressione, non una misura.

## Cosa ci servirebbe

1. **Un segno per ogni pagina nei PDF.** Oggi `<!-- page N -->` sta solo all'inizio di ogni passaggio indicizzato, che spesso copre più pagine. Per esempio, chiedendo le pagine 5–7 di un PDF di 7 pagine, il testo parte da `<!-- page 4 -->` e la pagina 5 non ha un segno suo. Una citazione «p. N» indica quindi la pagina d'inizio del passaggio, non quella esatta.
2. **Il testo di immagini e grafici nelle presentazioni.** In un deck di 4 diapositive le ultime 3 restituiscono solo il titolo, senza nessun avviso. Ci basterebbe almeno un avviso in `warnings`, che oggi è vuoto per tutti i documenti di DEEM.
3. **Un localizzatore per i documenti Word.** Oggi `pageCount`, `pageFrom`, `pageTo` e `section` sono `null`. Ci aiuterebbe la sezione, cioè il titolo sotto cui sta il passaggio, oppure il numero di paragrafo.
4. **Il titolo vero delle presentazioni.** Per i pptx `title` è quello del modello ed è uguale per tutti i deck. Oggi mostriamo il nome del file.
5. **I valori possibili di `warnings`.** In DEEM sono tutti vuoti, quindi non sappiamo che forma hanno quando ci sono. Ci servirebbe l'elenco dei tipi di avviso.

## Segnalazioni minori

- Per 3 documenti Word e una presentazione l'anteprima risulta fallita (`preview: failed`), anche se il testo c'è.
- Due xlsx in cartelle diverse hanno lo stesso `sha256`, quindi sono copie identiche. Non è un errore, lo segnaliamo solo.
- Non abbiamo ancora letto il testo di un foglio Excel con `fetch_document`; la ricerca restituisce il campo `sheet`.

## Domande per voi

- È possibile avere un segno per ogni pagina nei PDF, anche solo su richiesta?
- I documenti di DEEM resteranno caricati dal web, in `.uploads/`, o la collection sarà tenuta allineata con `galley sync`? Nel secondo caso cambiano i percorsi, che noi usiamo come riferimento stabile.
- Quali valori può avere `warnings`?
