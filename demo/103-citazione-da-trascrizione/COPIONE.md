# Demo 103 — Una citazione dalla trascrizione

Durata: 2 minuti. Dati sintetici: il progetto «Aurora», un Brainy e un Galley finti su questo computer. Nessun servizio vero, nessun database, nessun modello.

## Perché
Incremento A13.8 del piano «Brainy e Galley dentro una domanda» (`docs/architettura-server.md` §19). La trascrizione sta solo nella vista di una domanda. Una frase citata da lì viene controllata sulla vista, ma chiusa la vista il file non c’è più: prima la citazione restava senza nulla da aprire, ora porta l’indirizzo della pagina in Brainy.

## Prerequisiti
- `pnpm install` fatto. Non serve Docker.

## Passi
1. Lancia la demo:
   ```bash
   bash demo/103-citazione-da-trascrizione/run.sh
   ```
   Ogni controllo riuscito è una riga `OK`; il primo che non riesce ferma la demo con `NON RIUSCITO`. L’ultima riga attesa è `Demo 103 riuscita.`
2. **La riunione letta** — atteso: `OK  nella cartella del progetto la trascrizione non c’è`.
3. **Il controllo della citazione** — atteso: `[1] …/transcript.md → verified`, `OK  la frase detta in riunione è riscontrata nella trascrizione`, `OK  una frase che la trascrizione non contiene non passa il controllo`. Che cosa prova: il controllo legge la vista, quindi vale anche per ciò che nel progetto non c’è.
4. **Dove sta il passaggio** — atteso: `[1] Brainy: https://brainy.example/w/…`, `OK  la citazione dice che il testo viene da Brainy`, `OK  con l’indirizzo della pagina, dato da Brainy e non da un file del progetto`, `OK  il resoconto, che sta nel progetto, si apre come prima`. Che cosa prova: solo una citazione riscontrata, su un testo letto per la risposta, manda fuori.
5. **Chiusa la vista** — atteso: `OK  la trascrizione è andata via con la vista`, `OK  nella risposta resta «Apri in Brainy»`.

## Che cosa non prova
- Una domanda vera di «Chiedi» con il modello: qui il controllo è fatto con le stesse funzioni del worker, senza chiedere nulla a Claude.
- Il pannello «Fonte citata» a schermo: il pulsante «Apri in Brainy» è provato dal test `packages/ui/test/ask.test.tsx`.
- Che chi apre il collegamento possa leggere la pagina: lo decide Brainy, con i suoi permessi.
