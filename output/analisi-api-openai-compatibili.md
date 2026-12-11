# Octo senza la claude CLI: che cosa sappiamo

Raccolta di ciò che è emerso il 4/12/2026 analizzando Octo e tre repository di brainy-org
(arvel, arvel-sandbox, llm-api). È la base da cui definire un piano: **non è un piano** e non
contiene decisioni prese, tranne dove è scritto.

Come leggere le affermazioni:

- **Fatto**: letto in un file, con il riferimento.
- **Inferenza**: dedotta da ciò che è stato letto, non scritta da nessuna parte.
- **Suggerimento**: una proposta, da verificare prima di adottarla.

Nulla è stato eseguito: nessuna prova con un modello, nessun test, nessuna misura nostra. Le
misure riportate sono quelle dichiarate nei repository letti.

Versioni lette:

| Repository | Commit | Data |
|---|---|---|
| octo (branch `feat/a13-brainy-galley`) | `07e7ccb` | 4/12/2026 |
| brainy-org/arvel | `3cb7e58` | 2/12/2026 |
| brainy-org/arvel-sandbox | `4a1eef0` | 2/12/2026 |
| brainy-org/llm-api | `d101f3b` | 1/12/2026 |

## 1. L'obiettivo e le due premesse

1. Octo non deve più dipendere dalla claude CLI: parla con un modello attraverso API
   OpenAI-compatibili.
2. **Nella versione nuova nulla sta su filesystem.** Il modello non usa più `Read`, `Grep`,
   `Glob`, `Write`, `Edit`, `Bash`: solo strumenti MCP e API OpenAI.
3. **Deciso in questa analisi:** i calcoli Python sui file Excel restano, come strumento sul
   server.

## 2. Che cosa fa oggi la CLI per Octo

Fatti, da `packages/infrastructure/src/claude` (circa 2.100 righe).

| Cosa | Dove |
|---|---|
| Ciclo agente e strumenti `Read`, `Grep`, `Glob`, confinati alla cartella con `--restricted` | [structured-run.ts:70](../packages/infrastructure/src/claude/structured-run.ts), [:184](../packages/infrastructure/src/claude/structured-run.ts) |
| Recinto per i calcoli: sandbox, `Write`/`Edit`/`Bash`, rete chiusa, WSL2 su Windows | [fenced-run.ts](../packages/infrastructure/src/claude/fenced-run.ts), [wsl.ts](../packages/infrastructure/src/claude/wsl.ts) |
| Uscita nella forma chiesta, con `--json-schema` | [structured-run.ts:176](../packages/infrastructure/src/claude/structured-run.ts) |
| Banco verso Brainy e Galley via MCP, con una credenziale per corsa (`deskGrant`, `--mcp-config`) | [structured-run.ts:144](../packages/infrastructure/src/claude/structured-run.ts) |
| Avanzamento, token e costo letti dal flusso `stream-json` | [stream-events.ts:50](../packages/infrastructure/src/claude/stream-events.ts) |
| Errori riconosciuti dalle parole della CLI (non installata, non autenticata, limite) | [structured-run.ts:63](../packages/infrastructure/src/claude/structured-run.ts) |
| Regole del progetto lette dal `CLAUDE.md` della cartella | [structured-run.ts:100](../packages/infrastructure/src/claude/structured-run.ts) |
| Scelta dei modelli `fable`, `opus`, `sonnet`, `haiku` | [models.ts:5](../packages/domain/src/models.ts) |

Altri fatti utili:

- **Tutte le corse passano da una sola funzione**, `runStructured`. La usano il runner delle
  domande, lo scrittore dei deliverable, il glossario, il lettore delle riunioni, il giudice
  della pagina di oggi e il consigliere del tracker. Solo due percorsi usano il recinto:
  `script-runner.ts` e le domande «Con calcoli» ([claude-cli-runner.ts:66](../packages/infrastructure/src/claude/claude-cli-runner.ts)).
- Sul server il worker non ha né sandbox né interprete
  ([deploy/server/Dockerfile:48](../deploy/server/Dockerfile)).
- Il runner accetta già un indirizzo e una credenziale del provider (`ClaudeCliConfig.provider`,
  [prove-arresto.md:17](../docs/prove-arresto.md)), ma nel formato Anthropic.
- Gli strumenti del banco sono già oggetti con una loro `run`
  ([question-tools.ts:300](../packages/application/src/question-tools.ts)). Oggi coprono solo
  la ricerca documenti su Galley e le riunioni su Brainy
  ([question-tools.ts:337](../packages/application/src/question-tools.ts)).

