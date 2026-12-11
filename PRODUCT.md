# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

<!-- Deciso il 21/11/2026: la stessa interfaccia React è una web app installabile (telefono, tablet, browser) e l'app desktop Electron (Windows e Mac), entrambe client di un server condiviso. Fino alla fine del piano (docs/architettura-server.md, A12) l'app installata lavora ancora in modo locale, con la cartella sul computer; dove le due forme differiscono, sotto è detto. -->

## Users

- **Project Manager di una società di consulenza.** È l'utente principale. Lavora più volte al giorno, spesso fra una riunione e l'altra, dal computer e dal telefono. Legge molto e scrive poco. Segue uno o più progetti per clienti diversi. È *titolare* di un progetto quando NetSuite lo dà come project manager di almeno una sua commessa: vede tutto, approva, concede e revoca deleghe.
- **PM delegato.** Un collega a cui il titolare ha dato una delega, fino a revoca: fa ciò che fa il titolare, tranne delegare.
- **Responsabile di BU.** Vede la scheda e gli indicatori dei progetti della sua BU. Non vede documenti, «Chiedi» né le funzioni operative, «Commessa» compresa, se non ha un'assegnazione sul progetto.
- Più persone lavorano sullo stesso progetto: lo stato condiviso (punti aperti, decisioni, rischi, bozze) ha versione e autore, e due modifiche in conflitto si mostrano. Ciò che è di una sola persona (credenziali delle fonti, cronologia delle domande, giudizi e rinvii di «Oggi») resta suo.

## Product Purpose

Octo fa leggere a Claude la cartella di un progetto e ne restituisce al PM ciò che gli serve per governarlo: che cosa fare oggi, la risposta a una domanda, i testi da mandare, lo stato di bug e sprint, i conti della commessa.

Esiste perché il PM deve potersi fidare di ciò che legge. Il successo è che di ogni frase e di ogni cifra si veda da dove viene, e che il tempo fra «mi serve saperlo» e «lo so, con la fonte» sia breve.

## Positioning

- **Ogni citazione è controllata dal codice.** Claude risponde citando i file; Octo apre ogni file citato e cerca la frase. Ciò che non trova resta nella risposta, marcato «da controllare».
- **Octo calcola, Claude valuta.** Totali, confronti e scostamenti li calcola il codice; a Claude restano la scrittura e il giudizio. Le due cose sono sempre distinte e dichiarate a chi legge.
- **Un progetto è una cartella che Claude legge per intero.** Per un progetto condiviso la cartella sta sul server, così si legge dal telefono a PC spento; resta la fonte delle evidenze, e ciò che si cita è un file con la sua revisione. Octo legge le fonti con le credenziali personali del PM, in sola lettura, e scrive soltanto sotto `_octo/`. *Nel modo locale, fino alla fine del piano: la cartella sta sul computer.*

## Operating Context

- Le sezioni, raggruppate per frequenza d'uso: **Oggi** (ogni giorno); **Chiedi**, **Deliverable**, **Cruscotto** (lavoro); **Commessa** (ogni mese); **Impostazioni** (progetto).
- Le fonti che alimentano un progetto: posta (archivio di Mail, su Mac), riunioni esportate dall'app Verbale, documenti Word, Excel, PowerPoint e PDF della cartella, Azure DevOps, Jira, Confluence, NetSuite. Le fonti si leggono su richiesta e ogni 15 minuti ad app aperta; per un progetto condiviso Jira, Azure DevOps, Confluence e NetSuite le legge il server anche a computer spento, mentre posta, riunioni e documenti del computer salgono dall'app desktop.
- Claude lavora in modalità ristretta sulla cartella del progetto: non legge fuori dalla cartella, non usa connettori, non carica impostazioni o plugin. Per un progetto condiviso gira sul server, a consumo, con un tetto d'uso per persona; nel modo locale attraverso Claude Code installato sul computer del PM.
- Dal telefono (larghezza minima 360 punti): «Oggi», «Chiedi», «Cruscotto», «Commessa», punti aperti, lettura di una citazione, approvazione di uno stato di avanzamento. «Impostazioni» e la configurazione delle fonti restano a schermo largo.
- I deliverable (email al cliente, stato di avanzamento, verbale, stima e i tipi aggiunti dal PM) sono scritti da Claude, riletti in un'esecuzione separata, modificati a parole e approvati dal PM. Gli approvati escono in Markdown e Word, sulla carta intestata se il PM ne ha scelta una.
- **Commessa** è un documento interno: costi e margini non vanno al cliente.

## Capabilities and Constraints

**Vincoli confermati**

