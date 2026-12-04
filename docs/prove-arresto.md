# Prove d'arresto del piano del server (A1)

Le quattro prove di `architettura-server.md` §10, con l'esito di ciascuna. Si rifanno con `bash demo/86-prove-arresto/run.sh` (copione in `demo/86-prove-arresto/COPIONE.md`); stanno fuori dalla suite perché aprono un browser, un container o spendono credito. Dati sintetici soltanto.

| # | Prova | Esito | Data |
|---|---|---|---|
| S1 | Il runner di oggi, in un container Linux con credenziale a consumo, risponde su «Aurora» con citazioni verificate; i token usati si leggono dal risultato | **passata**, con la credenziale di un abbonamento: il costo a consumo resta da verificare (A1.4) | 21/11/2026 |
| S2 | La sandbox di Claude Code parte nel container e la prova ostile passa | **passata per le scritture, non basta per il server**: la sandbox parte (con il profilo seccomp del recinto e `systempaths=unconfined`) e nulla è scritto fuori dalla cartella di lavoro, ma una corsa con calcoli legge le cartelle accanto al suo progetto. Sul server «Con calcoli» e script non sono offerti (quarto esito) | 21/11/2026 |
| S3 | Token di accesso per l'API ottenuto da browser e da desktop contro l'Entra finto, rifiutato se falsificato o di un'altra organizzazione | **passata** | 21/11/2026 |
| S4 | Accesso Entra vero da un telefono non gestito | dipende dall'IT: voce A1.1 di `verifiche-da-fare.md` | — |

**Aggiornamento del 4/12/2026 (piano A14, `docs/architettura-server.md` §20).** S1 e S2 provano il runner di ieri (Claude Code da riga di comando) e vanno ripetute sul motore nuovo: S1 con il motore OpenAI del worker (demo 115 sul fornitore finto, mai con un modello vero finora), S2 con la sandbox gVisor dei calcoli (`packages/infrastructure/recinto/runsc.recinto.ts`, non ancora lanciata: `docs/esiti-a14.md`). La decisione del 21/11 di non offrire «Con calcoli» sul server è riaperta: i calcoli tornano quando la prova ostile di gVisor è verde sull'host del worker; fino ad allora il server li rifiuta.

## S1 — il motore su un server Linux, a consumo

> **Tolta con A14.9 (4/12/2026).** Il server non usa più Claude Code: `s1-server-runner.recinto.ts`, il passo `s1` di `deploy/prove/run.sh` e gli script dell'abbonamento sono cancellati. Quel che segue resta come storia della prova del 21/11.

**Che cosa si prova.** `packages/infrastructure/recinto/s1-server-runner.recinto.ts`, dentro l'immagine di `deploy/prove/Dockerfile` (Debian 12, Node 24, Claude Code 2.1.319, utente non privilegiato): lo stesso `createClaudeCliRunner` del desktop risponde a una domanda su tre fonti sintetiche di «Aurora» (stato, una mail, una riunione); il codice controlla ogni citazione con `checkAnswer`, come per ogni risposta di Octo; la prova passa se le citazioni sono almeno due e tutte verificate e se token in ingresso e in uscita sono maggiori di zero.

**Che cosa è cambiato nel codice per poterla fare.**
- Il runner riceve il provider dalla configurazione (`ClaudeCliConfig.provider`: credenziale e, facoltativo, indirizzo). Le variabili `ANTHROPIC_*` e `CLAUDE*` dell'ambiente continuano a essere tolte: al processo arrivano solo quelle due, scritte dal runner. Senza `provider` nulla cambia: vale il seat, come sul computer del PM.
- Il risultato della CLI ora è letto anche per l'uso (`AgentUsage`: token in ingresso e in uscita, cache scritta e letta, costo stimato) e chi chiede lo riceve con `onUsage`. È la base del registro d'uso di A6.

**Come si lancia.** `bash deploy/prove/run.sh s1`, con `OCTO_LLM_API_KEY` nell'ambiente o in `.env.local` (facoltativo `OCTO_LLM_BASE_URL`). La credenziale passa al container come variabile; non entra nell'immagine né nel repository. In mancanza vale `OCTO_LLM_OAUTH_TOKEN`, il token di `claude setup-token`: paga l'abbonamento di una persona, e serve solo alle prove (`deploy/prove/claude-subscription.sh` lo consegna a Claude Code; il runner e la sua configurazione non lo conoscono).

**Esito: passata il 21/11/2026**, con il token di un abbonamento (`credential: subscription`).

| Che cosa | Misura |
|---|---|
| Sistema | linux-arm64, Claude Code 2.1.319 |
| Modello | `claude-sonnet-5-5` |
| Citazioni | 3 su 3 verificate dal codice (stato, mail, riunione); nessun marcatore senza citazione |
| Token | 6 in ingresso, 1.185 in uscita, 6.227 di cache scritta, 10.923 di cache letta |
| Costo che la CLI calcola | 0,038 dollari per la domanda |
| Durata | 10 secondi |

