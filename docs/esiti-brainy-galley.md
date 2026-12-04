# Prova sui dati veri di Brainy e Galley (A13.7)

Stato: **da fare**. Questo documento dice come fare la prova e dove scriverne l'esito. Finché non è compilato, nulla di ciò che segue è verificato sui sistemi veri: gli incrementi A13.1–A13.6 sono provati solo contro server finti (`demo/97`–`demo/102`).

## Che cosa serve

| Che cosa | Chi | Note |
|---|---|---|
| `OCTO_BRAINY_URL`, `OCTO_GALLEY_URL`, `OCTO_PUBLIC_URL`, `OCTO_MASTER_KEY` sul server | tu | vedi `deploy/.env.example`; l'indirizzo pubblico deve essere quello che apre il browser |
| Un gruppo di Brainy per cliente | tu | Impostazioni → Gruppi; Octo non crea gruppi |
| I progetti DEEM e Petrolvalves importati sul web | tu | da zero, come deciso il 4/12/2026 |
| Docker acceso per i test con Postgres | tu | `pnpm db:setup` |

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
| 1 | `move_page` su `demo-integration` | | | |
| 2 | Login vero a Brainy e Galley | | | |
| 3 | Spazio del cliente e che cosa vede un altro PM | | | |
| 4 | Prova a vuoto: righe elencate e righe che non dovevano esserci | | | |
| 5 | Smistamento vero; Logbook dopo lo smistamento | | | |
| 6 | Lettura: riunioni entrate, scartate, tempi | | | |
| 7 | Galley: documenti letti, citazioni | | | |
