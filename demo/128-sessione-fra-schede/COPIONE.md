# Demo 128 — La sessione vale fra le schede, e il token non va sul disco

Durata: 1 minuto. Dati sintetici: il progetto «Aurora» della scena di prova (demo 126) e Paola Verdi, titolare finta. Nessun modello è chiamato, nessuna credenziale vera.

## Perché
La prova end-to-end dell'11/12/2026 ha trovato che ogni scheda nuova chiedeva di rientrare: il token stava nella sola scheda (decisione D9). Scelta dell'11/12: il token resta della scheda (`sessionStorage`), ma una scheda nuova lo chiede alle schede aperte dello stesso sito e dello stesso browser; «Esci» lo toglie a tutte. Nulla viene scritto sul disco: chiuse tutte le schede si rientra. In più la pagina arriva con una Content-Security-Policy, perché il rischio che resta è uno script ostile dentro la pagina.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/128-sessione-fra-schede/run.sh
   ```
   La scena parte su porte libere; un browser vero entra come Paola Verdi.
2. **Una scheda** — Atteso: `OK  la scheda ha il token` e `OK  nulla del token è in ciò che il browser tiene sul disco`.
3. **Seconda scheda**, aperta direttamente su «Commessa». Atteso: `OK  la seconda scheda è di Paola`, `OK  non è passata dalla pagina di accesso`, `OK  ed è al posto chiesto` (`1-seconda-scheda.png`).
4. **Un altro browser** (un altro profilo). Atteso: `OK  chiede di entrare`: il passaggio vale solo fra le schede dello stesso browser.
5. **«Esci» nella seconda scheda.** Atteso: `OK  la prima scheda è alla pagina di accesso, senza ricaricarla`, `OK  e dice che la sessione è finita`, `OK  nessuna delle due ha più il token` (`2-prima-scheda-dopo-esci.png`).
6. **Scheda nuova dopo l'uscita.** Atteso: `OK  pagina di accesso`.
7. **Content-Security-Policy** — la demo stampa l'intestazione. Atteso: `OK  gli script sono solo quelli del sito`, `OK  nessun «unsafe-inline» per gli script, nessun «unsafe-eval»`, `OK  uno script scritto dentro la pagina non viene eseguito`.
8. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-128/`. La scena si ferma da sola.

## Che cosa prova
- La sessione vale fra le schede senza che il token lasci la memoria del browser.
- Uscire da una scheda è uscire da tutte; lo stesso accade quando il server non accetta più il token.
- Uno script scritto nella pagina (il modo più comune di rubare un token) non viene eseguito.

## Che cosa non prova
- L'accesso con Entra vero: qui l'accesso è finto. La Content-Security-Policy lascia parlare la pagina con il sito e con l'origine dell'autorità di accesso configurata (`OCTO_ENTRA_*`): se l'IT mette l'accesso dietro un altro indirizzo, la pagina va riprovata là.
- Un browser senza `BroadcastChannel`: lì ogni scheda entra per conto suo, come prima.

## Test
```bash
pnpm vitest run packages/ui/test/web-sign-in.test.ts apps/server/test/content-security.test.ts apps/server/test/app.test.ts
```
