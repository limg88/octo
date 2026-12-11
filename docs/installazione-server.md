# Installare Octo su un server Linux

Scritta l'11/12/2026 per un sistemista che non conosce Octo. Ogni passo è stato eseguito in una simulazione con Docker (clone pulito, nessun file dello sviluppo); che cosa la simulazione **non** ha potuto provare è al §18, e va letto prima di cominciare. Il disegno del servizio è in `architettura-server.md`; che cosa chiedere all'IT è in `richiesta-it-server.md`.

Convenzioni: i comandi si lanciano dalla radice del repository (`/opt/octo` in questa guida) con `sudo`. Il file di configurazione è `/etc/octo/octo.env`; le copie di sicurezza vanno in `/var/backups/octo`.

## 1. Che cosa si installa

Quattro container, più uno facoltativo, avviati con Docker Compose:

| Container | Che cosa fa | Chi lo raggiunge |
| --- | --- | --- |
| `server` | API e web app. Non chiama mai il modello. | Il reverse proxy, sulla porta pubblicata (`127.0.0.1:8080`). |
| `worker` | Esegue le corse del modello, le letture pianificate delle fonti e quelle chieste dalle pagine («Leggi ora», «Leggi da Jira»): con il worker fermo restano in coda. Nessuna porta. | Nessuno: esce verso il fornitore del modello e verso i tracker. |
| `db` | PostgreSQL 17: progetti, testi, domande, code delle corse. | Solo `server` e `worker`. |
| `objects` | SeaweedFS (S3): gli originali dei documenti. | Solo `server` e `worker`. |
| `proxy` (facoltativo) | Caddy: TLS davanti al `server`. | I browser, su 443 (e 80 per il rinvio a HTTPS). |

I dati stanno in tre volumi Docker (`octo_db`, `octo_objects`, `octo_data`), più `octo_proxy` e `octo_proxy-config` se si usa il proxy. Si entra solo con l'accesso aziendale (Microsoft Entra ID): Octo non ha utenti né password propri.

## 2. Requisiti

| Voce | Richiesto | Note |
| --- | --- | --- |
| Sistema operativo | Linux a 64 bit, `x86_64` o `arm64`, con cgroup v2 | Provato in Docker su `arm64`; su `x86_64` provate build e avvio in emulazione (§18). |
| CPU, memoria, disco | 4 vCPU, 8 GB, 100 GB | I container hanno un tetto di memoria (in tutto 6,25 GB con i default, §5). |
| Docker Engine | 24 o successivo | Provato con 29.8.2. |
| Docker Compose | plugin v2, **2.24 o successivo** | Provato con 5.5.0. Lo script rifiuta versioni più vecchie. |
| Altri programmi | `git`, `openssl`, `curl`, `bash` | Usati dagli script di `deploy/`. |
| Porte in ingresso | 443 (e 80) | Solo verso il reverse proxy. La 8080 del `server` resta su `127.0.0.1`. |
| Uscita, in esercizio | `login.microsoftonline.com`; il fornitore del modello; `*.atlassian.net`, `api.atlassian.com`, `dev.azure.com` se si leggono i tracker; Brainy e Galley se collegati | Dal `worker` e dal `server`. |
| Uscita, alla build | Docker Hub, `registry.npmjs.org`, `deb.debian.org`, `pypi.org`, `gvisor.dev`, `storage.googleapis.com` | Solo quando si costruiscono le immagini. |
| DNS | Un nome per Octo (per esempio `octo.azienda.example`) che risolve verso il server | Serve prima della registrazione in Entra. |
| Certificato | Per quel nome | Dell'organizzazione, oppure Let's Encrypt (§7). |

## 3. Che cosa avere in mano prima di cominciare

Queste cose non le produce l'installazione: vanno chieste (testo pronto in `richiesta-it-server.md`).

1. **Registrazione in Entra ID.** Un'API con lo scope `octo.access`, token di accesso in versione 2 e il claim facoltativo `acct`; un client «applicazione a pagina singola» con indirizzo di ritorno `https://<nome di Octo>/` (con la barra finale). Servono: ID del tenant, ID dell'applicazione dell'API, ID del client web.
2. **ID oggetto dell'amministratore.** L'«ID oggetto» in Entra (Utenti › la persona › Panoramica) di chi sceglierà il modello del server. Non è l'indirizzo di posta.
3. **Fornitore del modello.** Un indirizzo compatibile con OpenAI (finisce in `/v1`) e la sua credenziale (§10).
4. **Nome e certificato** (§7).
5. **Dove custodire i segreti.** Il file `/etc/octo/octo.env` contiene la chiave che cifra le credenziali delle fonti: va copiato nell'archivio dei segreti dell'organizzazione, **non** accanto alle copie del database.

## 4. Preparare il server

