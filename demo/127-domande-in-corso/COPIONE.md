# Demo 127 — Una domanda in corso resta sul server: si ritrova, dice se è in coda, si ferma

Durata: 2 minuti. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126) e Paola Verdi, titolare finta. Nessun modello è chiamato, nessuna credenziale vera.

## Perché
La prova end-to-end dell'11/12/2026 (`output/prova-end-to-end-octo-2026-12-11.md`) ha trovato che in «Chiedi», sul web del server:

- ricaricando la pagina, o al riavvio del server, la domanda in corso spariva (R18, R28): decisione D1;
- una domanda in coda, o con il worker fermo, diceva sempre «Sto cercando nella memoria del progetto…» (R27, R46): decisione D2;
- «Ferma» non faceva nulla, e per questo era stato tolto (R19): decisione D4.

Ora la domanda è del server finché non ha un esito: la pagina la ritrova, dice dove sta e la può fermare.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/127-domande-in-corso/run.sh
   ```
   La scena parte su porte libere; un browser vero entra come Paola Verdi e salva il modello finto.
2. **In coda** — il worker viene fermato dalla porta di chi prova (`worker?on=0`), poi Paola chiede «Quando parte il collaudo del magazzino?». Atteso: `OK  la domanda è «In coda», non «Sto cercando…»` (`1-in-coda.png`: «In coda: il server non ha ancora preso la domanda…»).
3. **Ricaricamento** — la pagina si ricarica. Atteso: `OK  dopo il ricaricamento la domanda c’è, ancora in coda` e `OK  e non se ne può fare un’altra finché non finisce` (`2-dopo-il-ricaricamento.png`).
4. **Il worker torna** (`worker?on=1`). Atteso: `OK  la risposta arriva, con la sua fonte riscontrata` e `OK  la domanda compare una volta sola` (`3-risposta.png`): nessuno ha rifatto la domanda.
5. **«Ferma» su una domanda in corso** — Paola chiede «[lenta] Chi serve per il collaudo?» (il fornitore finto ci mette quindici secondi per chiamata), ricarica a metà e preme «Ferma». Atteso: `OK  ricaricata a metà, la domanda in corso c’è ancora`, `OK  «Ferma» è a video`, `OK  la domanda risulta fermata` («Domanda fermata.», `5-fermata.png`), `OK  e si può chiedere di nuovo`.
6. **«Ferma» su una domanda in coda** — worker di nuovo fermo, una terza domanda, «Ferma». Atteso: `OK  si ferma subito, senza che un worker la prenda`, poi `OK  dopo il ricaricamento nessuna domanda è in corso`.
7. **Il server si riavvia a metà domanda** — Paola chiede «[lenta] Quando parte il collaudo del magazzino?»; appena un worker la prende, il server viene fermato e riavviato dalla porta di chi prova (`server?on=0`, `server?on=1`). Atteso: `OK  la domanda è rimasta, una volta sola`, `OK  ed è arrivata alla risposta, senza «il server non si raggiunge» né «fermata»` (`6-dopo-il-riavvio-del-server.png`), `OK  ricaricata, la risposta è nella cronologia e nulla è in corso`.
8. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-127/`. La scena si ferma da sola e toglie il suo database e la sua cartella.

## Per provare a mano
```bash
bash demo/126-scena-di-prova/run.sh --keep
```
Poi, da un altro terminale, `curl 'http://127.0.0.1:18195/worker?on=0'` ferma il worker della scena e `curl 'http://127.0.0.1:18195/worker?on=1'` lo riavvia; `server?on=0` e `server?on=1` fanno lo stesso con il server. `[lenta]` in una domanda la fa durare abbastanza da ricaricare la pagina e premere «Ferma».

## Che cosa prova
Che una domanda fatta al server non dipende dalla pagina che l'ha fatta: il server dice a chi l'ha chiesta quali sue domande non hanno ancora un esito, in che stato sono (in coda, in corso, in arresto) e a che passo; la pagina riaperta la riprende nella sua conversazione e ne mostra l'esito una volta sola; «Ferma» chiude subito una domanda in coda e fa lasciare al worker quella in corso.

## Che cosa non prova
- La quota: che una domanda fermata in coda renda tutta la sua parte, e che una già passata al modello sia contata, lo provano i test (`apps/server/test/asking.test.ts`, `packages/application/test/shared-ask.test.ts`), non la demo.
- Un server che resta spento più di dieci secondi: la pagina riprova la linea cinque volte a due secondi l'una, poi dice l'errore; la domanda resta comunque sul server.
- Un worker che muore mentre risponde: la domanda si chiude come fallita al suo riavvio, come prima.
- I deliverable e le richieste accanto a «Oggi»: ripresa, coda e arresto qui riguardano solo «Chiedi».
- Un modello vero: quanto ci mette un motore vero a lasciare la corsa dopo «Ferma» non è misurato.
