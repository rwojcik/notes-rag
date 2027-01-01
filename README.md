# Notes RAG

A macOS app that searches your Apple Notes and answers questions about them with models that run on your Mac. Every statement in an answer comes with a quote from your notes, and the app checks that the quote is really there.

![A question about sample notes, answered with a quote from the source](docs/screenshot.png)

- Search by words, by meaning, or both at once. Questions in Polish find notes in English and the other way round.
- Ask about the whole library, one folder or one note. Ask follow-up questions in the same conversation.
- Open the source of each statement and see the quoted text.
- Pick a chat model. Small and large Qwen3 models are ready to use, and you can find other GGUF models on Hugging Face from inside the app.
- Use the app in English or Polish.

![Search results for an English question about Polish sample notes](docs/library.png)

## Requirements

- A Mac with Apple silicon. The app has been tested on an M2 Max with 64 GB of memory.
- Node.js 24.2 or newer and [pnpm](https://pnpm.io) 10.
- Xcode command line tools and Bison 3 (`brew install bison`). They are needed once, to build PostgreSQL.
- About 2 GB of free disk space for the basic models. Qwen3 8B and 14B need another 5 and 9 GB.

## Run it

```sh
pnpm install
pnpm run setup
pnpm dev:sample
```

`pnpm run setup` builds PostgreSQL 17 with pgvector, installs the model engine and downloads two models, about 1.8 GB in total. It checks the SHA-256 of every download. You can run it again if the download stops.

`pnpm dev:sample` starts the app with 18 sample notes and a separate database. To use your own notes, run `pnpm dev`.

## Use your own notes

1. Click **Connect to Apple Notes**.
2. macOS protects the Notes database, so the app needs **Full Disk Access**. You can turn it on in System Settings, Privacy & Security. When you start the app from a terminal, the permission belongs to the terminal.
3. Choose folders and click **Sync now**. Choose each subfolder separately.

The app only reads Apple Notes. It never changes them. After the first sync it refreshes the copy at startup and every 30 minutes. If you clear a folder, the next sync removes its local copy.

Locked notes cannot be read. Images and other attachments are skipped.

## Chat

The chat has two ways to answer.

- **Exact quotes** looks at each source separately and picks the sentence that answers the question.
- **Answer from several sources** gives the model all the passages it found at once, so it can combine facts from different notes.

In both modes the model only points to a numbered sentence. The app inserts the quote itself and refuses an answer whose quote is not in the note. The app cannot tell whether the quote really supports the statement, so read it before you rely on the answer.

The smallest model is included to try the app. Use Qwen3 8B or 14B for real questions. You can download them on the **Models** page.

## Privacy

- **Your notes stay on your Mac.** Search and answers run locally. The app has no server, no account and no telemetry.
- **Network.** The app connects only to Hugging Face, and only when you search for a model or download one.
- **Local copy.** Notes, the search index and conversations are stored **unencrypted** in `~/Library/Application Support/Notes RAG`. Conversations keep their quotes even after the note changes or disappears. You can delete a conversation in the app.
- **Database.** PostgreSQL starts with the app and stops with it. It listens only on a private Unix socket, not on a network port.

## How it is built

Electron, React, TypeScript, PostgreSQL with pgvector, BGE-M3 for search and llama.cpp for answers.

```
packages/core/      rules and use cases, with no Electron, database or models
  library/          notes, versions, synchronization
  search/           passages, vectors, ranking
  conversations/    questions, answers, quotes, memory
  models/           model catalog and downloads
  shared/           the few things all contexts use
src/
  adapters/         one folder per context: Apple Notes, PostgreSQL, llama.cpp, Hugging Face
  main/             Electron main process, the only place that connects the parts
  preload/          the bridge between the window and main
  renderer/         React window
evaluation/         measurements of search and answers
scripts/            setup, packaging and app tests
```

Each folder in `packages/core` is a separate bounded context. Contexts do not import each other, and ESLint checks it. Read more in [architecture](docs/architecture.md).

## Scripts

| Command             | What it does                                                            |
| ------------------- | ----------------------------------------------------------------------- |
| `pnpm dev`          | Starts the app with your notes.                                         |
| `pnpm dev:sample`   | Starts the app with sample notes.                                       |
| `pnpm run setup`    | Builds PostgreSQL and downloads the basic models.                       |
| `pnpm test`         | Runs the unit tests. Needs no models and no database.                   |
| `pnpm test:db`      | Tests the database in a temporary folder.                               |
| `pnpm typecheck`    | Checks types.                                                           |
| `pnpm lint`         | Runs ESLint.                                                            |
| `pnpm format:check` | Checks formatting. `pnpm format` fixes it.                              |
| `pnpm build`        | Builds the app into `out/`.                                             |
| `pnpm smoke`        | Builds the app and clicks through it with sample notes and real models. |
| `pnpm package`      | Creates `Notes RAG.app` in `dist/`.                                     |
| `pnpm eval`         | Measures search on synthetic notes.                                     |

The app tests run in an invisible window in the background, so you can keep working.

## Known limits

- There is no ready-made `.app` to download. Run it from source or build it with `pnpm package`.
- Long notes are the weakest point. Search sometimes misses the right passage in them.
- **Exact quotes** sometimes finds the right note and still says there is no information, mostly when the question and the note are in different languages. Try **Answer from several sources**.
- Apple does not document the format of the Notes database. A macOS update can break the import.

## License

The code is under the [MIT](LICENSE) license. The models are downloaded separately and have their own licenses: [BGE-M3](https://huggingface.co/myllmbox/bge-m3-GGUF) is under MIT and [Qwen3](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) under Apache 2.0.

This is a personal project. It is not affiliated with Apple.