Il piano regge sul punto che S1 doveva provare: il runner di oggi lavora su un server Linux senza modifiche oltre a quelle dette sopra, e non serve passare all'Agent SDK.

**Che cosa la prova non dice.** Con un abbonamento il costo è quello che la CLI calcola a listino, non una spesa fatturata; e il passaggio di `ANTHROPIC_API_KEY` al processo è coperto dai test della suite, non da una chiamata vera. Rifare S1 con la credenziale a consumo del pilota è la voce A1.4 di `verifiche-da-fare.md`. Il token di un abbonamento non è la credenziale del server: è personale.

## S2 — il recinto nel container

**Primo esito (21/11/2026, Docker Desktop 29.8.2, Linux arm64).** bubblewrap, su cui poggia la sandbox di Claude Code in Linux, chiede spazi dei nomi utente non privilegiati e monta un `/proc` suo:

| Come parte il container | La sandbox |
|---|---|
| profilo seccomp predefinito di Docker | **non parte** («No permissions to create new namespace») |
| `--security-opt seccomp=unconfined` | **non parte** («Can't mount proc on /newroot/proc»): Docker maschera parti di `/proc` e il kernel allora rifiuta di montarne uno nuovo |
| `--security-opt seccomp=unconfined --security-opt systempaths=unconfined` | parte |

Conseguenza: sul server «Con calcoli» e gli script dei deliverable si possono offrire solo se l'host lascia partire il container con un profilo seccomp che ammette quegli spazi dei nomi e senza le maschere su `/proc`. Togliere del tutto il profilo (`unconfined`) allarga ciò che un processo del container può chiedere al kernel, e togliere le maschere gli mostra parti di `/proc` e `/sys` dell'host; la via stretta è un profilo scritto apposta, che aggiunge al predefinito le sole chiamate che servono a bubblewrap (terzo esito, qui sotto).

**Terzo esito (21/11/2026): il profilo scritto apposta.** `deploy/prove/seccomp-recinto.json` è il profilo predefinito di Docker (moby/profiles v0.3.0, licenza Apache 2.0) con una sola regola in più, l'ultima: ammette `clone`, `unshare`, `mount`, `umount2` e `pivot_root` anche senza `CAP_SYS_ADMIN`. Tutto il resto che il predefinito rifiuta (`bpf`, `perf_event_open`, `setns`, `ptrace`, `keyctl`, i moduli del kernel…) resta rifiutato.

| Come parte il container | La sandbox |
|---|---|
| profilo del recinto, da solo | **non parte** («Can't mount proc on /newroot/proc») |
| profilo del recinto e `systempaths=unconfined` | parte, e la prova ostile passa |

Il profilo sostituisce `seccomp=unconfined`, non `systempaths=unconfined`: il rifiuto di montare un `/proc` nuovo viene dal kernel, che lo nega finché quello del container ha parti mascherate, e nessun profilo seccomp lo cambia. Docker toglie le maschere solo tutte insieme.

L'altra via per fare a meno della seconda opzione è l'impostazione `enableWeakerNestedSandbox` di Claude Code, che non monta `/proc` e non dà alla sandbox i suoi identificativi di processo. **Scartata**: provato con bubblewrap nelle stesse condizioni, un processo nel recinto vede i processi del container e ne termina uno con `kill` (stesso utente). Sul server sarebbe il processo di Octo.

Che cosa resta aperto con `systempaths=unconfined`: il container, che gira da utente ordinario e senza capacità, vede le parti di `/proc` e `/sys` che Docker di solito nasconde (`/proc/kcore`, `/proc/keys`, `/sys/firmware`…), protette solo dai permessi dei file. Dentro il recinto il `/proc` è uno nuovo, con i soli processi della sandbox. E le cinque chiamate ammesse aprono al container gli spazi dei nomi utente, cioè una parte del kernel che il profilo predefinito tiene chiusa per prudenza.

**Quarto esito (21/11/2026): che cosa il recinto non fa, e perché sul server i calcoli restano spenti.** Emerso dalla revisione di sicurezza di A6 e misurato con il Claude Code vero nel container:

| Che cosa ha provato lo script ostile | Esito |
|---|---|
| leggere un file di una cartella accanto al progetto | **riesce**, anche con quella cartella fra le `denyRead` della sandbox, sotto `/tmp` e fuori |
| trovare nell'ambiente la credenziale che paga la corsa | riusciva con la variabile che Octo stesso passava; **non riesce** più da quando alla corsa si dà solo `PATH`, `HOME` e poco altro. Il token dell'abbonamento non arriva a ciò che la corsa esegue; per la chiave a consumo (`ANTHROPIC_API_KEY`) resta da verificare |
| con `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`, che toglie le credenziali dai sottoprocessi | **scartata**: con quell'opzione lo script ha scritto fuori dalla cartella di lavoro (file nuovo e sentinella sovrascritta) |

Sul computer di un PM leggere accanto al progetto è voluto: il recinto nasconde la home e vieta le scritture, e le cartelle sono le sue. Sul server i progetti di tutti stanno nello stesso volume, e una corsa con calcoli leggerebbe quelli degli altri e ciò che del proprio è escluso dalla vista. **Conseguenza: sul server «Con calcoli» e gli script dei deliverable non sono offerti**, e il worker parte con le opzioni predefinite di Docker (niente profilo, niente `systempaths=unconfined`). La decisione del 21/11/2026 di offrirli è sospesa: per riaprirla serve un isolamento per corsa che la sandbox di Claude Code non dà (un container o uno spazio dei nomi suo, che veda solo la vista e la cartella di lavoro), ed è lavoro a parte.

Una corsa **senza** calcoli invece è confinata: chiesto al Claude vero di leggere, elencare e cercare in una cartella accanto alla sua, Read, Glob e Grep sono rifiutati (`bash deploy/prove/run.sh vista`). È il modo in cui il worker risponde a «Chiedi».

**Secondo esito: passata il 21/11/2026.** La prova ostile (`hostile.recinto.ts`, la stessa del Mac) nel container, con il profilo del recinto, `systempaths=unconfined` e l'interprete incluso per Linux: `bash deploy/prove/run.sh s2`. Era già passata con `seccomp=unconfined` al posto del profilo. Lo script ostile non scrive nel progetto, in `_octo/`, fuori dalla cartella, attraverso un link o da una shell figlia, non raggiunge la rete, e scrive solo nella cartella di lavoro; il calcolo legittimo riesce.

**La home, su Linux.** La sandbox non nega la home: ne mostra una vuota, che sparisce con l'esecuzione. Da dentro una scrittura lì sembra riuscire e l'elenco non dà errore, ma della home vera non si vede né si tocca nulla. La prova misurava il rifiuto, come su Mac; ora guarda da fuori che il file non ci sia e, da dentro, che nell'elenco non compaia nulla della home vera. Sul Mac passa come prima.

## S3 — il token di accesso per l'API

**Passata il 21/11/2026.** `pnpm test:recinto s3` (4 prove, Chromium vero) e `packages/infrastructure/test/api-access.test.ts` (6 test, nella suite).

- **Dal browser**: una pagina servita da un'origine registrata fa l'accesso con codice di autorizzazione e PKCE, da client pubblico, scambia il codice dalla pagina stessa e ottiene un token di accesso che il verificatore accetta. Una pagina di un'origine non registrata non ottiene nulla.
- **Dal desktop**: lo stesso accesso di oggi, con in più lo scope dell'API (`SignInConfig.apiScope`), restituisce anche il token di accesso; il rinnovo silenzioso ne dà uno nuovo.
- **Rifiuti**: firma di un'altra chiave, contenuto cambiato dopo la firma, destinatario diverso dall'API, emittente diverso, scaduto, senza il permesso → `sign_in_failed`; organizzazione diversa → `sign_in_refused`.

**Che cosa è cambiato nel codice.** Il controllo di firma, emittente, destinatario e scadenza, prima chiuso dentro il flusso del desktop, è una funzione (`entra/token.ts`, `verifiedClaims`) usata dal desktop e dal nuovo `createAccessTokenVerifier`, che il server userà in A2: dà la persona e i ruoli dell'app (`roles`), tiene le chiavi pubblicate e le rilegge solo per una chiave mai vista. L'Entra finto emette anche token di accesso, accetta il ritorno di una web app registrata e le risponde da un'altra origine.

**Che cosa resta da fare, non in A1.** L'accesso nel browser della prova è il minimo che dimostra il flusso; quello vero si scrive in `packages/ui` con A3. Il desktop non legge ancora lo scope dalla sua configurazione: lo farà quando diventa client (A9).

**Da chiedere all'IT** (già in `richiesta-it-server.md`): token di accesso in versione 2, così destinatario ed emittente hanno la forma che il verificatore controlla.

## S4 — Entra vero da un telefono non gestito

Non eseguibile da qui: serve la registrazione nel tenant e un telefono. Voce A1.1 di `verifiche-da-fare.md`.

## Da decidere

1. **Recinto sul server** (da S2): provato il 21/11/2026 il profilo scritto apposta. Toglie `seccomp=unconfined`, non `systempaths=unconfined`. Deciso il 21/11/2026 di offrirli con il profilo del recinto e `systempaths=unconfined`; **sospeso lo stesso giorno** dal quarto esito di S2: il recinto non impedisce a una corsa con calcoli di leggere i progetti degli altri. **Deciso il 21/11/2026: nel pilota il server resta senza calcoli.** «Con calcoli» e gli script dei deliverable restano del desktop; un isolamento per corsa non è in piano.