```bash
# Docker e il plugin compose: dal repository ufficiale di Docker per la distribuzione in uso.
docker --version
docker compose version
sudo systemctl enable --now docker
```

```bash
sudo git clone <indirizzo del repository> /opt/octo
```

```bash
cd /opt/octo && sudo git checkout <tag della versione da installare>
```

`systemctl enable docker` è ciò che fa ripartire Octo dopo un riavvio del server: i container hanno `restart: unless-stopped`.

Dietro un proxy aziendale in uscita, Docker va configurato per usarlo sia per scaricare le immagini sia durante la build (`/etc/systemd/system/docker.service.d/http-proxy.conf` e `~/.docker/config.json`, sezione `proxies`): non è stato provato nella simulazione.

## 5. Il file di configurazione

Il primo lancio dello script crea il file dal modello `deploy/.env.example`, leggibile solo dal proprietario, con i quattro segreti che può generare da solo, e si ferma:

```bash
cd /opt/octo && sudo deploy/install.sh
```

Atteso: `octo: written /etc/octo/octo.env with new secrets.` e l'invito a completarlo (uscita 2). Poi si apre il file e si riempie ciò che è vuoto:

```bash
sudo nano /etc/octo/octo.env
```

Regole del file: una riga `NOME=valore`, senza virgolette e senza nulla dopo il valore. Una variabile vuota vale come non impostata.

### Obbligatorie

| Variabile | Significato | Esempio |
| --- | --- | --- |
| `OCTO_DB_PASSWORD` | Password del PostgreSQL di Octo. **Generata.** Solo lettere e cifre. | — |
| `OCTO_S3_SECRET_KEY` | Chiave segreta dell'archivio degli originali. **Generata.** Solo lettere e cifre. | — |
| `OCTO_MASTER_KEY` | Chiave con cui sono cifrate le credenziali che le persone affidano a Octo (Jira, Azure DevOps, Confluence, Brainy, Galley). 32 byte in base64. **Generata.** Perderla significa che ognuno deve ridare le proprie credenziali. | — |
| `OCTO_ENTRA_AUTHORITY` | Dove l'organizzazione fa l'accesso. | `https://login.microsoftonline.com/<ID tenant>/v2.0` |
| `OCTO_ENTRA_TENANT_ID` | ID del tenant: l'unica organizzazione ammessa. | |
| `OCTO_API_AUDIENCE` | ID dell'applicazione che espone l'API di Octo (il campo `aud` dei token). L'ID nudo, non `api://…`. | |
| `OCTO_WEB_CLIENT_ID` | ID del client «applicazione a pagina singola». | |
| `OCTO_WEB_API_SCOPE` | Il permesso che la web app chiede. | `api://<ID dell'API>/octo.access` |
| `OCTO_PUBLIC_URL` | L'indirizzo di Octo come lo vede un browser, con `https` e senza barra finale. | `https://octo.azienda.example` |
| `OCTO_LLM_BASE_URL` | Indirizzo del fornitore del modello, compatibile con OpenAI. | `https://gateway.azienda.example/v1` |

### Da decidere

| Variabile | Significato | Default |
| --- | --- | --- |
| `OCTO_ENGINE_ADMINS` | ID oggetto di chi può scegliere il modello del server, separati da virgole. **Senza almeno uno nessuno può sceglierlo, e nessuna domanda ha risposta.** | vuoto |
| `OCTO_LLM_API_KEY` | Credenziale a consumo del fornitore, mandata come `Bearer`. | vuoto |
| `OCTO_LLM_OAUTH_TOKEN` | In alternativa: il token di un abbonamento, per un gateway che esegue la CLI ufficiale con l'account di chi chiama. Se c'è la chiave, vince la chiave. Vedi §17, punto 3. | vuoto |
| `OCTO_COMPOSE_FILES` | I file compose di questa installazione, in ordine, separati da spazi. Si aggiunge `compose.proxy.yml` per il TLS (§7) e `compose.sandbox.yml` per i calcoli (§15). | `compose.yml` |
| `OCTO_PUBLISHED_ADDRESS` | Dove il `server` è pubblicato sull'host, senza TLS. | `127.0.0.1:8080` |
| `OCTO_HOSTNAME`, `OCTO_TLS`, `OCTO_TLS_CERTS_FOLDER`, `OCTO_HTTPS_ADDRESS`, `OCTO_HTTP_ADDRESS` | Solo con `compose.proxy.yml`: §7. | — |
| `OCTO_BRAINY_URL`, `OCTO_GALLEY_URL` | Gli indirizzi MCP di Brainy (riunioni) e Galley (documenti). Vuoti: non si collega nulla. Il ritorno dell'accesso è `<OCTO_PUBLIC_URL>/links/<servizio>/callback`. | vuoti |
| `OCTO_PUBLISHER_KEY` | Chiave del lettore remoto del sistema aziendale (DWSI, §16). **Generata.** Vuota: nessuno pubblica. | generata |
| `OCTO_BACKUP_FOLDER` | Dove vanno le copie di `octo.sh backup`. | `/var/backups/octo` |
| `COMPOSE_PROJECT_NAME` | Il nome sotto cui nascono container, rete e volumi. | `octo` |

