# Demo 118 — I calcoli del server in gVisor, per davvero

Durata: 3–5 minuti la prima volta (costruisce l'immagine del worker), poi meno di un minuto. Nessun modello vero: un fornitore OpenAI finto. Serve Docker.

## Perché
Incremento A14.8 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). I calcoli del server girano in un contenitore gVisor (`runsc`) per ogni calcolo, nell'immagine del worker costruita da `deploy/server/Dockerfile`. Si accendono solo con `deploy/compose.sandbox.yml`, che dà al worker i privilegi che `runsc` chiede.

## Prerequisiti
- Docker avviato. La demo lancia un container privilegiato con un suo namespace di cgroup, come fa `deploy/compose.sandbox.yml`.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/118-calcoli-gvisor/run.sh
   ```
   L'ultima riga attesa è `Demo 118 riuscita.`
2. **Script ostile** — attese tre righe `BLOCKED` (file del worker, rete, scrittura fuori) e l'`OK` dello script senza fine fermato a tempo (`{"kind":"limit","limit":"time"}`).
3. **Domanda «Con calcoli»** — atteso `run_python ha detto: 18 …`: la somma l'ha fatta Python nella sandbox, e `ore.xlsx` (scritto con openpyxl) è tra i file della domanda.
4. **Script di un deliverable** — atteso `uscita/sal.txt: SAL novembre: 18 ore`: lo script gira senza modello e il suo esito torna nella cartella di lavoro.

## Che cosa prova
La sandbox del worker funziona con gVisor vero: niente file del worker, niente rete, niente scrittura fuori dalla cartella, limiti rispettati. I tre usi dei calcoli (domanda, script senza modello, correzione che poi esegue lo script) passano da lì.

## Che cosa non prova
- Un host Linux del worker: qui gira dentro Docker sul Mac di sviluppo (OrbStack, aarch64).
- Il giro dal web: la domanda e lo script sono chiamati direttamente nel container.
- La correzione a parole con un modello vero.
