# Demo 100 — La trascrizione letta da Brainy

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», Paola Verdi e Lucia Bruno che ci lavorano, Olga Altri che non ha un ruolo, un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.4 del piano «Brainy e Galley» (`docs/architettura-server.md` §18), aggiornato con A13.11 (§19). La trascrizione di una riunione non sta mai nella cartella del progetto: l'agente di una domanda la chiede allo sportello del worker quando gli serve, il worker la legge da Brainy in quel momento con l'accesso di chi ha fatto la domanda e la scrive nella vista temporanea. Alla chiusura della vista non ne resta nulla.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/100-trascrizione-da-brainy/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 100 riuscita.`
2. **La riunione letta** — atteso: `OK  nella cartella del progetto la trascrizione non c’è`, `OK  e non è entrata nel registro delle evidenze`.
3. **La vista di una domanda** — atteso: `OK  aperta la vista, la trascrizione non c’è ancora`, poi la risposta dello strumento con il percorso `…/transcript.md`, la frase della trascrizione, `OK  chiesta a Brainy per questa domanda: la riunione, poi la sua trascrizione`. Che cosa prova: Il testo è quello che Brainy ha adesso, e arriva solo su richiesta; quale pagina sia la trascrizione lo dice Brainy, non un file della cartella.
4. **Chiusa la vista** — atteso: `OK  la vista è stata cancellata con la sua trascrizione`, `OK  il progetto è com’era`.
5. **Riunione non leggibile** — atteso: `No meeting of this project is in that folder.`, `OK  esclusa la riunione dalla vista, la sua trascrizione non si può chiedere`, `OK  e a Brainy non è stata nemmeno chiesta`. Che cosa prova: Ciò che una persona non può leggere non porta con sé la trascrizione.

## Che cosa non prova
- Una domanda vera di «Chiedi» con il modello: qui si apre la vista come fa il worker, senza chiedere nulla a Claude.
- Una citazione dalla trascrizione riaperta dopo, dalla pagina della risposta: il file non c’è più, per scelta; la citazione manda alla pagina in Brainy (demo 103).
- La chiusura del giorno: legge il resoconto, non la trascrizione.
