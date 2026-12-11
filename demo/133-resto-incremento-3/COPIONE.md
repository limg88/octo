# Demo 133 — Resto dell'incremento 3 e D6: progetti, modello, glossario e preferenze dal web

Durata: 2 minuti. Dati sintetici: la scena di prova (demo 126) con il progetto «Aurora», Ada Admin, Nino Nessuno e Paola Verdi, il fornitore finto. Nessun modello vero è chiamato, nulla di vero è raggiunto.

## Perché
Chiude, sulla web app del server, ciò che dell'incremento 3 di `output/fonti-e-funzioni.md` c'era solo sul desktop, più D6 (decisioni 111–122):
- l'unità di un progetto, scritta dall'amministratore dal web;
- un progetto creato dal web, anche da un archivio `.zip` della cartella del desktop;
- l'archiviazione e il ripristino, «Tutti i progetti»;
- lo stato del modello del server;
- il livello del modello per progetto;
- la proposta del glossario in coda;
- il tema che segue la persona.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`); il comando `zip` (c'è su macOS).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/133-resto-incremento-3/run.sh
   ```
2. **Ada, unità di Aurora (D6).** Ada non ha progetti: da «Apri «Modello del server»» scrive «Delivery Sud» come unità di Aurora. Atteso: `OK  l’unità di Aurora è salvata dal web`, `OK  dopo il ricaricamento l’unità è ancora «Delivery Sud»` (`1-unita-dei-progetti.png`).
3. **Nino crea un progetto da un archivio.** Atteso: `OK  senza un codice il progetto non si crea`, `OK  il progetto c’è, e Nino ci è dentro`, `OK  le regole dell’archivio sono le regole del progetto` (`2-progetto-da-archivio.png`).
4. **Paola: stato del modello e «Tutti i progetti».** Crea «Borea di prova» e apre la vista d'insieme. Atteso: `OK  la pagina dice quale modello risponde`, `OK  «Tutti i progetti» mostra Aurora e Borea` (`3-tutti-i-progetti.png`).
5. **Archivia e ripristina.** Atteso: `OK  Borea è fra gli archiviati` (`4-archiviato.png`), `OK  ripristinato, Borea torna fra i progetti`.
6. **Modello del progetto.** Paola mette «Forte» sulla scrittura dei deliverable di Aurora. Atteso: `OK  il livello è salvato sul server`, `OK  dopo il ricaricamento la scrittura dei deliverable è su «Forte»` (`5-modello-del-progetto.png`).
7. **Glossario.** «Chiedi al modello le coppie». Atteso: `OK  la richiesta è accolta in coda (202)`, `OK  il worker la esegue e la pagina rilegge il glossario, senza errori`.
8. **Tema.** Paola sceglie il tema scuro, chiude il browser e rientra da un browser nuovo. Atteso: `OK  in un browser senza ricordi il tema è scuro: sta sul server` (`6-tema-dal-server.png`).
9. L'ultima riga è `Tutto come atteso.` Le schermate sono in `$TMPDIR/octo-demo-133/`. La scena si ferma da sola.

## Che cosa prova
- Ciò che sul desktop si fa dal menu dei progetti e dalle impostazioni si fa anche dal web, con le regole del server: un codice di commessa obbligatorio, l'archiviazione solo del titolare, l'unità solo dell'amministratore.
- Il livello scelto per il progetto e il tema stanno sul server, non nel browser.

## Non prova
- Che il modello proponga coppie davvero: il fornitore finto risponde con il minimo che lo schema accetta, cioè nessuna coppia. Il caso con coppie lo provano i test (`apps/server/test/readings.test.ts`).
- Che una corsa usi il livello «Forte» con un modello vero: lo provano i test del motore (`apps/server/test/openai-engine.test.ts`); il modello vero è nella fase 6.
- «Calcola» sul web: la scena non ha il recinto (sandbox).
