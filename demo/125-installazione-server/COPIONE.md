# Demo 125 — L'installazione del server, simulata

Durata: 4 minuti con le immagini già costruite una volta (la prima build ne aggiunge alcuni). Dati sintetici: il progetto «Aurora» con due testi e un originale, una persona finta (Amministratore di prova). Un accesso finto e un fornitore finto stanno al posto di Entra ID e del modello: nessun modello è chiamato e nulla è speso.

## Perché
Octo server non aveva una procedura di installazione: c'erano i file compose e nient'altro. Il criterio: un sistemista che ha solo il repository, Docker e `docs/installazione-server.md` installa, crea il primo progetto, fa una copia, la ripristina su un'installazione nuova e aggiorna, senza toccare il codice.

## Prerequisiti
- Docker acceso, con il plugin compose 2.24 o successivo; `git`, `openssl`, `curl`.
- Le modifiche da provare devono essere in un commit: la demo installa da un clone del commit corrente, non dalla cartella di lavoro.
- Porte libere su questo computer: 18125 e 18126.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/125-installazione-server/run.sh
   ```
2. **Un server pulito** — il clone non ha `node_modules` né `.env.local`. Atteso: `OK  il clone non ha dipendenze installate né file locali`.
3. **Il primo lancio** di `deploy/install.sh` scrive il file di configurazione e si ferma. Atteso: `OK  lo script si ferma e chiede di completare il file`, `OK  il file è leggibile solo dal proprietario`, `OK  i quattro segreti sono stati generati`.
4. **L'installazione** — completato il file con i valori dell'appendice della guida, lo stesso script costruisce, avvia e controlla. Atteso: otto righe `[ok]`, `octo: all the controls passed`, `OK  server e worker non girano come root`.
5. **Il primo progetto** — `deploy/octo.sh create-project` e `deploy/octo.sh import` su una cartella montata in sola lettura. Atteso: `Progetto «Aurora» creato: id aurora-…`, `Nuovi 2, cambiati 0, invariati 0.`, `Originali nell'archivio: 1.`
6. **Riavvio** — `down` e `up`. Atteso: `OK  dopo il riavvio`.
7. **Copia e ripristino** — `backup`, poi i volumi sono cancellati, `install.sh` rifà un'installazione vuota e `restore --yes` riporta la copia. Atteso: `OK  l'installazione nuova è vuota`, `OK  dopo il ripristino`.
8. **Aggiornamento** — `update`: copia, immagini, avvio, controlli. Atteso: `OK  dopo l'aggiornamento`, `OK  l'aggiornamento ha fatto la sua copia`.
9. **I log** — atteso: `OK  nessun segreto del file di configurazione è nei log`, `OK  i controlli di salute non riempiono il log del server`.
10. L'ultima riga è `Tutto come atteso.` Container, volumi e cartella temporanea sono tolti all'uscita.

Per guardarla dal browser, la demo si lascia accesa:
```bash
bash demo/125-installazione-server/run.sh --keep
```
poi `http://localhost:18125`, «Entra con l'utente aziendale» › «Entra come Amministratore di prova»; l'ultima riga dice come toglierla.

## Che cosa prova
Che la procedura di `docs/installazione-server.md` regge da un clone pulito: configurazione da un solo file con i segreti generati, avvio con controlli di salute, tabelle create all'avvio, utenti non root, dati che restano al riavvio, copia e ripristino su un'installazione nuova, aggiornamento senza perdita, log senza segreti.

## Che cosa non prova
- L'accesso vero (Entra ID), il TLS e il reverse proxy: la demo parla HTTP su `localhost` con un accesso finto.
- Una risposta del modello: il fornitore finto elenca due modelli e basta. Con un gateway vero «Chiedi» e i deliverable sono stati provati a mano l'11/12/2026 (`docs/Prossima-sessione.md`).
- Un aggiornamento che cambia le tabelle: la demo aggiorna alla stessa revisione.
- Linux vero, `x86_64`, `sudo`, la sandbox dei calcoli: `docs/installazione-server.md`, §18.
