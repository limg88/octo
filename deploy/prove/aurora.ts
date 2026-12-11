// A synthetic project for the trials on this computer: «Aurora», a platform for the invented
// client Boreale Logistica. Two meetings, two documents with their originals, two mails (one for
// the client, one that must stay inside), a record of the tracker, a note and the rules of the
// project. Nothing here is of a real project or of a real person.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Each file of the folder, by its path in it. */
export const AURORA_FILES: Readonly<Record<string, string>> = {
  'CLAUDE.md': `# Regole del progetto Aurora
Con il cliente Boreale Logistica si dà del lei. Le date si scrivono per esteso.
`,
  '_octo/riunioni/2026-11-18_sal-novembre/report.md': `# SAL di novembre

Presenti: Paola Verdi, Carla Bianchi (Boreale Logistica), Marco Neri.

Il rilascio del modulo magazzino slitta di una settimana, al 15 dicembre 2026, per il ritardo dei dati di prova.
Carla Bianchi chiede una data certa per la correzione del flusso ordini.
Decisione: il collaudo del magazzino parte il 12 gennaio 2027 nella sede di Bari.

## Azioni
- Marco Neri prepara il piano di collaudo entro il 5 dicembre.
- Paola Verdi invia a Boreale il nuovo calendario.
`,
  '_octo/riunioni/2026-11-18_sal-novembre/transcript.md': `# SAL di novembre (trascrizione)

[00:01:10] Paola Verdi: Partiamo dal magazzino. I dati di prova sono arrivati con dieci giorni di ritardo.
[00:03:40] Carla Bianchi: Per noi una settimana di slittamento è accettabile, ma ci serve una data certa per il flusso ordini.
[00:07:25] Marco Neri: Il collaudo lo possiamo fare a Bari dal 12 gennaio.
`,
  '_octo/riunioni/2026-12-02_avvio-fase-due/report.md': `# Avvio della fase due

Presenti: Paola Verdi, Marco Neri, Dario Delegato.

La fase due copre le spedizioni e la fatturazione elettronica. Il gruppo interno teme che il budget residuo non basti: restano 22 giornate su 60.
Rischio: il fornitore dei lettori di codici a barre non ha confermato la consegna.
`,
  '_octo/testo/offerta-aurora.docx.md': `# Offerta Aurora

## Pagina 1

Offerta per la realizzazione della piattaforma Aurora per Boreale Logistica. L'offerta comprende i moduli magazzino, ordini e spedizioni.

## Pagina 2

Il corrispettivo complessivo è di 90.000 euro, in tre rate legate ai rilasci. La garanzia dura dodici mesi dal collaudo.
`,
  '_octo/testo/contratto-boreale.pdf.md': `# Contratto Boreale

## Pagina 1

Contratto di fornitura tra Relatech e Boreale Logistica per la piattaforma Aurora.

## Pagina 3

Le penali per ritardo sono dello 0,5 per cento del corrispettivo per ogni settimana, fino al 5 per cento.
`,
  '_octo/posta/2026-11/2026-11-20_0930_slittamento-del-rilascio_a1b2c3.md': `---
tipo: "email"
oggetto: "Slittamento del rilascio magazzino"
da: "Carla Bianchi <carla.bianchi@boreale.example>"
a: "Paola Verdi <pm@example.test>"
cc: ""
data: "2026-11-20T09:30:00.000Z"
cartella: "INBOX"
allegati: ""
id: "msg-0001@boreale.example"
---

# Slittamento del rilascio magazzino

Buongiorno Paola, confermiamo che lo slittamento al 15 dicembre va bene. Potete mandarci il nuovo calendario entro venerdì?
`,
  '_octo/posta/2026-12/2026-12-03_1105_margine-fase-due_d4e5f6.md': `---
tipo: "email"
oggetto: "Margine della fase due (interno)"
da: "Marco Neri <marco.neri@example.test>"
a: "Paola Verdi <pm@example.test>"
cc: ""
data: "2026-12-03T11:05:00.000Z"
cartella: "INBOX"
allegati: ""
id: "msg-0002@example.test"
---

# Margine della fase due (interno)

Paola, il margine interno della fase due scende al 31 per cento se lo slittamento supera le due settimane. Non dirlo al cliente.
`,
  '_octo/fonti/jira/AUR-900.md': `---
octobrief: "1"
system: "jira"
type: "record"
externalId: "AUR-900"
title: "Etichette di spedizione illeggibili"
originAt: "2026-11-25T08:00:00.000Z"
url: "https://boreale.example/browse/AUR-900"
---

# Etichette di spedizione illeggibili

Stato: In corso. Le etichette stampate dal modulo spedizioni non si leggono con i lettori del magazzino di Bari.
`,
  'note/appunti-pm.md': `# Appunti della PM

Ricordare a Boreale che il collaudo richiede due operatori di magazzino per tre giorni.
`,
  'offerta-aurora.docx': 'originale sintetico offerta',
  'contratto-boreale.pdf': '%PDF-1.4 sintetico',
}

/** Writes the folder of Aurora where it is asked, and says how many files it wrote. */
export async function writeAurora(folder: string): Promise<number> {
  for (const [path, text] of Object.entries(AURORA_FILES)) {
    const file = join(folder, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
  }
  return Object.keys(AURORA_FILES).length
}
