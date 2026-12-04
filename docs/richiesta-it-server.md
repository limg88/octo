# Richiesta all'IT: Octo su un server condiviso

Scritta il 21/11/2026. È il testo da mandare all'IT; le parti fra parentesi quadre vanno completate da chi la manda. Il disegno a cui si riferisce è in `architettura-server.md`; lo stato di ogni risposta si tiene in `verifiche-da-fare.md` («A0 — richieste all'IT»). La richiesta sulla posta di Windows resta quella di `richiesta-it-posta.md` e non è ripetuta qui.

---

**Oggetto:** Octo — da applicazione desktop a servizio interno condiviso: che cosa ci serve da voi

Ciao [nome],

Octo è l'applicazione interna che aiuta i project manager a tenere il filo di un progetto: legge le fonti (documenti, tracker, posta, NetSuite), risponde citando la fonte e prepara le bozze dei documenti ricorrenti. Oggi gira solo sul computer del project manager. Vogliamo portarla su un piccolo servizio interno, così che project manager e responsabili di BU la usino anche dal telefono e che le letture non dipendano dal computer acceso di qualcuno.

In breve: un servizio in container (API, un processo che fa le letture pianificate, un database PostgreSQL, un archivio S3-compatibile per gli originali dei documenti, per ora anche un volume con le cartelle dei progetti), una web app servita dallo stesso servizio, e l'app desktop che diventa un client. Si entra solo con l'accesso aziendale (Entra ID); il servizio non conserva password.

Ci servono sei cose. Per ciascuna diciamo che cosa chiediamo e che cosa ci basta sapere se la risposta è no.

**1. Registrazione in Entra ID**