## 3. L'impatto, con la premessa "niente filesystem"

### 3.1 L'adattatore: piccolo

Resta da scrivere, al posto di `runStructured`:

- un ciclo di tool-calling sulle API OpenAI;
- l'uscita a schema;
- token e avanzamento letti dalla risposta, con un listino nostro per il costo;
- gli errori rimappati sui codici HTTP.

Spariscono `fenced-run.ts`, `wsl.ts`, `locate.ts`, `stream-events.ts`, l'installazione di
`@anthropic-ai/claude-code` nei Dockerfile e gli script `deploy/prove/claude-subscription*.sh`.

**Inferenza:** MCP sul filo può non servire. Il worker può passare al modello gli strumenti del
banco come function e chiamarne la `run` direttamente.

### 3.2 Dove si sposta il lavoro: medio-alto

| Cosa | Oggi | Nella versione nuova |
|---|---|---|
| Citazioni | Una fonte è percorso più frase, verificata sul file ([risks.ts:64](../packages/domain/src/today/risks.ts)) | Documento più pagina o minuto, verificata su ciò che lo strumento ha restituito. Tocca il dominio |
| Copertura del banco | Ricerca documenti e riunioni | Uno strumento per tutto ciò che oggi si legge dalla cartella: mail, tracker, economici, deliverable |
| Casi d'uso | 15 file di `packages/application/src` usano `projectFolder` | Da ripulire dalla cartella, compresa la vista per ruolo |
| Regole del progetto | `CLAUDE.md` della cartella | Devono vivere altrove |
| Prompt | Dicono al modello di cercare e leggere file | Da riscrivere per gli strumenti |
| Modelli | Quattro nomi di Claude Code nel dominio | Da rifare, con le Impostazioni |

### 3.3 Rischi

- **La qualità dipende dalla ricerca.** Oggi il modello esplora da solo e legge i file interi.
  Domani vede solo ciò che la ricerca restituisce: ciò che non trova, per il modello non
  esiste. Va misurato con la valutazione (A12.6).
- **I prompt sono tarati su Claude.** Cambiare modello richiede di rifare la valutazione.
- **Sul desktop si perde il seat del PM**, salvo quanto detto al §6.
- **Il provider va approvato per i dati dei clienti**
  ([architettura-server.md:207](../docs/architettura-server.md)).
- **Le prove d'arresto S1 e S2 vanno ripetute**: provano il runner e la sandbox di oggi.

### 3.4 Che cosa migliora

- Permessi ed esclusioni diventano "quali strumenti apro a questa corsa", che `deskGrant` fa
  già.
- Il worker non ha più bisogno della CLI, di ripgrep o di una cartella montata.

## 4. I calcoli come strumento sul server

### 4.1 La decisione che si riapre

Il 21/11/2026 è stato deciso che nel pilota il server resta senza calcoli
([prove-arresto.md:98](../docs/prove-arresto.md)). Il motivo: una corsa con calcoli leggeva i
progetti degli altri, perché stanno nello stesso volume
([prove-arresto.md:70](../docs/prove-arresto.md)). Il documento dice che per riaprirla serve un
isolamento per corsa, che non è in piano.

**Inferenza:** senza filesystem il motivo si indebolisce, perché lo script vede solo i file che
il worker gli consegna. L'isolamento per corsa serve comunque.

### 4.2 Come cambiano i tre usi

| Uso oggi | Nella versione nuova (suggerimento) |
|---|---|
| Eseguire lo script di un deliverable | Senza modello: oggi gli si chiede solo di lanciarlo com'è e riportare l'uscita ([script-runner.ts:21](../packages/infrastructure/src/claude/script-runner.ts)) |
| Correggere uno script a parole | Il modello restituisce i nuovi testi come uscita a schema; il codice li esegue una volta |
| Domanda «Con calcoli» | Il modello chiama lo strumento con lo script |

### 4.3 Che cosa costa

- L'isolamento per corsa (vedi §5).
- Un posto per script, configurazione, istruzioni e risultato, che oggi sono file.
- La prova ostile (`hostile.recinto.ts`) riscritta sul nuovo isolamento.
- Limiti di tempo, memoria e dimensione dell'uscita.

Sul desktop spariscono l'interprete Python incluso (`apps/desktop/scripts/fetch-python.mjs`),
WSL2 e il recinto.

## 5. arvel-sandbox

Un agente con un computer suo, in Go. È il pezzo più vicino allo strumento di calcolo.

