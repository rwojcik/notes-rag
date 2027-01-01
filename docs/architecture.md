# Architecture

The app combines ports and adapters with four bounded contexts. Each context is a folder in `packages/core` with its own ports, and has a matching folder in `src/adapters`.

## Contexts

| Context           | Owns                                                   | Needs from outside                         |
| ----------------- | ------------------------------------------------------ | ------------------------------------------ |
| **Library**       | folders, notes, versions, synchronization              | a source of notes, document storage        |
| **Search**        | passages, vectors, ranking, the state of the index     | current notes, passage storage, embeddings |
| **Conversations** | questions, answers, quotes, memory of the conversation | evidence, a text generator, chat storage   |
| **Models**        | catalog, downloads, checks of model files              | Hugging Face, file storage                 |

A context describes what it needs as a port in its own words. Search asks for `Notes`, Conversations asks for `Evidence`. Neither knows who provides it. `src/main/index.ts` connects them and is the only place that picks adapters.

`packages/core/shared` holds the scope of a question and sentence splitting. `packages/core/client.ts` is the contract between the window and the main process.

## Rules checked by ESLint

- A context imports only itself and `shared`.
- The core does not import Node.js, Electron, React or the database.
- An adapter imports only the context it serves.
- Code outside a context imports its `index.ts`, never a file inside it.

`src/main/boundaries.test.ts` checks the rules themselves.

## From a changed note to a search result

1. Library reads Apple Notes. It sends known fingerprints to the reader, which decodes only notes with new content.
2. Library saves the notes in one transaction, then reports a change.
3. Search compares the list of notes with its index. It removes deleted notes, moves notes that changed folder, and splits notes with a new version. Vectors of unchanged passages are kept.
4. Search computes the missing vectors.

The event carries no data. Search always compares the full list, so a missed event does no harm. The comparison also runs at startup.

For a moment the index can be older than the notes. Every hit therefore carries the version of its note, and Search drops hits from another version. Before the index is ready, the results also include notes that contain all the words of the query.

## Database

One PostgreSQL process serves two contexts, but each has its own tables.

- Library owns `library` and `documents`.
- Search owns `indexed` and `chunks`. It keeps its own copy of the folder and version, so its queries never touch the tables of Library.

`src/adapters/database.ts` starts the process and prepares both sets of tables. It also moves a database from before the split to the new layout without losing vectors.

## Quotes

Conversations stores its own copy of each quoted passage with the version of the note. History stays readable after the note changes or disappears.

The model never writes quotes. It returns the number of a sentence and the code inserts the text. An answer is saved only when every quote is found in the source.

## Search

- Passages have up to 400 BGE-M3 tokens and overlap by up to 60. Sentences and paragraphs stay whole when they fit.
- Each query takes up to 20 passages by words and 20 by vectors. Reciprocal rank fusion picks the best five.
- BGE-M3 runs in a separate process. At startup it checks the SHA-256 of the model and compares its vectors with reference vectors.
- When the model is unavailable, the app estimates passage length and offers text search.
- The chat ignores sources when the best one has a similarity below 0.47. It also drops single sources below 0.44.
