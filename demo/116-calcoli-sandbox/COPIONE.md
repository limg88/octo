# Demo 116 — I calcoli del server e la loro sandbox

Durata: 1 minuto. Nessun modello, nessun database, nessun Docker. Serve `python3`.

## Perché
Incremento A14.8 del piano «Il server senza claude CLI e senza cartella» (`docs/architettura-server.md` §20). Sul server un calcolo (uno script Python) gira in un contenitore gVisor (`runsc`) per corsa: radice in sola lettura, una cartella di lavoro nuova buttata alla fine, utente non root, nessuna rete, limiti con nome. Finché la prova ostile non è verde sull'host, il server rifiuta ogni calcolo.

## Prerequisiti
- `pnpm install` fatto, `python3` nel PATH.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/116-calcoli-sandbox/run.sh
   ```
   L'ultima riga attesa è `Demo 116 riuscita.`
2. **Il contenitore** — attese `sola lettura: true`, `utente: 65534, capacità: 0` e la riga di `runsc` con `--network=none`.
3. **I limiti** — `somma delle ore: 18`, poi `tempo`, `uscita` e `file` con il limite superato, e `OK ogni cartella di lavoro è buttata alla fine`. Qui `runsc` è sostituito da un programma che esegue lo script **senza isolarlo**: si vede come Octo prepara, taglia e butta una corsa, non la sandbox.
4. **Il server** — attesa `calcolatore: fence_unavailable; «Con calcoli»: fence_unavailable`.

## Che cosa prova
Come Octo prepara e chiude un calcolo, e che senza sandbox provata non ne esegue nessuno.

## Che cosa non prova
- L'isolamento di gVisor: la prova ostile `packages/infrastructure/recinto/runsc.recinto.ts` non è stata lanciata (vedi `docs/esiti-a14.md`).
