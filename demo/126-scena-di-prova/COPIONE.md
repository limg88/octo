# Demo 126 — La scena di prova: il web del server da provare «come una persona», con nulla di vero

Durata: 2 minuti. Dati sintetici: il progetto «Aurora» (cliente inventato Boreale Logistica) e cinque persone finte. Nessun modello è chiamato, nessuna credenziale vera, nessun sistema esterno.

## Perché
La prova end-to-end dell'11/12/2026 (`output/prova-end-to-end-octo-2026-12-11.md`, rilievi R02 e R03, decisione D12) ha mostrato che la simulazione com'era non bastava a provare il web: il fornitore finto non rispondeva a nessuna domanda e l'accesso finto offriva una persona sola. Le estensioni fatte allora in una copia temporanea ora sono nel repository:

- l'accesso finto fa scegliere la persona (`packages/infrastructure/test/support/fake-entra.ts`);
- il fornitore finto risponde senza un modello: cerca con gli strumenti di Octo e riporta le frasi trovate, citandole (`packages/infrastructure/test/support/fake-provider.ts`); lo usa anche la simulazione dell'installazione (`deploy/sim/provider.ts`);
- la scena (`deploy/prove/scena.ts`) avvia server e worker con accesso, fornitore, Jira, Brainy, Galley e sistema aziendale finti, sul progetto sintetico di `deploy/prove/aurora.ts`.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/126-scena-di-prova/run.sh
   ```
2. **L'accesso finto fa scegliere** — un browser vero preme «Entra con l'utente aziendale». Atteso: `OK  offre le cinque persone della scena` (`1-accesso-finto.png`), poi `OK  Dario entra e vede Aurora, di cui è delegato` e `OK  da delegato ha la scheda «Evidenze»`.
3. **Il fornitore finto risponde** — Paola Verdi (titolare) salva il modello `sim/standard` e chiede «Quando parte il collaudo del magazzino?». Atteso: `OK  il modello «sim/standard» è salvato`, `OK  la risposta dice di essere simulata`, `OK  e cita una frase riscontrata nei testi di Aurora` (`2-risposta-simulata.png`).
4. **Chi gestisce il modello e non ha progetti** — Ada Admin. Atteso: `OK  trova il collegamento al modello del server` (`3-nessun-progetto.png`).
5. **Chi non ha un ruolo** — Nino Nessuno. Atteso: `OK  non vede progetti né il collegamento al modello`.
6. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-126/`. La scena si ferma da sola e toglie il suo database e la sua cartella.

## Per provare a mano
```bash
bash demo/126-scena-di-prova/run.sh --keep
```
La scena resta accesa su `http://localhost:18190` fino a Ctrl-C e scrive chi sono le cinque persone. In più:

- `[lenta]` in una domanda la fa durare un minuto per chiamata al fornitore; `[errore]` la fa fallire.
- Jira finto da «Impostazioni» › «Fonti»: account `pm@example.test`, token `demo-token`, progetto `AUR`.
- Brainy e Galley finti si collegano da «Impostazioni»; in Brainy c'è una riunione di Aurora e una di un altro progetto, che deve restare fuori.
- La porta di chi prova, `http://127.0.0.1:18195/`: `slow?ms=28000` rallenta Jira, `worker?on=0` ferma il worker (ciò che si chiede resta in coda) e `worker?on=1` lo riavvia, `publish?period=2026-11` pubblica un mese del sistema aziendale (Commessa con cifre), `as?email=…&method=…&path=…&body=…` fa una richiesta come un'altra persona, `calls` elenca le chiamate a Brainy e Galley.

## Che cosa prova
Che il web del server si può provare per ruolo e con risposte, fonti e attese visibili, senza un modello né un'organizzazione: l'accesso finto offre più persone, il fornitore finto porta una domanda fino alla risposta con le citazioni riscontrate, e la scena dà a ognuno il suo ruolo (titolare, delegato, responsabile di unità, nessuno, chi gestisce il modello).

## Che cosa non prova
- La qualità di una risposta o di un deliverable: nessun modello li scrive.
- Jira, Brainy, Galley e Commessa: la scena li offre, la demo non li percorre (provati a mano nel secondo giro dell'11/12/2026).
- La vista di Bruna Unità (responsabile di unità): la scena le dà il ruolo, la demo non la apre.
- La simulazione con Docker (`deploy/compose.sim.yml`) con il fornitore che risponde e `OCTO_SIM_OTHERS`: non rilanciata qui (demo 125).
