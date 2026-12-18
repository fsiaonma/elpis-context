<div align="center">

# Elpis Context

**Evidence-backed engineering knowledge dossiers for any codebase.**

Give it a GitHub repository or a local directory to produce a structured, bilingual knowledge dossier — what the project is, how it is organized, the rules it enforces, and why it was built that way. Every claim is pinned to verified files and line numbers.

[![CI](https://github.com/fsiaonma/elpis-context/actions/workflows/ci.yml/badge.svg)](https://github.com/fsiaonma/elpis-context/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Built on Elpis](https://img.shields.io/badge/built%20on-Elpis-3574e2)](https://github.com/fsiaonma/elpis)
[![Live Demo](https://img.shields.io/badge/demo-GitHub%20Pages-222222?logo=github)](https://fsiaonma.github.io/elpis-context/)

**English** · [简体中文](./README.zh-CN.md)

[Website](https://fsiaonma.github.io/elpis-context/) · [Live Dossiers](https://fsiaonma.github.io/elpis-context/#analyses) · [Quick Start](#quick-start) · [How It Works](#how-it-works)

<br />

<a href="https://fsiaonma.github.io/elpis-context/gallery/r/vuejs-core/">
  <img src="./docs/assets/dossier.jpg" alt="Elpis Context dossier for vuejs/core showing the overview, interactive knowledge constellation, and one-minute brief" width="100%" />
</a>

<sub>A live dossier for <code>vuejs/core</code>: one-minute brief, interactive knowledge constellation, and 11 structured sections with clickable citations.</sub>

</div>

---

## Why Elpis Context

Code shows *how*. It rarely states *what* a project is for, *which* invariants must hold, or *why* key trade-offs were made. Most repository summarizers hand you a model's narration and ask you to take it on faith.

Elpis Context makes three explicit guarantees:

1. **Verified evidence under every item.** Agents must quote the exact source lines supporting each claim. A deterministic validator checks that the file exists, the line range is valid, and the quote actually appears there. Anything that fails is dropped and recorded under `rejected`.
2. **Explicit provenance and confidence status.** Every knowledge item carries its `sourceType` (`documented`, `static`, `inferred`) and `status` (`verified`, `inferred`, `needs_review`, `stale`, `contradicted`). Model-inferred items can never be marked `verified`.
3. **Strictly read-only.** Nothing inside the analyzed repository is executed. The only external binary spawned on your machine is `git`.

## Live Dossiers

Browse dossiers published directly from Elpis Context output, with `report.json` preserved byte for byte:

| Repository | Commit | Items | Citations | Relations | Dossier |
| --- | :---: | :---: | :---: | :---: | :---: |
| [`vuejs/core`](https://github.com/vuejs/core) | `ede97e2` | 75 | 156 | 96 | [Open →](https://fsiaonma.github.io/elpis-context/gallery/r/vuejs-core/) |
| [`fsiaonma/elpis`](https://github.com/fsiaonma/elpis) | `4f1c764` | 78 | 188 | 98 | [Open →](https://fsiaonma.github.io/elpis-context/gallery/r/fsiaonma-elpis/) |
| [`fsiaonma/ai-radar`](https://github.com/fsiaonma/ai-radar) | `721b02f` | 73 | 186 | 92 | [Open →](https://fsiaonma.github.io/elpis-context/gallery/r/fsiaonma-ai-radar/) |

See the full list on the [project website](https://fsiaonma.github.io/elpis-context/#analyses).

## What's Inside a Dossier

A dossier is rendered as a single, self-contained page designed to be read from top to bottom. It opens with a **one-minute brief** and an interactive **knowledge constellation** connecting items via typed relations (`belongs_to`, `implements`, `constrains`, `depends_on`, `derived_from`, `supersedes`, `related_to`), followed by 11 structured sections:

| # | Section | Question It Answers |
| :-: | --- | --- |
| 1 | **Project overview** | What is this, who is it for, and what does it deliberately not do? |
| 2 | **Domain map** | Which functional areas exist, and how do they interact? |
| 3 | **Module knowledge** | Which packages and directories matter, and what is each one's role? |
| 4 | **Rules** | Which behaviors and invariants must hold, and where are they enforced? |
| 5 | **Scenarios** | What happens step by step, from trigger to outcome? |
| 6 | **Data & API** | What are the core data structures and public interfaces? |
| 7 | **Architecture decisions** | What was chosen over what, and why? |
| 8 | **Engineering conventions** | Which practices and conventions do contributors follow? |
| 9 | **Project evolution** | How has the project changed, read from its git history? |
| 10 | **Onboarding** | Where to start reading, how to run it, and what trips newcomers up? |
| 11 | **Gaps & risks** | What could not be confirmed from the code and needs a human to verify? |

**Reader capabilities:**

- **Filter & search** across all knowledge items and sections.
- **Inspect evidence & replay traces** — expand the exact cited lines with a direct link to that commit on GitHub, and replay the agent run trace that produced the item.
- **Context Pack** — select relevant items and bundle them as focused context for AI coding assistants.
- **Portable exports** — download the full dossier as **Markdown** or **JSON** (`report.json`).
- **Bilingual toggle** — read every dossier in English or Chinese inline.
- **Incremental re-analysis** — re-analyzing a repository starts from the previous dossier; items whose cited files no longer exist are marked `stale`.

## How It Works

Elpis Context is built on [Elpis](https://github.com/fsiaonma/elpis) (NestJS, Vite + Vue 3 + Element Plus, and its built-in agent runtime, skills, and trace store).

```mermaid
flowchart LR
  A[GitHub URL / Local Path] --> B[Read-Only Snapshot]
  B --> C[Static Analyzers]
  C --> D[Domain Discovery]
  D --> E[Parallel Analyzer Agents]
  E --> F[Evidence Validator]
  F --> G[report.json]
  G --> H[Translation EN/ZH]
  G --> I[Static Export]
```

1. **Snapshot:** Clones or copies the target repository at a single commit while stripping `.gitignore` entries, binaries, dependency directories, and secret files.
2. **Static analysis:** Extracts deterministic facts — languages, stack, dependencies, setup commands, convention hints, and git evolution.
3. **Domain-first agent pipeline:** `domain-analyzer` runs first so subsequent runs share the same domain map. Remaining tasks run concurrently (up to 3 in parallel), reading code strictly through snapshot-scoped skills (`list-dir`, `read-file`, `search-code`, `static-facts`).
4. **Validation & assembly:** Every submitted item is verified against the snapshot (file existence, line range, minimum quote length, verbatim match) before assembling `report.json`.

| Agent | Sections Covered |
| --- | --- |
| `project-analyzer` | Project overview, Onboarding |
| `domain-analyzer` | Domain map, Module knowledge |
| `rule-analyzer` | Rules, Scenarios, Data & API |
| `decision-analyzer` | Architecture decisions, Engineering conventions |

## Quick Start

**Prerequisites:** Node.js **22.12+** and `git`. No database or Docker required.

```bash
git clone https://github.com/fsiaonma/elpis-context.git
cd elpis-context
npm install
cp config/config.local.example.js config/config.local.js   # add your model API key
npm start
```

Open **http://127.0.0.1:8084**, click **New analysis**, and enter a GitHub URL or a local directory path.

- **Running without an API key:** Analyses still execute, generating only the deterministic static sections (conventions, history, etc.). The dossier clearly indicates what was omitted and why.
- **Choosing a model:** Agents inspect code across dozens of tool-calling steps and must quote lines verbatim. Use a strong model — if a section reports that a run submitted nothing, switch to a stronger model first.

## Configuration

Defaults live in [`config/config.default.js`](./config/config.default.js). Put credentials and local overrides in `config/config.local.js` (git-ignored).

The default provider points to [DashScope](https://bailian.console.aliyun.com/) (`qwen4-max`), and any **OpenAI-compatible** endpoint is supported:

```js
// config/config.local.js
module.exports = {
  ai: {
    llm: {
      models: {
        qwen: {
          baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          model: 'qwen4-max',
          apiKey: 'sk-your-key-here',
        },
      },
    },
  },

  // Optional: analyze private GitHub repositories
  // context: {
  //   github: { token: 'ghp_your-token-here' },
  //   localRoots: ['/path/to/allowed/repos'], // required only when binding IP beyond 127.0.0.1
  // },
};
```

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `IP` | `127.0.0.1` | Bind address for the server. |
| `PORT` | `8084` | Port for the server and CLI helper requests. |
| `CONTEXT_DATA_DIR` | `./data` | Directory for analyses, snapshots, traces, memory, and vectors. |

### Key Limits (`config/config.default.js`)

- **Repository size:** `maxFiles: 20000`, `maxTotalBytes: 100 MB` (counted after exclusions).
- **Single file:** `maxFileBytes: 1 MB` (larger files are listed but not read).
- **Agent budgets:** up to `60` iterations per run, `20 min` timeout, `200` lines per `read-file` call, `40` matches per `search-code` call.
- **Evidence rules:** max `40` lines per citation, minimum `8` non-blank characters per quote, up to `3` submission attempts per claim.

## CLI & Publishing

### Static Export

Export dossiers as plain static files (viewer app, byte-for-byte `report.json`, and run traces) suitable for any static host:

```bash
# Export a single self-contained dossier -> ./export/<owner>-<repo>/
npm run export -- <analysis-id>

# Export the latest finished analysis of every GitHub repo -> ./docs/gallery/
npm run gallery
```

Before finishing, the exporter scans all written files for any API key or token present in your local configuration or environment. If a secret is detected, the export aborts and removes the generated output.

This repository's live site is served from `docs/` via GitHub Pages ([`.github/workflows/pages.yml`](./.github/workflows/pages.yml)).

### All Scripts

| Script | Description |
| --- | --- |
| `npm start` | Build server modules and web pages, then start the production server. |
| `npm run dev` | Run TypeScript watch build and auto-reloading server (`--dev`). |
| `npm run dev:web` | Run the Vite dev server with hot reload (alongside `npm run dev`). |
| `npm run build` | Compile TypeScript (`build:modules`) and bundle frontend assets (`build:web`). |
| `npm test` | Compile modules and run unit and fixture tests. |
| `npm run eval` | Run end-to-end evaluation cases against sample repositories (starts an isolated server). |
| `npm run export -- <id>` | Export one finished analysis as a standalone static directory. |
| `npm run gallery` | Export all finished GitHub analyses into `docs/gallery/`. |
| `npm run translate -- <id>` | Generate or backfill the second language for a finished report (requires running server). |
| `npm run recheck -- <id>` | Re-validate a finished report against current evidence rules without calling a model. |

## Privacy & Security

- **Outbound data:** Only the code excerpts requested by an agent are sent to your configured LLM service. When generating the second language, only the model-written text (not repository files) is sent.
- **Excluded files:** `.env`, private keys, and credential files are excluded before entering the snapshot, so they never reach a model or a dossier. `.gitignore` rules, binaries, `node_modules`, `dist`, `build`, and `vendor` are skipped as well.
- **Loopback by default:** The server listens on `127.0.0.1`. If you set `IP` to expose it elsewhere, local-path analyses are refused unless the path is inside `context.localRoots`.
- **Private repositories:** `context.github.token` is passed exclusively to `git` via the environment and is never written to dossiers, exports, or logs.

## Known Limits

- **What validation proves:** The cited file and lines exist and contain the exact quote. It cannot guarantee the model's interpretation is correct — which is why source lines and run traces are one click away.
- **Non-determinism:** Inferred items may vary between runs on the same commit.
- **Repository scale:** Repositories over 20,000 files or 100 MB (post-exclusion) are rejected with the reason. Both limits can be adjusted in `config/config.default.js`.
- **Translations:** The second language is machine-translated and automatically checked only to preserve quoted code snippets verbatim.

## Project Structure

```text
elpis-context/
├── app/
│   ├── agents/       # Analyzer & translator agent definitions
│   ├── analyzers/    # Deterministic static analyzers (stack, deps, setup, conventions, git)
│   ├── context/      # Knowledge schema & report types
│   ├── eval/         # Evaluation cases and checks
│   ├── evidence/     # Citation & quote verification
│   ├── knowledge/    # Submission handling, validation, section assembly
│   ├── modules/      # NestJS analysis module (controller, service, store)
│   ├── pages/        # Vue 3 dashboard, dossier viewer, and static viewer
│   ├── prompts/      # Agent system prompts
│   ├── repo/         # Repository source resolution & read-only snapshotting
│   └── skills/       # Snapshot-scoped reading & submission skills
├── config/           # Default config and config.local.example.js
├── docs/             # GitHub Pages landing page & exported dossier gallery
├── fixtures/         # Sample repositories and expected outputs for tests
├── model/            # Elpis schema/model definition for the workspace UI
└── scripts/          # Export, gallery, translate, recheck, and eval CLI scripts
```

## License

[MIT](./LICENSE)