Octo ha già una registrazione per il solo accesso dal desktop (applicazione pubblica, senza segreto, permessi `openid profile email offline_access`). [ID dell'applicazione]

Chiediamo:

- una registrazione per l'**API di Octo** che esponga uno scope delegato (per esempio `api://[id]/octo.access`), con token di accesso in versione 2 (nel manifesto `api.requestedAccessTokenVersion: 2`; nel manifesto vecchio `accessTokenAcceptedVersion: 2`) e il claim facoltativo `acct`, che distingue gli ospiti dai membri dell'organizzazione: Octo rifiuta gli ospiti e, senza quel claim, non fa entrare nessuno;
- per il client, oltre al ritorno `http://localhost` già registrato per il desktop, un **indirizzo di ritorno di tipo «applicazione a pagina singola»** per la web app: `https://[nome host di Octo]/` (codice di autorizzazione con PKCE, nessun segreto);
- il consenso dell'amministratore allo scope dell'API per il client;
- un **ruolo dell'app** `Octo.ResponsabileBU`, assegnato a un gruppo che ci indicate voi, così che arrivi nel token nel campo `roles`;
- la conferma che l'**accesso da un telefono non gestito** dall'azienda è ammesso per questa applicazione, o quali condizioni pone l'accesso condizionato (dispositivo conforme, app approvata, rete).

Non chiediamo permessi di applicazione, né accesso a Graph oltre al profilo di chi entra.

**2. Dove far girare i container**

- Un host (una macchina virtuale basta) con Docker o equivalente, raggiungibile in HTTPS dai telefoni dei project manager: da Internet dietro l'accesso aziendale, oppure solo da VPN se è la vostra regola. [Ci dite voi quale delle due.]
- Dimensioni di partenza: 4 vCPU, 8 GB di memoria, 100 GB di disco, copie di sicurezza del volume e del database.
- Un nome host e un certificato.
- I container partono con le opzioni predefinite di Docker, da utente ordinario e senza capacità aggiunte: non chiediamo profili di sicurezza particolari. [Nota interna: la richiesta di un profilo seccomp nostro e di `/proc` senza maschere è caduta il 21/11/2026, quando abbiamo deciso di non eseguire calcoli sul server; vedi `prove-arresto.md`, S2.]
- Un segreto in più da custodire sull'host: una chiave di 32 byte con cui Octo cifra le credenziali che ogni project manager gli affida per leggere Jira, Azure DevOps e Confluence. Deve stare nell'archivio dei segreti dell'host, non accanto al database né nelle sue copie. [Ci dite voi quale archivio usate.]
- Il container *worker* deve poter uscire in HTTPS verso i tracker che legge: Atlassian (`*.atlassian.net`, `api.atlassian.com`), Azure DevOps (`dev.azure.com`) e gli eventuali tracker dei clienti del punto 3.
- Un secondo punto, che può essere lo stesso host: una macchina **nella rete da cui si raggiunge il data warehouse di NetSuite (DWSI)** senza la VPN personale di un project manager. Lì gira un piccolo lettore che interroga il warehouse in sola lettura e pubblica verso l'API di Octo solo in uscita, in HTTPS, con un token di servizio. L'utente di sola lettura del warehouse resta su quella macchina.

**3. Raggiungibilità dei tracker dei clienti**

Dall'host del punto 2 il servizio deve poter chiamare, in sola lettura e in HTTPS: Jira e Confluence Cloud (`*.atlassian.net`), Azure DevOps (`dev.azure.com`) e [eventuali tracker di clienti raggiungibili solo da reti autorizzate]. Le credenziali sono quelle personali di ogni project manager, custodite cifrate sul servizio. Ci serve sapere se l'host esce con un indirizzo fisso (alcuni clienti autorizzano per indirizzo) e se c'è un proxy in uscita.

**4. Provider del modello linguistico**

Il servizio manda a un modello Claude, a consumo, i passaggi dei documenti di progetto che servono a rispondere. Ci serve sapere:

- quale **provider è approvato per i dati dei clienti** (Anthropic direttamente, oppure tramite Amazon Bedrock, Microsoft Foundry o Google Vertex) e con quale contratto;
- chi intesta il contratto a consumo e quale tetto mensile di spesa possiamo fissare per il pilota [3-5 persone];
- se ci sono categorie di documenti che non devono mai essere inviate: Octo permette già di escluderle fonte per fonte.

Indirizzo e credenziale del provider sono configurazione del servizio: cambiarli non richiede modifiche al codice. Il servizio parla con il modello attraverso un'API compatibile con OpenAI (Chat Completions): va bene qualunque provider approvato che la offra, direttamente o tramite un gateway interno. Ci serve sapere quale è **approvato per i dati dei clienti**.

L'archivio degli originali è un container in più (SeaweedFS, licenza Apache-2.0) sullo stesso host, raggiungibile solo dal servizio, con una sua chiave da custodire come le altre: va compreso nelle copie di sicurezza.

**5. Posta su Windows**

Resta valida la richiesta già mandata il [data] (`Mail.Read` delegato per il nuovo Outlook). Con il servizio cambierebbe solo dove finisce la posta scelta dal project manager; la corrispondenza personale continua a non lasciare il computer.

**6. La sandbox dei calcoli**

Alcune risposte e alcuni deliverable fanno calcoli (somme di ore, tabelle da un foglio Excel): li esegue uno script Python, scritto da Octo o dal modello, che deve girare isolato. Usiamo gVisor (`runsc`, licenza Apache-2.0): un contenitore per ogni calcolo, radice in sola lettura, una cartella di lavoro nuova buttata alla fine, utente non root, nessuna rete, limiti di tempo, memoria, uscita e file. Nessun segreto entra nel contenitore.

Chiediamo:

- Il permesso, per il solo container *worker*, di avviare gVisor: `runsc` è già nell'immagine del worker (pacchetto del repository ufficiale di gVisor). Come lo abbiamo provato, il worker gira come root in un container privilegiato con un suo namespace di cgroup (`deploy/compose.sandbox.yml`). Sono privilegi del worker, non dei calcoli, che girano dentro gVisor come utente senza privilegi, senza capacità e senza rete. La prova è verde in Docker sul Mac di sviluppo (aarch64); va ripetuta sull'host vero, e se preferite un insieme di privilegi più stretto (capacità `SYS_ADMIN` e profili seccomp e AppArmor dedicati invece di `privileged`) lo proviamo insieme.
- In alternativa, se preferite non dare quei privilegi al worker: il runtime `runsc` registrato in Docker sull'host, così che il worker chieda un contenitore per calcolo all'host. Ci dite voi quale delle due è accettabile.

Finché la prova ostile (`packages/infrastructure/recinto/runsc.recinto.ts`) non è verde su quell'host, Octo rifiuta ogni calcolo: non ne esegue nessuno senza sandbox.

**Che cosa non chiediamo**

- Nessun accesso in scrittura ai sistemi dei clienti, salvo la creazione e il cambio di stato di ticket sul nostro Jira interno, dopo una conferma del project manager.
- Nessun dato dei clienti nel repository del codice.
- Nessun segreto dell'applicazione in Entra: i client sono pubblici.

Se è più comodo ne parliamo a voce: [disponibilità].

Grazie,
[firma]