- Sola lettura verso le fonti. Scritture fuori dal progetto, ciascuna dopo una conferma esplicita: la creazione dei ticket mancanti sul Jira interno dopo «Allineamento dello sprint», uno per uno; e, con il piano del server, il cambio di stato di un ticket Jira, riletto dopo la scrittura.
- Octo non scrive mai nelle cartelle del PM: tutto ciò che scrive sta sotto `_octo/`.
- Le credenziali delle fonti sono personali. Per un progetto condiviso stanno cifrate sul server, non tornano mai al client e si cancellano quando la persona perde il ruolo; nel modo locale restano sul computer, cifrate dal sistema.
- La corrispondenza personale non lascia il computer: sale solo la posta dei canali dedicati al progetto e ciò che il PM sceglie di condividere.
- Chi vede che cosa lo decide il server a ogni richiesta; una revoca vale subito.
- Che cosa può essere inviato al provider del modello lo decide il PM titolare, fonte per fonte.
- Il repository non contiene dati di clienti; i dati delle demo sono sintetici (progetto di prova «Aurora»).
- Finestra di riferimento 1280×860; minima 900×600 sul desktop, che deve restare usabile; telefono da 360 punti di larghezza (riferimento 390×844).
- Architettura a strati con le dipendenze verso l'interno (`domain` ← `application` ← `infrastructure` ← `apps`), verificata da `pnpm lint`.

**Terminologia**

L'interfaccia è in italiano e ogni cosa ha un nome solo, quello di `docs/glossario.md` («sezione», non «tab»; «fonte», non «connettore»; «leggere», non «sincronizzare»). Un'etichetta nuova o cambiata va registrata lì.

**Decisioni chiuse il 21/11/2026** (`docs/architettura-server.md`)

- **Tablet e telefono.** Web app installabile, la stessa interfaccia del desktop; nessuna app nativa. I dati e Claude arrivano sul telefono perché il progetto condiviso vive su un server: l'impegno «dati sul computer» vale ancora per la corrispondenza personale e per il modo locale, non per il progetto condiviso.
- **Altri ruoli.** PM titolare, PM delegato, responsabile di BU (vedi «Users»). Il responsabile di BU non vede «Commessa» senza un'assegnazione.

**Decisioni aperte**

- **Quando il modo locale esce.** Previsto alla fine del piano, dopo che un progetto reale è stato migrato e verificato.
- **Dove sta il server.** Container portabili su una macchina virtuale; l'host definitivo dipende dalla risposta dell'IT (`docs/richiesta-it-server.md`).

## Brand Commitments

- Nome: **Octo**. Marchio: il polpo con la scritta «octo» (`Logo.tsx`).
- Voce: italiano, in prima persona quando Octo spiega che cosa fa («Leggo le ore…», «non stimo nulla»); frasi brevi; nessun termine tecnico in interfaccia.
- Ogni stato ha un testo, non solo un colore o un'icona.

## Evidence on Hand

- `README.md`: che cosa fa Octo, come usa Claude, come alimenta la memoria, i comandi.
- `docs/roadmap.md` e gli altri documenti in `docs/`: decisioni, revisioni, esiti delle prove. `docs/architettura-server.md`: il piano del server condiviso.
- `docs/glossario.md`: le parole dell'interfaccia.
- `docs/claude-design/`: brief della revisione dell'interfaccia, scheda dello stile di oggi (`stile.md`), 18 schermate nei due temi (`schermate/`), elenco di consegna (`esito.md`), tavole esportate (`tavole/`).
- `demo/`: una demo per ogni incremento, con copione.
- **Assenze, da non inventare:** nessuna testimonianza, nessun cliente nominabile, nessun dato d'uso, nessun prezzo. Mancano schermate di stati vuoti e d'errore, dei dialoghi dei progetti, dell'ingresso e della finestra minima.

## Product Principles

1. **La fonte prima della frase.** Ciò che non ha una fonte verificata si dichiara «da controllare»; non si nasconde e non si abbellisce.
2. **Chi calcola e chi valuta si vedono.** Mai una cifra di Claude presentata come calcolo, mai un giudizio presentato come dato.
3. **Il risultato prima delle impostazioni.** Nella prima schermata sta ciò che il PM è venuto a leggere o l'azione che fa più spesso.
4. **Un posto solo per ogni cosa.** Se due schermate dicono la stessa cosa, si uniscono.
5. **Octo non tocca ciò che non è suo.** Legge, non scrive; quando scrive lo fa in un posto solo e dopo una conferma.

## Accessibility & Inclusion

- Tema chiaro e scuro, entrambi sempre supportati.
- Contrasto del testo almeno 4,5:1; contrasto del bordo dei campi in cui si scrive almeno 3:1.
- Movimento minimo, spento con `prefers-reduced-motion`.
- Il colore non è mai l'unico portatore di un significato: ogni stato ha un testo.