### 5.1 Che cosa fa (fatti, dal README e dalle decisioni)

- **Ciclo agente proprio, senza CLI**, su Chat Completions con function tools (`exec`,
  `read_file`, `write_file`, job). Circa 1.700 righe tra `internal/agent` e `internal/llm`.
- **Una sola superficie, MCP.** `agent_run {brief, tier, files}` come task MCP; il risultato è
  un resoconto più i file prodotti come risorse. Il client sceglie un livello (`standard`,
  `strong`), mai un modello né una chiave.
- **Isolamento:** su Linux due sandbox gVisor (`runsc`, senza KVM e senza Docker); VM su macOS
  e Windows. Docker non è un modo supportato.
- **Nessun segreto dentro.** La chiave del modello la aggiunge un gateway in uscita, unica rete
  della sandbox, che rifiuta ogni indirizzo interno.
- **Limiti:** 30 richieste e 20 minuti per task, 3 task insieme (predefiniti).
- **Più utenti:** un ospite per tenant, stato in Postgres. La decisione lo dà come proposto e
  costruito in parte.
- **Kubernetes:** un pod privilegiato e root, per `runsc`. Non c'è ancora un chart.
- **Misure loro su Linux:** avvio in 34–53 ms, arresto in 0,2 s, circa 75 MB a riposo.

### 5.2 La toolbox

Strumenti Python costruiti una volta (`tool_build`), approvati dal proprietario, poi eseguiti
**senza modello**. Fatti:

- il pacchetto è ricontrollato per hash prima di ogni chiamata;
- ogni strumento ha un utente suo e una cartella nuova, buttata dopo;
- con `network: []` non ha rete; altrimenti solo gli host approvati, al massimo 5;
- si corregge con `improve`, e la nuova versione va approvata di nuovo.

**Inferenza:** corrisponde quasi uno a uno a "script del deliverable approvato dal PM".

### 5.3 I tre punti verificati nel codice