### Facoltative, con un default ragionevole

| Variabile | Significato | Default |
| --- | --- | --- |
| `OCTO_API_SCOPE` | Il nome del permesso che i token devono portare. | `octo.access` |
| `OCTO_S3_ACCESS_KEY` | Chiave di accesso dell'archivio degli originali. | `octo` |
| `OCTO_LLM_MONTHLY_CAP_USD` | Quanto una persona può spendere sul modello in un mese, in dollari. | `50` |
| `OCTO_LLM_RESERVATION_USD` | Quanto ogni corsa mette da parte prima di partire. | `0.5` |
| `OCTO_RUN_CONCURRENCY` | Quante corse del modello insieme (1–16). | `2` |
| `OCTO_READINGS_CRON` | Quando il `worker` legge Jira, Azure DevOps e Confluence, come riga di cron. È in UTC; il `server` la legge per dire in «Oggi» quando è la prossima lettura. | `*/15 * * * *` |
| `OCTO_DB_MEMORY`, `OCTO_OBJECTS_MEMORY`, `OCTO_SERVER_MEMORY`, `OCTO_WORKER_MEMORY`, `OCTO_PROXY_MEMORY` | Il tetto di memoria di ogni container. | `2g`, `1g`, `1g`, `2g`, `256m` |
| `OCTO_LOG_MAX_SIZE`, `OCTO_LOG_MAX_FILES` | Quanto cresce un file di log di un container e quanti se ne tengono. | `20m`, `5` |

Le variabili che cominciano per `OCTO_DEV_`, `OCTO_ALLOW_LOOPBACK_AUTHORITY` e `OCTO_SIM_` servono solo a demo e simulazione: su un server reale non si impostano.

## 6. I segreti

- I quattro generati dallo script escono da `openssl rand` (`-hex 24` per le due password, `-base64 32` per la chiave principale, `-hex 32` per la chiave del lettore remoto). Per rigenerarne uno a mano si usa lo stesso comando.
- `/etc/octo/octo.env` è di `root`, modo `600`. Lo script rimette il modo a ogni lancio.
- **Subito dopo l'installazione** una copia del file va nell'archivio dei segreti. Senza `OCTO_MASTER_KEY` una copia del database si ripristina, ma le credenziali delle fonti non si aprono più.
- `OCTO_DB_PASSWORD` non si cambia modificando solo il file: PostgreSQL tiene quella con cui è nato il volume. Per cambiarla: `sudo deploy/octo.sh compose exec db psql -U octo -c "alter user octo password '<nuova>'"`, poi il file, poi `sudo deploy/install.sh`.
- Nessun segreto è scritto nei log: lo verifica l'ultimo controllo del §11.

## 7. TLS e reverse proxy

Il `server` parla HTTP su `127.0.0.1:8080`. Davanti ci vuole TLS: la web app fa l'accesso con PKCE, che i browser concedono solo su `https`. Due strade.

### a. Il proxy incluso (Caddy)

In `/etc/octo/octo.env`:

```
OCTO_COMPOSE_FILES=compose.yml compose.proxy.yml
OCTO_HOSTNAME=octo.azienda.example
```

e una delle tre forme di `OCTO_TLS`:

| Certificato | `OCTO_TLS` | Altro |
| --- | --- | --- |
| Dato dall'organizzazione | `/certs/octo.crt /certs/octo.key` | `OCTO_TLS_CERTS_FOLDER=/etc/octo/certs`, con dentro i due file (catena completa nel `.crt`), leggibili solo da `root`. |
| Let's Encrypt | l'indirizzo di posta di chi amministra | Il nome deve essere raggiungibile da Internet sulle porte 80 e 443. |
| Firmato dal proxy stesso | `internal` | Solo per una prova: i browser avvisano e l'accesso da un dispositivo che non si fida non funziona. |

Il proxy ascolta su `0.0.0.0:443` e `0.0.0.0:80` (`OCTO_HTTPS_ADDRESS`, `OCTO_HTTP_ADDRESS` per cambiarli), rinvia l'80 al 443 e manda l'intestazione HSTS.

### b. Il reverse proxy dell'host

