# Prove d'arresto del piano del server (A1)

Le quattro prove di `architettura-server.md` §10, con l'esito di ciascuna. Si rifanno con `bash demo/86-prove-arresto/run.sh` (copione in `demo/86-prove-arresto/COPIONE.md`); stanno fuori dalla suite perché aprono un browser, un container o spendono credito. Dati sintetici soltanto.

| # | Prova | Esito | Data |
|---|---|---|---|
| S1 | Il runner di oggi, in un container Linux con credenziale a consumo, risponde su «Aurora» con citazioni verificate; i token usati si leggono dal risultato | **da eseguire**: prova e container pronti, manca la credenziale del provider (`OCTO_LLM_API_KEY`) | — |
| S2 | La sandbox di Claude Code parte nel container e la prova ostile passa | **a metà**: la sandbox non parte con il profilo predefinito di Docker, parte con `seccomp=unconfined`; la prova ostile aspetta la stessa credenziale di S1 | 21/11/2026 |
| S3 | Token di accesso per l'API ottenuto da browser e da desktop contro l'Entra finto, rifiutato se falsificato o di un'altra organizzazione | **passata** | 21/11/2026 |
| S4 | Accesso Entra vero da un telefono non gestito | dipende dall'IT: voce A1.1 di `verifiche-da-fare.md` | — |

## S1 — il motore su un server Linux, a consumo

**Che cosa si prova.** `packages/infrastructure/recinto/s1-server-runner.recinto.ts`, dentro l'immagine di `deploy/prove/Dockerfile` (Debian 12, Node 24, Claude Code 2.1.319, utente non privilegiato): lo stesso `createClaudeCliRunner` del desktop risponde a una domanda su tre fonti sintetiche di «Aurora» (stato, una mail, una riunione); il codice controlla ogni citazione con `checkAnswer`, come per ogni risposta di Octo; la prova passa se le citazioni sono almeno due e tutte verificate e se token in ingresso e in uscita sono maggiori di zero.

**Che cosa è cambiato nel codice per poterla fare.**
- Il runner riceve il provider dalla configurazione (`ClaudeCliConfig.provider`: credenziale e, facoltativo, indirizzo). Le variabili `ANTHROPIC_*` e `CLAUDE*` dell'ambiente continuano a essere tolte: al processo arrivano solo quelle due, scritte dal runner. Senza `provider` nulla cambia: vale il seat, come sul computer del PM.
- Il risultato della CLI ora è letto anche per l'uso (`AgentUsage`: token in ingresso e in uscita, cache scritta e letta, costo stimato) e chi chiede lo riceve con `onUsage`. È la base del registro d'uso di A6.

**Come si lancia.** `bash deploy/prove/run.sh s1`, con `OCTO_LLM_API_KEY` nell'ambiente o in `.env.local` (facoltativo `OCTO_LLM_BASE_URL`). La credenziale passa al container come variabile; non entra nell'immagine né nel repository.

**Esito.** Da eseguire.

## S2 — il recinto nel container

**Primo esito (21/11/2026, Docker Desktop 29.8.2, Linux arm64).** bubblewrap, su cui poggia la sandbox di Claude Code in Linux, chiede spazi dei nomi utente non privilegiati:

| Come parte il container | La sandbox |
|---|---|
| profilo seccomp predefinito di Docker | **non parte** («No permissions to create new namespace») |
| `--security-opt seccomp=unconfined` | parte |

Conseguenza: sul server «Con calcoli» e gli script dei deliverable si possono offrire solo se l'host lascia partire il container con un profilo seccomp che ammette quegli spazi dei nomi. Togliere del tutto il profilo (`unconfined`) allarga ciò che un processo del container può chiedere al kernel; la via stretta è un profilo scritto apposta, che aggiunge al predefinito le sole chiamate che servono a bubblewrap. **È una scelta che il piano non ha preso** (vedi «Da decidere»).

**Secondo esito, da eseguire.** La prova ostile (`hostile.recinto.ts`, la stessa del Mac) nel container, con `seccomp=unconfined` e l'interprete incluso per Linux: `bash deploy/prove/run.sh s2`. Aspetta la credenziale di S1.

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

1. **Recinto sul server** (da S2): profilo seccomp scritto apposta, `unconfined`, oppure «Con calcoli» e script non offerti sul server nel pilota. Non ferma A2–A5; serve prima di A6.