| Punto | Esito | Dove |
|---|---|---|
| Chiudere internet | **No per `agent_run`**: nessuna opzione, il filtro è fisso e `WithFilter` è dichiarato solo per i test. **Sì per la toolbox** | `internal/egress/egress.go`, `.env.example` |
| Excel e file oltre 2 MB | **No**: 11 estensioni fisse, xlsx assente in ingresso e in uscita; in ingresso 4 file e 2 MB in tutto, costanti nel codice | `internal/files/files.go`, `internal/tasks/tasks.go` |
| Script approvato senza modello | **Sì come modello, no come ambiente**: solo libreria standard (`python3 -I -S -B`), quindi niente openpyxl; 512 MB, file da 16 MB, 30 s (un'ora per uno strumento lungo); il risultato è JSON | README "The toolbox" |

### 5.4 Le tre modifiche che servirebbero lì

1. Una modalità senza internet per `agent_run`, lasciando la rotta verso il modello.
2. xlsx tra i tipi ammessi e limiti più alti in ingresso.
3. openpyxl per gli strumenti della toolbox, e un modo per restituire un file.

Sono piccole come codice (stima, non misurata), ma toccano il contratto di sicurezza di quel
progetto.

### 5.5 Altre differenze con Octo

- Il resoconto è testo libero; Octo vuole uscita a schema e citazioni verificate.
- Le cartelle dei task nello stesso ospite sono «order, not a wall»: l'isolamento è per tenant,
  non per task. Per Octo il tenant dovrebbe essere il progetto (inferenza).
- Usare `agent_run` da una corsa di Octo vuol dire due cicli agente uno dentro l'altro.

## 6. llm-api

Un servizio Go (circa 4.000 righe più i test) che espone `/v1/chat/completions`,
`/v1/responses` e `/v1/models`, e per ogni richiesta lancia un processo `claude` o `codex`.

**Non elimina la CLI: la sposta dietro un'API.** Octo smetterebbe di dipenderne, il server no.

### 6.1 Che cosa copre

| Serve a Octo | llm-api | Dove |
|---|---|---|
| Function calling, con le funzioni eseguite dal client | Sì, nativo e in streaming con claude | README "Function calling" |
| Nessun accesso ai file | Sì: claude parte senza strumenti e in una cartella vuota | `claude.go:120`, README "Notes" |
| Scelta del modello | Sì: `claude/sonnet`, `claude/opus`… | README "Models" |
| Token usati | In parte: ingresso, uscita, totale | `openai.go:63` |
| Uscita nella forma chiesta | **No**: `response_format` non è letto | `openai.go`, `responses.go` |
| Costo della corsa | **No** | — |
| Token di cache distinti | **No**: sommati all'ingresso | `claude.go:424` |

**Suggerimento:** l'uscita a schema si ottiene con una funzione "risposta finale" che ha lo
schema come parametri, imposta con `tool_choice`. Funziona su qualunque server compatibile.

### 6.2 Che cosa cambia

- **Pagamento.** Con `-credential-per-request` il Bearer è la credenziale di chi chiama (token
  di `claude setup-token` o chiave API). Stato dichiarato: costruito, non ancora provato con
  più credenziali reali.
- **Qualità.** Si può cambiare prima il modo di chiamare il modello tenendo Claude, e solo dopo
  il modello.
- **arvel-sandbox parla già con llm-api** attraverso il suo gateway.

### 6.3 I costi

- Un processo per richiesta, ognuno con tutta la conversazione. Primo token in 0,6–1,3 s
  (misura loro).
- Circa 310 MB per processo tenuto pronto; 4 richieste in parallelo come predefinito.
- `temperature` e `max_tokens` ignorati.
- **Inferenza:** la cache del prompt rende poco tra un giro e l'altro, perché le chiamate
  precedenti sono mostrate come racconto in prosa. Da Octo non si potrebbe misurare.

### 6.4 Un punto non tecnico

L'architettura di Octo dice che il seat personale non è utilizzabile da un server
([architettura-server.md:22](../docs/architettura-server.md)). llm-api lo rende tecnicamente
possibile per ciascun PM; se sia consentito dal contratto è da verificare.

## 7. arvel

Assistente vocale in Rust. Per Octo vale come disegno, non come codice. Mostra che cosa costa
"OpenAI-compatibile" in pratica:

- due formati, Responses e Chat Completions, con una sonda per capire quale parla il server
  (`crates/llm-api`);
- un filtro per le chiamate a funzione che alcuni modelli scrivono come testo;
- tetti su ciò che entra nel contesto, calcolati dalla finestra del modello;
- un ciclo di strumenti con un tetto di giri (`MAX_ROUNDS` 8);
- un client MCP completo, compresi i task lunghi (`crates/mcp`).

Client del modello e task MCP sono circa 4.100 righe.

## 8. Come stanno insieme i pezzi

**Inferenza**, da discutere:

```
Octo (worker)
  ├─ adattatore OpenAI ──▶ llm-api ──▶ claude CLI      (subito, stessi modelli)
  │                    └─▶ un altro provider            (dopo: cambia indirizzo, chiave, modello)
  ├─ strumenti del banco ──▶ Brainy, Galley            (chiamati dal worker)
  └─ strumento di calcolo ──▶ arvel-sandbox            (dopo le tre modifiche del §5.4)
```

## 9. Decisioni aperte

1. **Provider.** llm-api come primo passo, o direttamente un provider OpenAI-compatibile?
2. **Pagamento sul desktop.** Token di ciascun PM attraverso llm-api, o tutto a consumo?
3. **Calcoli.** Chiedere le tre modifiche ad arvel-sandbox, o costruire un isolamento di Octo?
4. **Quale pezzo di arvel-sandbox.** `agent_run` per le domande «Con calcoli» e toolbox per gli
   script dei deliverable, o uno solo dei due?
5. **Fonti e citazioni.** Come si identifica una fonte senza percorso, e su che cosa si
   verifica la frase.
6. **Copertura del banco.** Quali strumenti servono per mail, tracker, economici e
   deliverable, e chi li espone.
7. **Regole del progetto.** Dove vivono al posto del `CLAUDE.md`.
8. **Desktop.** Che cosa resta dell'app desktop se nulla è su filesystem.
9. **Ordine.** Prima il server (meno costoso: niente recinto) o tutto insieme?

## 10. Non verificato

- Nessuna prova con un modello reale, su nessuno dei pezzi.
- Il supporto di `response_format` e di `tool_choice` sul provider che si sceglierà.
- La qualità delle risposte con la sola ricerca di Galley al posto della lettura dei file.
- arvel-sandbox: come `takes_file` consegna un file a uno strumento; lo stato per più tenant;
  l'accettazione di un pod privilegiato da parte dell'IT.
- llm-api: il comportamento con più credenziali insieme; la resa della cache del prompt; i
  backend `codex` e `agy`, solo scorsi.
- arvel: letti i file di mappa dei crate, non il codice.
- Le dimensioni dello sforzo ("piccolo", "medio-alto") sono stime, non misure.
