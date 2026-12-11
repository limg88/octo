# Demo 108 — Brainy e Galley nella stesura dei deliverable

Durata: 3 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi che ha collegato Brainy e Galley, due documenti (un contratto e un foglio dei margini) e due riunioni (un kickoff e un allineamento interno), un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.13 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). Prima gli strumenti dello sportello c'erano solo per le domande. Ora li ha anche la stesura di un deliverable, con l'accesso di chi l'ha chiesta. Per un deliverable per il cliente danno solo ciò che è segnato «per il cliente»: un passaggio di Galley vale come il testo del suo documento nel progetto, una trascrizione come il resoconto della sua riunione.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/108-strumenti-per-il-cliente/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L'ultima riga attesa è `Demo 108 riuscita.`
2. **Che cosa è segnato** — atteso: due righe `per il cliente: …`, il testo del contratto e il resoconto del kickoff.
3. **Deliverable per il cliente** — atteso: `OK  nella vista ci sono solo i due file segnati`, `OK  il passaggio del contratto arriva alla stesura`, `OK  quello dei margini, non segnato, no`, `OK  fra le riunioni trova il kickoff`, `OK  e non l'allineamento interno`, `OK  la trascrizione della riunione interna non si legge`, `OK  quella del kickoff sì: è come il suo resoconto`. Poi le quattro righe della traccia.
4. **Deliverable interno** — atteso: `OK  arrivano entrambi i documenti`, `OK  e la trascrizione della riunione interna si legge`.

## Che cosa prova
Il filtro sta negli strumenti e non nel modello: ciò che non è segnato non viene scritto nella vista della stesura, quindi non può essere né letto né citato.

## Che cosa non prova
- Che la stesura vera apra lo sportello e lo chiuda prima della rilettura critica: lo prova `packages/application/test/shared-deliverables.test.ts`, con uno scrittore finto.
- Che Claude Code parta con lo sportello anche per una stesura: lo prova `packages/infrastructure/test/desk.test.ts`, con un eseguibile finto.
- La riga «Consultato: …» nel pannello di revisione del deliverable: non è stata guardata a schermo.
- Un modello vero che usa gli strumenti mentre scrive, e Brainy e Galley veri: è la prova A13.14.
