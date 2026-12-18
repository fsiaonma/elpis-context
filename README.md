# Elpis Context

**Understand the knowledge behind every project.** Give it a GitHub repository or a local folder and get an engineering knowledge dossier: what the project is, how it is divided, the rules it keeps and why it was built this way. Every item cites the files and lines it rests on.

English | [简体中文](./README.zh-CN.md)

![A dossier: the project in one minute, a constellation of knowledge items, and the sections below](./docs/assets/dossier.jpg)

**See it without installing:** the [website](https://fsiaonma.github.io/elpis-context/) and the [gallery](https://fsiaonma.github.io/elpis-context/gallery/) hold dossiers of open-source repositories, published exactly as the tool wrote them.

## Why

Code shows how. It rarely says what the project is for, which rules it keeps, or why it was built this way. Tools that summarise a repository give you a model's account of it and ask you to believe it. Elpis Context makes three promises instead:

1. **Evidence under every item.** A model must quote the lines it relies on. A program checks that the file exists, the lines exist, and the quote is really there. What fails the check is left out.
2. **It says how sure it is.** Each item carries its source (`documented`, `static`, `inferred`) and its status (`verified`, `inferred`, `needs_review`, `stale`, `contradicted`). What a model inferred can never be marked as verified.
3. **Reading only.** Nothing in the analysed repository is run. The only external program started on your machine is `git`.

## What is in a dossier

| | Section | The question it answers |
|---|---|---|
| 1 | Project overview | What is this, who is it for, what does it deliberately not do? |
| 2 | Domain map | Which functional areas does it have, and how do they work together? |
| 3 | Module knowledge | Which packages matter, and what is each one's role? |
| 4 | Rules | Which behaviours and invariants must hold, and where are they enforced? |
| 5 | Scenarios | What happens, step by step, from a trigger to its result? |
| 6 | Data & API | What are the core data structures and public interfaces? |
| 7 | Architecture decisions | What was chosen over what, and why? |
| 8 | Engineering conventions | Which rules do contributors follow? |
| 9 | Project evolution | How has it changed, read from its own history? |
| 10 | Onboarding | Where to start reading, how to run it, what trips newcomers up? |
| 11 | Gaps & risks | What could not be understood, and needs a human to confirm? |

A dossier is one page, read from top to bottom. It opens with the project in one minute, then goes section by section. On the page you can filter the items, open the evidence of any item with a link to that commit on GitHub, replay the model run that produced it, pick items into a **Context Pack** for an AI assistant, and download the whole dossier as Markdown or JSON. Every dossier can be read in English or Chinese.

Analysing the same repository again starts from the previous dossier: items whose cited files are gone are marked `stale`.

## Quick start

Node.js 22.12 or later and `git`. No database, no Docker.

```bash
git clone https://github.com/fsiaonma/elpis-context.git
cd elpis-context && npm install
cp config/config.local.example.js config/config.local.js   # put your model key in it
npm start
```

Open <http://127.0.0.1:8084>, choose **New analysis**, and give it a GitHub address or a local path.

The default configuration points to [DashScope](https://bailian.console.aliyun.com/). Any OpenAI-compatible service works: set `baseURL`, `model` and `apiKey` of the model entry in `config/config.local.js`. That file is ignored by git.

Without a model key the analysis still runs, but only the parts a program can read (conventions, history) are written; the dossier says what is missing and why.

**Which model.** The model reads code over dozens of steps and has to quote it exactly. A strong model is needed; when a section says the model run submitted nothing, try a stronger one first.

## What leaves your machine

- **Code excerpts the model asks to read** go to the service you configured, and nowhere else. For the second language, the sentences the model wrote (not files of the repository) are sent to the same service once more.
- **Sensitive files are never read:** `.env`, private keys and credential files do not enter the snapshot, so they reach neither the model nor the dossier. `node_modules`, `dist`, `build` and `vendor` are skipped as well.
- **The server listens on `127.0.0.1`.** Set `IP` to serve other machines; local paths are then refused unless they are inside a directory listed in `context.localRoots`.
- **Private repositories:** put a token in `config/config.local.js` (`context.github.token`). It is handed to `git` only, never written to a dossier or a log.

## Sharing dossiers

```bash
npm run export -- <analysis id>     # one dossier, complete in itself: ./export/<owner>-<repo>/
npm run gallery                     # every finished analysis of a GitHub repository, into docs/gallery/
```

Both write plain files (the page, `report.json`, the records of the model runs) for any static host. `report.json` is copied byte for byte. An export stops, and removes what it wrote, if a key or token from your configuration appears in it.

This repository's own site is `docs/`: the home page, and the gallery in `docs/gallery/`. It is deployed to GitHub Pages by [`pages.yml`](./.github/workflows/pages.yml).

## Limits

- **What the check proves:** the cited lines exist and contain the quote. It cannot prove the model read them correctly. That is why the lines are one click away.
- **Inferred parts vary:** two runs on the same commit can produce different items.
- **Size:** repositories over 20,000 files or 100 MB are refused with the reason (both limits are in `config/config.default.js`).
- **The second language is a translation**, checked only for keeping every quoted piece of code intact.

## How it is built

Elpis Context runs on [Elpis](https://github.com/fsiaonma/elpis): agents, skills, traces and the dashboard pages are what the framework provides. An analysis is a pipeline: snapshot the repository at one commit, read the static facts, let four agents (`project-analyzer`, `domain-analyzer`, `rule-analyzer`, `decision-analyzer`) read code through skills that cannot leave the snapshot, check every item they submit, and assemble `report.json`.

## Development

```bash
npm run dev        # the server, restarted on change
npm run dev:web    # the pages with hot reload, alongside the line above
npm test
```

## License

[MIT](./LICENSE)
