# Prova sui dati veri di Brainy e Galley (A13.7)

Stato: **da fare**. Questo documento dice come fare la prova e dove scriverne l'esito. Finché non è compilato, nulla di ciò che segue è verificato sui sistemi veri: gli incrementi A13.1–A13.6 sono provati solo contro server finti (`demo/97`–`demo/102`).

## Che cosa serve

| Che cosa | Chi | Note |
|---|---|---|
| `OCTO_BRAINY_URL`, `OCTO_GALLEY_URL`, `OCTO_PUBLIC_URL`, `OCTO_MASTER_KEY` sul server | tu | vedi `deploy/.env.example`; l'indirizzo pubblico deve essere quello che apre il browser |
| Un gruppo di Brainy per cliente | tu | Impostazioni → Gruppi; Octo non crea gruppi |
| I progetti DEEM e Petrolvalves importati sul web | tu | da zero, come deciso il 4/12/2026 |
| Docker acceso per i test con Postgres | tu | `pnpm db:setup` |

## In locale

Per provare senza il server vero: un server di Octo su questo computer, con accesso aziendale finto, database e cartella propri, un progetto condiviso vuoto. Di vero c'è solo ciò che colleghi da «Fonti»: Brainy e Galley. Senza altro il worker non parte: nessun modello chiamato, e «Chiedi» non risponde.

```bash
pnpm db:setup
pnpm --filter @octo/web build
node deploy/prove/brainy-galley.ts "DEEM"
```

Per provare anche «Chiedi», con il worker:

```bash
node deploy/prove/brainy-galley.ts --worker "DEEM"
```

Ogni domanda è allora una chiamata al modello: la paga il provider OpenAI-compatibile di `OCTO_LLM_API_KEY` e `OCTO_LLM_BASE_URL` (dall'ambiente o da `.env.local`). Da A14.9 il pagamento con l'abbonamento (`OCTO_LLM_OAUTH_TOKEN`) non c'è più: il worker non usa Claude Code. All'avvio lo script scrive chi paga. Le letture pianificate del worker restano spente: una lettura, e lo smistamento che avvia, parte solo da «Leggi ora».

Apri `http://localhost:8090`, entra, vai su «Fonti» del progetto. Ctrl-C chiude e butta il database: i collegamenti vanno rifatti a ogni avvio. `OCTO_PORT`, `OCTO_BRAINY_URL` e `OCTO_GALLEY_URL` cambiano porta e indirizzi.

## Ordine della prova

1. **`move_page` su `demo-integration`** (verifica A13.2). Una riga di prova con tutte le proprietà e una sottopagina «Transcript: …», spostata in una collection creata con `like`. Se perde proprietà, id o sottopagina, lo smistamento non si usa: ci si ferma qui.
2. **Login vero** (A13.1). Da «Fonti» di un progetto condiviso: «Collega» su Brainy, poi su Galley. Un'ora dopo: «Leggi ora» deve ancora riuscire.
3. **Spazio del cliente** (A13.3). «Imposta» → workspace, archivio «Logbook 2026», opzione del progetto, «Un nuovo spazio, creato da Octo», nome e gruppo. Poi entra in Brainy con un utente del solo gruppo: deve vedere lo spazio e non l'archivio.
4. **Prova a vuoto dello smistamento** (A13.4). «Prova lo smistamento»: l'elenco va letto riga per riga. Nessun colloquio, 1:1, riunione interna o di un altro cliente.
5. **Smistamento vero**, solo dopo il punto 4. «Smista ora». Poi una riunione nuova registrata con Logbook: controlla che le assegni ancora il progetto giusto (gli esempi li prendeva dall'archivio).
6. **Lettura** . «Leggi ora»: le riunioni compaiono in «Oggi» e in «Chiedi»; `_octo/riunioni/_lettura.md` dice che cosa non è entrato e perché.
7. **Galley** (A13.5). «Imposta» → collection del progetto → «Leggi ora». Una domanda in «Chiedi» su un documento deve citarlo «da pagina N».

Lo stesso si può fare senza interfaccia, con il token di Octo della persona in `$T` e l'indirizzo del server in `$O`:

```bash
curl -s -X POST -H "authorization: Bearer $T" -H 'content-type: application/json' -d '{"dryRun":true}' "$O/api/projects/<id>/linked/brainy/sort"
```

## Esito

| # | Passo | Data | Esito | Note |
|---|---|---|---|---|
| 1 | `move_page` su `demo-integration` | | non fatta | saltata: si è passati allo smistamento vero (punto 5), che ne dà l'esito |
| 2 | Login vero a Brainy e Galley | 4/12/2026 | riuscito | in locale, ritorno su `http://localhost:8090/links/<servizio>/callback`; rinnovo dopo un'ora non ancora provato |
| 3 | Spazio del cliente e che cosa vede un altro PM | 4/12/2026 | spazio creato | spazio «DEEM» con collection «DEEM» nel workspace Octo; che cosa vede un utente del solo gruppo: da provare |
| 4 | Prova a vuoto: righe elencate e righe che non dovevano esserci | | | |
| 5 | Smistamento vero; Logbook dopo lo smistamento | 4/12/2026 | riuscito, contenuto da rivedere | Primo giro alle 15:41: 117 righe spostate in circa 10 secondi. Secondo giro alle 15:48: altre 3, fra cui una che alle 15:4x era nell'archivio con `Project` = Fincantieri. Ora 120 righe nello spazio, tutte con `Project` = DEEM; nell'archivio ne restano 75, nessuna DEEM, Viking, SRtP o Fincantieri. Id, proprietà, resoconto e sottopagina della trascrizione conservati (due righe lette per intero). Dai titoli, 9 parlano di Viking, 17 di SRtP, 8 di Fincantieri, 1 di Octo: se stanno sotto DEEM lo decide il PM. Logbook dopo lo smistamento: da provare |
| 6 | Lettura: riunioni entrate, scartate, tempi | | | |
| 7 | Galley: documenti letti, citazioni | | | |

## Trovato durante la prova

- **Sottopagina «Transcript: …»: c'è solo sulle riunioni più recenti** (4/12/2026). Su 9 riunioni lette da Brainy con `list_pages`: le 4 registrate il 4/12 dalle 11:32 in poi ce l'hanno (11:32, 11:59, 12:46, 15:01), le 5 precedenti no (fra cui 08:56, 09:34 e 09:48 dello stesso giorno). Inferenza: Logbook ha cominciato a pubblicarla la mattina del 4/12; le riunioni più vecchie non hanno trascrizione da leggere.
- **Lo spostamento conserva la sottopagina**: le due riunioni spostate che l'avevano (11:32 e 15:01) ce l'hanno ancora nello spazio. Titolo e tipo sono quelli che Octo cerca (`Transcript: …`, `page`); che Octo la legga davvero in «Chiedi» non è provato, perché in locale il worker non parte.
