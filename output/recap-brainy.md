# Octo e Brainy: cosa abbiamo verificato e cosa ci servirebbe

Octo leggerà le riunioni di Logbook da Brainy, in sola lettura, tramite l'MCP (`https://brainy.self-en.uk/api/mcp`). Ogni progetto avrà la sua vista nella collection delle riunioni. Le verifiche sono state fatte il 3/12/2026 con chiamate di sola lettura.

## Cosa funziona già

- **Leggere le riunioni.** `query_collection` restituisce le righe con le loro proprietà (Name, Date, Time, Duration, Project, Topics, People, Summary). `fetch_page` restituisce il resoconto completo.
- **Sapere se una pagina è cambiata.** `fetch_page` ora riporta `created_at`, `last_edited_at` e `revision`.
- **Il progetto della riunione.** La proprietà Project contiene progetti veri: al 4/12 sono 15 (tra cui DEEM, Viking, Fincantieri, SRtP, Colloqui, Gestione interna).
- **Le viste.** Con `add_view` si possono creare viste filtrate per progetto, e `query_collection` con `view_id` ne applica i filtri. Lo abbiamo letto dalla descrizione degli strumenti; non abbiamo creato nessuna vista.

## Cosa ci servirebbe

1. ~~**Data di modifica e revisione anche nell'elenco delle righe.**~~ **Risolto il 4/12**: ogni riga ha `edited_at` e c'è il filtro `edited_after`. Testo originale: Oggi ci sono solo in `fetch_page`, non nelle righe di `query_collection`. Non si possono nemmeno usare per filtrare o ordinare: la risposta è `Unknown property "last_edited_at"`. Per accorgerci di un resoconto cambiato dobbiamo rileggere ogni pagina (oggi 176 chiamate). Ci basterebbe poter filtrare per `last_edited_at` dopo una data, oppure avere `revision` in ogni riga.
2. ~~**Un'opzione di progetto per DEEM**~~ **C'è dal 3/12.**
3. **Sapere come Brainy assegna il progetto.** Nella collection non ci sono automazioni, e con l'MCP non vediamo la regola usata. Oggi 77 riunioni su 176 non hanno un progetto.
4. **Sapere perché è stato scelto un progetto.** Ci aiuterebbe una proprietà che dica quale regola l'ha deciso, per esempio «Assegnato da: serie», «dominio cliente.it» o «manuale». Così ogni assegnazione si può spiegare e correggere.
5. **Ora con il fuso orario.** Time è un testo senza fuso, per esempio «14:30».

## Proposta per un'assegnazione deterministica del progetto

Proponiamo di assegnare il progetto con regole su valori stabili, in quest'ordine di priorità:

1. identificativo della serie dell'invito ricorrente;
2. canale o team di Teams;
3. prefisso convenzionale nel titolo dell'invito, per esempio `[DEEM]`;
4. dominio delle email dei partecipanti esterni;
5. persone interne assegnate a un solo progetto;
6. parole chiave pesate, solo sopra una soglia.

Se nessuna regola decide, la riunione resta senza progetto e finisce in una vista «Da assegnare». Quando qualcuno assegna a mano una riunione di una serie, quella serie diventa una nuova regola.

Le regole 1, 2 e 4 hanno bisogno che Logbook scriva nella riga l'identificativo della serie, il canale e le email dei partecipanti; oggi in People ci sono anche «Unknown speaker» e «Speaker N».

Le automazioni di Brainy oggi confrontano solo per uguaglianza esatta e su una sola condizione. Bastano per le regole 1, 2 e 4, scritte come «Serie = X → Project = DEEM». Non bastano per le regole 3, 5 e 6, che servono a coprire le riunioni rimaste senza progetto.

## Domande per voi

- Come viene assegnato oggi il campo Project?
