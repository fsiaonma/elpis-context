<div align="center">

# Elpis Context

**为任意代码库生成带证据校验的工程知识档案。**

输入一个 GitHub 仓库地址或本地目录，即可生成一份结构化、双语的工程知识档案——这个项目是什么、如何划分、守着哪些规则、为什么这样设计。每一条结论都绑定到经过校验的文件与行号。

[![CI](https://github.com/fsiaonma/elpis-context/actions/workflows/ci.yml/badge.svg)](https://github.com/fsiaonma/elpis-context/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Built on Elpis](https://img.shields.io/badge/built%20on-Elpis-3574e2)](https://github.com/fsiaonma/elpis)
[![Live Demo](https://img.shields.io/badge/demo-GitHub%20Pages-222222?logo=github)](https://fsiaonma.github.io/elpis-context/gallery/)

[English](./README.md) · **简体中文**

[在线官网](https://fsiaonma.github.io/elpis-context/) · [在线体验](https://fsiaonma.github.io/elpis-context/gallery/) · [快速开始](#快速开始) · [工作原理](#工作原理)

<br />

<a href="https://fsiaonma.github.io/elpis-context/gallery/r/vuejs-core/">
  <img src="./docs/assets/dossier.jpg" alt="Elpis Context 为 vuejs/core 生成的工程知识档案：包含项目概览、交互式知识星图与一分钟速览" width="100%" />
</a>

<sub><code>vuejs/core</code> 的在线档案示例：一分钟速览、交互式知识星图，以及带可点击证据引用的 11 个结构化章节。</sub>

</div>

---

## 为什么做 Elpis Context

代码只告诉你“怎么做”，很少说明这个项目是**做什么的**、**哪些不变量必须成立**、以及关键取舍**为什么这样设计**。大多数仓库总结工具给你的是模型对代码的一番叙述，你只能选择相信。

Elpis Context 做出三项明确承诺：

1. **每一条都有经过校验的证据。** Agent 必须引用支撑结论的代码原文。程序会确定性地检查：文件存在、行号有效、原文确实位于那几行内。未通过校验的条目不会进入档案，而是记录在 `rejected` 中。
2. **明确标明来源与可信状态。** 每条知识都带有来源 `sourceType`（`documented`、`static`、`inferred`）和状态 `status`（`verified`、`inferred`、`needs_review`、`stale`、`contradicted`）。模型推断出的结论永远不会被标为 `verified`。
3. **严格只读，不执行代码。** 不会运行被分析仓库中的任何代码或脚本。本机唯一启动的外部程序只有 `git`。

## 在线示例档案

以下档案由 Elpis Context 直接生成并发布至 GitHub Pages，`report.json` 按字节原样保留：

| 仓库 | 提交 | 知识条目 | 证据引用 | 关联关系 | 档案 |
| --- | :---: | :---: | :---: | :---: | :---: |
| [`vuejs/core`](https://github.com/vuejs/core) | `ede97e2` | 75 | 156 | 96 | [查看 →](https://fsiaonma.github.io/elpis-context/gallery/r/vuejs-core/) |
| [`fsiaonma/elpis`](https://github.com/fsiaonma/elpis) | `4f1c764` | 78 | 188 | 98 | [查看 →](https://fsiaonma.github.io/elpis-context/gallery/r/fsiaonma-elpis/) |
| [`fsiaonma/ai-radar`](https://github.com/fsiaonma/ai-radar) | `721b02f` | 73 | 186 | 92 | [查看 →](https://fsiaonma.github.io/elpis-context/gallery/r/fsiaonma-ai-radar/) |

在[在线体验](https://fsiaonma.github.io/elpis-context/gallery/)查看完整示例档案。

## 档案里有什么

每份档案是一个独立、自包含的单页视图，适合从头到尾阅读。页面开头提供**一分钟读懂项目**与交互式**知识星图**（通过有类型的关系 `belongs_to`、`implements`、`constrains`、`depends_on`、`derived_from`、`supersedes`、`related_to` 连接条目），随后按 11 个结构化章节展开：

| # | 章节 | 它回答的问题 |
| :-: | --- | --- |
| 1 | **项目概览** | 这是什么、给谁用、刻意不做什么？ |
| 2 | **领域地图** | 划分为哪些功能领域，彼此如何配合？ |
| 3 | **模块知识** | 哪些包和目录最重要，各自承担什么职责？ |
| 4 | **业务规则** | 哪些行为和约束必须成立，在哪里被强制执行？ |
| 5 | **业务场景** | 从触发到结果，一步一步发生了什么？ |
| 6 | **数据与接口** | 核心数据结构是什么，对外提供哪些接口？ |
| 7 | **架构决策** | 选了什么、放弃了什么、为什么？ |
| 8 | **工程约定** | 贡献者需要遵守哪些规范与约定？ |
| 9 | **项目演进** | 从 git 提交历史看，它是如何演变的？ |
| 10 | **上手指南** | 从哪里开始读、怎么跑起来、新人容易踩哪些坑？ |
| 11 | **缺口与风险** | 哪些地方无法从代码确认，需要人工核实？ |

**阅读与交互能力：**

- **筛选与搜索**：按关键字或章节快速定位知识条目。
- **证据核验与 Trace 回放**：展开任意条目的引用原文并直达 GitHub 对应提交，同时可回放产出该条目的模型运行轨迹。
- **Context Pack**：勾选需要的条目，打包成精炼上下文交给 AI 编程助手。
- **便携导出**：支持将整份档案下载为 **Markdown** 或 **JSON**（`report.json`）。
- **双语切换**：每份档案均支持在页面内即时切换中文与英文。
- **增量重分析**：再次分析同一仓库时会从上一份档案出发，引用文件已消失的条目会被自动标记为 `stale`。

## 工作原理

Elpis Context 基于 [Elpis](https://github.com/fsiaonma/elpis) 构建（NestJS、Vite + Vue 3 + Element Plus，以及框架内置的 Agent 运行时、Skill 与 Trace 存储）。

```mermaid
flowchart LR
  A[GitHub 地址 / 本地目录] --> B[只读快照]
  B --> C[静态分析器]
  C --> D[领域发现]
  D --> E[并行分析 Agent]
  E --> F[证据校验器]
  F --> G[report.json]
  G --> H[双语翻译 EN/ZH]
  G --> I[静态导出]
```

1. **构建快照**：在指定提交上克隆或复制目标仓库，同时自动剔除 `.gitignore` 规则匹配项、二进制文件、依赖目录与敏感文件。
2. **静态分析**：确定性提取语言分布、技术栈、依赖关系、启动命令、工程约定线索与 git 演进信息。
3. **领域先行的 Agent 流水线**：先运行 `domain-analyzer` 建立统一的领域地图，再并发执行其余分析任务（最多 3 个并行）。所有 Agent 只能通过无法越出快照目录的 Skill 读取代码（`list-dir`、`read-file`、`search-code`、`static-facts`）。
4. **校验与装配**：每条提交的知识都会对照快照完成校验（文件存在、行号范围、最短引用长度、原文逐字匹配），通过后装配为 `report.json`。

| Agent | 负责章节 |
| --- | --- |
| `project-analyzer` | 项目概览、上手指南 |
| `domain-analyzer` | 领域地图、模块知识 |
| `rule-analyzer` | 业务规则、业务场景、数据与接口 |
| `decision-analyzer` | 架构决策、工程约定 |

## 快速开始

**环境要求：** Node.js **22.12+** 与 `git`。无需数据库，无需 Docker。

```bash
git clone https://github.com/fsiaonma/elpis-context.git
cd elpis-context
npm install
cp config/config.local.example.js config/config.local.js   # 填入你的模型 API Key
npm start
```

打开 **http://127.0.0.1:8084**，点击 **New analysis**，输入 GitHub 地址或本地目录路径即可开始。

- **不配置模型 Key 也能运行**：仍会执行确定性的静态分析部分（工程约定、提交历史等），档案会明确说明缺失了哪些内容及原因。
- **模型选择建议**：Agent 需要连续几十步调用工具读代码并逐字引用，需要足够强的模型。如果某个章节提示模型未提交任何内容，建议优先更换更强的模型。

## 配置说明

默认配置位于 [`config/config.default.js`](./config/config.default.js)。密钥与本机覆盖项请写入 `config/config.local.js`（已被 `.gitignore` 忽略）。

默认配置指向[阿里云百炼](https://bailian.console.aliyun.com/)（`qwen4-max`），同时支持任意**兼容 OpenAI 接口**的模型服务：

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

  // 可选：分析私有 GitHub 仓库
  // context: {
  //   github: { token: 'ghp_your-token-here' },
  //   localRoots: ['/path/to/allowed/repos'], // 仅当 IP 监听非 127.0.0.1 时需要
  // },
};
```

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `IP` | `127.0.0.1` | 服务监听地址。 |
| `PORT` | `8084` | 服务端口，CLI 辅助脚本也会读取该端口。 |
| `CONTEXT_DATA_DIR` | `./data` | 运行时数据目录（分析结果、快照、Trace、Memory、Vector）。 |

### 关键限制（`config/config.default.js`）

- **仓库体积**：`maxFiles: 20000`、`maxTotalBytes: 100 MB`（排除忽略文件与依赖后统计）。
- **单文件大小**：`maxFileBytes: 1 MB`（超出上限的文件会列出但不会读取）。
- **Agent 预算**：单次运行最多 `60` 轮迭代、超时 `20 分钟`；每次 `read-file` 最多 `200` 行，每次 `search-code` 最多 `40` 条匹配。
- **证据规则**：单条引用最多 `40` 行、至少包含 `8` 个非空白字符；每条结论最多允许提交 `3` 次。

## CLI 与静态发布

### 静态导出

可将档案导出为纯静态文件（前端阅读器、按字节拷贝的 `report.json` 与运行轨迹），部署到任意静态托管服务：

```bash
# 导出单份自包含档案 -> ./export/<owner>-<repo>/
npm run export -- <analysis-id>

# 导出所有已完成的 GitHub 仓库最新分析 -> ./docs/gallery/
npm run gallery
```

导出结束前，脚本会扫描所有生成文件，检查是否意外包含本地配置或环境变量中的 API Key / Token。一旦检测到敏感信息，会立即中止并删除已写出的文件。

本仓库的在线站点位于 `docs/`，通过 GitHub Pages 自动部署（[`.github/workflows/pages.yml`](./.github/workflows/pages.yml)）。

### 常用脚本

| 脚本 | 说明 |
| --- | --- |
| `npm start` | 构建服务端模块与前端页面，随后启动生产服务。 |
| `npm run dev` | 启动 TypeScript 监听编译与自动重启服务（`--dev`）。 |
| `npm run dev:web` | 启动 Vite 热更新开发服务（配合 `npm run dev` 使用）。 |
| `npm run build` | 编译 TypeScript（`build:modules`）并构建前端资源（`build:web`）。 |
| `npm test` | 编译模块并运行单元测试与 fixture 测试。 |
| `npm run eval` | 在独立端口上对示例仓库运行端到端评测用例。 |
| `npm run export -- <id>` | 将单份已完成分析导出为独立静态目录。 |
| `npm run gallery` | 将所有已完成的 GitHub 仓库分析汇总导出到 `docs/gallery/`。 |
| `npm run translate -- <id>` | 为已完成报告生成或补齐第二语言译文（需先启动服务）。 |
| `npm run recheck -- <id>` | 按当前证据校验规则重新检查已完成报告（不调用模型）。 |

## 隐私与安全

- **外发数据范围**：只有 Agent 主动请求读取的代码片段会发往你配置的模型服务。生成第二语言时，仅发送模型写出的文本（不发送仓库源文件）。
- **敏感文件隔离**：`.env`、私钥与凭据文件在生成快照阶段即被排除，既不会到达模型，也不会写入档案。`.gitignore` 匹配项、二进制文件、`node_modules`、`dist`、`build`、`vendor` 同样跳过。
- **默认仅监听本机**：服务默认绑定 `127.0.0.1`。若通过 `IP` 对外暴露，除非路径位于 `context.localRoots` 白名单内，否则会拒绝本地目录分析。
- **私有仓库凭证**：`context.github.token` 仅通过环境变量传递给 `git`，绝不会写入档案、导出文件或日志。

## 已知限制

- **校验能证明什么**：程序证明被引用的文件和行号存在且包含所引原文，但不能保证模型对这段代码的理解绝对正确——因此源码行号与运行轨迹都在一次点击之外。
- **非确定性**：对同一次提交重复运行，模型推断部分生成的条目可能有所不同。
- **仓库规模**：排除无关文件后超过 20,000 个文件或 100 MB 的仓库会被拒绝并说明原因，两个上限均可在 `config/config.default.js` 中调整。
- **译文说明**：第二语言为机器翻译，程序仅自动校验其中引用的代码片段保持原样。

## 目录结构

```text
elpis-context/
├── app/
│   ├── agents/       # 分析与翻译 Agent 定义
│   ├── analyzers/    # 确定性静态分析器（技术栈、依赖、启动、约定、git 历史）
│   ├── context/      # 知识 Schema 与报告类型定义
│   ├── eval/         # 评测用例与校验逻辑
│   ├── evidence/     # 引用与原文校验
│   ├── knowledge/    # 提交处理、校验与章节装配
│   ├── modules/      # NestJS 分析模块（controller、service、store）
│   ├── pages/        # Vue 3 控制台、档案阅读器与静态版页面
│   ├── prompts/      # Agent 系统提示词
│   ├── repo/         # 仓库源解析与只读快照
│   └── skills/       # 受限于快照目录的读取与提交 Skill
├── config/           # 默认配置与 config.local.example.js
├── docs/             # GitHub Pages 官网与导出的档案集合
├── fixtures/         # 测试用示例仓库与预期输出
├── model/            # 控制台界面的 Elpis Schema / 模型定义
└── scripts/          # 导出、画廊、翻译、复检与评测 CLI 脚本
```

## 许可证

[MIT](./LICENSE)
