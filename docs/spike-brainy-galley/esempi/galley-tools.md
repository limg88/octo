# Galley — tool esposti (2026-12-02, chiave con ruolo admin, scope `read`)

Elenco reale dei tool caricati dal server `galley` (`https://galley.self-en.uk/mcp`). Nessuno scrive: non ci sono tool di upload, modifica o cancellazione. Schemi riassunti (parametri; `*` = obbligatorio).

| Tool | Parametri | Cosa dà |
|---|---|---|
| `list_collections` | — | collection leggibili: id, nome, lingue OCR, `maxVersions`, documenti per stato, byte, ruolo |
| `list_documents` | `collection_id*`, `prefix`, `direct`, `status`, `filters`, `limit` (1–500, def. 100), `after`, `awaiting` | documenti in ordine di path (byte): id, path, kind, size, status, pageCount, `updatedAt`, `contentAt`, `version`, `sha256`, warnings, error; `next` per la pagina dopo |
| `list_folder` | `collection_id*`, `folder` (`''`, `x/`), `limit` (≤500), `after` | sottocartelle (con conteggi non indicizzati) e documenti di una cartella |
| `find_documents` | `name` (≥2 car.), `collection_id`, `filters`, `limit` (≤500), `after` (uuid) | documenti per parole di titolo o nome file e/o metadati |
| `get_document` | `document_id*` | metadati di un documento + `url` + `vectors {chunks, embedded}` + `protection` |
| `fetch_document` | `document_id*`, `page_from`, `page_to`, `time_from`, `time_to` | **testo Markdown** con intestazione e segni `<!-- page N -->` (registrazioni: `<!-- m:ss–m:ss -->`) |
| `get_transcript` | `document_id*` | segmenti di una registrazione (ms, speaker, testo) |
| `search` | `query*` (≤1000), `collection_id`, `hub_id`, `filters`, `limit` (1–50, def. 10), `per_document` (1–50, def. 3) | passaggi: `documentId`, `path`, `section`, `pageFrom/pageTo`, `sheet`, `timeFrom/timeTo`, `text`, `snippet`, `match` (words/meaning/both/path), `score`, `url` |
| `list_versions` | `document_id*` | versione corrente e precedenti (chi, quando); le precedenti non sono indicizzate |
| `list_changes` | `collection_id*`, `after` (cursore uuid), `limit` (≤1000, def. 500) | cambi (aggiunto, nuovo contenuto, ripristinato, cancellato) dopo un cursore; `reset: true` se il cursore manca o è scaduto |
| `list_all_changes` | `after`, `limit` | come sopra su tutte le collection |
| `get_digest` | `collection_id*`, `prefixes` (≤100) | impronta XOR di path+sha256 dei documenti sotto un prefisso, conteggio, byte, `computedAt`, `cursor` |
| `list_folder_digests` | `collection_id*`, `prefix`, `limit`, `after` | impronta per cartella |
| `get_metadata` | `document_id*` | valori dei template di metadati (modello o persona) |
| `list_templates`, `list_collection_templates` | (`collection_id*`) | template di metadati (DEEM: nessuno) |
| `list_hubs`, `get_hub` | (`hub_id*`) | insiemi curati di collection e documenti |
| `list_classifications` | — | etichette di riservatezza e `excludeFromAi` |
| `get_status`, `get_system` | — | capacità (ricerca per significato, Q&A), modelli, worker, code (admin) |

Risorse annunciate dalle istruzioni del server (non lette): `galley://collection/<id>`, `galley://changes`, `galley://document/<id>`, con sottoscrizione.

**Non c'è un tool che restituisca il file originale** (byte): solo testo, metadati e link all'interfaccia web.
