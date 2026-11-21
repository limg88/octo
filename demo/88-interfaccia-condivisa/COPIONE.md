# Demo 88 — L'interfaccia condivisa

Durata: 4 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e l'accesso finto dell'organizzazione. Un browser vero (Chromium) guidato dallo script; nessun dato reale.

## Perché
È il terzo pezzo del server condiviso (`docs/architettura-server.md`, A3): l'interfaccia di Octo non è più dentro l'app desktop ma in un pacchetto suo (`packages/ui`), e la stessa interfaccia si apre da un browser parlando col server in HTTP. Il criterio: «Oggi» di un progetto di prova letto dal telefono (390×844) e alla misura della finestra del desktop (1280×860), stessa interfaccia.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova); Chromium di Playwright installato (`pnpm exec playwright install chromium`).

## Passi
1. Lancia la demo (è anche `pnpm e2e:web`):
   ```bash
   bash demo/88-interfaccia-condivisa/run.sh
   ```
   Costruisce la web app, crea «Aurora» con ore, previsionale e tracker, la consegna a un server avviato qui e apre il browser.
2. **Telefono, 390×844** — atteso, cinque righe `OK`:
   ```
   OK  «Oggi» di Aurora mostra i suoi segnali (5 segnali)
   OK  dice chi è entrato
   OK  nessuno scorrimento orizzontale (0 punti fuori)
   OK  solo le sezioni servite dal server (Oggi2)
   OK  installabile: manifesto e service worker
   ```
   Che cosa è successo: la pagina ha chiesto al server come si entra, è andata all'accesso dell'organizzazione ed è tornata con un token (codice di autorizzazione con PKCE, fatto dal browser); con quel token ha chiesto i progetti e «Oggi» di Aurora. La pagina del giorno l'ha composta il server, con lo stesso codice del desktop, sulla cartella che tiene lui.
3. **Desktop, 1280×860** — atteso le stesse cinque righe, poi:
   ```
   OK  gli stessi segnali dal telefono e dal desktop
   ```
4. Apri le due schermate che lo script nomina (`oggi-telefono.png`, `oggi-desktop.png`): è la stessa interfaccia. Sul telefono la barra laterale diventa una barra in alto (progetto, sezioni in riga, chi è entrato) e ciò che stava affiancato va uno sotto l'altro.
5. Il desktop di oggi non è cambiato: `pnpm e2e` passa come prima, sui progetti locali.

## Che cosa non c'è ancora
- Dal server per ora «Oggi» si **legge**. Ciò che si decide sulla pagina (fatto, più tardi, un punto aperto) risponde «Per un progetto condiviso questo si fa ancora dall'app sul computer»: lo stato condiviso con versioni arriva con A5. Le altre sezioni non sono offerte.
- La cartella di «Aurora» sul server ce la mette la demo: l'importatore arriva con A4. La posta non compare: la legge il computer, non il server (A9).
- L'app desktop apre ancora solo progetti locali: diventa client del server con A9.
- Il token vive finché la scheda è aperta: chiusa la scheda si rientra.
- Su un telefono vero e con l'accesso vero: voci A3.1 e A3.2 di `docs/verifiche-da-fare.md`.