Se il server ha già nginx, Apache o un bilanciatore: lo si punta a `http://127.0.0.1:8080`, senza `compose.proxy.yml`. Deve passare l'intestazione `Host`, non mettere in cache `/api/`, e non interrompere le risposte lunghe: gli eventi di una domanda in corso sono un flusso (`text/event-stream`), quindi niente buffering su `/api/` e un tempo di attesa in lettura di almeno 10 minuti.

In entrambi i casi `OCTO_PUBLIC_URL` è `https://<nome>` e l'indirizzo di ritorno registrato in Entra è lo stesso seguito da `/`.

## 8. Primo avvio

```bash
cd /opt/octo && sudo deploy/install.sh
```

Lo script è idempotente: controlla Docker, dice quali variabili obbligatorie sono vuote, costruisce le immagini della revisione corrente (`octo-server:<revisione>`, `octo-worker:<revisione>`), avvia i container, aspetta che siano sani e passa la lista di controllo del §11. Alla prima build servono alcuni minuti; le successive usano la cache. Le tabelle del database sono create dal `server` al suo avvio: non c'è un passo di migrazione a parte.

Atteso in fondo: `octo: all the controls passed`.

## 9. L'amministratore

Octo non ha un utente amministratore da creare: chi entra è una persona dell'organizzazione, e «amministratore» è chi è elencato in `OCTO_ENGINE_ADMINS` con il suo ID oggetto.

1. Mettere l'ID oggetto in `OCTO_ENGINE_ADMINS` e rilanciare `sudo deploy/install.sh`.
2. Aprire `https://<nome di Octo>/` ed entrare con l'utente aziendale. Su un server appena installato la pagina dice «Nessun progetto»: è giusto.
3. Creare il primo progetto (§12): il modello del server si sceglie oggi da dentro un progetto.
4. Nel progetto: «Impostazioni» › «Server» › «Modello del server». Scegliere il modello del livello standard (e, volendo, del livello forte) fra quelli che il fornitore elenca, poi «Salva il modello». Finché non è salvato la pagina dice «Nessun modello scelto» e nessuna domanda ha risposta.

Chi non è in `OCTO_ENGINE_ADMINS` vede la stessa pagina senza poter salvare.

## 10. Collegare il fornitore del modello

`OCTO_LLM_BASE_URL` è un indirizzo compatibile con OpenAI (Chat Completions), che finisce in `/v1`. Tre casi:

1. **Un fornitore o un gateway raggiungibile per nome**: `OCTO_LLM_BASE_URL=https://…/v1` e `OCTO_LLM_API_KEY`.
2. **Un gateway sullo stesso server, fuori dai container** (per esempio `llm-api`): dai container l'host si chiama `host.docker.internal`, quindi `OCTO_LLM_BASE_URL=http://host.docker.internal:<porta>/v1`. Due attenzioni, tutte e due diverse dalla simulazione (§18): su Linux il gateway deve ascoltare su un indirizzo che i container raggiungono (quello del bridge di Docker, non `127.0.0.1`) ed essere chiuso verso l'esterno dal firewall; e la sua porta non deve essere la 8080, che è quella pubblicata da Octo (oppure si sposta Octo con `OCTO_PUBLISHED_ADDRESS`).
3. **Un gateway che usa un abbonamento personale** (`llm-api` con `CREDENTIAL_PER_REQUEST=1`): il token va in `OCTO_LLM_OAUTH_TOKEN`. È ciò che la simulazione ha usato; su un server condiviso è una scelta da prendere con l'IT (§17).

Dopo ogni cambio: `sudo deploy/install.sh`. Il controllo «the provider of the model answers the server with its models» dice se l'indirizzo e la credenziale sono giusti.

## 11. Verifica dopo l'installazione

```bash
cd /opt/octo && sudo deploy/octo.sh check
```

Controlli automatici (ognuno `[ok]` o `[NO]`):

- [ ] ogni container è avviato, e quelli con un controllo di salute sono sani;
- [ ] il `server` risponde sulla porta pubblicata;
- [ ] il reverse proxy risponde in TLS con il nome di Octo (solo con `compose.proxy.yml`; il certificato non è giudicato qui);
- [ ] la web app sa dove fare l'accesso;
- [ ] le tabelle del database sono quelle di questa versione;
- [ ] l'accesso dell'organizzazione è raggiunto dal `server`;
- [ ] il fornitore del modello risponde al `server` con i suoi modelli;
- [ ] l'archivio degli originali risponde al `server`;
- [ ] nessun segreto del file di configurazione è nei log.

Controlli a mano, dal browser di una persona dell'organizzazione:

- [ ] `https://<nome di Octo>/` si apre senza avvisi sul certificato;
- [ ] «Entra con l'utente aziendale» porta all'accesso dell'organizzazione e torna in Octo;
- [ ] l'amministratore salva il modello in «Impostazioni» › «Server»;
- [ ] in «Chiedi» una domanda su un progetto con dei testi ha risposta, con le fonti;
- [ ] un deliverable interno (per esempio «Verbale di riunione») esce in bozza;
- [ ] un deliverable per il cliente esce dopo aver segnato almeno un'evidenza «per il cliente» in «Impostazioni» › «Evidenze»;
- [ ] `sudo deploy/octo.sh logs worker` mostra, per ogni corsa, una riga `started` e una `ended`;
- [ ] dopo `sudo reboot` Octo torna su da solo e `sudo deploy/octo.sh check` è verde.

## 12. Il primo progetto e l'import di una cartella

Dal web oggi non si crea un progetto: un progetto nasce dall'app desktop di un project manager («Condividi») oppure, sul server, con questo comando. Il titolare è l'indirizzo con cui la persona fa l'accesso; i codici sono quelli di NetSuite (`PRJ` e sei cifre).

```bash
cd /opt/octo && sudo deploy/octo.sh create-project --name "DEEM" --code PRJ000000 --owner nome.cognome@azienda.example
```

Atteso: `Progetto «DEEM» creato: id deem-<otto caratteri>, codici PRJ000000.` L'id serve per l'import.

Per portare nel progetto la cartella che il project manager usava con l'app desktop (mail, riunioni, testi dei documenti, originali): la cartella si copia sul server e si importa. È montata in sola lettura; l'import è ripetibile (ciò che non è cambiato resta com'è).

```bash
cd /opt/octo && sudo deploy/octo.sh import <id del progetto> /percorso/della/cartella --dry-run
```

```bash
cd /opt/octo && sudo deploy/octo.sh import <id del progetto> /percorso/della/cartella
```

Atteso: `Import eseguito.`, il conteggio dei testi per tipo, `Originali nell'archivio: <n>.` e l'elenco di ciò che è stato scartato (impostazioni e file di lavoro dell'app: è normale).

## 13. Copie di sicurezza e ripristino

### Che cosa va copiato

| Che cosa | Dove sta | Come si copia |
| --- | --- | --- |
| Database | volume `octo_db` | `pg_dump`, dentro `octo.sh backup` |
| Originali | volume `octo_objects` | archivio del volume, a container fermo |
| Cartelle dei progetti | volume `octo_data` | archivio del volume |
| Configurazione e chiave principale | `/etc/octo/octo.env` | **a mano**, nell'archivio dei segreti: non è nelle copie |
| Certificato | `/etc/octo/certs` | a mano |

### Fare una copia

```bash
cd /opt/octo && sudo deploy/octo.sh backup
```

Octo **si ferma** per la durata della copia (nella simulazione meno di un minuto con 140 MB di originali), così le tre parti sono dello stesso istante; poi riparte. Una domanda in corso in quel momento è chiusa come fallita al riavvio. La copia è una cartella `octo-<data>T<ora>Z` con `db.dump`, `data.tar.gz`, `objects.tar.gz`, `MANIFEST` (revisione e ultima tabella) e `SHA256SUMS`, leggibile solo da chi l'ha fatta.

Ogni notte, con cron di `root` (alle 2:30, tenendo 14 giorni):

```
30 2 * * * OCTO_ENV_FILE=/etc/octo/octo.env /opt/octo/deploy/octo.sh backup >> /var/log/octo-backup.log 2>&1
45 2 * * * find /var/backups/octo -maxdepth 1 -name 'octo-*' -mtime +14 -exec rm -rf {} +
```

Le copie vanno poi portate fuori dal server con lo strumento di backup dell'organizzazione: `octo.sh` non lo fa.

### Ripristinare

Sullo stesso server, o su uno nuovo dopo i §4–§8 **con lo stesso `OCTO_MASTER_KEY`** nel file di configurazione:

```bash
cd /opt/octo && sudo deploy/octo.sh restore /var/backups/octo/octo-<data>T<ora>Z --yes
```

Il ripristino controlla le somme della copia, **sostituisce** database, cartelle e originali dell'installazione con quelli della copia, riavvia e ripassa i controlli. Senza `--yes` dice che cosa sta per fare e non fa nulla. Le password del database e dell'archivio del server nuovo possono essere diverse da quelle del vecchio.

Una prova di ripristino su una macchina di prova va fatta dopo la prima installazione e poi a scadenza: una copia mai ripristinata non è una copia.

## 14. Aggiornare e tornare indietro

### Aggiornare

```bash
cd /opt/octo && sudo git fetch --tags && sudo git checkout <tag nuovo>
```

```bash
diff <(grep -oE '^#?[A-Z_]+=' deploy/.env.example | tr -d '#' | sort -u) <(sudo grep -oE '^#?[A-Z_]+=' /etc/octo/octo.env | tr -d '#' | sort -u)
```

```bash
cd /opt/octo && sudo deploy/octo.sh update
```

