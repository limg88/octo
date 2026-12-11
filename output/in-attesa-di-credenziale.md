# In attesa di una credenziale di Giovanni (5/12/2026)

Estratto di `output/fonti-e-funzioni.md` §5. Nessuna credenziale vera è stata scritta, letta o cercata: tutto è provato con sistemi finti.

| Che cosa | Fin dove è provato |
|---|---|
| Credenziale vera di Jira, Confluence, Azure DevOps | solo con i sistemi finti dei test |
| «Leggi da <tracker>» del «Cruscotto» e lettura delle ore dal tracker in «Ore», dal web | cruscotto a schermo con il Jira finto (demo 123); ore solo nei test |
| Collegamento a Brainy e a Galley dal web di questa revisione | provato il 5/12 sul motore (`docs/Prossima-sessione.md`), non il ritorno dall'accesso |
| DWSI / NetSuite | non provato |
| Posta | non provato |

## Come provare

1. `node deploy/prove/brainy-galley.ts --import ~/Documents/Projects/DEEM DEEM`, poi http://localhost:8090.
2. «Impostazioni» › «Fonti e deleghe» › «Collega» su Jira (o Confluence, Azure DevOps): indirizzo, account, token; «Prova e salva».
3. «Leggi con le impostazioni salvate», poi «Cruscotto» › «Leggi da Jira» e «Commessa» › «Ore» › lettura del tracker.
