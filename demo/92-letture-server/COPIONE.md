# Demo 92 — Le letture a PC spento

Durata: 3 minuti. Dati sintetici: il progetto «Aurora», due persone finte (Paola Verdi e Lucia Bruno, titolari) e un Jira finto su questo computer. Nessuna finestra di Octo e nessun desktop acceso: solo il server, il suo worker e chiamate HTTP come le farà l'interfaccia.

## Perché
È il settimo pezzo del server condiviso (`docs/architettura-server.md`, A7): il server legge da solo Jira, Azure DevOps e Confluence, con la credenziale personale di chi lavora sul progetto, custodita cifrata. Il criterio: a desktop chiuso i file della fonte si aggiornano; token scaduto e «nessuna novità» sono stati diversi. In più, l'unica cosa che Octo cambia in un tracker oltre a creare ticket: lo stato di un ticket Jira, con conferma e rilettura.

## Prerequisiti
- `pnpm install` fatto; Docker acceso (per il Postgres di prova).

## Passi
1. Lancia la demo:
   ```bash
   bash demo/92-letture-server/run.sh
   ```
2. **La credenziale** — Paola dà il suo token di Jira. Uno sbagliato è rifiutato da Jira e non viene custodito; quello giusto sì. Atteso: `OK  nel database c'è solo il sigillo`, con l'inizio del testo cifrato: il token non è nel database né in alcuna risposta.
3. **La lettura** (e, con essa, la fotografia del tracker da cui il server calcola il «Cruscotto» del progetto condiviso) — il worker legge (qui su richiesta; in esercizio ogni quarto d'ora). Atteso: `read jira: read as Paola Verdi`, i ticket scritti nella cartella del progetto sul server e nel registro delle evidenze alla revisione 1.
   Con la stessa lettura il worker tiene le ore registrate su Jira (mese in corso e precedente): servono a «Ore» di «Commessa», che le confronta con i timesheet pubblicati dal sistema aziendale (il confronto è provato nella suite, `apps/server/test/company.test.ts`).
   Poi **il commento del cruscotto**: Paola chiede a Claude di commentare il periodo. La richiesta va in coda come una domanda di «Chiedi», il worker la esegue su una vista della cartella e il codice controlla i numeri. Atteso: le frasi tenute e `OK  ... la frase con un numero non del cruscotto è stata scartata dal codice`.
   Infine **«Oggi» valutata da Claude**: aprire la pagina non chiede nulla (sul server Claude si paga a consumo); Paola lo chiede, la richiesta va in coda e la valutazione resta sulla sua pagina, non su quella di Lucia.
   E **il registro dei rischi**: è uno per il progetto, quindi il rischio che scrive Paola lo legge Lucia. Lucia chiede a Claude di cercarne altri: la richiesta va in coda e ciò che Claude trova resta candidato finché una persona non lo accetta.
   Da ultimo **la chiusura della giornata**: nella cartella del progetto c'è una riunione registrata di ieri (come la condivide un computer con Verbale). Aprire «Oggi» la conta e non la legge; Lucia chiede la chiusura, che va in coda (una alla volta per progetto): il punto «Ambiente di collaudo» si chiude sulle parole del verbale e quello nuovo si apre, per tutti.
4. **«Nessuna novità»** — seconda lettura, nulla è cambiato: `read jira: no_news`.
5. **Il ticket cambia in Jira** — terza lettura: il file sul server dice il nuovo titolo ed è alla revisione 2.
6. **Credenziale rifiutata** — Jira risponde 401: lo stato è `credential_expired` con il nome di chi deve rinnovarla, non «nessuna novità».
7. **Chi arriva dopo prosegue** — Lucia dà la sua credenziale (con l'account con cui entra in Jira); rifiutata di nuovo quella di Paola, la lettura prosegue come Lucia dallo stesso punto.
8. **Il cambio di stato** — la proposta dice «In Progress → Done» e non scrive nulla; confermata, Octo cambia lo stato, rilegge il ticket e registra ciò che dice Jira (`done`). Un ticket che non è più dove lo si era visto non viene toccato (`changed_meanwhile`). Ogni conferma resta scritta con esito e autore.

## Che cosa non prova
- I sistemi veri: Jira, Azure DevOps e Confluence dell'organizzazione e dei clienti raggiunti dal worker sono le voci A7.1–A7.3 di `docs/verifiche-da-fare.md`.
- La schermata: credenziali, stati delle letture e cambio di stato hanno l'API e i test, non ancora una pagina dell'interfaccia.
- Risposta persa a metà del cambio di stato, revoca del ruolo, Azure DevOps e Confluence: li provano i test (`apps/server/test/readings.test.ts`, `packages/application/test/ticket-changes.test.ts`).