Il secondo comando elenca le variabili che la versione nuova conosce e il file non ha (righe con `<`): si aggiungono prima di proseguire. `update` costruisce le immagini nuove mentre la versione vecchia risponde ancora, poi ferma Octo, fa una copia, avvia la versione nuova (che porta le tabelle alla sua versione) e ripassa i controlli. Nella simulazione: 55 secondi in tutto, nessun dato perso.

### Tornare alla versione precedente

Le tabelle vanno solo in avanti. Se la versione nuova non le ha cambiate, basta tornare al tag vecchio:

```bash
cd /opt/octo && sudo git checkout <tag vecchio> && sudo deploy/install.sh
```

Se le ha cambiate, la versione vecchia si rifiuta di partire e lo dice nei log (`The database was written by a later version of Octo…`). Allora si ripristina la copia che `update` ha fatto prima di aggiornare; ciò che è stato scritto dopo l'aggiornamento si perde:

```bash
cd /opt/octo && sudo git checkout <tag vecchio> && sudo deploy/octo.sh restore /var/backups/octo/octo-<copia fatta da update> --yes
```

Le immagini delle versioni precedenti restano sul server con il loro nome (`docker image ls 'octo-*'`); quelle che non servono più si tolgono a mano.

## 15. La sandbox dei calcoli (facoltativa, da concordare con l'IT)

Senza altro, Octo **rifiuta** ogni calcolo (`fence_unavailable`): risposte e deliverable senza calcoli funzionano. Per abilitarli si aggiunge `compose.sandbox.yml` a `OCTO_COMPOSE_FILES`: il `worker` gira allora come `root` in un container privilegiato, perché gVisor (`runsc`, versione fissata nell'immagine) lo richiede; i calcoli girano dentro gVisor come utente senza privilegi, senza rete. È un privilegio che l'IT deve approvare (`richiesta-it-server.md`, punto 6), e va provato sul kernel del server vero: §17.

## 16. Il lettore remoto del sistema aziendale (DWSI)

È un container a parte, da avviare su una macchina che raggiunge il data warehouse di NetSuite; pubblica verso Octo con `OCTO_PUBLISHER_KEY`. Le sue variabili e i suoi comandi sono in `deploy/remote.env.example`. Non è stato provato nella simulazione.

## 17. Prerequisiti aperti: che cosa chiedere all'IT

1. **gVisor sul kernel del server.** Nella simulazione la sandbox parte dentro Docker su una macchina virtuale Linux `arm64`. Da chiedere: se il `worker` può essere privilegiato, oppure se l'IT preferisce registrare `runsc` come runtime di Docker sull'host. Da provare lì: la prova ostile `packages/infrastructure/recinto/runsc.recinto.ts`.
2. **Privilegi del `worker`.** Due rilievi di sicurezza restano aperti (`architettura-server.md`, §20): con la sandbox è privilegiato l'intero `worker`, non il solo `runsc`; la cartella di lavoro di un calcolo limita ogni file ma non il totale. Da chiedere: se è accettabile per il pilota o se serve prima un servizio dei calcoli a parte.
3. **Abbonamento personale dietro un server condiviso.** Con `OCTO_LLM_OAUTH_TOKEN` tutte le corse di tutti passano dall'abbonamento di una persona. Da chiedere: quale fornitore è approvato per i dati dei clienti, chi intesta il contratto a consumo, quale tetto mensile.
4. **Accesso da telefoni non gestiti**, proxy in uscita, indirizzo IP fisso verso i tracker dei clienti: punti 1–3 di `richiesta-it-server.md`.

## 18. Differenze tra la simulazione e un server reale

La simulazione (demo 125, `deploy/compose.sim.yml`) ha provato la procedura, non l'ambiente. Che cosa era diverso:

| Nella simulazione | Su un server reale | Che cosa resta da provare |
| --- | --- | --- |
| Accesso finto al posto di Entra ID (una persona sintetica, nessuna password), raggiunto in HTTP su `localhost` | Entra ID dell'organizzazione | Registrazione, indirizzo di ritorno, token in versione 2 con `acct`, accesso condizionato, telefoni. |
| Nessun TLS davanti alla web app; il proxy incluso provato solo con certificato `internal` e solo con `curl` | Certificato vero | L'accesso dal browser attraverso il proxy; il certificato dell'organizzazione; Let's Encrypt. |
| Docker su macOS (macchina virtuale Linux `arm64`), utente ordinario, cartelle temporanee | Linux, `sudo`, `/opt/octo`, `/etc/octo`, `/var/backups/octo` | I percorsi e i permessi di `root`; SELinux o AppArmor; cgroup dell'host. |
| Immagini `amd64` costruite e avviate in emulazione, sane; nessuna corsa del modello su `amd64` | Di solito `x86_64` | Una domanda e un deliverable su `x86_64`. |
| Il gateway del modello sul computer, su `127.0.0.1`, raggiunto come `host.docker.internal` | Su Linux `127.0.0.1` dell'host non si raggiunge dai container | §10, caso 2. |
| Modello pagato dall'abbonamento di una persona | Contratto dell'organizzazione | §17, punto 3. |
| Rete aperta | Firewall, proxy in uscita | Build e letture dietro il proxy. |
| Letture pianificate spente, nessuna credenziale vera di Jira, Azure DevOps, Confluence; Brainy e Galley non collegati; nessun lettore DWSI | Fonti vere | Le letture a orario e i collegamenti. |
| Riavvio provato fermando e riavviando i container, e facendo uscire `server` e `worker` | Riavvio della macchina | `sudo reboot`, poi `octo.sh check`. |
| Copie sullo stesso disco | Copie fuori dal server | Il trasporto delle copie e un ripristino su un'altra macchina. |
| Aggiornamento fra due revisioni che non cambiano le tabelle; il rifiuto di tabelle più nuove provato con una riga finta | Aggiornamenti che cambiano le tabelle | Il ritorno indietro con ripristino, alla prima versione che le cambia. |
| Una persona, un progetto | Più persone insieme | I tetti di memoria sotto carico. |
| Sandbox: due calcoli eseguiti a mano nel `worker`, nessuno chiesto dal modello | gVisor sul kernel del server | §17, punto 1. |

## 19. Risoluzione dei problemi

Tutti incontrati nella simulazione, salvo dove è detto.

| Sintomo | Causa | Rimedio |
| --- | --- | --- |
| `octo: empty in /etc/octo/octo.env: OCTO_…` | Variabili obbligatorie vuote. | Riempirle (§5) e rilanciare. |
| `octo: docker compose … is too old` | Compose precedente al 2.24. | Aggiornare il plugin. |
| `set OCTO_HOSTNAME` (o `OCTO_TLS`) da compose | `compose.proxy.yml` elencato senza le sue variabili. | §7. |
| Dopo l'accesso: «Nessun progetto» | Server nuovo, o la persona non è titolare né delegata di nulla. | §12; il titolare è l'indirizzo con cui si fa l'accesso. |
| «Nessun modello scelto: finché non lo salvi, il motore nuovo non risponde» | Il modello del server non è mai stato salvato. | §9, punto 4. |
| La pagina del modello non lascia salvare | Chi è entrato non è in `OCTO_ENGINE_ADMINS`. | Aggiungere il suo ID oggetto e rilanciare `install.sh`. |
| L'elenco dei modelli è vuoto; `[NO] the provider of the model answers…` | Indirizzo o credenziale del fornitore sbagliati, o fornitore non raggiungibile dai container. | §10. Da dentro: `sudo deploy/octo.sh compose exec server node -e "fetch(process.env.OCTO_LLM_BASE_URL+'/models').then(r=>console.log(r.status))"`. |
| Una domanda resta in attesa | Il `worker` è fermo o non sano. | `sudo deploy/octo.sh status`, `sudo deploy/octo.sh logs worker`. |
| Un deliverable per il cliente esce senza fonti, e la pagina avvisa | Nessuna evidenza è segnata «per il cliente». | «Impostazioni» › «Evidenze». |
| Il `server` riparte in continuazione; nei log `The database was written by a later version of Octo` | Si è tornati a una versione più vecchia delle tabelle. | §14. |
| Il `server` riparte in continuazione; nei log `The server is not configured: check OCTO_…` | Un valore del file ha una forma sbagliata (un indirizzo che non è tale, una chiave principale che non è di 32 byte). | Correggere la variabile nominata. |
| `octo: the copy in … is not whole` | La copia è stata alterata o troncata. | Usarne un'altra. |
| Un calcolo è rifiutato (`fence_unavailable`) | La sandbox non è abilitata. | §15. |
| Il browser rifiuta il certificato | `OCTO_TLS=internal`, o catena incompleta nel `.crt`. | §7. |
| All'accesso Entra risponde che l'indirizzo di ritorno non corrisponde (non incontrato: l'accesso era finto) | In Entra l'indirizzo non è `OCTO_PUBLIC_URL` seguito da `/`, o non è di tipo «applicazione a pagina singola». | Correggere la registrazione. |
| Nei log di `objects`: `IAM gRPC service on filer is UNAUTHENTICATED` | Avviso di SeaweedFS: quel servizio ascolta solo dentro il suo container. | Nessuno. |
| Nella simulazione: dopo un riavvio si deve rifare l'accesso | L'accesso finto cambia chiave a ogni avvio. | Solo della simulazione. |

Comandi utili:

```bash
cd /opt/octo && sudo deploy/octo.sh status
```

```bash
cd /opt/octo && sudo deploy/octo.sh logs server worker
```

I log di `server` sono righe JSON (una per richiesta, senza ciò che segue il `?` di un indirizzo e senza i controlli di salute); quelli di `worker` sono righe di testo, due per corsa. `octo.sh logs` aggiunge l'ora a ogni riga; `OCTO_LOG_LINES=2000` ne mostra di più.

## 20. Appendice: la simulazione su un computer senza Entra

Per provare tutta la procedura su un portatile con Docker, senza toccare nulla di reale. `deploy/compose.sim.yml` aggiunge un accesso finto e un fornitore finto (che elenca due modelli e risponde senza nessun modello dietro: cerca nei testi del progetto e ne riporta le frasi, citandole). In una cartella vuota:

```bash
git clone <indirizzo del repository> octo-sim && cd octo-sim
```

```bash
export OCTO_ENV_FILE="$PWD/../octo-sim.env" && deploy/install.sh
```

Lo script scrive il file e si ferma. Si aggiungono in fondo al file i valori della simulazione (una riga aggiunta in fondo vale su quella vuota più sopra):

```bash
cat >> "$OCTO_ENV_FILE" <<EOF
OCTO_COMPOSE_FILES=compose.yml compose.sim.yml
COMPOSE_PROJECT_NAME=octo-install-sim
OCTO_ENTRA_AUTHORITY=http://localhost:18081/11111111-2222-3333-4444-555555555555/v2.0
OCTO_ENTRA_TENANT_ID=11111111-2222-3333-4444-555555555555
OCTO_API_AUDIENCE=octo-api-sim
OCTO_WEB_CLIENT_ID=octo-web-sim
OCTO_WEB_API_SCOPE=api://octo-api-sim/octo.access
OCTO_PUBLIC_URL=http://localhost:18080
OCTO_PUBLISHED_ADDRESS=127.0.0.1:18080
OCTO_LLM_BASE_URL=http://provider:8080/v1
OCTO_ENGINE_ADMINS=sim-admin
OCTO_READINGS_CRON=0 0 1 1 *
OCTO_BACKUP_FOLDER=$PWD/../octo-sim-copie
EOF
```

```bash
deploy/install.sh
```

Le porte 18080 (web) e 18081 (accesso finto) si possono cambiare: la prima in `OCTO_PUBLIC_URL` e `OCTO_PUBLISHED_ADDRESS`, la seconda in `OCTO_ENTRA_AUTHORITY` **e** in `OCTO_SIM_ENTRA_PORT=<porta>`, che va aggiunta al file: senza, l'accesso finto resta sulla 18081 e l'entrata non riesce.

Altre persone finte, per provare i permessi per ruolo: `OCTO_SIM_OTHERS=<id>|<nome>|<indirizzo>;<id>|<nome>|<indirizzo>` nel file; la pagina dell'accesso finto le offre tutte («Entra come …»). Un ruolo lo dà poi il progetto: titolare in `create-project`, delegato da «Impostazioni».

Limiti della simulazione: il fornitore finto non ha un modello dietro. «Chiedi» e i deliverable si provano nel loro percorso (coda, avanzamento, fonti citate, approvazione), non nella qualità di ciò che è scritto. Una domanda che contiene `[lenta]` risponde dopo un minuto per chiamata, una che contiene `[errore]` fallisce: servono a vedere attese ed errori. Per una scena più ricca senza Docker (Jira, Brainy, Galley e sistema aziendale finti): `demo/126-scena-di-prova`.

Atteso: `octo: all the controls passed`. Poi `http://localhost:18080`: «Entra con l'utente aziendale» › «Entra come Amministratore di prova» (indirizzo `admin@example.test`, ID oggetto `sim-admin`). Da qui valgono i §9, §12, §13 e §14 senza `sudo`. Per «Chiedi» con un modello vero si aggiunge in fondo al file l'indirizzo di un fornitore vero e si rilancia lo script; la credenziale può restare fuori dal file, nell'ambiente di chi lancia. Per un gateway sul computer, in ascolto sulla porta 8080:

```bash
echo "OCTO_LLM_BASE_URL=http://host.docker.internal:8080/v1" >> "$OCTO_ENV_FILE"
```

```bash
OCTO_LLM_OAUTH_TOKEN=<token> deploy/install.sh
```

La credenziale va ripassata allo stesso modo a ogni comando che riavvia i container (`install`, `update`, `backup`, `restore`, `up`): senza, ripartono senza credenziale.

Per togliere tutto, volumi compresi:

```bash
deploy/octo.sh compose down --volumes
```

La demo `demo/125-installazione-server/run.sh` fa questi passi da sola, con un nome di progetto e porte suoi.
